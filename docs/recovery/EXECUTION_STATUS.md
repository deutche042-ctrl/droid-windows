# Droid for Windows Product Recovery — Execution Status

Last updated: 2026-12-21

## Guardrails being followed

- One primary agent; no subagents and no delegated Pi coding worker.
- All edits are local only. No builds, tests, installers, compilers or dev
  toolchains are run on the owner's PC. Validation happens on GitHub-hosted
  `windows-2025` runners through GitHub Actions.
- `main` is never pushed to; no PR is merged; PR #4 is not modified.
- Existing modified tracked files and untracked recovery work are preserved.
- Provider, storage and permission architecture stays Tauri 2 + Rust +
  React/TypeScript with bundled portable Node 26.15.1 + Pi 1.10.0, DPAPI
  origin-bound credentials, atomic storage and Job Object ownership.

## Stage status

| Stage | Scope | Status |
|---|---|---|
| Stage 1 | Architecture and gap analysis | Complete — `docs/recovery/stage-1-architecture-gap-analysis.md` |
| Stage 2 | Visual experience (Dash, chat empty/activity states, composer, attachments, settings, approval dialog, responsive CSS, brand icons) | Implemented; awaiting hosted CI verification |
| Stage 3 | Real agent tools, CUA broker, attachments/model capabilities, settings persistence | Implemented; awaiting hosted CI verification |
| Stage 4 | Validation, Beta installer, manual acceptance evidence | Hosted CI validation pending; installer build depends on green tests; interactive/physical CUA and paid-provider checks remain manual |

## Key decisions

- First-run permission mode defaults to **Ask** in both Rust and UI; Full
  Access is selectable but still gates app launch, risky commands, foreground
  takeovers and desktop-scope desktop-control targets behind approval.
- Vision is opt-in: unknown/missing `image` metadata is text-only. Images are
  rejected unless the selected model has `image == true`.
- CUA runs through the Rust-owned stdio MCP bridge (`cua-driver mcp
  --legacy-mcp`) with a tightened allowlist of 21 individual background /
  window-scoped actions. Batch/script, focus/z-order, launch/kill,
  display-scope capture, clipboard and config mutation tools are excluded.
- Attachments transport real bytes; images are sent as content blocks only for
  vision-capable models; text-like attachments are copied into the per-chat
  workspace and optionally inlined into the prompt.
- Approval waits (up to 120s) plus desktop-control duration (up to 90s) are
  covered by the 240s broker HTTP timeout in `pi-runtime/adapter/droid-broker.ts`.
- The settings store persists under `%LOCALAPPDATA%\Droid\data\settings.json`
  using atomic writes; invalid/corrupt files fall back to safe Ask defaults.

## Implementation summary

- Rust host: `broker.rs`, `cua.rs`, `encoding.rs`, `settings.rs`,
  `pi_runtime.rs`, `provider.rs`, `chat_ipc.rs`, `lib.rs`.
- Pi extension: `pi-runtime/adapter/droid-broker.ts` with broker-only tools.
- Frontend: Dash rig/canvas, Settings modal, Approval modal, Composer
  attachments + drag/paste, ChatView empty/activity/error states, Provider
  setup vision and thinking-format controls, CSS design system additions.
- Tests added/updated: Rust broker/CUA/settings/policy tests; Vitest suites for
  settings, Dash rig/Dash, ApprovalModal, Composer, ChatView, SettingsModal,
  and extended ProviderSetup tests.

## Verification evidence

- Local builds/tests: **not run** (prohibited by the recovery constraints).
- Hosted GitHub Actions: **pending** — populated below after the recovery
  branch is pushed and the run completes.
  - Branch: TBD
  - Commit SHA: TBD
  - CI run URL: TBD
  - Results: TBD

## Known limitations / manual checks still required

- Hosted runners cannot prove interactive physical desktop control, foreground
  takeover visuals, UAC/elevation behavior, or real clipboard/image paste
  behavior in the installed WebView2 app.
- Paid-provider validation is not performed with mock/stub tests; any live
  provider call on the owner's machine must be recorded separately as manual
  acceptance evidence.
- Performance on the target hardware (i5-3470, 12 GB RAM, Quadro K620 2 GB,
  HDD, Windows 10 IoT Enterprise LTSC 21H2) must be measured on real hardware;
  hosted-runner timings are not an equivalent measurement.
