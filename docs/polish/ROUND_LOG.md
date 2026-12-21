# Droid for Windows — Polish Round Log

Workspace: `C:\Users\Mahmoud\Desktop\droid-windows`
Baseline: `product-recovery/stage-2-3-runtime-tools` @ `c3efa2bfefe080c2e1d6f40b0bafcd64af019d5c`
Polish branch: `product-polish/stage-4-polish` (stacked; `main` and PR #4 untouched)
Validation: GitHub-hosted `windows-2025` CI only. No local builds/tests/toolchains.
Android reference: read-only clone at `%TEMP%\droid-android11-ref` @ `345d42c`.

## Round 0 — Baseline audit (documentation)

- Inspected Android `Store.kt`, `Home.kt`, `Dash.kt`, drawable XMLs and key Windows sources
  (`App.tsx`, `Sidebar.tsx`, `ChatView.tsx`, `Composer.tsx`, `MessageItem.tsx`, `useChatController.ts`,
  `hostService.ts`, `ipc.ts`, `types.ts`, `format.ts`, `store.rs`, `chat_ipc.rs`, `broker.rs`, `cua.rs`,
  `pi_runtime.rs`, `Dash.tsx`, `DashMark.tsx`, `rig.ts`, `global.css`, brand script/config).
- Created `docs/polish/IMPROVEMENT_LEDGER.md`, `docs/polish/ANDROID_PARITY_MATRIX.md`,
  `docs/polish/ROUND_LOG.md`.
- Confirmed source strings are clean UTF-8 (earlier mojibake was PowerShell console output only).
- No source changes in this round (audit only; does not count toward the 20 implementation rounds).

## Planned implementation rounds

| Round | Theme | Ledger IDs |
|---|---|---|
| 1 | Session model/store/IPC: rename, pin, archive, delete, session cleanup, manual rename flag | S-01, S-02, S-05, S-09 |
| 2 | Sidebar: row menu (right-click, hover/focus three-dot), inline rename, archived section, confirmation, keyboard, title sync, search | S-03, S-04, S-06, S-07, S-08, S-10, A-01, A-02 |
| 3 | Session regression coverage: Rust store tests, frontend hostService/controller/Sidebar tests, hosted CI | S-01..S-09 |
| 4 | Chat scroll/layout audit and fix: eliminate first-assistant-message upward jump while keeping animation | C-01 |
| 5 | Composer per-conversation drafts, stale-closure attachment fix, stable textarea sizing, responsive | C-02, C-03, C-04 |
| 6 | Message hierarchy: streaming/stopped/error/copy/retry/attachments polish + tests | C-05, C-06, C-07 |
| 7 | (renumbered) Chat polish validation and fixes from CI | C-01..C-06 |
| 8 | Dash: Android-informed visuals + full state mapping (idle/thinking/reading/working/typing/waiting/needs you/error/takeover/completed) | D-01, D-02, D-03 |
| 9 | Brand: XML-driven icon pipeline (literal Android vectors), icon outputs/config verification | B-01, B-02 |
| 10 | CUA persistent MCP session runtime + owned process tree + session recovery | U-01, U-07 |
| 11 | CUA exclusive task lease + whole-task control-state/edge glow + frontend runId/stale event filtering | U-02, U-03, U-04 |
| 12 | Take Control: cancel active run, revoke lease, deny approvals, block queue, visible state; no silent resume | U-05 |
| 13 | CUA timeouts, instrumentation, structured errors, cleanup/crash recovery tests | U-06, U-08, U-09 |
| 14 | Frontend accessibility/responsive pass (keyboard, focus, ARIA, compact widths, reduced motion) | A-01, A-02, A-03 |
| 15 | Regression consolidation: add missing unit/integration tests across sessions/chat/dash/CUA/glow | all |
| 16 | Error copy/UX consistency and edge-case hardening (offline, missing driver, read-only store) | A-03, U-08 |
| 17 | Hosted CI stabilization: fix failures, inspect artifacts, update evidence | P-01 |
| 18 | Installer/branding artifact verification (NSIS icon/shortcuts/version) and SHA-256 capture | B-02, P-01 |
| 19 | Documentation reconciliation: parity matrix + ledger status, remaining defects/manual acceptance | all |
| 20 | Final audit/report, CodeRabbit triage, clear Beta-ready verdict | all |

---

## Execution entries

(Each completed round is appended with changed files, commit SHA, hosted CI run/job results, and unverified claims.)
