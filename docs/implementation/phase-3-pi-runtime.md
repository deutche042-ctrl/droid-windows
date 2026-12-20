# Phase 3 — Pi Agent Runtime Integration (Implementation Record)

Date: 2026-12-20
Status: Implementation record for the Phase 3 Pi runtime work on branch `phase-3/pi-runtime`. Phase 0 documents remain the design baseline.

## 1. Integration decision

- **Chosen method:** Option A from `docs/audit/windows_platform_ci.md` — the official bundled portable Node.js runtime (`26.15.1`, Windows x64 zip, SHA-256 verified) plus the pinned Pi Agent package `@earendil-works/pi-coding-agent@1.10.0` from the committed `pi-runtime/package-lock.json`, run as a real Pi CLI process in `--mode rpc` under a Droid-owned Node adapter.
- **Why:** it preserves crash isolation, RPC JSONL semantics, session isolation, the recorded-fixture test boundary, and the Android Pi translation behavior while requiring no user-installed Node.js, npm, or developer tools. The in-process SDK was not selected for this phase because the RPC subprocess matches the audited Android design and keeps the runtime boundary explicit.
- **Runtime APIs used:** `node.exe <pi dist/bundle/cli.js> --mode rpc --provider droid-custom --model <model> --thinking <level> --session-id <id>`; `PI_CODING_AGENT_DIR=<per-run dir>`; `PI_CODING_AGENT_SESSION_DIR=<app data>/agent/pi/sessions`; `PI_OFFLINE=1`; `PI_SKIP_VERSION_CHECK=1`; `PI_SELF_UPDATE_COMMAND=droid-update-disabled`; `DROID_PROVIDER_API_KEY` only in the adapter/Pi process environment when configured (otherwise `models.json` uses dummy `droid`).

## 2. Runtime lifecycle and ownership

- `src-tauri/src/pi_runtime.rs` implements a single managed `PiRuntime` (Tauri managed state) responsible for resource verification, runtime status, provider configuration, per-turn adapter processes, active-run ownership, session mapping, conversation persistence, cancellation, crash/error reporting, run-directory cleanup, and application-exit shutdown.
- `initialize` resolves `pi-runtime/node/node.exe`, `pi-runtime/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js`, `pi-runtime/adapter/adapter.js`, and `pi-runtime/adapter/provider.js` from Tauri resources and verifies presence before reporting `ready`. Missing resources report `unavailable` with a truthful message.
- Each send spawns one adapter process (`node.exe adapter.js ...`) with `CREATE_NO_WINDOW`, a per-run directory (`%LOCALAPPDATA%\Droid\agent\pi\runs\<pid>-<runId>`) containing `models.json`, `settings.json` (shell tools `bash`/`powershell` excluded; `defaultTools` limited to `read`, `write`, `edit`, `grep`, `find`, `ls`), and `AGENTS.md`; the working directory is a Droid-owned chat workspace. The run dir is deleted after the turn.
- The runtime rejects overlapping turns while an active run exists (one application-owned runtime generation per turn). `shutdown_all` cancels/kills the active run on exit.
- `requires no global Node/Rust/Python toolchain at runtime`; the Node and Pi tree are staged only at build time by `scripts/stage-pi-runtime.ps1`.

## 3. Streaming and cancellation contracts

- **Adapter events (JSONL on stdout):** `session`, `assistant_text` (cumulative text snapshot from Pi `message_update.text_delta` and final `message_end` text), `tool_start`, `tool_end`, `error`, and `done { ok, cancelled, sessionId?, error? }`. Malformed/non-JSON lines from Pi are ignored; stderr is captured as a bounded tail for failure reporting.
- **Host events (Tauri `chat-event`):** `message` (full `ChatMessage` snapshot), `tool`, `error`, and `done`. The frontend `HostChatService` (`src/lib/chat/hostService.ts`) implements the existing Phase 2 `ChatService` boundary and filters events by conversation and run id. The controller never receives fabricated replies; the fixture preview remains development-only and explicitly labelled.
- **Cancellation:** `chat_cancel_run` targets the active run's conversation, sends a cancel command to the adapter (which kills the Pi child), retains the active-run slot until the adapter/run thread confirms, waits up to 5 seconds, and falls back to killing the child on timeout. Late assistant/tool events after cancellation are ignored; the assistant message is marked `stopped`; rejected cancellation reports an error and keeps the run tracked. No blanket streaming-status rewrite can stop a newer response.
- **Error handling:** provider/Pi errors, spawn failures, non-zero exit, missing `agent_settled`, malformed streams, and watchdog timeouts are reported as error events and a failed assistant message. The runtime never automatically resubmits a prompt after transport/process failure.

## 4. Sessions and conversations

- Conversations and messages are persisted atomically under `%LOCALAPPDATA%\Droid\data\conversations.json` with the existing frontend camelCase shapes (`id`, `title`, `messages`, `createdAt`, `updatedAt`, `pinned`; messages have `id`, `conversationId`, `role`, `text`, `createdAt`, `status`, optional `attachments`/`error`). Corrupt files are copied to `.bad` and loading starts empty; this is a focused Phase 3 store, not the full Phase 4 data surface.
- `%LOCALAPPDATA%\Droid\agent\pi\sessions.json` maps conversation ids to stable Pi session ids derived from the conversation id in Pi's valid character range; the Pi shared session directory is `%LOCALAPPDATA%\Droid\agent\pi\sessions`. Opening conversation A loads A's conversation/session, sending continues its session, and restarting reloads the mapping. A reported Pi session id is validated and persisted when it differs from the derived id.

