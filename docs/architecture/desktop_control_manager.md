# Droid Desktop Controller

Status: Phase 0 architecture baseline (design only; no implementation exists).

The `Droid Desktop Controller` is the single authoritative manager of physical desktop interaction in Droid for Windows. It prevents concurrent conversations from interfering with one another on the one shared Windows desktop. This document is the source of truth for controller ownership, the exclusive control lease, queueing, crash recovery, foreground execution, and integration with the CUA Driver and permission broker. It refines `PORTING_DECISIONS.md` ADR-005/ADR-006 and `CUA_INTEGRATION_ASSESSMENT.md` §9.

## 1. Problem and invariants

A Windows desktop has one physical keyboard, mouse, focus state, window z-order, and interactive input desktop. Multiple Droid conversations may run at once, but they must not independently inject input, take focus, move the cursor, or drive separate uncoordinated CUA controllers.

Invariants:

1. Exactly one `Droid Desktop Controller` exists per Droid application instance (per logged-in user session). It is a Rust host module (`DesktopController`), not a separate service and not a per-conversation object.
2. The controller is the only component that starts, configures, revokes, stops, or talks to `cua-driver` daemons. There is one active runtime generation at a time (one active driver connection), not an independent daemon per conversation.
3. At most one conversation/run holds the exclusive **desktop control lease** and may have CUA actions admitted at a time. Other conversations may run ordinary non-CUA work and may queue computer-control requests.
4. Every CUA call passes through the controller and the Rust permission broker before reaching the driver. The agent and Pi never receive the driver executable path, private pipe name, manifest/policy paths, or approval environment; Pi sees only broker-owned tools.
5. Ordinary non-CUA agent work (model calls, file edits inside authorized workspace folders, normal PowerShell/build/test tasks that do not drive the shared desktop) stays independent and is not blocked by another conversation's desktop lease.
6. The user's physical mouse and keyboard remain usable. Droid never installs a low-level keyboard/mouse hook that blocks the user. An optional keyboard emergency shortcut is a non-elevated, user-enabled Droid hotkey that requests Stop/Take Control; it must not hijack or suppress normal input.

## 2. Components and trust boundaries

```text
Droid UI (React)
  │ typed Tauri IPC: approval decisions, Take Control, Stop, Live Workspace frames/state
  ▼
Rust host
  ├─ Permission Broker (mode, workspace folders, allowed apps, task grants, classifier, approvals)
  ├─ Droid Desktop Controller (THIS DOCUMENT)
  │     • exclusive control lease + FIFO queue
  │     • runtime generation manager (bounded daemon, private pipe, manifest/policy)
  │     • foreground execution generation
  │     • Take Control / Emergency Stop coordinator
  │     • content-free audit
  ├─ Broker-owned CUA tool interface exposed to Pi (no driver path/pipe)
  └─ other non-CUA engines/tools (independent of the desktop lease)
        │
        ▼ private per-user ACL pipe (stays inside Rust host/controller)
  cua-driver.exe (bounded, one active runtime generation)
        │ Win32 / UIA / capture / overlay
  Windows desktop
```

- **Trusted side:** Rust host, controller, permission broker, Droid-owned per-run extension/broker tool shim, Droid-generated manifest/policy.
- **Untrusted side:** model output, tool arguments, screen content, Pi's writable/configurable surfaces, any agent-spawned process. The agent cannot reach the controller's driver pipe directly.
- **Single active runtime generation:** `cua-driver.exe serve --socket \\.\pipe\droid-cua-<generation>` runs in `bounded` mode with a Droid-generated v3 manifest and static policy. The controller verifies the recorded SHA-256/Authenticode of the driver binaries, the broker tool shim, and its generated manifest/policy before each generation starts; failure closes the generation and refuses CUA.
- **Foreground generation:** the default runtime policy is background/window-only. An approved foreground action uses a separate, single-use foreground execution generation (§5), not a per-call relaxation of a background-only daemon.
- **No OS service/privileged helper:** the controller and driver are standard-user child processes in the interactive user session (Session 1+; Session 0 refused), Medium integrity. UAC is never automated or bypassed.

## 3. Exclusive control lease

### 3.1 Lease shape

The controller maintains an in-memory `DesktopControlLease` record:

