---
id: tests-regressions
paths:
  - "**/*test*"
  - "**/*spec*"
  - "**/tests/**"
  - "**/*.jsonl"
  - ".github/workflows/**"
  - "scripts/**"
---

Review tests, fixtures, and CI changes against `WINDOWS_ARCHITECTURE.md`
sections 8.4 and 15 and `.github/workflows/ci.yml`.

- **CI contract:** keep every job on pinned `windows-2025` (never
  `windows-latest`), actions pinned to full commit SHAs, top-level
  `permissions: contents: read`, `persist-credentials: false`, no
  `pull_request_target`, no secrets in PR jobs, and app jobs gated behind
  `detect_app.outputs.app == 'true'` until app sources exist. Do not remove the
  Phase 0 gating to make checks appear green or claim an app build/test ran when
  the job was skipped (`ci.yml:2-16,30-36,54-146`; `WINDOWS_ARCHITECTURE.md:560-583`).
- **Locked installs and gates:** the app contract requires committed
  `package-lock.json`, `src-tauri/Cargo.lock`, `src-tauri/deny.toml`, and
  `pi-runtime/package-lock.json` when the Pi runtime lands; installs use
  `npm ci` and `cargo --locked`. Preserve frontend lint/typecheck/Vitest
  single-run/build, Rust `cargo fmt --check`, Clippy with `-D warnings`, and
  `cargo test --workspace --locked`; security jobs keep `npm audit
  --audit-level=high`, optional locked Pi-runtime audit, `cargo audit`,
  `cargo deny check`, and PR dependency review at `fail-on-severity: high`
  (`ci.yml:148-367`; `WINDOWS_ARCHITECTURE.md:573-587`). Flag weakening lockfile,
  audit, or dependency-review thresholds without justification.
- **Regression fixtures:** port Android's recorded Pi streams
  (`app/src/test/resources/engines/pi-new.jsonl`, `pi-error.jsonl`) and adapter
  expectations for event translation, deduplication, tool-name mapping
  (including `powershell`), model config, session-id validation, LF-only JSONL
  parsing, stall watchdog, stdin close, and cleanup. Keep the fixture files
  deterministic and synthetic; do not delete or weaken them
  (`WINDOWS_ARCHITECTURE.md:355-359`; `docs/audit/windows_platform_ci.md:64,143`).
- **Required coverage:** changes to security/permission boundaries need tests
  for ordinary authorized actions not prompting in both modes, Ask high-impact
  prompts/denials, Full Access not escalating or bypassing UAC/foreground,
  foreground approval/audible notification/descriptive dialog, Add Workspace
  Folder/Allowed Applications scopes and temporary-grant expiry, credential
  redaction, and agent shell-bypass denial; process changes need Job Object
  tree-kill/orphan/pipe/stall/lease tests; CUA changes need single global
  Desktop Controller lease/queue/timeout/crash recovery, background-first,
  refusal-without-auto-escalation, WPF focus exception, foreground generation,
  stop/revoke, and Take Control tests; memory changes need single-store/Pi
  compatibility round-trip tests; persistence changes need atomic writes, `.bad`
  recovery, interrupted chats, migration, caps, and cleanup tests; UI changes
  need keyboard/focus/ARIA/reduced-motion tests where practical, and bug fixes
  add a regression test (`docs/architecture/permission_model.md` §8;
  `docs/architecture/desktop_control_manager.md` §11;
  `docs/architecture/memory_compatibility.md` §7).
- **Determinism and isolation:** use synthetic examples and mocked providers or
  IPC; never real API keys, network services, or user data in tests. Use fake
  timers for watchdog/lease/debounce behavior and Windows path fixtures. Avoid
  flaky timing/order assumptions.
- **Honest verification:** current Phase 0 CI has no GUI job; an unpreflighted
  hosted run cannot prove real CUA GUI foreground/background control. A future
  hosted GUI job on `windows-2025` may run those tests only after verifying
  Session 1+, `WinSta0`, and the active input desktop per run, and must fail—not
  silently skip—when unavailable; hosted CI still cannot prove UAC/secure
  desktop, standard-user token boundaries, or Windows 11 desktop/hardware
  behavior (mark those manual/cloud-VM, never passed from hosted CI). Report
  exact commands actually run, not plausible results
  (`WINDOWS_ARCHITECTURE.md:589-593`; `CUA_INTEGRATION_ASSESSMENT.md:42-44,589`).
