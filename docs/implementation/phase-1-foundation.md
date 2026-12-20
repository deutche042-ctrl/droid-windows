# Phase 1 — Windows Foundation (Implementation Record)

Date: 2026-12-20

Status: Implementation record for the Phase 1 foundation on branch `phase-1/windows-foundation`. This document records what exists in the repository and what CI observed; it does not replace the Phase 0 design baseline (`WINDOWS_ARCHITECTURE.md`, `PORTING_DECISIONS.md`, `WINDOWS_FEATURE_PARITY.md`, `IMPLEMENTATION_PLAN.md`, and `docs/audit/*`).

Terminology note: the Phase 1 foundation implements part of what `IMPLEMENTATION_PLAN.md` §8 lists under "Phase 2 — Windows Foundation" (repository/app scaffold, typed IPC, logging, lifecycle hooks, app shell, CI activation). The branch name and the application's reported phase (`src-tauri/src/ipc.rs:17,44-51`) are `phase-1`.

## 1. Scope implemented

### 1.1 Application stack

- **Tauri 2 + React/TypeScript + Rust host.** Frontend dependencies are `@tauri-apps/api`, `react`, `react-dom` (`package.json:17-21`); the Tauri CLI is a dev dependency (`package.json:22-41`). The Rust host crate `droid-windows` (library `droid_windows_lib`) uses Tauri 2, `serde`, and `serde_json` (`src-tauri/Cargo.toml:1-20`). Vite builds the frontend and serves dev mode at `http://localhost:1420` with `strictPort` (`vite.config.ts:4-20`; `src-tauri/tauri.conf.json:6-11`).
- **Build/test configuration:** `package.json` scripts `dev`, `build`, `preview`, `lint`, `typecheck`, `test`, `tauri` (`package.json:8-16`); TypeScript strict config (`tsconfig.json:1-22`); ESLint flat config (`eslint.config.js:1-37`); Vitest jsdom config with `src/test/setup.ts` (`vitest.config.ts:1-11`; `src/test/setup.ts:1-7`); `index.html` entry (`index.html:1-13`).
- **Window configuration:** one `main` window titled `Droid`, 1200 × 820, minimum 640 × 560, resizable, maximizable, centered, non-fullscreen (`src-tauri/tauri.conf.json:12-26`). Product version `0.1.0`, identifier `com.droid.windows` (`src-tauri/tauri.conf.json:3-5`).
- **Bundle configuration:** NSIS only (`"targets": ["nsis"]`), `installMode: currentUser`, icons `icons/32x32.png`, `icons/128x128.png`, `icons/icon.ico` (`src-tauri/tauri.conf.json:31-40`). No installer was built in this phase (see §4).

### 1.2 Typed IPC commands

Three Tauri commands are registered in the host (`src-tauri/src/lib.rs:15-19`) and wrapped by typed frontend functions (`src/lib/ipc.ts:29-39`):

| Command | Host implementation | Result / validation |
|---|---|---|
| `app_info` | `src-tauri/src/ipc.rs:96-100` | Static `AppInfo { name: "Droid", version: CARGO_PKG_VERSION, platform: "windows", phase: "phase-1" }`, serialized camelCase (`src-tauri/src/ipc.rs:10-51,96-100`). |
| `health_check` | `src-tauri/src/ipc.rs:102-108` | `HealthStatus { status: "ok" \| "degraded", application: "droid-windows", logDirectory, logWritable }`, camelCase (`src-tauri/src/ipc.rs:12-13,33-41,53-62`). `status` is `degraded` when the log directory is not writable (`src-tauri/src/ipc.rs:54-61`). |
| `log_frontend_event` | `src-tauri/src/ipc.rs:110-120` | Validates level in {`debug`,`info`,`warn`,`error`}, event name 1–64 chars of `[A-Za-z0-9._-]`, message at most 1024 characters; writes a log entry and returns safe error text that never includes the secret or raw error object (`src-tauri/src/ipc.rs:64-120`). |

- The Tauri capability allowlist for the `main` window grants only `core:default` and `core:window:allow-set-theme` (`src-tauri/capabilities/default.json:1-6`); no shell or filesystem plugin is enabled.
- The webview CSP is `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ipc: http://ipc.localhost; font-src 'self'` (`src-tauri/tauri.conf.json:27-29`).
- Frontend IPC error formatting accepts only strings and `Error` messages, strips control characters, applies secret redaction, caps messages at 160 characters, and returns a generic message for objects/other values (`src/lib/ipc.ts:41-118`).

