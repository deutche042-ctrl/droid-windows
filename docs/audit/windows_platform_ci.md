# Windows Platform and CI Audit

Date: 2026-12-20
Auditor: Windows platform and CI researcher (Phase 0)
Workspace: `<workspace>`
Android reference (read-only): `<android-reference>`

Scope: validate and document the proposed Windows stack (Tauri 2 + React + TypeScript + Rust + WebView2 + native Windows runtime + Pi Agent as default engine + official CUA Driver), the real Pi Agent integration and how it can run in a distributed desktop app with no developer tools installed by the user, Tauri 2 requirements and Windows packaging, a GitHub Actions Windows CI baseline on pinned `windows-2025` runners, what GitHub-hosted Windows runners can and cannot test (including costs of alternatives), and the current CodeRabbit configuration schema.

Evidence method: read-only inspection of the Android source and `docs/audit/github_bootstrap.md`, plus retrieval of the official documentation URLs cited throughout (retrieved 2026-12-20). No application code exists yet in Phase 0; no build, test, lint, installer, package-manager, or toolchain command was run. Nothing was installed, and the Android reference was not modified. Android source paths below are relative to `<android-reference>`.

---

## 1. Summary and verdict

**Verdict: the proposed stack is technically sound for Windows, with specific adjustments and one hard CI limitation.**

