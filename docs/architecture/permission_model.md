# Droid for Windows — Permission Model

Status: Phase 0 architecture baseline (design only; nothing in this document is implemented or tested).

This document is the source of truth for Droid's Windows permission and approval behavior. It refines `PORTING_DECISIONS.md` ADR-006 and is enforced by the `Droid Desktop Controller` and the Rust permission broker described in `docs/architecture/desktop_control_manager.md` and `WINDOWS_ARCHITECTURE.md` §9.

## 1. Core behavior

Droid has two permission modes. Both allow the agent to perform ordinary authorized work autonomously. They differ only in whether sensitive, destructive, or externally consequential actions need explicit approval first.

### 1.1 Full Access

- The agent can autonomously perform ordinary authorized tasks without asking for confirmation at every step: working inside authorized workspace folders, reading and editing project files, running normal project commands, using PowerShell and other native tools within the authorized task, launching and interacting with authorized applications in the background, observing/screenshotting permitted windows, reading/writing the single memory store, and using configured providers/models.
- Full Access is **not** unlimited silent access to every file, application, or system capability. It does not grant access to unrelated personal folders or unauthorized applications, does not widen the CUA capability manifest/policy, does not enable `unrestricted` driver mode, does not bypass UAC or OS privacy/security controls, and does not suppress the foreground takeover approval requirement.
- Sensitive, destructive, or externally consequential actions still follow the approval rules in §3 and §4. Full Access may suppress routine prompts for low-risk operations inside an already authorized workspace/application; it does not suppress high-impact approvals.

### 1.2 Ask

- The agent can also autonomously perform ordinary authorized tasks without asking for confirmation for every click, keystroke, read of a permitted window, screenshot, file edit, or normal project command.
- Ask requires explicit approval before important, sensitive, destructive, or externally consequential actions, including:
  - deleting important files or folders, or overwriting data outside normal task scope;
  - sending sensitive information externally (messages, email, uploads, external posts, or transfers to a destination outside the authorized task);
  - making payments or purchases;
  - changing important system settings, registry, services, drivers, firewall, startup, or machine-wide policy;
  - performing administrative operations that require elevation;
  - accessing credentials, tokens, secrets, password fields, or secret stores (except the provider key handoff performed by Droid itself for a configured provider);
  - running commands or installing software that affects the system outside the authorized workspace/app scope;
  - any other high-impact action identified by the broker classifier or the user's temporary task restrictions.
- Ask mode does not require repeated approval for ordinary actions inside an already authorized task or workspace.

### 1.3 Rules shared by both modes

- **Foreground takeover always requires explicit approval.** Any foreground input injection, window focus/raise/restack, real-cursor move, launch that changes focus, or foreground-class CUA operation must stop, notify the user audibly, show a clear approval dialog naming the target application and requested action, and continue only after explicit approval. This applies in Full Access too.
- **UAC and OS security are never bypassed.** Droid runs as a standard user in one non-elevated process tree. A genuinely administrative operation requires a separate user-initiated Windows UAC flow; cancellation is reported as failure and never retried through another channel or automated through CUA.
- **Approvals must be descriptive.** Every approval request must identify:
  1. what action will happen (plain-language summary and exact tool/command);
  2. which application, file, folder, or destination is involved;
  3. why the agent needs to do it;
  4. expected consequences and relevant risks (including focus/cursor/keyboard changes, irreversibility, external transmission, or UAC).
- **Scopes:** Droid supports a global default mode, a per-conversation override, and a temporary per-task override. Temporary permissions expire when their intended task ends. An override can narrow or explicitly widen the applicable scope, but engine launch flags never widen permissions, and no mode can weaken foreground approval or OS boundaries.
- **Effective state must be visible.** The active mode, effective permission ceiling, authorized workspace/application scope, and any active temporary grant are shown in the UI.
- **No silent resumption.** After a Stop, Take Control, denial, timeout, or crash recovery, no queued or cancelled action is replayed automatically.

## 2. Authorization scopes: folders, applications, and tasks

Permissions are evaluated as the intersection of the applicable mode, authorized resources, and task scope. A mode is not a substitute for resource authorization.

### 2.1 Add Workspace Folder

- The user can select a project folder or another folder with the native Windows folder picker and authorize the agent to work inside it (`Add Workspace Folder`).
- Inside an authorized workspace folder, ordinary file operations, searches, edits, builds, test runs, and normal project commands require no repeated confirmation (subject to Ask high-impact rules in §3). The folder grant records the canonical path, whether read-only or read/write, and the scope (global, conversation, or temporary task).
- The broker resolves paths canonically and rejects traversal, device paths, and symlink/junction/reparse-point escapes outside the authorized root. Other personal folders are not accessible unless separately authorized; the user's home directory or whole drive is never implicitly authorized.
- Droid's own internal data/agent/memory paths are a separate system scope, not a substitute for user workspace grants. Removing a grant revokes future access; a running task must stop using it.
- Deleting important folders, destructively overwriting data, or operating outside the authorized root remains a high-impact action requiring approval under Ask (and following the high-impact rules in Full Access).