### 1.3 Frontend shell and theme

- `App` calls `getAppInfo()` and `checkHealth()` in parallel and renders three states: connecting, ready (application/version/platform/host health), and error with a Retry button (`src/App.tsx:5-127`). Logging calls are best-effort and ignore synchronous and rejected failures (`src/App.tsx:14-22`).
- `ErrorBoundary` renders a content-free fallback with a Reload button and logs a content-free `ui.error` event (`src/components/ErrorBoundary.tsx:13-62`). `main.tsx` mounts it around `App` in `StrictMode` (`src/main.tsx:15-21`).
- `src/lib/theme.ts` resolves light/dark from `prefers-color-scheme`, follows OS theme changes, sets `data-theme`, and mirrors the theme to the native title bar via `getCurrentWindow().setTheme(theme)` when running under Tauri (`src/lib/theme.ts:3-55`).
- `src/styles/global.css` defines dark and light tokens referencing `DROID_DESIGN_SYSTEM.md` §2, plus shell-card, status, error, button, reduced-motion, and compact-width styles (`src/styles/global.css:1-343`).

### 1.4 Startup and window lifecycle logging

- `run()` initializes the log directory and writes `app.start` at info level (`src-tauri/src/lib.rs:5-7`).
- Tauri setup logs `app.ready` with the webview window count (`src-tauri/src/lifecycle.rs:62-71`; `src-tauri/src/lib.rs:10-13`).
- Window events classified and logged: `window.close_requested` (info), `window.destroyed` (info), `window.focused` (debug), `window.resized` (debug); other window events are ignored. Messages are content-free and window labels are redacted/sanitized to at most 32 characters (`src-tauri/src/lifecycle.rs:7-100`).

### 1.5 Redacted rotating logs

- Log format: one JSON object per line with fields `timestamp`, `level`, `process`, `event`, `message` (`src-tauri/src/logging.rs:36-57,157-192`).
- Location: `%LOCALAPPDATA%\Droid\logs\app.log`; if `LOCALAPPDATA` is absent, `USERPROFILE%\AppData\Local\Droid\logs` (`src-tauri/src/logging.rs:59-79`). `ensure_log_dir` refuses any directory outside the resolved per-user base, so a fallback/shared temporary directory is never treated as writable log storage (`src-tauri/src/logging.rs:91-106`).
- Rotation: currently 1 MiB per file, keeping `app.log.1` through `app.log.3` (`src-tauri/src/logging.rs:18-21,152-217`).
- Redaction before disk: key/value assignments for sensitive keys (`api_key`, `token`, `secret`, `password`, `authorization`, `cookie`, etc., including compound identifiers), `Bearer`/`Basic` scheme tokens, URL userinfo credentials, and known token patterns (`sk-`/`pk-`/`rk-`, GitHub `gh*_`/`github_pat_`, `AKIA…`, JWT-shaped values) (`src-tauri/src/logging.rs:238-673`). Messages are redacted, collapsed to one line, and capped at 1024 characters; event names are filtered to `[A-Za-z0-9._-]` and capped at 64 characters; levels are normalized (`src-tauri/src/logging.rs:675-730`).
- Logging failures report only the I/O error kind (`src-tauri/src/logging.rs:133-139`); `log_frontend_event` maps I/O errors to `failed to write log entry (<kind>)` (`src-tauri/src/ipc.rs:116-119`).

### 1.6 Tests

- **Frontend (Vitest + Testing Library):**
  - `src/App.test.tsx` — connecting/ready/degraded/error states, Retry recovery, failed health check, secret-free error rendering, object rejection handling, ignored logging failures.
  - `src/lib/ipc.test.ts` — command wrapper invocation shapes and error propagation; `formatIpcError` behavior (plain strings, `Error`, objects, empty values, redaction patterns, length cap).
  - `src/components/ErrorBoundary.test.tsx` — normal render, safe fallback with content-free `ui.error` log, fallback survives failed logging.
- **Rust (inline `#[cfg(test)]` modules):**
  - `src-tauri/src/ipc.rs:122-234` — `AppInfo`/`HealthStatus` contract and camelCase serialization, level/event/message validation, validation errors not echoing secrets.
  - `src-tauri/src/lifecycle.rs:102-182` — event names/levels, content-free messages, label sanitization/redaction, Tauri event classification.
  - `src-tauri/src/logging.rs:775-1062` — token/assignment/header/URL redaction, idempotence, sanitization and caps, JSONL fields, directory creation, rotation keeping at most three backups, default log path, UTC timestamp formatting.