- `leaseId` — unique per grant.
- `owner` — `conversationId`, `runId`, and the broker tool-session id.
- `scope` — effective allowed apps and CUA capability ceiling for the owner.
- `state` — `IDLE | LEASED | FOREGROUND_APPROVED | FOREGROUND_ACTIVE | USER_IN_CONTROL | STOPPED`.
- `acquiredAt`, `lastActivityAt`, `expiresAt`.
- `queueDepth` — number of that owner's pending CUA requests.
- `runtimeGeneration` — driver daemon generation serving this lease.

Only one lease may be in `LEASED`/`FOREGROUND_*` state at a time. The lease is a coordination lock, not a permission grant: the permission broker still evaluates every action; foreground approval still applies in both modes.

### 3.2 Acquiring and queueing

- A conversation requests the lease when it has a CUA call that has passed the broker's scope check and is ready for dispatch. Acquiring a lease is automatic for an ordinary authorized background call; an explicit user foreground approval is still required for foreground-class calls.
- If the controller is idle, it grants the lease to the requesting run (subject to permission/approval) and starts/prepares the runtime generation if needed.
- If another run holds the lease, the request is placed in a per-run FIFO queue with a bounded depth and a caller-visible wait state (`WAITING_FOR_CONTROL`). The conversation remains able to do non-CUA work; only its CUA dispatch waits.
- Requests are dispatched one at a time. Native input is never admitted concurrently. A run cannot enqueue a second action that conflicts with a currently in-flight action; ordering is FIFO per run and fair across runs (a bounded queue prevents starvation; exact priority policy is a Phase 6 tuning decision).
- Queue entries carry the full request digest, approval grant (if any), and expiry. An entry whose grant expires or whose task ends is removed and never replayed.

### 3.3 Lease timeout and renewal

- The lease has a short TTL (a Phase 6 default in the 60–120 second range, configurable and still subject to verification). It is renewed **only** while the owning run has genuinely active or immediately queued desktop work.
- Agent "thinking", model streaming, or background non-CUA work must not keep the desktop lease alive indefinitely. If no desktop action has been dispatched within the idle window, the controller releases the lease and stops/rotates the runtime as needed.
- **Every in-flight desktop action has a mandatory per-action deadline** (configured per tool, with a bounded default; the exact Phase 6 values are subject to verification). When the deadline expires, the controller cancels the action, revokes/fences the runtime generation (the generation cannot accept further work), reports the outcome truthfully as possibly executed, releases the lease, and may start a fresh generation only before another owner dispatches.
- A waiting run's queued request has its own wait timeout; on expiry it receives a structured `desktop_control_timeout`/busy refusal and the agent is told to retry or ask the user.
- Heartbeats keep the lease alive only while the owner is **dispatching normally**, never to mask a hung action: a live owner with an expired action deadline is fenced and its lease released.

### 3.4 Ownership release

The lease is released when any of the following occurs:

- the owning run finishes or cancels its desktop work;
- the user enters Take Control or presses Stop;
- the run is stopped/deleted/completed, or its conversation is deleted;
- the lease expires or heartbeat is lost (see §4);
- the driver runtime crashes, fails integrity verification, or is revoked;
- the app is exiting.

Release clears the owner's pending queue for actions not already dispatched, marks the lease free, revokes/rotates the runtime when required, updates the UI/indicator, and audits the release reason. Cancelled/expired queued actions are not replayed automatically.

## 4. Crash recovery and abandoned owners

- **Run crash/stop:** the controller watches the owning run/task lifecycle through the Rust host and the Job Object that owns the run's processes. If the run or its adapter exits, the lease is treated as orphaned immediately: queued requests are dropped, the active action is cancelled, the runtime is revoked/rotated, and the lease is released.
- **Heartbeat loss:** the owning broker/tool session must send a lease heartbeat while it is actively dispatching or waiting with work. Missing heartbeats beyond the TTL cause the same orphan recovery. A dead conversation cannot retain the lease.
- **Controller/app crash:** the controller is in-process with the Rust host. If the app process dies, its Job Object kills its child `cua-driver` process; the driver is not a persistent service and never outlives the app as a controller-owned daemon. Lease state is in memory only and does not survive app restart. On next app start, the controller starts a clean runtime generation; no stale lease or daemon is adopted.
- **Driver crash/hang:** the controller marks the runtime generation dead, refuses further calls on it, terminates its process tree, and starts a fresh generation only when a new request is ready. It does not silently retry the last side-effecting action; the agent must re-observe and decide.
- **Stuck action:** every action has the mandatory deadline in §3.3; when it fires, the controller cancels the action, revokes/fences the runtime generation, releases the lease, and refuses to dispatch for another owner until a fresh generation is ready. Because the user's real keyboard/mouse are never blocked by Droid, the user also always retains physical control. The controller additionally supports Take Control/Stop (and an optional keyboard shortcut) to revoke the runtime and fence new calls. No abandoned agent or hung action can keep the desktop locked indefinitely.