### 2.2 Allowed Applications

- The user can authorize applications the agent may launch and interact with (`Allowed Applications`). An entry records the application identity (executable path and, where available, signer/package identity and window/process identity), allowed actions (observe, interact, launch, terminate), and scope.
- There is **no hardcoded tiny fixed application allowlist** as the final product design. The user can add applications through a picker, an installed-app chooser, or a running window. The effective allowed-app list is configurable globally, per conversation, or temporarily per task.
- The CUA capability manifest/policy is generated from the effective allowed-app list for the active desktop-control lease. Changes take effect for new leases/runtime generations; cached manifests are never trusted after an authorization change.
- Authorization to interact with an application is not permission to perform sensitive actions inside it (sending a message, purchasing, deleting data, entering credentials, changing account settings). Those follow §3 and §4.
- Applications not in the effective list are denied by the broker before the driver executes anything. The agent cannot add applications to its own list.

### 2.3 Task permissions

- A temporary per-task override or additional workspace/application grant can be created by the user for a bounded task. It carries an explicit expiry or is bound to the task lifecycle and is removed automatically when the task ends, is cancelled, or fails.
- Temporary grants are shown in the UI with the task they belong to. Expired grants are rejected by the broker and audited.
- No agent request can create or extend its own grant.

### 2.4 How the scopes interact

| Scope | Grants | Does not grant |
|---|---|---|
| Permission mode (Full Access / Ask) | Whether an action needs approval | Resource access, elevation, foreground takeover, UAC bypass |
| Workspace folder | Read/write access to files inside that folder | UI control, unrelated folders, credentials, system settings |
| Allowed applications | Observation/background interaction and (if enabled) launch of that application | Sensitive actions inside the app, foreground takeover, admin rights |
| Task permission | Temporary narrowing/widening for one task | Persistence after the task, bypass of UAC or foreground approval |

The broker evaluates the narrowest applicable rule, then the active mode. A resource outside the authorized workspace/application list is denied regardless of mode. Foreground approval and UAC boundaries are evaluated last and cannot be suppressed by any scope.

## 3. Action classes

| Class | Examples | Full Access | Ask |
|---|---|---|---|
| **Ordinary authorized action** | Read/edit files inside authorized workspace; run normal project commands there; background click/type/observe/screenshot of an allowed app in the authorized task; read/write the single memory store; use permitted PowerShell/file/process tools inside scope | Allowed without per-action prompt (audited) | Allowed without per-action prompt (audited) |
| **Sensitive / destructive / externally consequential** | Delete important files/folders; overwrite data outside task scope; send sensitive external messages/uploads; payments/purchases; change important system settings; admin operations; credential/secret access; install or system-wide changes; destructive or irreversible commands | Ordinary actions in the row above are autonomous. The explicit safety-boundary subset (all examples in this row) requires explicit user confirmation through the same descriptive approval dialog; never silently executed. Other non-destructive sensitive actions inside the authorized scope do not need a per-action prompt unless Ask mode is active. | All actions in this class require explicit approval |
| **Foreground-class CUA / focus-changing** | Foreground input injection, desktop target, `move_cursor` desktop scope, `bring_to_front`, focus-changing launch/menu/frame, shell-owned hotkeys | Always requires explicit per-call approval, audible notification, and target/action dialog | Always requires explicit per-call approval, audible notification, and target/action dialog |
| **Out of scope** | Unauthorized folder/app, Droid internal/control/secret files, driver/pipe paths, UAC/secure desktop automation | Denied before execution | Denied before execution |

**Low-risk / ordinary authorized actions** are the actions in the first row: reversible or bounded operations inside an authorized workspace folder or allowed application/task scope, with no sensitive external transmission, no credential/secret access, no system/admin change, and no foreground focus change. Reads and screenshots of an application the user authorized and that are part of the authorized task are ordinary actions, not automatic approval prompts in either mode. If the user has not authorized the application/window, the action is out of scope and denied; any action outside the definition is eligible for Ask approval, and the safety-boundary subset above is confirmed in both modes.

## 4. Approval flow