- Test counts and per-test output are not recorded in this document. No tests were run locally for this record; see §3.

### 1.7 Lockfiles and supply-chain configuration

- Lockfiles are committed: `package-lock.json` and `src-tauri/Cargo.lock`.
- Rust toolchain pinned to `1.92.0` with `rustfmt` and `clippy` (`src-tauri/rust-toolchain.toml:1-3`), aligned with `RUST_TOOLCHAIN` in CI (`ci.yml:46-49`).
- `src-tauri/deny.toml` configures cargo-deny: advisories (`yanked = "warn"`, no ignores), an explicit permissive license allow-list with a `GPL-3.0-only` exception for `droid-windows`, bans with `multiple-versions = "deny"` and a documented skip list, and crates.io-only sources (`src-tauri/deny.toml:1-51`).
- CI's security job pins `cargo-audit` 0.23.0 and `cargo-deny` 0.21.0 to match the Rust 1.92.0 toolchain (`ci.yml:309-318`) and runs `npm audit --audit-level=high`, a Pi runtime audit only when `pi-runtime/package-lock.json` exists, `cargo audit`, and `cargo deny check` (`ci.yml:264-335`).

### 1.8 CI activation

`.github/workflows/ci.yml` was changed in Phase 1 to pin `cargo-audit` 0.23.0 and `cargo-deny` 0.21.0 (versions compatible with the Rust 1.92.0 toolchain; `ci.yml:309-318`). Because `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json` now exist, the `Detect Windows app sources` job reports `app=true` (`ci.yml:119-150`) and the `Frontend lint, typecheck and unit tests`, `Rust fmt, clippy and tests`, `Security and dependency checks`, and `Dependency review (pull requests)` jobs run (`ci.yml:152-350`). The `Build Windows x64 NSIS installer` job additionally requires `pi-runtime/package.json`, `pi-runtime/package-lock.json`, and `scripts/stage-pi-runtime.ps1`, which do not exist yet, so it is skipped (`ci.yml:143-144,352-355`).

## 2. File map

Tracked files added in Phase 1 (`.github/workflows/ci.yml`, `README.md`, and `WINDOWS_ARCHITECTURE.md` were modified in Phase 1; `docs/audit/`, `docs/architecture/`, `docs/pr/`, `docs/security/`, `.coderabbit*`, `.gitignore`, and `LICENSE` are unchanged):

| Path | Purpose |
|---|---|
| `package.json`, `package-lock.json` | Frontend manifest, scripts, dependencies, and lockfile. |
| `tsconfig.json` | Strict TypeScript compiler configuration for `src/`. |
| `vite.config.ts` | Vite dev server (port 1420, strict) and `chrome105` build target. |
| `vitest.config.ts`, `src/test/setup.ts` | Vitest jsdom environment, setup file, and per-test cleanup. |
| `eslint.config.js` | ESLint flat config for TypeScript/TSX with React Hooks and React Refresh rules. |
| `index.html` | Webview entry page with `#root` and `/src/main.tsx`. |
| `src/main.tsx` | React root mount with `ErrorBoundary`, `App`, theme init, and global CSS. |
| `src/App.tsx` | Minimal app shell: typed IPC connect, connecting/ready/error states, Retry. |
| `src/App.test.tsx` | App shell component tests. |
| `src/components/ErrorBoundary.tsx` | Render-failure fallback with content-free logging. |
| `src/components/ErrorBoundary.test.tsx` | Error boundary tests. |
| `src/lib/ipc.ts` | Typed Tauri IPC wrappers and safe error formatting/redaction. |
| `src/lib/ipc.test.ts` | IPC wrapper and error-formatting tests. |
| `src/lib/theme.ts` | System light/dark theme resolution and native title-bar theme sync. |
| `src/styles/global.css` | Design-system tokens and Phase 1 shell styles. |
| `src/vite-env.d.ts` | Vite client type reference. |
| `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` | Rust host crate manifest and lockfile. |
| `src-tauri/build.rs` | Calls `tauri_build::build()`. |
| `src-tauri/rust-toolchain.toml` | Pins Rust `1.92.0` with `rustfmt` and `clippy`. |
| `src-tauri/tauri.conf.json` | Tauri 2 app config: window, CSP, NSIS `currentUser` bundle, icons. |
| `src-tauri/capabilities/default.json` | Main-window capability allowlist (`core:default`, `core:window:allow-set-theme`). |
| `src-tauri/deny.toml` | cargo-deny policy (advisories, licenses, bans, sources). |
| `src-tauri/icons/32x32.png`, `128x128.png`, `icon.ico` | Bundle icon assets. |
| `src-tauri/src/main.rs` | Binary entry calling `droid_windows_lib::run()` with Windows subsystem attribute in release. |
| `src-tauri/src/lib.rs` | Module declarations, logging init, Tauri builder setup, window-event hook, command registration. |
| `src-tauri/src/ipc.rs` | Typed IPC command implementations, validation, and tests. |
| `src-tauri/src/lifecycle.rs` | Setup/window-event lifecycle logging and tests. |
| `src-tauri/src/logging.rs` | Redacted, rotating JSONL logging and tests. |
| `docs/implementation/phase-1-foundation.md` | This implementation record. |

