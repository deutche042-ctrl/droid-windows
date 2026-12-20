---
id: cua
paths:
  - "**/*cua*"
  - "src/**"
  - "src-tauri/**"
---

Review CUA and broker changes against `WINDOWS_ARCHITECTURE.md` section 9,
`CUA_INTEGRATION_ASSESSMENT.md`, and `docs/audit/cua_integration.md:25-40,58-105`.
The upstream `cua-driver` is a bounded tool behind Droid's own broker; upstream
authorization is a launch-time ceiling, not Droid's approval UI.

- **Background-first default:** every Windows background input call must name an
  exact window target and `delivery_mode: "background"`; observation/session/
  maintenance calls and `move_cursor` are excluded (move_cursor only
  `scope:"window"`, no target, never the real pointer). Background must never
  front, raise, restack the target, or move the real cursor. Structured refusals
  (`background_unavailable`, `background_occluded`, `background_uipi_blocked`)
  must not be automatically retried or escalated to foreground; the UI may offer
  a new explicit foreground approval. Not every Windows app supports background
  interaction. WPF UIA `Invoke`/`SetValue` can change foreground via
  `SetForegroundWindow`; the broker must refuse it before dispatch unless
  foreground approval is obtained; the UIAccess worker stays driver-internal.
  The legacy silent `auto` fallback must stay removed
  (`docs/audit/cua_integration.md:27,75-91`; `docs/architecture/desktop_control_manager.md` §5).
- **Foreground is an approval boundary:** calls with `delivery_mode:
  "foreground"`, desktop scope, `bring_to_front`, `launch_app`, `invoke_menu`,
  `set_window_frame`, `kill_app`, or shell-owned hotkeys always stop before
  focus change, play an audible notification, show a descriptive approval dialog
  (action, target application, reason, expected consequences/risks), and require
  explicit per-call user approval **even in Full Access**. Use a single-use
  grant bound to the exact tool, arguments, and target with a short TTL; denial,
  timeout, or close means deny; the UI must state that focus, the real cursor,
  or the keyboard may change briefly and restoration is best effort. Execute
  via the temporary single-use foreground generation, then restore the
  background-only runtime. A `foreground_unavailable` result sends no input
  (`WINDOWS_ARCHITECTURE.md` §9.2–§9.3; `docs/architecture/permission_model.md` §1.3, §4).
- **Privilege and OS boundaries:** run the driver as a non-elevated child of the
  standard-user app in the interactive user session (Session 1+; Session 0 is
  refused), Medium integrity. Never elevate the driver, trigger UAC for CUA,
  automate or click the UAC secure desktop, or route around UIPI. Elevated
  targets refuse with `background_uipi_blocked`; the user acts outside Droid
  (`WINDOWS_ARCHITECTURE.md:379,541-542`; `docs/audit/cua_integration.md:29,124-131`).
- **Broker/controller ownership:** one authoritative global `Droid Desktop
  Controller` owns the shared desktop, an exclusive desktop-control lease/queue
  and one active bounded runtime generation on a private per-user ACL named
  pipe (Droid-generated capability manifest and static policy); fail closed if
  policy/manifest is missing or invalid. No independent CUA controller/daemon per
  conversation; non-CUA work stays independent. Changing manifest/policy requires
  a runtime generation rotation, never in-place widening. Never use
  `unrestricted`/yolo mode, never treat `standard` mode as approval
  (`docs/architecture/desktop_control_manager.md`; `WINDOWS_ARCHITECTURE.md:382-396`;
  `docs/audit/cua_integration.md:153-167`).
- **Agent isolation:** keep `cua-driver.exe` off `PATH` and outside the agent
  working directory; never pass pipe names, manifest/policy paths, approval
  variables, or driver paths to Pi/agent env. The Rust broker exposes only
  broker-owned CUA tools; Pi never registers `cua-driver mcp --socket` or sees
  the driver path/pipe. Deny with `{block:true}`. Gate or deny shell commands
  referencing the driver or pipe; prefer disabling or tightly restricting Pi's
  shell tool early. Never run `install.ps1`, bundle `cua-perception`
  (unconditional exclusion), register a global/high-integrity autostart task,
  or enable driver telemetry/HTTP MCP (`WINDOWS_ARCHITECTURE.md:376-380,419-421`;
  `docs/audit/cua_integration.md:35,39-40,130,235,330`).
- **Stop and Take Control:** global emergency stop (centralized in the Desktop
  Controller; window/tray plus optional user-enabled non-elevated keyboard
  shortcut that never blocks normal input) marks controller/lease `STOPPED`,
  rejects new approvals/tool calls, cancels queued actions, clears Pi's queue and
  aborts current work, revokes the driver generation (`cua-driver revoke --all`/
  stop) and tree-terminates as needed, releases the lease safely, preserves
  physical mouse/keyboard, does not move the real cursor, and leaves the run
  suspended until explicit resume with fresh observation. Take Control globally
  sets `USER_IN_CONTROL`, blocks new CUA calls, cancels queued/in-flight work,
  releases the lease, injects no input while the user drives, and releases only
  on explicit user action with fresh verification and no replay of cancelled
  actions. The user must always be able to regain control because Droid never
  hooks/blocks physical input. Report truthfully: stop and takeover do not undo
  already-executed actions (`docs/architecture/desktop_control_manager.md` §8;
  `WINDOWS_ARCHITECTURE.md:411-414`).
- **Truthful indicators and audit:** actions whose `effect` is not `confirmed`
  are shown as unverified, never as success. The agent cursor is a visual aid,
  not an authorization or status indicator; Droid owns the edge activity
  indicator, Live Workspace (read-only, throttled, no upload/telemetry), and
  content-free audit entries. Audit entries record tool, target, delivery mode,
  risk class, decision, and effect/refusal only
  (`WINDOWS_ARCHITECTURE.md:409,415`; `docs/audit/cua_integration.md:388-437`).
- Flag missing tests for deny-by-default, no auto foreground escalation,
  approval binding/TTL, stop/revoke, Session 0 refusal, and Take Control. Do not
  claim hosted CI proves real foreground without a passed per-run preflight, or
  UAC/standard-user behavior (`WINDOWS_ARCHITECTURE.md:589-593`;
  `CUA_INTEGRATION_ASSESSMENT.md:42-44,589`).