## 5. Providers and secret storage

- Provider configuration UI (`src/components/ProviderSetup.tsx`) supports provider name, API type (`openai-completions` / `openai-responses`), Base URL, API key, model id, discovered-model selection, context window, maximum output tokens, reasoning flag, thinking levels, and selected thinking level.
- Model discovery/test uses the bundled Node helper (`pi-runtime/adapter/provider.js`) against the provider's `/models` endpoint with Node's built-in HTTPS stack; it validates URLs (HTTPS; plain HTTP allowed only for credential-free localhost/loopback), drops/sanitizes credentials on errors, caps responses at 4 MB, uses a 15 s timeout, refuses cross-origin redirects, and never logs keys. Protocol support is limited to the verified `openai-completions` and `openai-responses` Pi model configuration values; a successful `/models` response is not claimed to prove every model capability.
- **Secret storage:** the API key is encrypted with Windows DPAPI (`CryptProtectData`, CurrentUser scope) in `%LOCALAPPDATA%\Droid\secrets\provider.bin` (`src-tauri/src/credentials.rs`). Non-secret metadata is in `%LOCALAPPDATA%\Droid\providers\provider.json`. The key is never written to `models.json`, logs, frontend localStorage/sessionStorage, argv, or repository files; it is passed to the Pi process only via `DROID_PROVIDER_API_KEY` (or to the provider helper via its env).

## 6. Packaging and licenses

- `pi-runtime/package.json` pins `@earendil-works/pi-coding-agent` exactly to `1.10.0`; `pi-runtime/package-lock.json` is committed (lockfile v3, 122 package entries).
- `scripts/stage-pi-runtime.ps1` downloads the pinned Node.js `26.15.1` Windows x64 zip, verifies the recorded SHA-256 `d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e`, extracts `node.exe`, runs `npm ci --prefix pi-runtime --omit=dev --ignore-scripts --no-audit --no-fund`, copies the Pi tree, adapter, and license files into `resources/pi-runtime/`. `resources/` and `pi-runtime/node/` are build outputs and remain untracked.
- `src-tauri/tauri.conf.json` maps `../resources/pi-runtime/**/*` into Tauri resources as `pi-runtime/`. The CI `build_windows_x64` job stages and verifies the runtime, runs the bundled Pi CLI offline (`--version`), builds the Windows x64 Tauri app/NSIS installer, and uploads the installer + `SHA256SUMS.txt`.
- Licenses: Node.js (MIT) and Pi Agent (MIT) license files are copied into `resources/pi-runtime/licenses/`. The full transitive npm license inventory and third-party notices for bundled Pi dependencies remain a documentation/licensing follow-up (no excluded components are bundled: no `cua-perception`, Pocket TTS, Claude Code, `proot`/`talloc`, or Google Sans Flex).

## 7. Tests and verification

- **Frontend (Vitest):** existing Phase 2 regression tests plus `src/lib/chat/hostService.test.ts` (host ChatService IPC/event filtering/cancel) and `src/components/ProviderSetup.test.tsx` (provider load, model discovery, configuration test, save, API-key input clearing, error display, no localStorage persistence).
- **Pi adapter (Node `node:test`, CI `pi_adapter` job):** `pi-runtime/adapter/tests/adapter.test.js` (streaming deltas/tool activity/session, provider error, malformed lines, Pi crash, cancellation) and `provider.test.js` (localhost credential-free discovery, HTTPS/key policy, model test/missing model, malformed/network failures, error redaction).
- **Rust unit tests:** `credentials.rs` (DPAPI round-trip on Windows when run), `store.rs` (timestamps/titles, conversation round-trip, session mapping), `provider.rs` (URL policy, validation, models.json shape, config store), `pi_runtime.rs` (unavailable/ready status, conversation create/list, provider save/validation).
- **Existing suites remain green:** lint, TypeScript typecheck, production Vite build, Rust fmt/clippy/tests, npm audit/cargo audit/cargo deny, dependency review.
- Real-provider network communication is not exercised in CI (no paid provider key or secret in PR jobs); mocked/local protocol tests and the bundled Pi CLI offline execution check are recorded instead.

## 8. Known limitations / deferred to later phases

- Real provider chat responses were not validated against a live paid endpoint in CI; a user-configured provider is required for live use.
- Provider model discovery/test is limited to the `/models` API; per-model capability probing and richer provider-specific capability detection are not claimed.
- Pi shell tools (`bash`, `powershell`) remain disabled; the Droid permission broker/path confinement and full interactive-page/memory/CUA features belong to later phases.
- No Android memory parity or second memory system was added; the canonical memory architecture remains intact for Phase 4+.
- The installer is unsigned (signing/updater policy remains open), and interactive GUI/WebDriver/CUA tests were not run.
- Full transitive license inventory for Pi's npm tree remains pending.