## 5. Foreground execution and the driver policy

`cua-driver`'s static policy is a launch-time ceiling; changing it requires a daemon restart. To keep background-only as the default while still supporting an approved foreground action, the controller uses a **bounded foreground execution generation**:

1. A foreground-class call arrives from the broker with a valid single-use user approval grant bound to the exact tool/arguments/target/expiry.
2. The controller pauses the queue and quiesces the current background runtime: no other action is admitted; the background generation is revoked/stopped if necessary.
3. The controller starts a temporary foreground-capable `cua-driver` generation whose manifest/policy allows **only** the approved foreground tool/target/arguments for that one call, with a short TTL and one-shot grant. It never enables `unrestricted` mode or a general foreground ceiling. If the pinned driver requires same-session screenshot context for a window-relative coordinate action, the controller performs a fresh read-only observation of the exact approved target inside this generation before dispatch; it does not change the approved target/arguments, and any required argument change invalidates the grant and demands a new approval.
4. The approved action is dispatched once. On completion, timeout, denial, or error the controller revokes/stops the temporary generation and rotates back to the background-only runtime. The grant is consumed and not reusable.
5. The controller re-observes/verifies the result and reports `confirmed` only if verified; `foreground_unavailable` or a refusal sends no additional input.

The exact restart order, pipe cleanup, and whether the driver supports a lighter one-shot foreground route must be proven in the Phase 1 PoC. Until then this is a design contract: no unapproved foreground input may be enabled by the rotation, and a background-only policy is never silently widened.

## 6. Integration with the permission broker

- The controller never decides permissions itself. Before a request enters the queue or dispatches, the Rust permission broker evaluates the active mode (Full Access/Ask), authorized workspace folders, allowed applications, temporary task grants, the action class, foreground status, and expiry (`docs/architecture/permission_model.md`).
- Ordinary authorized background actions pass without per-action approval in both modes. Sensitive/destructive/external actions follow the broker's approval rules. Foreground-class actions always require explicit approval even in Full Access.
- The controller builds the driver manifest/policy from the **effective allowed-app and capability scope** returned by the broker; it never reads a policy file from an agent-writable path.
- Approval UI is rendered by Droid's Tauri UI from broker requests; Pi's extension/broker shim does not render its own approvals. Every approval is descriptive: action, target app/file/destination, reason, consequences/risks.
- If the broker denies, the request is never admitted to the queue and the driver is never called. Denials are audited and returned to Pi as a blocked tool result.

## 7. How Pi reaches CUA (broker-owned tool interface)

- Pi does **not** register `cua-driver.exe` or receive `cua-driver mcp --socket <pipe>`. The driver path and private pipe name remain inside the Rust controller.
- The Rust host exposes a broker-owned tool interface to Pi (a Droid-owned MCP server/stdio bridge or extension-provided tool surface; the exact Pi 1.10.0 mechanism is a Phase 1 PoC item). It exposes only individual, broker-allowed tool names and arguments; it does not expose the driver connection, manifest, policy, or pipe.
- Every call from Pi goes to the controller → broker → driver. The broker's response is `{block:true, reason}` for denials or the driver action result for allowed calls. The agent cannot open a second connection to the driver.
- The Droid-owned Pi extension/broker shim is verified by SHA-256 before Pi starts; project trust and user-level MCP/extension config stay disabled in the isolated `PI_CODING_AGENT_DIR`.
- A future alternative using the official `cua-driver` MCP protocol must still route through this broker-owned tool interface; raw driver access to the agent is not acceptable.

## 8. Take Control and Emergency Stop

Both are global controller operations affecting all conversations sharing the desktop.

**Entering Take Control / Emergency Stop (ordered, idempotent):**

