---
id: security-permissions
paths:
  - "**/*"
---

Review every change against the Droid security and permission boundaries
(`WINDOWS_ARCHITECTURE.md` sections 7, 9, 14; `docs/audit/permissions_settings.md`;
`docs/audit/cua_integration.md`). Flag any violation as high severity.

- **Public repository:** `deutche042-ctrl/droid-windows` is public with secret
  scanning push protection enabled (`docs/audit/starting_state.md:281,297`).
  Block any diff that adds API keys, tokens, credentials, real provider keys,
  personal data, conversation data, private screenshots, or local configuration.
  Examples and tests must use synthetic values only.
- **Credential boundary:** provider keys belong in Windows Credential Manager or
  DPAPI-protected files (`%LOCALAPPDATA%\Droid\secrets\`). The key may be handed
  only to the adapter/Pi child process through its environment
  (`DROID_PROVIDER_API_KEY`); it must be stripped from every tool subprocess
  (PowerShell, broker shim, `droid` helper) or the shell stays disabled. Never
  in `settings.json`, conversations, `later.json`, `provider.json`, per-run
  `models.json`, argv, logs, audit logs, crash dumps, UI persistence, or error
  text. `provider.json` holds a key reference or has-key flag, never the key.
  Removing a provider or app data deletes the credential entries; deleting a
  chat does not (`WINDOWS_ARCHITECTURE.md` §7; `docs/architecture/permission_model.md` §5).
- **Permission model:** `docs/architecture/permission_model.md` is the source of truth.
  Both Full Access and Ask allow ordinary authorized work autonomously
  (`Add Workspace Folder`, `Allowed Applications`, normal commands, permitted
  observation/screenshots, memory). Ask additionally requires approval before
  important/sensitive/destructive/externally consequential actions. Full Access
  is not unlimited silent access: it must not widen scopes/manifest/policy,
  enable `unrestricted` mode, bypass UAC, or skip foreground approval.
  Foreground takeover always requires explicit approval, audible notification, and a
  descriptive dialog (action, target app/file/destination, reason, consequences/risks).
  Emitting a fake UAC dialog or attempting to automate the secure desktop is a
  blocker (`WINDOWS_ARCHITECTURE.md` §9; `docs/architecture/permission_model.md`).
- **UAC and privilege:** one standard-user process tree. No admin manifest,
  Windows service, privileged helper, stored admin token, `runas` reuse,
  Highest-level scheduled task, or Android self-grant ported as silent
  elevation. A genuinely administrative operation is an explicit user action
  through the standard Windows UAC prompt; cancellation is reported as failure
  and never retried through another channel (`WINDOWS_ARCHITECTURE.md:540-542`;
  `docs/audit/permissions_settings.md:14-21,383-397`).
- **Droid Desktop Controller:** one authoritative controller owns the shared
  desktop, one active bounded `cua-driver` runtime generation, and an exclusive
  desktop-control lease/queue. Flag any per-conversation independent CUA
  controller/daemon, missing lease timeout/crash recovery, abandoned-owner lock,
  or blocking of non-CUA work behind the desktop lease
  (`docs/architecture/desktop_control_manager.md`).
- **CUA broker ownership:** the Rust controller/broker is the only owner of the
  `cua-driver` daemon, manifest, policy, pipe, approvals, and stop/Take Control.
  Pi receives only broker-owned CUA tools, never the driver path or private pipe
  name. Keep the driver off `PATH` and outside the agent workspace; never expose
  the pipe name, manifest/policy paths, or broker environment to Pi or the agent.
  Gate or deny agent shell commands that reference the driver or pipe. Never
  bundle `cua-perception` (unconditional exclusion) or run the upstream
  `install.ps1` (`WINDOWS_ARCHITECTURE.md` §9; `docs/audit/cua_integration.md:39-40`).
- **Memory boundary:** preserve the single canonical memory store and the
  Pi-compatible broker memory adapter; flag any duplicate memory store, silent
  empty learned section caused by engine mismatch, or parity claim without
  Phase 4/7 tests (`docs/architecture/memory_compatibility.md`).
- **Webview/IPC boundaries:** the frontend talks to Rust only through typed,
  validated commands/events. Do not expose shell, filesystem, credentials, raw
  process control, or the CUA pipe to the UI webview, and do not register
  generic shell/fs Tauri plugins. Agent pages must be isolated from the UI
  profile with their own WebView2 environment, synthetic origin, CSP, exact
  origin/tap-grace checks, and path-traversal protection
  (`WINDOWS_ARCHITECTURE.md:194-195,212,535-555`;
  `docs/audit/permissions_settings.md:113,288-292`).
- **Network:** HTTPS by default; plain HTTP only for credential-free requests to
  localhost/private LAN, and HTTPS whenever a provider key would be attached
  (including the initial model-list request); URL validation, manual redirect
  allowlist, response caps, same-origin Authorization drop per hop, key
  redaction, and SHA-256 verification for downloads. CUA telemetry is disabled
  and the CUA HTTP listener stays off (`WINDOWS_ARCHITECTURE.md` §5.3, §14.1;
  `WINDOWS_FEATURE_PARITY.md` PROV-04/PROV-06, WIN-10).
- **Licensing boundary:** keep the project GPL-3.0 and preserve GPL notices,
  fork attribution, and third-party notices. Do not bundle `cua-perception`
  (AGPL-3.0-only), Pocket TTS (non-commercial), Claude Code (proprietary), the
  device-specific Google Sans Flex font, or Android `proot`/`talloc`
  (`WINDOWS_ARCHITECTURE.md:521,548`; `docs/audit/licensing.md:249-270`;
  `LICENSING_REPORT.md`). Flag license or bundled-component changes.
- Treat model output, tool arguments, screen content, and agent-written code as
  untrusted; assume prompt injection is possible (`WINDOWS_ARCHITECTURE.md:539`).