1. **Tauri 2 + React + TypeScript + Rust + WebView2 is viable.** Current Tauri docs describe Windows prerequisites as the Microsoft C++ Build Tools (`Desktop development with C++`), WebView2, Rust (MSVC toolchain) and Node.js LTS for a JavaScript frontend ([Tauri prerequisites](https://tauri.app/start/prerequisites/)). Tauri's own repository at audit date declares `version = "2.13.1"` and `rust-version = "1.92"` ([crates/tauri/Cargo.toml](https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri/Cargo.toml), [workspace Cargo.toml](https://raw.githubusercontent.com/tauri-apps/tauri/dev/Cargo.toml)). WebView2 supports Windows 10 SAC 1709+ and Windows 11, with Windows Server 2016+ also supported ([WebView2 introduction](https://learn.microsoft.com/en-us/microsoft-edge/webview2/)), and is preinstalled on Windows 11 and most Windows 10 devices; the Evergreen bootstrapper is about 2 MB ([WebView2 distribution](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)). **Caveat:** Tauri's prerequisites page still labels the OS list "Windows 7 and later", which contradicts Microsoft's current WebView2 supported-OS list (Windows 10 1709+ / 11). Droid for Windows should explicitly target Windows 10 (1803+ is where Tauri says WebView2 is preinstalled) and Windows 11, x64 first.
2. **The real Pi Agent is `@earendil-works/pi-coding-agent` (Pi, repo `earendil-works/pi`), version 1.10.0, MIT, requiring Node.js `>=22.19.0`.** The Android app makes Pi the default engine (`Engine.kt:45-46`, `Setup.kt:135,185`) and runs it as a **per-turn child process** through a Python adapter, `droid-engine`, using `pi --mode rpc --provider droid-custom ...`, with a per-run agent directory, `PI_OFFLINE=1`, and the API key only in the child environment (`droid-engine:54-63,555-573,931-1087`). On Android, Node 22.19+ and Pi are installed at setup into the Linux chroot with `apk` + `npm install -g --prefix /root/.local --ignore-scripts @earendil-works/pi-coding-agent@1.10.0` (`droid-install-engine:6-14,17-95`).
3. **For a distributed Windows app, the recommended Pi runtime is a bundled portable Node.js runtime plus a pinned Pi npm tree shipped as Tauri resources**, launched by the Rust host (or a bundled Node bridge) with the same RPC protocol and per-run env. This mirrors Android, needs no user-installed tools, no admin rights, and no global npm. **Do not use Node SEA** for Pi: Node's Single Executable Applications feature is still stability `1.1 - Active development`, supports one embedded script by default, cannot `require()`/dynamically import from the filesystem without bundling, and needs native-addon extraction workarounds ([Node SEA docs](https://nodejs.org/api/single-executable-applications.html)). Pi's own standalone binary builder instead uses **Bun `bun build --compile`** and ships the executable *plus* runtime assets/native prebuilds beside it (`scripts/build-binaries.sh` in [earendil-works/pi](https://raw.githubusercontent.com/earendil-works/pi/main/scripts/build-binaries.sh)); that is a viable alternative if the extra build step is accepted. Also note Pi on native Windows uses **Git Bash by default** for its `bash` tool and can optionally expose a PowerShell tool (`docs/windows.md`); the Windows port should keep `powershell` disabled until provider-key stripping from tool subprocesses and the broker permission/approval gate are verified, then configure Pi `defaultTools` to use PowerShell (or bundle a shell) rather than require Git for Windows, and map the tool name in the adapter (`WINDOWS_ARCHITECTURE.md` D-4, §8.3; `docs/architecture/permission_model.md` §5).
4. **Tauri's Windows installers are NSIS `-setup.exe` and WiX `.msi`; both tools are downloaded and checksum-verified by the Tauri bundler if absent.** The NSIS installer defaults to per-user (`currentUser`, `%LOCALAPPDATA%`, no admin) and WebView2 defaults to `downloadBootstrapper` ([Tauri Windows installer docs](https://tauri.app/distribute/windows-installer/), [Tauri config reference](https://tauri.app/reference/config/)). **Recommendation:** make NSIS the primary installer (per-user, no elevation) and add MSI only if explicitly required, because Tauri's prerequisites page says VBSCRIPT is required to build MSI installers. `bundle.targets` defaults to `"all"`; set it explicitly.
5. **GitHub-hosted `windows-2025` is a Windows Server 2025 x64 VM (4 CPU / 16 GB / 14 GB for public repos, 2 CPU / 8 GB for private), free and unlimited on public repositories.** It preinstalls Rust 1.100.1, Node 22.24.0/24.24.0, VS 2022 Enterprise, WiX 3.14.1, Git 2.56.1, Edge 159 and Edge Driver; it does **not** list NSIS (Tauri bundler downloads NSIS 3.13) or WebView2 ([Windows2025-Readme](https://github.com/actions/runner-images/blob/main/images/windows/Windows2025-Readme.md), [GitHub-hosted runners reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners), [Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)).
6. **Hosted runners are usable for compilation, unit tests, mocked Tauri tests and Tauri's official WebDriver CI recipe; real CUA GUI execution is only possible after a per-run interactive-session preflight, and several boundaries remain manual.** Tauri's official WebDriver CI guide runs Tauri WebDriver tests directly on `windows-latest` with `msedgedriver-tool` + `tauri-driver` ([Tauri WebDriver CI](https://tauri.app/develop/tests/webdriver/ci/)), so app-level WebView2 automation is feasible there. The official CUA Driver README states Windows end-to-end testing needs "an interactive console or RDP session" (`scripts/ci/windows/run-rust-e2e.ps1 -RequireGui`) ([cua-driver README](https://raw.githubusercontent.com/trycua/cua/main/libs/cua-driver/README.md)); trycua's canonical workflow does run on hosted `windows-latest` only after a strict per-run preflight proving Session 1+, `WinSta0`, and the active input desktop (`docs/audit/cua_integration.md:36, 260-270`). Hosted runners are not guaranteed to provide that session; a Droid GUI job must preflight each run and fail (not skip) if absent. UAC (disabled, runner is admin), standard-user permission boundaries, human Take Control, hardware GPU/display/audio, and Windows 11 desktop-shell behavior **cannot** be validated on standard hosted runners even when the interactive preflight passes. Options and official costs are in §7.
7. **CodeRabbit's current configuration is V3 (`version: 3`)** for hosted reviews of GitHub Cloud repositories on CodeRabbit Cloud: top level `version`, `language`, `inheritance`, `reviews` (`behavior`, `auto_review`, `output`, `tools`), `fun`; V3 treats unknown keys as errors. `reviews.path_instructions` is replaced by Markdown files under `.coderabbit/instructions/*.md` with `id`/`paths` front matter, and custom pre-merge checks move to `.coderabbit/pre-merge-checks/*.md` ([CodeRabbit V3 reference](https://docs.coderabbit.ai/reference/configuration-v3), [migrate to V3](https://docs.coderabbit.ai/configuration/guides/migrate-to-v3.md), [schema.v3.json](https://www.coderabbit.ai/integrations/schema.v3.json)). V2 still applies when `version` is omitted or `2` and remains the documented path for central configuration/other Git hosts/self-hosted. Section 8 gives a verified V3 baseline and the pitfalls for the `.coderabbit.yaml` writer.

---

## 2. Android source of truth for Pi Agent (what must be preserved)

### 2.1 Pi is the default engine

- `Engine.kt:16-20`: all engines run inside `phone-agent` and speak Claude Code's stream-json to the app; Codex, OpenCode and Pi are adapted by `droid-engine`, so the rest of the app does not care which engine runs.
- `Engine.kt:21-35`: `Engine.PI` has id `"pi"`, label `"Pi"`, a custom model list (`custom = true`), and session-id regex `[A-Za-z0-9](?:[A-Za-z0-9._-]{6,78})[A-Za-z0-9]`.
- `Engine.kt:45-46`: `Engine.of(id)` returns `PI` for `null` or an unknown id ("Pi is the default for none or an unknown one").
- `Setup.kt:135`: initial setup state uses `engine: Engine.PI`; `Setup.kt:185`: `PREFERRED = listOf(Engine.PI, Engine.CODEX, Engine.OPENCODE, Engine.CLAUDE)`.
- README fork summary (`README.md:33-37`): Pi (`earendil-works/pi-coding-agent`) is the default lightweight engine; Claude Code is skipped on Pi's first "light" install; Pi and Codex share a custom OpenAI-compatible provider.
- `Setup.kt:315-345`: first install passes `DROID_SKIP_CLAUDE=1` when Claude Code is not requested and not already installed ("light install"); `install.sh:7-10,92-115` skips Claude Code under that flag and updates already-installed engines `codex`, `opencode`, `pi`.

**Windows implication:** the Windows port must default to Pi, keep a setup path that needs only the bundled Pi runtime (no user-installed CLI tools), and preserve engine/model/reasoning selection semantics (see `docs/audit/agent_sessions_providers.md` for full provider/model details).

### 2.2 How Android invokes the real Pi Agent

Source: `app/src/main/assets/setup/bin/droid-engine` (Python adapter, installed into the Linux chroot by `install.sh:72`), `app/src/main/assets/setup/bin/droid-install-engine`.

- **Adapter is Python, not Pi itself.** `droid-engine:1-16` is a Python 3 script: stdin is Claude stream-json user messages; stdout is init/assistant/result events; closing stdin lets queued turns finish; SIGTERM stops the engine process group. `install.sh:90` installs `python3` into the chroot. On Windows, Python must **not** be assumed; the adapter logic (and its tests) must be ported to TypeScript or Rust.
- **Pi constants** (`droid-engine:54-63`):
  - reference comment: `Pi (earendil-works/pi-coding-agent)`;
  - `PI_AGENT_DIR = '/root/.droid/pi'` (AGENTS.md and shared sessions/);
  - `PI_MODELS_JSON = '/root/.droid/pi/models.json'`;
  - `PI_PROVIDER_ID = 'droid-custom'`;
  - `PI_THINKING = ('off','minimal','low','medium','high','xhigh','max')`;
  - `PI_STALL_SECONDS = 300`, `PI_EXIT_SECONDS = 5`, `PI_KILL_SECONDS = 2`;
  - `PI_DUMMY_KEY = 'droid'` for keyless endpoints.
- **Command line** (`droid-engine:564-573`): `pi --mode rpc --provider droid-custom [--model MODEL] [--thinking LEVEL] [--session-id SESSION]`.
- **Settings generated per turn** (`droid-engine:468-510`): `pi_model_entry` writes `{id, name, reasoning, contextWindow, maxTokens, input:["text","image"], thinkingLevelMap}` with `off -> "none"`, disabled levels mapped to `null`, and `maxTokens = min(max_tokens, contextWindow)`; `pi_models_config` writes `{providers: {"droid-custom": {baseUrl, api: "openai-responses" | "openai-completions", apiKey: "$DROID_PROVIDER_API_KEY" | "droid", models: [...]}}}`. The API key is **only** in the child env when present (`droid-engine:508, 972-978`).
- **Atomic write** (`droid-engine:513-538`): `write_pi_models` writes mode 0600 by rename; unchanged file left alone.
- **Per-turn isolation** (`droid-engine:931-987`): requires a configured provider and model, else emits `result` error "Set up a custom provider in Setup"; validates/creates a Pi-compatible session id (`droid-engine:946`); creates a unique run dir under `/root/.droid/pi/runs/<pid>-<uuid>` with `models.json` and a copy of `AGENTS.md`; sets env:
  - `PI_CODING_AGENT_DIR=<run_dir>`
  - `PI_CODING_AGENT_SESSION_DIR=/root/.droid/pi/sessions`
  - `PI_OFFLINE=1`
  - `DROID_PROVIDER_API_KEY=<key>` only when configured (removed otherwise).
- **Turn lifecycle** (`droid-engine:1018-1087`): writes one JSONL prompt `{"id":"1","type":"prompt","message":...}`; reads stdout split on LF only; handles `response`, `message_end`, `tool_execution_start`, `agent_settled` (`droid-engine:630-709`); when settled, closes stdin and keeps draining stdout until exit; 300 s no-output watchdog kills process group, reporting "Pi stopped answering"; waits 5 s for exit then SIGTERM/SIGKILL; removes run dir; emits final result. If no `agent_settled` arrives, the turn is an error (`droid-engine:702-709`).
- **Tool mapping** (`droid-engine:606-628`): maps Pi tool names `bash`, `read`, `write`, `edit`, `grep`, `find`, `ls` to Droid's UI tool_use names; image `read` is shown as "Looking at the screen". A Windows `powershell` tool name would currently fall through to the generic branch and needs explicit mapping.
- **Adapter tests to port:** recorded Pi event streams exist at `app/src/test/resources/engines/pi-new.jsonl` and `pi-error.jsonl`; `droid-engine --replay pi FILE` converts a stream for tests (`droid-engine:1097-1115`).
- **Known protocol nuances in Pi docs** ([Pi RPC docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/rpc.md), [RPC extension UI](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/rpc-extension-ui.md)):
  - RPC is strict JSONL, one object per LF-terminated line; split on LF only (U+2028/U+2029 are legal inside JSON strings), do not use line readers that split on them.
  - `prompt` response `success:true` means accepted/queued/handled, not finished; wait for `agent_settled`; `data.disposition == "handled"` means no run started (`agent_end` is not final).
  - Always drain stdout or Pi can stall on backpressure; diagnostics are stderr only; close stdin for orderly shutdown (a second signal exits immediately).
  - Extension dialogs (`select`, `confirm`, `input`, `editor`) emit `extension_ui_request` and block until the client sends `extension_ui_response` (or the request's optional timeout fires). The current Android adapter ignores extension UI records; the Windows adapter should either respond/cancel or not load extensions that require UI.
  - Pi docs recommend the TypeScript `RpcClient` export (`@earendil-works/pi-coding-agent/rpc-entry` exists in `package.json`, per [package.json](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/package.json)) or the in-process TypeScript SDK for Node/Bun ([SDK docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/sdk.md)).

### 2.3 How Android installs Pi (Node + npm)

Source: `app/src/main/assets/setup/bin/droid-install-engine`; summary table in `docs/how-it-works.md:167-175`.

- `PI_VERSION=1.10.0` (`droid-install-engine:13`), package `@earendil-works/pi-coding-agent` (`:52`), destination `/root/.local` with binary `/root/.local/bin/pi` (`:12,14,66`).
- `node_ok` requires major > 22, or major == 22 and minor >= 19 (`:17-28`); `ensure_node` installs `nodejs npm` (or `nodejs-current npm`) with `apk` (`:30-49`).
- `install_pi` skips if installed version equals the pin or the recorded `pin:installed` fallback; otherwise `npm install -g --prefix /root/.local --ignore-scripts "$pkg@$PI_VERSION"` (`:51-66`). Only a registry refusal (`ETARGET|E404|notarget|No matching version|404 Not Found`) falls back to unpinned latest; network/disk errors fail (`:67-79`). It then verifies `PI_OFFLINE=1 pi --version` and records the actual version (`:80-95`).
- `install.sh:110-115` updates only engines already present as `/root/.local/bin/<engine>`.
- README (`README.md:66-67,85-89`): Pi by default, installed on Node.js via npm; setup takes about five minutes; light install skips Claude Code so storage need is smaller.

**Windows implication:** do not reproduce the latest-version fallback in a distributed desktop app; pin the Pi version and lock the JS dependency tree so builds are reproducible. Never run Pi's remote installer (`irm https://pi.dev/install.ps1 | iex` from [Pi README](https://github.com/earendil-works/pi)) at app runtime; bundle the runtime instead.

---

## 3. Pi Agent inside a distributed Windows app (no developer tools for users)

### 3.1 Verified upstream facts

- Package: `@earendil-works/pi-coding-agent`, version **1.10.0**, license **MIT**, `engines: {"node": ">=22.19.0"}`, `bin: {"pi": "dist/bundle/cli.js"}`, `main: ./dist/index.js`, exports `.` and `./rpc-entry`, `dist.unpackedSize: 25424320` bytes, `dist.fileCount: 1355`; 23 runtime dependencies (counted from the pinned `package.json` `dependencies` keys) including `@earendil-works/pi-*` packages, `quickjs-wasi`, `@silvia-odwyer/photon-node`, `jiti`, `yaml`, `undici` ([npm registry metadata](https://registry.npmjs.org/@earendil-works/pi-coding-agent/latest), [package.json](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/package.json)).
- Repo: `https://github.com/earendil-works/pi` ("AI agent toolkit … coding agent CLI"), MIT; latest release shown **v1.10.0** (released 11 Dec; 12 assets) ([repo](https://github.com/earendil-works/pi), [release](https://github.com/earendil-works/pi/releases/latest)). The README says "Pi requires Node.js 22.19 or newer", allows `npm install -g --ignore-scripts @earendil-works/pi-coding-agent`, and states macOS/Linux/Windows installers can install Node if needed ([Pi README](https://raw.githubusercontent.com/earendil-works/pi/main/README.md)).
- CLI flags relevant to Droid ([Pi CLI docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/cli.md)):
  - `--mode rpc` — "Read JSONL commands from stdin and write responses and events to stdout until shutdown".
  - `--provider` — restricts `--model` lookup to one provider; requires `--model`.
  - `--model` — exact/fuzzy id, accepts `provider/id` and optional `:<thinking>`.
  - `--session-id` — opens/creates session with ID (letters, numbers, `.`, `_`, `-`); cannot combine with `--session`, `--continue`, `--resume`.
  - `--thinking` — `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`.
  - `--offline` — equivalent to `PI_OFFLINE=1`, disables automatic network activity including model catalog refreshes.
- Environment variables ([Pi env docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/environment-variables.md)):
  - `PI_CODING_AGENT_DIR` — override config directory (default `~/.pi/agent`), overridden by `--agent-dir`.
  - `PI_CODING_AGENT_SESSION_DIR` — override session storage, overridden by `--session-dir`.
  - `PI_PACKAGE_DIR` — override package directory for Nix/Guix-style paths.
  - `PI_OFFLINE` — disable automatic startup network requests to `pi.dev`, including version checks and model catalog refreshes.
  - `PI_SKIP_VERSION_CHECK` — disable latest-version check only.
  - `PI_SELF_UPDATE_COMMAND` — command `pi update` runs; takes precedence over `selfUpdateCommand` setting.
  - `HTTP_PROXY`, `HTTPS_PROXY` — proxy outbound HTTP requests.
- Agent directory contents ([configuration docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/configuration.md)): `settings.json`, `models.json`, `auth.json`, `mcp.json`, `keybindings.json`, `AGENTS.md`, `SYSTEM.md`, `APPEND_SYSTEM.md`, `extensions/`, `skills/`, `prompts/`, `themes/`; project `.pi` resources load only after project trust.
- `models.json` schema ([models-configuration docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/models-configuration.md)): provider entries support `baseUrl`, `api` (e.g. `openai-completions`, `openai-responses`), `apiKey` (literal, `$NAME` env interpolation, or `!command`); model entries support `id`, `name`, `reasoning` (default false), `contextWindow` (default 128000), `maxTokens` (default 16384), `input` (`text`/`image`, default `["text"]`), `thinkingLevelMap`; schema `https://pi.dev/schemas/models.schema.json`. This matches every field `droid-engine:468-510` writes, so the Android per-turn `models.json` design can be preserved verbatim on Windows.
- **Windows-native behavior** ([Pi Windows docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/windows.md)):
  - Pi runs natively on Windows or inside WSL. Native Windows "uses Git Bash by default for Bash commands and can optionally expose PowerShell to the model."
  - Bash resolution order: `shellPath` in `~/.pi/agent/settings.json`, then Git Bash under `%ProgramFiles%`/`%ProgramFiles(x86)%`, then Git-for-Windows on `PATH`, then `bash.exe` on `PATH` (Cygwin/MSYS2/legacy WSL Bash). `windows.md` does not say what happens if no Bash exists; do not assume the bash tool works without Git Bash.
  - PowerShell tool (optional, native Windows only) uses `pwsh.exe` when available, then Windows PowerShell, launched with `-NoProfile -NonInteractive -ExecutionPolicy Bypass`; administrator-enforced execution policies can still take precedence.
  - Settings docs ([settings.md](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/settings.md)): `defaultTools` defaults to `read`, `bash`, `edit`, `write`; built-ins include `read`, `bash`, `powershell`, `edit`, `write`, `grep`, `find`, `ls`; swap with `["-bash", "+powershell", "+grep"]`; `shellPath` sets a custom shell; `sessionDir` sets sessions directory.
  - `windows.md` warns terminals that use old built-in conhost can misbehave; irrelevant to RPC mode, which uses stdio pipes, not a TTY UI.
- **Security/trust model** ([Pi security docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/security.md)): Pi assumes generated commands/code are untrusted and has no built-in sandbox; project trust gates project resources (`.pi/settings.json`, `.pi/mcp.json`, `.pi/extensions`, etc.) and in non-interactive modes with default `"ask"` skips them; `--approve`/`--no-approve` give one-time decisions. Project trust "does not make content or resulting actions safe". On Windows, Droid's own broker/permission layer (see `docs/audit/permissions_settings.md`) must be the security boundary, not Pi trust.

### 3.2 Bundling options evaluated

| Option | What it ships | Evidence | Assessment |
|---|---|---|---|
| **A. Portable Node.js + pinned Pi npm tree (recommended)** | Official Node.js Windows x64 zip (e.g. `node-v26.15.1-win-x64.zip`) + `node_modules` containing `@earendil-works/pi-coding-agent@1.10.0` and locked transitive deps | Node 26.15.1 is current LTS on 2026-12-20 and Windows zip SHA-256 is published; Node is MIT ([Node downloads](https://nodejs.org/en/download), [SHASUMS256](https://nodejs.org/dist/v26.15.1/SHASUMS256.txt), [Node LICENSE](https://github.com/nodejs/node/blob/main/LICENSE)); Pi requires Node >=22.19.0 and ships `dist/bundle/cli.js` ([registry](https://registry.npmjs.org/@earendil-works/pi-coding-agent/latest)) | Closest mirror of Android (`droid-install-engine:6-14,51-95`). No admin, no global install, no compiler. Can run `node.exe ...\cli.js --mode rpc ...` directly. Larger payload (Node + 1,355-file Pi package + deps). |
| **B. Pi standalone binary built from release source (Bun compile)** | `pi-windows-x64.zip`: `pi.exe`, `photon_rs_bg.wasm`, themes, interactive/export assets, docs/examples, and native prebuilds copied beside the exe | `scripts/build-binaries.sh` in `earendil-works/pi`: `bun build --compile --no-compile-autoload-bunfig --no-compile-autoload-dotenv --compile-autoload-package-json --target="$bun_target" ./dist/bun/cli.js ./src/utils/image-resize-worker.ts ./src/extensions/codemode/worker.ts`, `--platform windows-x64`, outputs `pi-windows-x64.zip`; Windows target outputs `pi.exe` and copies `native/.../prebuilds` beside it ([script](https://raw.githubusercontent.com/earendil-works/pi/main/scripts/build-binaries.sh)) | Removes separate Node runtime; still **not one file** (must bundle the whole output folder). Requires Bun in the release build environment (script assumes `bun` on `PATH`). Whether official prebuilt `pi-windows-x64.zip` assets are attached to releases could not be verified (release page asset list failed to load; 12 assets shown). Build from pinned release source in CI if used. |
| **C. Node Single Executable Application (SEA)** | `node.exe` with injected blob | Stability `1.1 - Active development`; "the process documented here is subject to change"; injected script cannot `require()` or dynamically `import()` filesystem modules by default; native addons need embedding as assets and writing to temp + `process.dlopen()`; VFS is read-only, cannot load native addons, incompatible with snapshot/code cache; Node binary version must exactly match blob ([Node SEA](https://nodejs.org/api/single-executable-applications.html)) | **Not recommended** for Pi: 1,355 files, WASM/WASM-bindgen assets, worker entrypoints, and native-ish dependencies would require nonstandard repackaging on an unstable API. |
| **D. Pi in-process TypeScript SDK under bundled Node** | A Droid Node bridge importing `createAgentSession` from `@earendil-works/pi-coding-agent` | SDK "embeds Pi in a Node.js or Bun process"; sessions persistent by default; tools/extensions configurable; `agent_settled` signals end ([SDK docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/sdk.md)) | Possible for a future optimization, but Android's source of truth is the RPC subprocess. Keeping `pi --mode rpc` preserves crash isolation, event translation, stall watchdog, and replay fixtures; prefer A (or B) + RPC for parity. |

### 3.3 Recommended architecture for Windows (Option A)

1. **Build-time staging (CI, not user machines).**
   - Download the pinned official Node Windows x64 zip and verify its SHA-256 (e.g. for 26.15.1: `d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e  node-v26.15.1-win-x64.zip` from [SHASUMS256](https://nodejs.org/dist/v26.15.1/SHASUMS256.txt)).
   - Create a staging `package.json` listing exactly `@earendil-works/pi-coding-agent@1.10.0` and a committed `package-lock.json`; run `npm ci --omit=dev --ignore-scripts` in that staging directory (`npm ci` requires a lockfile, errors if it does not match `package.json`, and never rewrites lockfiles — [npm ci docs](https://docs.npmjs.com/cli/v11/commands/npm-ci)). Android also uses `--ignore-scripts` (`droid-install-engine:66`).
   - Include Node's and Pi's license/notice files in the shipped bundle (Node MIT plus external component notices; Pi MIT) for the licensing report.
2. **Packaging in Tauri.**
   - Put the staged runtime and Droid's adapter entry script under `bundle.resources` (e.g. `pi-runtime/node/node.exe`, `pi-runtime/node_modules/...`, `pi-runtime/adapter.js`). Tauri's resources docs support directory/glob copies and object-form source→target mapping; Rust resolves with `app.path().resolve("pi-runtime/node/node.exe", BaseDirectory::Resource)` ([Tauri resources](https://tauri.app/develop/resources/)).
   - `bundle.externalBin` (sidecars) is an alternative but requires the binary on disk to carry a `-$TARGET_TRIPLE` suffix and requires `shell` plugin permissions for JS invocation ([Tauri sidecar](https://tauri.app/develop/sidecar/)). Resources + Rust `std::process::Command` avoids giving the webview shell-execute permissions.
3. **Process model.**
   - Rust host (or Rust-spawned Node bridge) spawns `node.exe <resource>/adapter.js` (or directly `node.exe .../node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js --mode rpc --provider droid-custom ...`) with per-turn env exactly as Android (`droid-engine:565-573,970-978`):
     - `PI_CODING_AGENT_DIR=<per-run dir>` containing `models.json` (0600 equivalent ACL, atomic rename) and `AGENTS.md`;
     - `PI_CODING_AGENT_SESSION_DIR=<app data>/pi/sessions` (shared, persistent);
     - `PI_OFFLINE=1` and `PI_SKIP_VERSION_CHECK=1` disable startup network checks; `PI_SELF_UPDATE_COMMAND` is documented in Pi env docs as the command `pi update` runs (a wrapper/override, not a documented disable switch; Droid must also never invoke `pi update`);
     - `DROID_PROVIDER_API_KEY` only when configured; otherwise omit and write dummy key `droid` in `models.json` (`droid-engine:508,972-978`).
   - Use `CREATE_NO_WINDOW` when spawning `node.exe` from the GUI host (Rust `std::os::windows::process::CommandExt::creation_flags`) to avoid console flashes; on Windows there is no POSIX process group/SIGTERM like Android, so use a Job Object (kill-on-close) or equivalent tree-kill to preserve Android's `SIGTERM`→2 s→`SIGKILL` and stall timeout semantics (`droid-engine:60-62,1002-1015,1066-1074`). These Windows mechanisms are implementation guidance; they are not claims from Android source.
   - Preserve the RPC transcript rules: write one prompt line, continuously drain stdout, split only on LF, close stdin on `agent_settled`, wait 5 s then terminate, delete the run dir, emit results for all failure paths (`droid-engine:1018-1087`).
4. **Adapter placement.** Port `droid-engine`'s `Pi` translator (lines 555-709), `pi_model_entry`/`pi_models_config` (468-510), session-id check (946), and watchdog to TypeScript (bundled with the Node bridge) or Rust. TypeScript can reuse Pi's `RpcClient`/types and lets one `npm ci` staging step provide both the Pi package and bridge dependencies; Rust-only avoids shipping an extra script but must re-implement JSONL parsing and model config. Either way, port the replayed fixtures `pi-new.jsonl`/`pi-error.jsonl` as regression tests.
5. **Windows tool configuration.**
   - **Keep `powershell` disabled until its gates are satisfied.** Do not add it to `defaultTools` in Phase 4 or earlier unless **both** (a) tool subprocesses are verified not to inherit `DROID_PROVIDER_API_KEY` and (b) the Droid permission broker/approval gate is effective (or an equivalent interim policy exists). Until then, seed Pi's per-run `settings.json` with `defaultTools` that removes `bash` and omits `powershell`. Once both gates are satisfied, add `powershell` (Pi settings docs example: `["-bash", "+powershell", "+grep"]`; built-ins also include `find`, `ls`) without requiring Git for Windows; confirm `powershell` tool events in the adapter (map `powershell` and its args/command to the Windows Bash/PowerShell step UI).
   - If a Bash-compatible tool is required for parity with Android's instructions, bundle a self-contained shell (e.g. portable Git Bash) and set `shellPath` explicitly; this adds size and third-party license obligations for the licensing inventory (`docs/audit/licensing.md`). Do not silently depend on a developer's Git installation.
   - Per-run working directory should be a Droid-owned directory (e.g. the chat workspace under app data) so project-level `.pi` resources are not discovered/trusted; Pi's non-interactive default trust `ask` skips protected project resources ([Pi security docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/security.md)).
6. **Credentials.** Keep the provider key out of `models.json`, installers, logs, and public repo; pass only via child env (`droid-engine:508,972-978`) after reading from Windows Credential Manager/DPAPI as required by the workflow and `docs/audit/permissions_settings.md`. Protect the per-run `models.json` and sessions directory with per-user ACLs rather than POSIX `0600`.
7. **No user-installed developer tools.** The installer bundles the runtime; Pi's own `pi update`, `npm`, and version checks are disabled; the app never invokes `npm`/`npx`/`irm|iex` on the user's machine. Tauri NSIS `currentUser` install needs no administrator rights (`%LOCALAPPDATA%`, [Tauri Windows installer](https://tauri.app/distribute/windows-installer/)).

### 3.4 Pi gaps / risks to track

- Pi v1.10.0 transitive dependency tree was not audited here; license/security review belongs to `docs/audit/licensing.md` and CI checks (`cargo deny`, `npm audit`, `cargo audit`) once a real lockfile exists.
- Pi's standalone Windows prebuilt release asset availability is unverified (§9).
- Pi on Windows defaults to Git Bash; if `powershell` is selected instead, Droid's agent prompt (`system.md`) and tool-step descriptions written for Android shell commands must be adapted for PowerShell syntax and Windows paths.
- Pi extension UI dialogs block until answered or timed out; Droid's adapter must decide policy (respond/cancel/avoid extensions) in Phase 4.
- Pi's SDK/CLI is actively versioned; pinning `1.10.0` matches Android:13, but upgrades must re-run RPC fixture tests.

---

## 4. Proposed stack validation: Tauri 2, React, TypeScript, Rust, WebView2, Windows runtime, CUA Driver

| Layer | Proposed | Verified requirements / facts | Verdict and notes |
|---|---|---|---|
| App shell | **Tauri 2** | Current Tauri docs: Windows requires MS C++ Build Tools (`Desktop development with C++`), WebView2, Rust MSVC toolchain, Node.js LTS for JS frontend ([prerequisites](https://tauri.app/start/prerequisites/)). Tauri dev repo: `tauri` `2.13.1`, workspace `rust-version = "1.92"` ([Cargo.toml](https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri/Cargo.toml), [workspace](https://raw.githubusercontent.com/tauri-apps/tauri/dev/Cargo.toml)). Latest release page is `tauri-driver v3.0.0-alpha.2` (13 Dec), body says "Pulled latest Tauri v2.13 changes" ([release](https://github.com/tauri-apps/tauri/releases/latest)). | **Validated.** Use Rust stable MSVC >= 1.92; target `x86_64-pc-windows-msvc`; x64 first. |
| UI | **React + TypeScript** | Tauri prerequisites list Node.js LTS for JS frontends; TypeScript `--noEmit` provides type checking without emitting output ([TS compiler options](https://www.typescriptlang.org/docs/handbook/compiler-options.html)). Tauri frontend unit tests can mock IPC via `@tauri-apps/api/mocks` with Vitest/jsdom without launching a webview ([Tauri mocking](https://tauri.app/develop/tests/mocking/)); Vitest `run` performs a single CI run ([Vitest CLI](https://vitest.dev/guide/cli.html)). | **Validated.** Recommended toolchain: Vite + ESLint + `tsc --noEmit` + Vitest; Tauri `frontendDist` points at built assets. |
| Native host | **Rust** | Rust stable + MSVC; Cargo lockfile flags `--locked` assert exact locked dependencies in CI ([cargo test docs](https://doc.rust-lang.org/cargo/commands/cargo-test.html)); rustfmt `--check` exits non-zero on diff ([rustfmt](https://github.com/rust-lang/rustfmt)); Clippy CI warning elevation documented ([Clippy usage](https://doc.rust-lang.org/clippy/usage.html)). Tauri supports Rust commands/events, `PathResolver`, and process spawning; Windows host must own broker, Job Objects, credential storage. | **Validated**; keep Rust as the privileged host/broker and avoid exposing shell execution to the webview (Tauri sidecar/permission docs emphasize explicit capabilities). |
| Renderer | **WebView2** | WebView2 supported OS: Windows 10 SAC 1709+, Windows 10 Enterprise LTSC 2015/2016/2019/2021, Windows 11; Server 2016+ ([WebView2 intro](https://learn.microsoft.com/en-us/microsoft-edge/webview2/)). Evergreen runtime automatically updated; included in Windows 11; vast majority of Windows 10 have it; bootstrapper ~2 MB online, standalone installer offline; fixed version binaries over 250 MB ([distribution](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)). Tauri docs: WebView2 installed on Windows 10 from 1803 onward and later; default Tauri `webviewInstallMode` is `{"type":"downloadBootstrapper","silent":true}` ([Tauri Windows installer](https://tauri.app/distribute/windows-installer/), [config ref](https://tauri.app/reference/config/)). Tauri default minimum WebView2 version config key exists (`bundle.windows.minimumWebview2Version`). | **Validated for Windows 10 1709+/11 x64.** Do not claim Windows 7/8.1 support despite Tauri's "Windows 7 and later" page text. Default bootstrapper is fine for online installers; use Tauri `offlineInstaller` (~127 MB) or `fixedRuntime` (~180 MB) only if offline support is required. WebDriver automation of WebView2/Tauri is supported on Windows ([Tauri WebDriver](https://tauri.app/develop/tests/webdriver/)). |
| Packaging | **NSIS setup.exe and/or MSI** | Tauri 2 produces MSI via WiX Toolset v3 or `-setup.exe` via NSIS; MSI only builds on Windows; VBSCRIPT required only if building MSI; NSIS `installMode` defaults to `currentUser` (no admin, `%LOCALAPPDATA%`); `perMachine`/`both` require admin ([Tauri Windows installer](https://tauri.app/distribute/windows-installer/), [config ref](https://tauri.app/reference/config/)). `bundle.targets` allowed values include `nsis` and `msi`, default `"all"` ([config ref](https://tauri.app/reference/config/)). Tauri bundler auto-downloads NSIS 3.13 (`NSIS_URL` pinned SHA-1) and WiX 3.14.1 (`WIX_URL` pinned SHA-256) when absent ([NSIS mod.rs](https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri-bundler/src/bundle/windows/nsis/mod.rs), [WiX mod.rs](https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri-bundler/src/bundle/windows/msi/mod.rs)). | **Validated.** Set `bundle.targets` explicitly. Ship NSIS per-user as default; MSI optional (needs VBSCRIPT; verify on runner before relying on it). Tauri also supports `bundle.windows.nsis.languages`, `installerHooks`, `wix.language`. |
| Native Windows runtime | PowerShell, files, processes, Windows APIs | Required by workflow draft (`.ccode/workflow-drafts/phase0-droid-windows.dwf.ts:335,405,419`) and `docs/audit/permissions_settings.md`; Pi on Windows can expose `powershell` tool ([Pi settings](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/settings.md)). | **Validated as Rust host + bundled Windows tools.** Droid's broker/broker boundary must gate CUA and native tools; Full Access must not bypass UAC. |
| Default engine | **Pi Agent (real, `@earendil-works/pi-coding-agent@1.10.0`)** | MIT; Node >=22.19.0; RPC mode; Windows support; packaged as in §3. | **Validated with managed portable Node bundling** (Option A) or Pi standalone Bun build (Option B). |
| CUA | **Official trycua/cua `cua-driver`** | `trycua/cua`: "Scale computer-use 2.0 with open-source drivers, cross-OS sandboxes, and benchmarks"; `cua-driver` is "Open-source (MIT) native GUI and browser automation for any agent", exposed over CLI, MCP, or typed SDKs; Windows supported with PowerShell installer `irm https://cua.ai/driver/install.ps1 | iex`; TypeScript SDK `@trycua/cua-driver` (client apps, not agents); optional `cua-perception` is AGPL-3.0-only; Cua Spaces/other parts are FSL-1.1-MIT ([trycua/cua](https://github.com/trycua/cua), [cua-driver README](https://raw.githubusercontent.com/trycua/cua/main/libs/cua-driver/README.md)). Windows e2e requires an interactive console or RDP session. | **Viable, but must be wrapped by Droid's single Desktop Controller + broker-owned tool interface**; **never bundle, install, or offer `cua-perception` (AGPL-3.0-only)** — this is an unconditional exclusion, not a legal-review-optional bundle; detailed integration belongs to `docs/architecture/desktop_control_manager.md`, `docs/architecture/permission_model.md`, and `docs/audit/cua_integration.md`. |

### 4.1 Tauri Windows bundle selection

- Use `bundle.targets: ["nsis"]` for the default release (smallest moving parts; no VBSCRIPT dependency; per-user install matches the "no admin to install" requirement). Add `"msi"` only if enterprise deployment requires MSI; if added, ensure VBSCRIPT is present on the Windows build runner and verify installer behavior.
- Keep `bundle.windows.webviewInstallMode` at default `downloadBootstrapper` for online installers; if an offline installer is ever required, Tauri docs list `offlineInstaller` (~127 MB) and `fixedRuntime` (~180 MB) options. Microsoft notes fixed-version runtimes are over 250 MB and need `icacls` grants on Windows 10 for unpackaged Win32 apps from Fixed Version 120+ ([WebView2 distribution](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)).
- `bundle.windows.nsis.installMode` default `currentUser` is the right default; avoid `perMachine` unless needed because it requires Administrator.
- Signing/updater configuration was not evaluated in this audit. Unsigned installers/signing certificates and Tauri updater keys must be decided before a public release; mark as an open item.

---

## 5. Recommended GitHub Actions Windows CI baseline

### 5.1 Runner facts (official, retrieved 2026-12-20)

- Labels available: `windows-latest`, `windows-2025`, `windows-2025-vs2026`, `windows-2022` (x64); `windows-11-arm`, `windows-11-vs2026-arm` (arm64). Public repository standard runners: Windows x64 4 CPU / 16 GB RAM / 14 GB storage; private repositories: 2 CPU / 8 GB RAM / 14 GB. Each job gets a new VM; Windows VMs run as administrators with UAC disabled ([GitHub-hosted runners reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)).
- Runner-images README: Windows Server 2025 labels `windows-latest`, `windows-2025`, `windows-2025-vs2026` (x64); Windows Server 2022 `windows-2022`; Windows 11 Arm64 `windows-11-arm` / `windows-11-vs2026-arm`; only latest 2 OS versions supported ([runner-images README](https://github.com/actions/runner-images/blob/main/README.md)). **Pin `windows-2025`**, not `windows-latest`, to avoid silent image migration when `-latest` advances.
- `windows-2025` image (version `20261213.363.1`, OS `10.0.26100 Build 34034`, Windows Server 2025) software observed in the image README:
  - Rust `1.100.1`, Cargo `1.100.1`, Clippy `0.1.100`, Rustfmt `1.11.0`, Rustup `1.29.3`;
  - Node.js `22.24.0` current, cached `22.24.0` and `24.24.0`, npm `10.9.9`, Yarn `1.22.22` (pnpm not listed);
  - Visual Studio Enterprise 2022 `17.14.37930.15` with NativeDesktop/ManagedDesktop etc.; MSVC `17.14.36510.44`; Windows SDK `10.0.26100.0`;
  - WiX Toolset `3.14.1.8722`; Git `2.56.1.windows.2` with Git Bash at `C:\Program Files\Git\bin\bash.exe`;
  - Microsoft Edge `159.0.4402.55`, Edge Driver `159.0.4402.55`, Chrome `159.0.8154.59`/Chrome Driver;
  - NSIS, Playwright, and WebView2 Runtime are not listed in the README's installed-software tables ([Windows2025-Readme](https://github.com/actions/runner-images/blob/main/images/windows/Windows2025-Readme.md)). Tauri's bundler downloads NSIS automatically; Tauri's WebView2 bootstrapper covers a missing runtime. Do not rely on preinstalled Rust/Node versions: pin them explicitly.
- Billing: standard GitHub-hosted runners are "free and unlimited on public repositories"; Windows 2-core private rate is `$0.010/min`; included compute is a dollar amount (Free `$12`, Pro `$18`, Team `$18`, Enterprise Cloud `$300` per month) ([Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)). `droid-windows` is public (`docs/audit/github_bootstrap.md:8-14`), so standard `windows-2025` jobs cost `$0`.
- Action versions observed on 2026-12-20 from official release pages: `actions/checkout` `v7.0.1`, `actions/setup-node` `v7.2.0`, `actions/upload-artifact` `v7.0.2`, `tauri-apps/tauri-action` `action-v1.0.1` (Tauri docs pipeline example uses `tauri-action@v1`) ([checkout](https://github.com/actions/checkout/releases/latest), [setup-node](https://github.com/actions/setup-node/releases/latest), [upload-artifact](https://github.com/actions/upload-artifact/releases/latest), [tauri-action](https://github.com/tauri-apps/tauri-action/releases/latest), [Tauri pipeline docs](https://tauri.app/distribute/pipelines/github/)). Pin actions to full-length commit SHAs per GitHub's hardening guidance rather than mutable tags; verify SHA origin, and note GitHub docs say Dependabot does not create alerts for SHA-pinned actions ([security hardening](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions), [Dependabot alerts](https://docs.github.com/en/code-security/dependabot/dependabot-alerts/about-dependabot-alerts)).

### 5.2 Workflow shape for `droid-windows`

Recommended triggers: `pull_request` targeting `main`, `push` to `main`, `workflow_dispatch`; optionally weekly `schedule` for dependency checks. Top-level `permissions: contents: read` (setting any permission sets unlisted ones to `none` — [workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idpermissions)); job-level elevation only where needed (e.g. `security-events: write` for CodeQL upload, `contents: write` only for a signed release job on protected refs). Use `concurrency` with `cancel-in-progress: true`. Do **not** use `pull_request_target` with checkout of PR code; GitHub docs warn that `pull_request_target` grants read/write `GITHUB_TOKEN` and that such workflows must not explicitly check out untrusted code ([security hardening](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions), [workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onpull_requesttarget)). Use `persist-credentials: false` on checkout (as the Android workflow does at `.github/workflows/build.yml:19-21`).

Suggested jobs:

1. **`repo-checks` (Phase 0–ready, runs now):** validate docs/YAML/markdown links or file presence; must not claim an app build. This keeps the Phase 0 PR green.
2. **`app` job (future, gated until app exists):** gate on a detection step such as checking `src-tauri/Cargo.toml` and `package.json` exist (or path filters) so the workflow passes now and runs real checks once Phase 1/2 lands. Do not fabricate pass results for absent app code.
   - `runs-on: windows-2025`, `timeout-minutes`, `defaults.run.shell: pwsh`.
   - **Toolchain setup:** checkout (SHA-pinned, `persist-credentials: false`); `actions/setup-node` with the pinned Node version (same major/minor used for bundled Pi runtime if feasible; `node-version-file`/exact version); enable npm cache keyed on lockfile; `dtolnay/rust-toolchain` stable with `components: clippy, rustfmt` (pin `@rev` or `@master` + `toolchain` input; note SHA pin must be from `master` history — [dtolnay/rust-toolchain](https://github.com/dtolnay/rust-toolchain)); `Swatinem/rust-cache@v2` **after** toolchain setup with `workspaces: "./src-tauri -> target"` ([rust-cache](https://github.com/Swatinem/rust-cache)).
   - **Lockfile installs:** frontend `npm ci` (requires `package-lock.json`; fails on mismatch — [npm ci](https://docs.npmjs.com/cli/v11/commands/npm-ci)); Rust commands all with `--locked` (`cargo test --workspace --locked` documented to fail if `Cargo.lock` missing or would change — [cargo test](https://doc.rust-lang.org/cargo/commands/cargo-test.html)); staging install for the bundled Pi runtime done in its own directory with committed lockfile and `--ignore-scripts`.
   - **Frontend checks:** `npm run lint` (ESLint), `npm run typecheck` (`tsc --noEmit`), `npm test -- --run` / `npx vitest run` (single run — [Vitest CLI](https://vitest.dev/guide/cli.html)), `npm run build` (Vite production build). Frontend unit tests can mock Tauri IPC with `@tauri-apps/api/mocks` without a webview ([Tauri mocking](https://tauri.app/develop/tests/mocking/)).
   - **Rust checks (in `src-tauri`):**
     - `cargo fmt --all -- --check` (exits 1 on diff — [rustfmt](https://github.com/rust-lang/rustfmt));
     - `cargo clippy --workspace --all-targets --locked -- -D warnings` (Clippy docs: `-- -D warnings` elevates warnings to errors; note the docs also mention since Cargo 1.97 the recommended alternative is `CARGO_BUILD_WARNINGS=deny`/`[build] warnings = "deny"`, which avoids cache invalidation — [Clippy usage](https://doc.rust-lang.org/clippy/usage.html));
     - `cargo test --workspace --locked`.
   - **Security/dependency checks:**
     - `npm audit --audit-level=high` (exit threshold controlled by `--audit-level`; requires lockfile — [npm audit](https://docs.npmjs.com/cli/v11/commands/npm-audit));
     - `cargo audit` against the RustSec Advisory Database ([cargo-audit](https://github.com/rustsec/rustsec/tree/main/cargo-audit));
     - `cargo deny check` for advisories/bans/licenses/sources ([cargo-deny](https://embarkstudios.github.io/cargo-deny/)) — also guards the GPL-3.0/MIT/AGPL policy in the licensing report;
     - `actions/dependency-review-action` on `pull_request` with `fail-on-severity` (supports public repos; requires `contents: read`, and `pull-requests: write` only if `comment-summary-in-pr` is enabled — [dependency-review-action](https://github.com/actions/dependency-review-action));
     - CodeQL for `javascript-typescript` and `rust` (CodeQL lists Rust editions 2021/2024 supported and requires rustup/cargo installed — [CodeQL supported languages](https://codeql.github.com/docs/codeql-overview/supported-languages-and-frameworks/)); enable Dependabot for `npm`, `cargo`, `github-actions` where policy allows.
   - **Compilation + installer generation:** Tauri CLI `npx tauri build --target x86_64-pc-windows-msvc --bundles nsis,msi --ci` (or `--bundles nsis` only). Tauri CLI supports `--target`, `--bundles`, `--ci` (`Skip prompting for values`), `--no-bundle`, `--debug` ([Tauri CLI reference](https://tauri.app/reference/cli/)); bundle formats are also set in `tauri.conf.json` (default targets `"all"`). Use `tauri-action@v1` if publishing releases; its README documents `args`, `projectPath`, `releaseName`, `releaseDraft`, `updaterJsonPreferNsis`, `uploadUpdaterJson`, `uploadWorkflowArtifacts`; the Tauri docs example builds Windows with `platform: windows-latest` ([Tauri pipeline docs](https://tauri.app/distribute/pipelines/github/), [tauri-action](https://github.com/tauri-apps/tauri-action)). For PR CI, `uploadWorkflowArtifacts: true` or a separate `upload-artifact` step is equivalent.
   - **Artifact upload:** `actions/upload-artifact` with `if-no-files-found: error`, uploading `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/*.exe` and (if built) `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/msi/*.msi` when building with `--target x86_64-pc-windows-msvc` (Cargo places `--target` output under `target/<triple>/release`; Tauri bundle output follows `target/<triple>/release/bundle/<format>/`; verify exact filenames once app code exists; if the workflow uses a target-aware recursive search, preserve the same bundle directories/patterns).
3. **Optional WebDriver job (later):** use Tauri's documented Windows recipe: install `msedgedriver` matching Edge via `msedgedriver-tool`, `cargo install tauri-driver --locked`, run the WebDriver suite on `windows-2025` directly (no Xvfb on Windows) ([Tauri WebDriver CI guide](https://tauri.app/develop/tests/webdriver/ci/)). Keep it separate from CUA GUI tests; see §6.
4. **Optional CUA protocol/integration job:** unit/integration tests with mocked screens/transport are runnable on `windows-2025`; actual GUI control tests require an interactive Windows session (see §6) and must be clearly separated.

### 5.3 Pinning and supply-chain notes

- Pin runner image label `windows-2025` (do not use `windows-latest`); pin action uses to full 40-char commit SHAs with version comments; use `permissions` least privilege; do not expose secrets to PR jobs.
- For a future signed release, follow the Android workflow's separation pattern: tests/lint run without signing material, signing secrets decoded only in a protected release job, signing files deleted afterward, `persist-credentials: false`, no direct pushes to `main` (`.github/workflows/build.yml:13-28,158-225,232-246`). Signing certificate acquisition and Tauri updater signing keys are open items, not part of this audit.
- Lockfiles (`package-lock.json`, `Cargo.lock`, Pi staging `package-lock.json`) must be committed; `npm ci` and Cargo `--locked` enforce them. Never let the bundled Pi version float to latest or run npm install at app runtime.

---

## 6. GitHub-hosted Windows runners: interactive GUI capability, test tiers, options and costs

### 6.1 What hosted runners provide

- Fresh Windows Server 2025 x64 VMs (`windows-2025`/`windows-latest`; 4 CPU/16 GB/14 GB public, 2 CPU/8 GB private), administrator account, UAC disabled, WinRM-free workflow execution; no documented RDP/console access or user-interactive session ([GitHub-hosted runners reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)).
- Preinstalled Rust/Node/VS/MSVC/Windows SDK/WiX/Git/Git Bash/Edge/Edge Driver/Chrome as listed in §5.1; NSIS is downloaded by Tauri's bundler; WebView2 Runtime is not listed in the image README but Tauri's default bootstrapper covers a missing runtime.
- **Tauri WebDriver tests are documented to run on Windows hosted runners directly** (no Xvfb): install matching `msedgedriver`, `cargo install tauri-driver --locked`, run tests; example matrix `[ubuntu-latest, windows-latest]` ([Tauri WebDriver CI](https://tauri.app/develop/tests/webdriver/ci/)). So app-level UI automation/WebView2 behavior can be exercised on hosted runners, at least with Tauri's official recipe.
- **Cua Driver explicitly requires more for GUI e2e on Windows:** "an interactive console or RDP session" and its repo script `.\scripts\ci\windows\run-rust-e2e.ps1 -RequireGui` ([cua-driver README](https://raw.githubusercontent.com/trycua/cua/main/libs/cua-driver/README.md)). Hosted runners do not guarantee a console/RDP session; trycua's canonical workflow runs on hosted `windows-latest` only when a strict per-run preflight proves an interactive desktop (`docs/audit/cua_integration.md:36, 260-270`). Droid must preflight per run and fail on Session 0 rather than assume hosted interactivity.
- A runner-images issue about `windows-11-arm` (ARM64) shows reporter's observation that GUI tests worked on `windows-latest` x64 but not ARM; a contributor stated the ARM session was still on `WinSta0` and interactive, but `SetForegroundWindow` failed on ARM ([actions/runner-images#14049](https://github.com/actions/runner-images/issues/14049)). This reinforces that x64 `windows-2025` is the better hosted target for UI automation, and that foreground-activation behavior differs across images.

### 6.2 Test tiers: what can and cannot be validated there

| Tier | Runnable on `windows-2025` hosted? | Evidence / notes |
|---|---|---|
| Compile/lint/typecheck/unit tests; Rust backend tests with mock runtime; Tauri mock IPC frontend tests | **Yes** | Tauri mock runtime executes no native webview libraries; unit/integration testing supported ([Tauri testing](https://tauri.app/develop/tests/), [mocking](https://tauri.app/develop/tests/mocking/)) |
| Pi protocol translation tests with recorded JSONL; mocked model endpoint/provider; installer silent install/bundle layout checks | **Yes** | Pure Node/Rust tests; recorded fixtures already exist (`app/src/test/resources/engines/pi-*.jsonl`); no display needed |
| Tauri/WebView2 WebDriver smoke tests | **Yes, per Tauri's official CI guide** | `msedgedriver` + `tauri-driver` on Windows hosted runner ([Tauri WebDriver CI](https://tauri.app/develop/tests/webdriver/ci/)) |
| Real CUA Driver GUI background/foreground automation (`cua-driver` Windows e2e) | **Conditional: only when a per-run preflight proves an interactive session (Session 1+, `WinSta0`, active input desktop); otherwise No** | `cua-driver` README `-RequireGui` note; trycua's canonical hosted workflow runs only after strict preflight (`docs/audit/cua_integration.md:36, 260-270`); hosted runner reference does not guarantee console/RDP. UAC/standard-user boundary tests remain manual |
| Foreground focus stealing/approval, `SetForegroundWindow`, Take Control handoff with a human, UAC secure desktop, standard-user (non-admin) token boundaries | **No** | Hosted Windows VMs run as administrator with UAC disabled ([GitHub docs](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)); no human at console |
| Windows 11 x64 desktop shell fidelity (Store/UWP apps, Notepad/Paint/Explorer differences), GPU hardware-accelerated rendering, multi-monitor/DPI, audio output/mic, notification center | **No / unverified** | Standard `windows-2025` is Windows Server 2025 x64, not Windows 11 desktop; the only Windows 11 hosted image is `windows-11-arm` (ARM64); there is no interactive console/RDP or physical display/audio hardware in a hosted VM; GPU acceleration is listed only for paid larger runners (Tesla T4) |
| GPU/CUDA-ish rendering tests | **Only on paid larger GPU runner** | Larger runner Windows GPU config: 4 CPU, 1× Tesla T4, 28 GB RAM, 16 GB VRAM, 176 GB SSD ([larger runners reference](https://docs.github.com/en/actions/reference/runners/larger-runners)) |
| Nested virtualization/Hyper-V tests | **Not officially supported** | "While nested virtualization is technically possible while using runners, it is not officially supported" ([about hosted runners](https://docs.github.com/en/actions/using-github-hosted-runners/about-github-hosted-runners)) |
| Signed installer SmartScreen/first-run UX, real provider API calls | **No** (no signing secrets in PR; no provider keys) | Use synthetic mocked providers; keep signing/provider tests in protected manual/release steps |

### 6.3 Options and official costs (no self-hosted runner installed here)

| Option | What it gives | Official cost basis | Fit |
|---|---|---|---|
| **GitHub-hosted `windows-2025` standard** | Windows Server 2025 x64, 4 CPU/16 GB; CI build, unit, WebDriver; no interactive console/RDP | Free and unlimited on public repositories; private Windows 2-core `$0.010/min` after included compute ([billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)) | Default CI for this public repo: **$0** |
| **GitHub larger runners (Windows)** | 4–96 vCPU x64/arm64; optional GPU (Windows 4-core GPU); GitHub-owned Windows Server 2025 or partner "Base Windows 11 Desktop" Azure Marketplace image for 4-vCPU Windows; still hosted VM with no documented console/RDP | Team/Enterprise Cloud orgs only; credit card required; **billed for public repos**; Windows x64 per-minute: 4-core `$0.022`, 8-core `$0.042`, 16-core `$0.082`, 32-core `$0.162`, 64-core `$0.322`, 96-core `$0.552`; Windows 4-core GPU `$0.102`; minutes rounded up to nearest whole minute ([runner pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing), [larger runners](https://docs.github.com/en/actions/reference/runners/larger-runners)) | Paid acceleration/GPU or Windows 11 desktop image; not a substitute for an interactive CUA session unless a visible/console session is otherwise available |
| **Cloud Windows VM + ephemeral GitHub self-hosted runner or manual RDP** | Real interactive console/RDP, standard-user vs admin, Windows 11 (client) desktop, audio/display devices if configured | Hourly Azure/AWS Windows VM rate plus license (Windows Server/Windows client images include OS license); official pricing pages render region/instance prices dynamically and no fixed quote was captured ([Azure Windows VM pricing](https://azure.microsoft.com/en-us/pricing/details/virtual-machines/windows/), [AWS EC2 on-demand](https://aws.amazon.com/ec2/pricing/on-demand/)). GitHub docs recommend self-hosted runners only for private repositories because public-repo forks can run dangerous code; environment approvals do not isolate self-hosted runners ([add runners](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/add-runners), [security hardening](https://docs.github.com/en/security-for-github-actions/security-guides/security-hardening-for-github-actions)) | Best for Phase 1 CUA PoC/acceptance; use a disposable cloud VM, never install on the user's PC; do not attach it to untrusted PRs |
| **Local/manual Windows 11 x64 machine or Hyper-V/Windows Sandbox VM** | True interactive desktop, real user approval, UAC, foreground/background, audio, DPI, multi-monitor; manual/recorded acceptance tests | No CI cost; requires a Windows 11 x64 environment and human tester; not part of hosted CI | Mandatory for real CUA/foreground approval and UX acceptance; document as manual test matrix |
| **Third-party device farm/remote desktop services** | Managed interactive Windows machines | Not researched/priced here (no official source retrieved) | Not recommended to assume without a quote |

**Bottom line for the plan:** CI on `windows-2025` proves compilation, bundle creation, unit/integration tests, mocked IPC, Pi RPC translation, and Tauri WebDriver smoke tests at `$0` for this public repo. Real CUA GUI background/foreground tests may run on hosted `windows-2025` only after a strict per-run interactive-session preflight (Session 1+, `WinSta0`, active input desktop) passes; if the preflight fails, the GUI job fails and acceptance moves to a disposable cloud Windows VM (paid hourly, not installed on the user's PC) and/or local manual Windows 11 testing. UAC/standard-user/human-takeover/hardware checks are always manual/cloud-VM. Do not claim CUA GUI tests passed in GitHub Actions unless the specific job's preflight passed on that commit.

---

## 7. CodeRabbit configuration schema (verified from official docs)

### 7.1 Current version and selection

- Official docs distinguish **V2** and **V3**:
  - V3 applies to "hosted reviews of GitHub Cloud repositories on CodeRabbit Cloud" and is selected by `version: 3` in `.coderabbit.yaml`/`.coderabbit.yml` (or `.coderabbit.config.ts`, but YAML wins).
  - A file that omits `version` or declares `version: 2` uses V2. V2 remains documented for central configuration, other Git hosting platforms, and self-hosted CodeRabbit.
  - `version: 3` must be a number (quoted `"3"` or other values are version errors).
  - V3 treats unknown/misspelled/moved keys as errors at every nesting level; V2 only warned on unknown keys.
  - The schema URL comment does not select a configuration version; `version: 3` does. V3 schema: `https://www.coderabbit.ai/integrations/schema.v3.json` (also docs link `https://docs.coderabbit.ai/schema/schema.v3.json`); V2 schema: `https://www.coderabbit.ai/integrations/schema.v2.json`.
  Sources: [Configure CodeRabbit](https://docs.coderabbit.ai/guides/configure-coderabbit.md), [V3 reference](https://docs.coderabbit.ai/reference/configuration-v3.md), [V2 reference](https://docs.coderabbit.ai/reference/configuration.md), [V3 JSON schema](https://www.coderabbit.ai/integrations/schema.v3.json).
- File naming: `.coderabbit.yaml` at repo root; `.coderabbit.yml` behaves the same, `.coderabbit.yaml` wins if both exist; YAML wins over `.coderabbit.config.ts` ([configure guide](https://docs.coderabbit.ai/guides/configure-coderabbit.md)).

### 7.2 V3 structure (from schema.v3.json and V3 reference)

Top-level keys: `version` (required, `const: 3`), `language` (default `en-US`), `inheritance` (bool, default `false`), `reviews`, `fun`. Top-level and nested `reviews` objects set `additionalProperties: false`.

`reviews` sections: `behavior`, `auto_review`, `output`, `tools`.

- **`reviews.behavior`**:
  - `profile`: `quiet | chill | assertive`, default `chill`;
  - `path_filters`: array of glob strings, leading `!` excludes;
  - `auto_approvals`: default `{enabled: false, approve_on_skipped_review: false, allow_author_approval: true, override_requested_reviewers_only: false}`; limits `max_merge_risk`/`max_security_risk` (`minimal|low|moderate|high|critical`); `overrides[]`;
  - `merge_risk_instructions`: string, max 32000 — "Describe what makes a pull request more or less risky to merge in this codebase";
  - `security_risk_instructions`: string, max 3000 — "Describe facts about your system that affect security risk";
  - `code_guidelines`: `{enabled: true, filePatterns: [...]}`; `filePatterns` entries are strings or objects requiring both `files` ("Comma-separated glob patterns for guideline files") and `applyTo` ("Comma-separated glob patterns for files these guidelines applies to"); custom patterns add on top of defaults (`**/AGENTS.md`, `**/CLAUDE.md`, `.github/copilot-instructions.md`, etc.); `applyTo` replaces each guideline's own scope ([code guidelines](https://docs.coderabbit.ai/knowledge-base/code-guidelines.md));
  - `multi_repo_analysis`: `automatic_linking_mode` (`auto|enabled|disabled`, default `disabled`), `linked_repositories[]` (`repository`, `instructions` max 2000);
  - `status`: `progress_updates` (default true), `fail_on_error` (default false).
- **`reviews.auto_review`**: `enabled` (default true), `description_keyword`, `incremental_review` (default true; V2 name was `auto_incremental_review`), `pause_after_reviewed_commits` (default 5), `labels` (`!` excludes), `drafts` (default false), `base_branches` (regex array).
- **`reviews.output`**: `review_info` (true), `review_details` (false), `agent_fixes` (true), `summary` `{placement: off|description|walkthrough, placeholder, instructions}`, `walkthrough` `{collapse: true, review_status: true, changed_files_summary: true, related_issues: true, related_prs: true}`, `chat.allow_non_org_members` (true), `metadata.labels` `{mode: off|suggest|apply, instructions, mutually_exclusive_groups}`, `metadata.reviewers` `{mode, assign_on_drafts: true, instructions}`.
- **`reviews.tools`**: each tool `{enabled: true}`; relevant ones include `eslint`, `clippy`, `actionlint`, `zizmor`, `gitleaks`, `trufflehog`, `osvScanner`, `semgrep`, `checkov`, `trivy`, `markdownlint`, `yamllint`, `psscriptanalyzer`, `reactDoctor`, `ast-grep`, `biome`. Unknown tool names are schema errors (object is `additionalProperties: false`).
- **`fun`**: `tone_instructions` (max 250), `in_progress_fortune` (false), `art` (false).

**Removed/moved in V3 (important for the writer):**

| V2 location | V3 location |
|---|---|
| `reviews.path_instructions` (array of `{path, instructions}` max 20000) | Markdown files in `.coderabbit/instructions/*.md` with front matter `id` and `paths` glob list, body = instructions |
| `reviews.pre_merge_checks.custom_checks` | Markdown files in `.coderabbit/pre-merge-checks/*.md` with front matter `id`, `name`, `paths`, `mode` (migration example: `warning`), `report: platform`, body = pass/fail policy |
| `tone_instructions` | `fun.tone_instructions` |
| `reviews.profile`, `reviews.path_filters` | `reviews.behavior.profile`, `reviews.behavior.path_filters` |
| `knowledge_base.code_guidelines` | `reviews.behavior.code_guidelines` |
| `reviews.review_progress` + `reviews.commit_status` | `reviews.behavior.status.progress_updates` |
| `reviews.fail_commit_status` | `reviews.behavior.status.fail_on_error` |
| `reviews.high_level_summary*` | `reviews.output.summary.*` |
| `reviews.auto_review.auto_incremental_review` | `reviews.auto_review.incremental_review` |

Source: [Migrate to V3](https://docs.coderabbit.ai/configuration/guides/migrate-to-v3.md). The V3 reference has **no** `pre_merge_checks` key; the migration guide says a V3 file containing `pre_merge_checks` anywhere causes a configuration error, and V3 disables built-in title/description/docstrings/issue-assessment checks even if a V2 parent enabled them; replace with `.coderabbit/pre-merge-checks/` docs and test on both passing and failing PRs. Custom check front matter example from that guide:

```markdown
---
id: currency-tests
name: Currency test coverage
paths:
  - "src/payments/**"
mode: warning
report: platform
---
Pass if changes to currency calculations include tests for rounding and negative amounts. Fail if either case is missing.
```

And path instructions example (guide file `.coderabbit/instructions/currency.md`):

```markdown
---
id: currency
paths:
  - "src/payments/**"
---
Keep monetary amounts in integer cents. Flag calculations that mix cents with decimal currency amounts.
```

- V2 still works and `reviews.path_instructions` is valid there (`path` glob + `instructions`, max 20,000 chars) ([V2 reference](https://docs.coderabbit.ai/reference/configuration.md)); the V2 reference is not marked deprecated. For a new GitHub Cloud repo, prefer V3, but either is valid; do not mix V2 keys into a V3 file.

### 7.3 Recommended `.coderabbit.yaml` baseline for `droid-windows` (V3)

This is a schema-verified skeleton for the infra writer; it has not been run through CodeRabbit (no PR yet). The project-specific review instructions covering security/permission boundaries, Windows process management, CUA background/foreground behavior, data persistence/migration, resource usage, UI consistency, accessibility, error handling, and tests/regressions should live in `.coderabbit/instructions/*.md` (V3), not in YAML `path_instructions`:

```yaml
# yaml-language-server: $schema=https://www.coderabbit.ai/integrations/schema.v3.json
version: 3
language: en-US
inheritance: false
reviews:
  behavior:
    profile: chill
    path_filters:
      - "**/*"
      - "!**/node_modules/**"
      - "!**/target/**"
      - "!**/dist/**"
      - "!**/package-lock.json"
    auto_approvals:
      enabled: false
    security_risk_instructions: |
      Windows desktop app with a local agent runtime and CUA automation. Treat
      permission/approval bypasses, UAC workarounds, credential leaks, command
      injection, unsafe CUA foreground/background control, installer/bundled-runtime
      supply-chain changes, and destructive filesystem actions as high risk.
  auto_review:
    enabled: true
    drafts: false
    incremental_review: true
    base_branches:
      - "main"
  output:
    review_info: true
    review_details: false
  tools:
    actionlint:
      enabled: true
    clippy:
      enabled: true
    eslint:
      enabled: true
    markdownlint:
      enabled: true
    osvScanner:
      enabled: true
    gitleaks:
      enabled: true
fun:
  tone_instructions: "Be precise, cite evidence, and flag security or permission regressions."
```

Then add `.coderabbit/instructions/` Markdown files, for example:
- `security-permissions.md` with `paths: ["**/*"]` covering permission boundaries, UAC, credential handling (Credential Manager/DPAPI), CUA broker approval, and no secrets in the public repo;
- `windows-runtime.md` with `paths: ["src-tauri/**", "**/*.rs", "**/*.ps1"]` covering process management (no orphaned node/Pi/CUA children, Job Objects, no console windows, path quoting, PowerShell vs Bash);
- `cua.md` with `paths: ["**/*cua*", "src/**", "src-tauri/**"]` covering background-first automation, foreground approval, emergency stop, Take Control semantics, never bypassing UAC, interaction with physical mouse/keyboard;
- `frontend.md` with `paths: ["src/**/*.{ts,tsx,css}"]` covering Droid UI identity, responsive desktop layout, accessibility, error/loading/empty states;
- `tests-regressions.md` with `paths: ["**/*test*", "**/*.spec.*", ".github/workflows/**"]` covering regression tests, mocked IPC, Pi RPC fixtures, no unrun-build claims.

Notes:
- `path_filters` positive/negative globs control which files are reviewed; `reviews.behavior.code_guidelines` auto-discovers `AGENTS.md`/`CLAUDE.md`/`.claude/rules/**/*.md` by default, so a project `AGENTS.md` or `.claude/rules/*.md` with front matter `paths` will also be picked up ([code guidelines](https://docs.coderabbit.ai/knowledge-base/code-guidelines.md)). Keep one source of truth to avoid duplicate/conflicting instructions.
- `auto_approvals.enabled` stays `false` so CodeRabbit never auto-approves; this matches the mandatory human review rule.
- If switching to V2 instead: omit `version` (or `version: 2`), put profile/path_filters/auto_review at `reviews.*`, `path_instructions` under `reviews`, and `poem`/`high_level_summary`/`review_status`/`commit_status` etc. under `reviews` (see §7.2 and [V2 reference](https://docs.coderabbit.ai/reference/configuration.md)). Do not combine the two shapes.

### 7.4 Verification limitations

- CodeRabbit's review service was not invoked (no PR in this audit); schema validity is based on the official V3 reference and published V3 JSON schema retrieved 2026-12-20. Validate the final `.coderabbit.yaml` and `.coderabbit/instructions/*.md` against `https://www.coderabbit.ai/integrations/schema.v3.json` before relying on it.
- Whether the CodeRabbit GitHub App is installed/authorized on `deutche042-ctrl/droid-windows` was not checked (that is a PR-monitor concern, see `docs/audit/github_bootstrap.md` and the workflow draft).

---

## 8. Actionable recommendations and open questions

1. **Write `WINDOWS_ARCHITECTURE.md` / `PORTING_DECISIONS.md` with Pi runtime option A as the baseline** (portable Node.js Windows x64 zip + locked Pi npm tree as Tauri resources; Rust host spawns Node adapter/Pi RPC with per-turn env; port `droid-engine` Pi translator and fixtures). Document option B (Pi Bun-compiled standalone) as a fallback and option C (Node SEA) as rejected.
2. **Target Windows 10 (1803+ for preinstalled WebView2; 1709+ is WebView2's support floor) and Windows 11, x64 first.** Record the Tauri prerequisites "Windows 7+" discrepancy and choose Windows 10 1709+ minimum explicitly.
3. **Use NSIS per-user (`currentUser`) as primary installer; MSI optional.** Configure `bundle.targets` explicitly; keep default `downloadBootstrapper`; verify VBSCRIPT if MSI is added. Decide code signing/updater strategy before release.
4. **Adopt the CI baseline in §5:** pinned `windows-2025`; SHA-pinned actions; `permissions: contents: read`; `npm ci`; lint/typecheck/Vitest run; `cargo fmt --check`, Clippy with warnings denied, `cargo test --workspace --locked`; `npm audit`, `cargo audit`, `cargo deny`, dependency-review, CodeQL; build + NSIS/MSI via Tauri; upload artifacts; Phase 0 gating so the workflow is green now without faking an app build.
5. **State the testing boundary honestly:** hosted `windows-2025` can run build/unit/mock/Tauri WebDriver tests; CUA Driver real GUI background/foreground tests run there only when a strict per-run preflight proves an interactive desktop (Session 1+, `WinSta0`, active input desktop), and the job must fail rather than skip on Session 0. UAC/standard-user boundary, human Take Control, hardware/desktop-shell checks remain manual/cloud-VM. When hosted preflight fails, use a disposable cloud Windows VM (hourly cost, no self-hosted runner on the user's PC, never attached to public PRs) and/or local Windows 11 manual tests for Phase 1 PoC acceptance. Larger runner rates and constraints are documented in §6.3 if paid hosted acceleration or a Windows 11 desktop image is needed.
6. **Write `.coderabbit.yaml` in V3** with `version: 3` and `.coderabbit/instructions/*.md` for project-specific rules; keep auto-approvals disabled; validate against the V3 schema.
7. **Open questions / gaps not verified in this audit:**
   - Pi v1.10.0 prebuilt Windows release assets: release page listed 12 assets but the asset list did not load; whether `pi-windows-x64.zip` is published cannot be confirmed from this session. Building from pinned release source via `scripts/build-binaries.sh` is documented, but requires Bun (not verified on `windows-2025` image).
   - Node 26.15.1 is the current LTS on 2026-12-20; whether the team pins Node 26.15.1 or another LTS (>=22.19.0 for Pi) is a decision; runtime/CI Node versions must be kept aligned.
   - Whether VBSCRIPT is enabled on the `windows-2025` image (needed for WiX MSI `light.exe`) was not verified; NSIS avoids it.
   - WebView2 Runtime is not listed in the `Windows2025-Readme` installed-software tables; Tauri's default bootstrapper should install it, but a WebDriver/Tauri app smoke test on the runner should confirm.
   - Azure/AWS hourly Windows VM prices render dynamically and were not captured; budget from official pricing pages, not from this document.
   - Code signing, Tauri updater signing, and SmartScreen behavior were not researched.
   - No build, lint, typecheck, unit test, installer generation, or GitHub Actions run was executed; the repository has no Windows app code in Phase 0.

---

## 9. Sources

**Android reference (read-only, paths relative to `<android-reference>`)**
- `app/src/main/java/com/adetkov/droid/Engine.kt:16-47` — engines, Pi default, session-id/model regexes.
- `app/src/main/java/com/adetkov/droid/Setup.kt:135,185,315-345` — Pi default, preferred list, light install `DROID_SKIP_CLAUDE=1`.
- `app/src/main/assets/setup/bin/droid-engine:1-16,54-63,468-538,555-729,931-1115` — Python adapter, Pi RPC command/config/events/watchdog.
- `app/src/main/assets/setup/bin/droid-install-engine:6-14,17-95` — Node 22.19+ and `@earendil-works/pi-coding-agent@1.10.0` install.
- `app/src/main/assets/setup/install.sh:7-10,72,90,92-115` — script deployment, Python, engine update loop.
- `README.md:33-37,66-67,85-89,139-154,156-177`; `docs/how-it-works.md:16-21,76-86,165-175` — fork Pi behavior, build, CI, engine table.
- `.github/workflows/build.yml:13-28,158-246` — existing CI separation of unsigned checks and signed release.
- Workspace: `docs/audit/github_bootstrap.md`, `docs/audit/permissions_settings.md`, `.ccode/workflow-drafts/phase0-droid-windows.dwf.ts`.

**Official web sources (retrieved 2026-12-20)**
- Tauri: [prerequisites](https://tauri.app/start/prerequisites/), [Windows installer](https://tauri.app/distribute/windows-installer/), [pipeline/GitHub Actions](https://tauri.app/distribute/pipelines/github/), [config reference](https://tauri.app/reference/config/), [CLI reference](https://tauri.app/reference/cli/), [sidecar](https://tauri.app/develop/sidecar/), [resources](https://tauri.app/develop/resources/), [tests](https://tauri.app/develop/tests/), [mocking](https://tauri.app/develop/tests/mocking/), [WebDriver](https://tauri.app/develop/tests/webdriver/), [WebDriver CI](https://tauri.app/develop/tests/webdriver/ci/), [tauri-action](https://github.com/tauri-apps/tauri-action), [tauri-action latest](https://github.com/tauri-apps/tauri-action/releases/latest), [Tauri workspace Cargo.toml](https://raw.githubusercontent.com/tauri-apps/tauri/dev/Cargo.toml), [tauri crate Cargo.toml](https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri/Cargo.toml), [NSIS bundler source](https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri-bundler/src/bundle/windows/nsis/mod.rs), [WiX bundler source](https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri-bundler/src/bundle/windows/msi/mod.rs), [latest release](https://github.com/tauri-apps/tauri/releases/latest).
- WebView2: [introduction/supported OS](https://learn.microsoft.com/en-us/microsoft-edge/webview2/), [distribution](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution).
- Pi: [repo](https://github.com/earendil-works/pi), [README](https://raw.githubusercontent.com/earendil-works/pi/main/README.md), [npm registry metadata](https://registry.npmjs.org/@earendil-works/pi-coding-agent/latest), [package.json](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/package.json), [CLI docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/cli.md), [RPC docs](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/rpc.md), [RPC extension UI](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/rpc-extension-ui.md), [environment variables](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/environment-variables.md), [configuration](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/configuration.md), [settings](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/settings.md), [models configuration](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/models-configuration.md), [SDK](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/sdk.md), [Windows](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/windows.md), [security](https://raw.githubusercontent.com/earendil-works/pi/main/packages/coding-agent/docs/security.md), [standalone build script](https://raw.githubusercontent.com/earendil-works/pi/main/scripts/build-binaries.sh), [latest release](https://github.com/earendil-works/pi/releases/latest).
- Node.js: [downloads](https://nodejs.org/en/download), [v26.15.1 SHASUMS256](https://nodejs.org/dist/v26.15.1/SHASUMS256.txt), [LICENSE](https://github.com/nodejs/node/blob/main/LICENSE), [single executable applications](https://nodejs.org/api/single-executable-applications.html).
- CUA: [trycua/cua](https://github.com/trycua/cua), [cua-driver README](https://raw.githubusercontent.com/trycua/cua/main/libs/cua-driver/README.md).
- GitHub Actions: [GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners), [about hosted runners](https://docs.github.com/en/actions/using-github-hosted-runners/about-github-hosted-runners), [larger runners](https://docs.github.com/en/actions/reference/runners/larger-runners), [actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [runner pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing), [security hardening](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions), [workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax), [add self-hosted runners](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/add-runners), [runner-images README](https://github.com/actions/runner-images/blob/main/README.md), [Windows2025-Readme](https://github.com/actions/runner-images/blob/main/images/windows/Windows2025-Readme.md), [runner-images issue #14049](https://github.com/actions/runner-images/issues/14049), [checkout](https://github.com/actions/checkout/releases/latest), [setup-node](https://github.com/actions/setup-node/releases/latest), [upload-artifact](https://github.com/actions/upload-artifact/releases/latest), [dtolnay/rust-toolchain](https://github.com/dtolnay/rust-toolchain), [Swatinem/rust-cache](https://github.com/Swatinem/rust-cache), [dependency-review-action](https://github.com/actions/dependency-review-action), [CodeQL supported languages](https://codeql.github.com/docs/codeql-overview/supported-languages-and-frameworks/), [Dependabot alerts](https://docs.github.com/en/code-security/dependabot/dependabot-alerts/about-dependabot-alerts).
- Build/test tools: [npm ci](https://docs.npmjs.com/cli/v11/commands/npm-ci), [npm audit](https://docs.npmjs.com/cli/v11/commands/npm-audit), [cargo test](https://doc.rust-lang.org/cargo/commands/cargo-test.html), [rustfmt](https://github.com/rust-lang/rustfmt), [Clippy usage](https://doc.rust-lang.org/clippy/usage.html), [cargo-audit](https://github.com/rustsec/rustsec/tree/main/cargo-audit), [cargo-deny](https://embarkstudios.github.io/cargo-deny/), [Vitest CLI](https://vitest.dev/guide/cli.html), [TypeScript compiler options](https://www.typescriptlang.org/docs/handbook/compiler-options.html).
- CodeRabbit: [configure guide](https://docs.coderabbit.ai/guides/configure-coderabbit.md), [V3 reference](https://docs.coderabbit.ai/reference/configuration-v3.md), [V2 reference](https://docs.coderabbit.ai/reference/configuration.md), [migrate to V3](https://docs.coderabbit.ai/configuration/guides/migrate-to-v3.md), [code guidelines](https://docs.coderabbit.ai/knowledge-base/code-guidelines.md), [schema.v3.json](https://www.coderabbit.ai/integrations/schema.v3.json), [schema.v2.json](https://www.coderabbit.ai/integrations/schema.v2.json).
- Pricing pages (dynamic, no fixed quote captured): [Azure Windows VM pricing](https://azure.microsoft.com/en-us/pricing/details/virtual-machines/windows/), [AWS EC2 on-demand pricing](https://aws.amazon.com/ec2/pricing/on-demand/).
