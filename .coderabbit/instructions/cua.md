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

- **Background-first default:** every Windows input call must name an exact
  window target and default to `delivery_mode: "background"`. Background must
  never front, raise, restack the target, or move the real cursor. Structured
  refusals (`background_unavailable`, `background_occluded`,
  `background_uipi_blocked`) must not be automatically retried or escalated to
  foreground; the UI may offer a new explicit foreground approval. The legacy
  silent `auto` fallback must stay removed (`docs/audit/cua_integration.md:27,75-91`).
- **Foreground is an approval boundary:** calls with `delivery_mode:
  "foreground"`, desktop scope, `bring_to_front`, `launch_app`, `invoke_menu`,
  `set_window_frame`, `kill_app`, or shell-owned hotkeys always require explicit
  per-call user approval **even in Full Access**. Use a single-use grant bound to
  the exact tool, arguments, and target with a short TTL; denial, timeout, or
  close means deny; the UI must state that focus, the real cursor, or the
  keyboard may change briefly and that restoration is best effort. A
  `foreground_unavailable` result sends no input
  (`WINDOWS_ARCHITECTURE.md:406`; `docs/audit/cua_integration.md:86-91`).
- **Privilege and OS boundaries:** run the driver as a non-elevated child of the
  standard-user app in the interactive user session (Session 1+; Session 0 is
  refused), Medium integrity. Never elevate the driver, trigger UAC for CUA,
  automate or click the UAC secure desktop, or route around UIPI. Elevated
  targets refuse with `background_uipi_blocked`; the user acts outside Droid
  (`WINDOWS_ARCHITECTURE.md:379,541-542`; `docs/audit/cua_integration.md:29,124-131`).
- **Broker ownership:** start one daemon per active session on a private
  per-user ACL named pipe in `bounded` mode with a Droid-generated capability
  manifest and static policy; fail closed if policy/manifest is missing or
  invalid. Never use `unrestricted`/yolo mode, never treat `standard` mode as
  approval, and never advance the policy ceiling at runtime without a daemon
  restart (`WINDOWS_ARCHITECTURE.md:382-396`; `docs/audit/cua_integration.md:153-167`).
- **Agent isolation:** keep `cua-driver.exe` off `PATH` and outside the agent
  working directory; never pass pipe names, manifest/policy paths, approval
  variables, or driver paths to Pi/agent env. The Droid-owned Pi extension gates
  every `mcp__cua-driver__*` call through `tool_call`; deny with `{block:true}`.
  Gate or deny shell commands referencing the driver or pipe; prefer disabling
  or tightly restricting Pi's shell tool early. Never run `install.ps1`, bundle
  `cua-perception`, register a global/high-integrity autostart task, or enable
  driver telemetry/HTTP MCP (`WINDOWS_ARCHITECTURE.md:376-380,419-421`;
  `docs/audit/cua_integration.md:35,39-40,130,235,330`).
- **Stop and Take Control:** global emergency stop rejects new approvals/tool
  calls, clears Pi's queue and aborts current work, revokes all driver sessions
  (`cua-driver revoke --all`/stop) and tree-terminates as needed, preserves
  physical mouse/keyboard, does not move the real cursor, and leaves the run
  suspended until explicit resume with fresh observation. Take Control blocks
  new CUA calls, cancels queued/in-flight work, injects no input while the user
  drives, and releases only on explicit user action with fresh verification and
  no replay of cancelled actions. Report truthfully: stop and takeover do not
  undo already-executed actions (`WINDOWS_ARCHITECTURE.md:411-414`).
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