Directories listed in `WINDOWS_ARCHITECTURE.md:175-187` that do not exist yet: `pi-runtime/` (and `pi-runtime/adapter/`), `assets/`, `scripts/`, `resources/`. Build outputs (`node_modules/`, `dist/`, `src-tauri/target/`) are ignored by `.gitignore` and are not tracked.

## 3. Verification evidence

**Observed CI result (as reported for this workflow):**

- Commit: `77961baeb9c82de8cd9f893c548041ed1e77406f` — the verified Phase 1 handoff commit on branch `phase-1/windows-foundation` (`git log -1 --format='%H %s'` at handoff → `77961baeb9c82de8cd9f893c548041ed1e77406f docs: record phase 1 foundation verification`).
- GitHub Actions run: <https://github.com/deutche042-ctrl/droid-windows/actions/runs/50595219028> (`headSha` `77961baeb9c82de8cd9f893c548041ed1e77406f`, conclusion `success`; verified with `gh run view 50595219028 --repo deutche042-ctrl/droid-windows --json headSha,conclusion,jobs`).
- Verified job conclusions:

| Job | Conclusion |
|---|---|
| `Repository checks (Phase 0 baseline)` | success |
| `Detect Windows app sources` | success |
| `Frontend lint, typecheck and unit tests` | success |
| `Dependency review (pull requests)` | success |
| `Security and dependency checks` | success |
| `Rust fmt, clippy and tests` | success |
| `Build Windows x64 NSIS installer` | skipped |

All required jobs succeeded on that commit. The NSIS installer job is expected to be skipped until the bundled Pi runtime prerequisites exist (Phase 4). Only the job conclusions above are recorded; test counts, timings, logs, and artifact details were not inspected and are not claimed.

**Evidence boundaries for this document:** these CI job conclusions are for commit `77961baeb9c82de8cd9f893c548041ed1e77406f` and run `50595219028`; they were not re-run by the documentation writer. Documentation edits after that commit (including this record) were not themselves exercised by a new CI run at the time of writing.

## 4. Explicitly not verified