1. Set controller state `TAKE_CONTROL` or `STOPPED`; mark the active lease `USER_IN_CONTROL`/`STOPPED` and reject every new CUA request and approval immediately.
2. Stop scheduling: cancel all queued CUA requests from every run; tell Pi to stop scheduling (`abort`, and for RPC `clear_queue` first) without blocking the controller.
3. Attempt cancellation of in-flight work where supported: send `abort`/`computer({"stop":true})` if applicable; revoke the driver runtime (`cua-driver revoke --all` on the private pipe) if the in-flight action cannot be fenced otherwise; then stop/end session and terminate the driver process tree as a last resort.
4. Release the exclusive lease safely; preserve the user's physical mouse and keyboard (Droid injects nothing and installs no blocking input hook).
5. Prevent silent resumption: the state stays until explicit user release and fresh observation; cancelled actions are never replayed; if the runtime was revoked, a new runtime generation is created on release and the agent is told the user controlled the desktop and state may have changed.
6. Report truthfully: already-executed Windows actions cannot necessarily be reversed; the controller logs/reports what was executed before the stop and never claims undo.

**Optional keyboard emergency shortcut:** Droid may register an optional, user-enableable, non-elevated global shortcut (candidate: a configurable combination not conflicting with Windows/accessibility shortcuts; final combination decided and tested in Phase 6). It must only request Stop/Take Control and must never suppress or hook the user's normal keyboard input. If registration fails, the UI/tray/window Stop buttons remain available. The user must never lose the ability to regain control because of a Droid failure.

## 9. Non-CUA task independence

- Conversations without CUA calls do not acquire the desktop lease and are not serialized against each other beyond the existing per-run process/storage rules.
- File edits in authorized workspace folders, normal PowerShell/project commands, provider/model calls, memory edits, and page/voice features that do not drive the shared desktop continue normally while another conversation holds the desktop lease.
- A native tool that can affect focus or launch a visible application (app launch, foreground-affecting command) must be routed through the controller/permission broker's foreground rules rather than being treated as an independent background operation.

## 10. Audit and observability

Content-free audit entries in `%LOCALAPPDATA%\Droid\audit\cua-audit.jsonl` record:

- controller startup/runtime generation start, integrity check result, rotation, stop;
- lease acquire, queue enqueue/dequeue/wait-timeout, renew, release, expire, orphan recovery;
- request decision (allowed/denied), mode/scope category, tool name, target identity, delivery mode, risk class, approval grant id/expiry, effect/refusal;
- foreground execution generation start/stop and result;
- Take Control/Stop entry/release, emergency shortcut use, and which actions had already executed.

Audit entries never include typed text, screenshots, page content, provider keys, or full environment blocks.

## 11. Acceptance criteria and Phase 1/6 tests

These are future acceptance criteria, not work completed in Phase 0:

1. Two conversations request CUA at once: only one lease owner dispatches; the other queues and receives a structured wait/result; no interleaved input, focus change, or real-cursor move occurs.
2. A run that disappears/crashes or stops sending heartbeats loses its lease within TTL; a hung action hits its mandatory per-action deadline, is cancelled, the runtime generation is revoked/fenced, and the lease is released before another owner dispatches; queued requests are not replayed; a fresh runtime generation is safe.
3. Four concurrent conversations where two do non-CUA work: the non-CUA work completes without waiting for the desktop lease.
4. A foreground call approved once runs in the dedicated foreground generation and cannot enable a second unapproved foreground action; after completion the background-only runtime is restored.
5. A background-only policy daemon rejects unapproved foreground attempts; the controller never widens policy without a fresh user approval.
6. Take Control/Emergency Stop stops scheduling, cancels queue, attempts in-flight cancellation, releases the lease, preserves physical input, prevents silent resumption, and truthfully reports already-executed actions.
7. A driver crash/restart leaves no orphan process; an app crash kills the driver via Job Object; no stale controller lease is adopted on restart.
8. The optional keyboard shortcut (if enabled) triggers Stop/Take Control without blocking normal keyboard use; failure to register leaves UI buttons usable.
9. Pi cannot reach the driver pipe or manifest directly; only broker-owned tools execute; the tool shim/driver integrity checks fail closed on tampering.
10. Audit entries are content-free and complete for lease/approval/stop/rotation events.