1. The agent calls a tool (Pi built-in, broker-owned MCP/tool interface, PowerShell, file API, process launch, or CUA through the desktop controller).
2. The action enters one policy path: the Rust permission broker. There is no parallel unbrokered route for CUA or native tools.
3. The broker resolves the active mode and scopes, canonicalizes all paths/targets, classifies the action, and checks for a valid task grant.
4. Out-of-scope or unauthorized actions are denied with a structured reason; nothing executes.
5. Foreground-class actions always pause for explicit approval and audible notification. Sensitive/high-impact actions pause in Ask (and are never silently executed in Full Access). Ordinary authorized actions are allowed and audited.
6. Approval requests show the four descriptive elements in §1.3 and use **Allow once / Deny / Cancel task**. A grant is bound to the exact request digest (tool, arguments, target, scope, expiry). Timeout or closing the dialog denies. Sensitive grants are single-use unless the user explicitly creates a scoped rule for other eligible non-foreground actions. **Foreground-class calls can never be pre-approved by a scoped rule**: they always require a fresh single-use approval bound to the exact request and target.
7. After execution, Droid observes/verifies the result. Effects other than confirmed are shown as unverified, never as success. Denials are returned to the agent with a reason; Droid never silently retries.

## 5. One policy for PowerShell, files, processes, and CUA

All of the following use the same permission broker and report the same audit fields:

- **PowerShell / native shell:** every command is classified with its working directory and authorized workspace context. Normal project commands inside an authorized folder are ordinary in both modes; sensitive/destructive/system commands follow §3 and §4. Shell subprocess environments must not inherit `DROID_PROVIDER_API_KEY` or broker/driver variables; the shell stays disabled until that stripping is verified.
- **Files and folders:** operations are checked against authorized workspace roots with canonical path resolution and read/write modes. Droid internal control/resource/secret files are denied. Destructive operations outside task scope require approval.
- **Process management and app launching:** process listing/cleanup inside the authorized task is ordinary; killing unrelated processes, changing system services, or launching an unauthorized application is denied or requires approval. Launch/interaction is also checked against `Allowed Applications` and the desktop controller's lease.
- **CUA computer use:** all actions go through the Droid Desktop Controller (one global controller, one exclusive control lease, one broker-owned tool interface). The agent never receives the driver executable path or private pipe name. Background is the default; foreground always requires approval; structured refusals never auto-escalate.
- **Extensions/MCP:** Droid-owned broker tools only; project/user config cannot add unapproved servers or extensions. Future user-installed extensions/skills must be integrated into this same permission model before being offered.

## 6. Storage and effective-scope changes

- Global default mode, workspace grants, and allowed-app entries are stored in non-secret settings/metadata (`%APPDATA%\Droid\settings.json` or documented app data records, not in credentials).
- Per-conversation overrides live with conversation metadata. Per-task overrides live with the run and carry an expiry.
- Changing the effective scope recomputes the CUA manifest/policy and the desktop controller's runtime generation, cancels incompatible queued work, and is audited.
- Secrets remain in Windows Credential Manager/DPAPI. The permission model never stores a provider key in settings, logs, or manifests.

## 7. Security and failure behavior

- This is a policy layer, not an OS sandbox. Same-user code with shell access can still read files the user can read; Droid must not claim sandboxing.
- No Windows service, privileged helper, admin manifest, stored admin token, elevated scheduled task, or `runas` reuse.
- The broker fails closed: unknown tool/classification, missing/invalid policy, corrupted manifest, unauthorized target, or stale approval digest means deny.
- Emergency Stop and Take Control are global controller actions; they block new approvals/tool calls, cancel queued work, attempt cancellation of in-flight work, revoke the CUA runtime, and preserve physical input. They never claim executed actions were reversed.
- An optional, user-configurable keyboard emergency shortcut may be registered by Droid (non-elevated) as an additional safety mechanism; it must not interfere with the user's input or require an elevated hook.

## 8. Verification requirements (future phases)

These are acceptance criteria, not claims of work already done:

1. Full Access: an authorized workspace edit, normal PowerShell command, background allowed-app click, permitted window observation/screenshot, and memory read execute without per-action prompts.
2. Ask: the same ordinary actions execute without per-action prompts; deleting important data, external sends, payments, system-setting changes, admin attempts, and credential reads require approval; denial/timeout leaves no side effect.
3. Foreground approval is required in both modes, with audible notification and a dialog naming target, action, reason, and consequences.
4. `Add Workspace Folder` grants access only to the selected root; escapes to unrelated folders are denied; removing the grant revokes access.
5. `Allowed Applications` can be configured from a picker/running window, is not a fixed small hardcoded list, and unauthorized apps are denied.
6. Temporary grants expire at task end; no agent action can create or extend a grant.
7. UAC is never bypassed or simulated; cancellation is reported as failure.
8. No agent tool or extension can reach the CUA driver or native tools outside the broker; the driver path/pipe stays in the broker.

## 9. Known limitations and open items

- The exact high-impact classifier taxonomy and UI copy are implementation work for Phases 2, 5, and 6; the categories in §3 are the required behavior.
- Whether a specific Windows application supports background interaction is determined by `cua-driver`/Windows behavior; Droid must report structured refusals and never claim universal background support.
- Real UAC, standard-user vs elevated targets, human approval, and foreground behavior require manual/cloud-VM acceptance; hosted CI cannot prove them without an interactive session.
- No implementation or runtime test exists in Phase 0.