- **Local builds/tests intentionally not run:** no `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `cargo fmt`, `cargo clippy`, `cargo test`, `cargo audit`, or `cargo deny` was executed locally in this workflow; verification rests on the CI job conclusions in §3.
- **NSIS installer not built:** `Build Windows x64 NSIS installer` was skipped; no installer executable, install/uninstall behavior, SmartScreen first-run, or signing has been tested.
- **No real GUI/WebDriver test:** there is no Tauri WebDriver job and no real WebView2 runtime test; frontend behavior is exercised only by Vitest/jsdom tests with mocked Tauri IPC (`src/App.test.tsx:4-12`; `.github/workflows/ci.yml:152-199`). Actual window rendering, native title-bar theming, DPI/resize behavior, and Windows 10/11 launch behavior were not observed.
- **No CodeRabbit review awaited or claimed** for the Phase 1 changes in this workflow.
- **No Pi runtime:** no bundled Node, Pi 1.10.0 package tree, adapter, MCP integration, providers, models, sessions, or chat functionality exists.
- **No persistence/credentials:** no conversation store, settings file, credential storage, or audit trail exists; only the log directory is resolved.
- **No CUA:** no `cua-driver`, desktop controller, permission broker, approvals, Stop/Take Control, or Live Workspace exists.
- **No other modules:** AgentHost, native Windows tools (PowerShell/file/process/apps/browser/attachments), notifications, scheduler, tray, single-instance behavior, window-state persistence, diagnostics export, and "Clear logs" UI do not exist.
- **Phase 0 static audit claims** about upstream software, hosted-runner behavior, and future module designs remain unverified as noted in the Phase 0 documents and `WINDOWS_ARCHITECTURE.md` §16.

## 5. Mapping to `WINDOWS_ARCHITECTURE.md`

| Section | Phase 1 status |
|---|---|
| §1 Stack validation and deviations (`:17-52`) | Tauri 2 + React/TypeScript + Rust host foundation implemented; WebView2/runtime details not exercised. |
| §2 Scope, preserved contracts, dropped Android mechanisms (`:53-72`) | No Android mechanisms introduced; no product contracts implemented yet. |
| §3 System overview (`:73-122`) | Foundation only; host/agent/page/controller processes other than the app host and webview do not exist. |
| §4 Process model, lifecycle, process boundaries (`:123-168`) | Partial: `app.start`, `app.ready`, and window close/focus/resize/destroy logging (`src-tauri/src/lifecycle.rs:62-80`). Single-instance, tray/hide-on-close, clean-exit flushing, Job Objects, update checks not implemented. |
| §5.1 Planned repository layout (`:173-189`) | `src/` and `src-tauri/` exist; `pi-runtime/`, `assets/`, `scripts/`, `resources/` do not. |
| §5.2 Component responsibilities (`:191-206`) | Partial: `ipc`, `logging`, `lifecycle`, and frontend shell exist. `agent_host`, `pi_runtime`, `storage`, `providers`/`credentials`, `desktop_controller`/`permission_broker`/`cua_broker`, `tools`, `notifications`/`scheduler`/`tray`, Node adapter, bundled resources do not exist. |
| §5.3 Inter-module contracts (`:208-220`) | Only the Frontend ↔ Rust host typed-command contract is implemented (`app_info`, `health_check`, `log_frontend_event`); all other contracts are future work. |
| §6 Local storage (`:252-295`) | Partial: `%LOCALAPPDATA%\Droid\logs\app.log` logging root only; conversations, settings, atomic replace, `.bad` recovery not implemented. |
| §7 Credential storage and secrets (`:296-319`) | Not implemented (log redaction is the only secret-handling code present). |
| §8 Pi Agent runtime (`:320-383`) | Not implemented. |
| §9 CUA broker boundary (`:384-442`) | Not implemented. |
| §10 Native Windows tools (`:443-466`) | Not implemented. |
| §11 Logging, diagnostics, audit trail (`:467-474`) | Partial: structured rotating JSONL logs with redaction and lifecycle events exist. Content-free CUA audit trail, diagnostics export, "Clear logs", and "Remove app data" do not exist. |
| §12.1 Main window and shell (`:481-486`) | Partial: main window title, default/minimum size, resizable/maximizable/centered settings (`src-tauri/tauri.conf.json:12-26`) and a minimal connecting/ready/error shell with light/dark tokens exist. Sidebar, screens, Dash character, composer, page hosts, title from chat name, and `DROID_DESIGN_SYSTEM.md` layout/breakpoint implementation are not present. |
| §12.2–12.4 Breakpoints, dialogs, DPI/accessibility (`:488-515`) | Not implemented beyond a compact-width CSS rule (`src/styles/global.css:323-342`). |
| §13 Packaging and release (`:516-547`) | Partial: NSIS `currentUser` target and icons configured (`src-tauri/tauri.conf.json:31-40`). Installer build, staging, checksums, signing, and runtime bundling not verified or present. |
| §14 Security boundaries and threat model (`:548-576`) | Partial: least-privilege capability file, CSP, IPC input validation, and redaction posture. Full threat-model controls depend on modules not yet built. |
| §15 CI/CD baseline (`:577-611`) | `detect_app` activates app jobs; required jobs passed on the recorded commit; `build_windows_x64` skipped until runtime prerequisites exist. No GUI/WebDriver job exists. |
| §16 Assumptions, open items, not-verified claims (`:614-625`) | Most items remain open/unverified (Pi ↔ `cua-driver` interop, other engines, WebView2 page isolation, MSI/VBSCRIPT, hosted interactive desktop, packaging/signing, Task Scheduler). |
