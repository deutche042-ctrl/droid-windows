# Porting Decisions — Droid for Windows

Date: 2026-12-20
Status: Phase 0 architecture decision record (documentation only). No Windows application code exists yet.
Repository: `deutche042-ctrl/droid-windows` (public; Phase 0 work on branch `phase-0/repository-and-audit`; see `docs/audit/github_bootstrap.md:6-14`, `docs/audit/starting_state.md:19`).
Android reference (read-only, never modified): `<android-reference>` at `345d42c63c0235076f3a9ce1a7a80200e0c750f2` (`docs/audit/starting_state.md:10`; `android:README.md:24,28` records Android 12+ only).

This record decides, for each porting area, the direction the Windows port follows, the alternatives rejected, the consequences, and the decisions still open. It is written from the Phase 0 audit notes and selected Android source lines only. Nothing was built, installed, or executed for this document; upstream facts are cited through the audit notes that retrieved them on 2026-12-20, and the pinned upstream `move_cursor.rs`, Pi `package.json`, and Pi environment-variable docs noted below were re-read at the same pinned SHAs for this revision.

---

## 1. How to read this document

### 1.1 Status labels

| Status | Meaning |
|---|---|
| **Accepted (Phase 0 baseline)** | The direction Phase 1+ work follows unless a later ADR supersedes it. |
| **Accepted, with named fallback** | Accepted primary choice; a specific alternative is pre-approved only if a named check fails. |
| **Proposed — pending Phase 1 PoC** | Not ratified. Acceptance criteria are named in the ADR; the fallback is chosen only after the PoC records the exact failure. |
| **Accepted; sub-items open** | Main decision is fixed; the remaining questions are listed in §6. |

### 1.2 Evidence keys

- `docs/audit/*.md` — workspace audit notes written 2026-12-20 from the Android reference and upstream documentation.
- `android:<path>:<line>` — path relative to the Android reference root `<android-reference>/`.
- `ci.yml:<line>` — `.github/workflows/ci.yml` in this repository.
- `file:line` with no prefix — file in this repository.
- Upstream URLs are cited through the audit notes; their citation indexes are `docs/audit/windows_platform_ci.md:435-456` and `docs/audit/cua_integration.md:476-550`.

### 1.3 What was read for this document

- All eleven notes in `docs/audit/` (`agent_sessions_providers.md`, `android_architecture.md`, `cua_integration.md`, `design_assets.md`, `github_bootstrap.md`, `licensing.md`, `memory_pages_voice_notifications.md`, `permissions_settings.md`, `starting_state.md`, `ui_navigation_chat.md`, `windows_platform_ci.md`).
- Selected Android source lines directly: `android:app/src/main/java/com/adetkov/droid/Engine.kt:15-49`, `android:app/src/main/java/com/adetkov/droid/Backend.kt:38-53`, `android:app/src/main/assets/setup/bin/droid-engine:555-579, 940-984`, `android:app/src/main/assets/setup/bin/droid-install-engine:6-65`.
- `.github/workflows/ci.yml` in full.

No build, test, lint, package manager, installer, Windows API call, or external fetch was run. Audit notes themselves are static source audits; every runtime behavior below is "as written in source or upstream docs", not observed here.

---

## 2. Decision summary (ADR index)

| ID | Decision | Status | Primary evidence | Main consequence |
|---|---|---|---|---|
| ADR-001 | UI stack: Tauri 2 shell + React + TypeScript frontend | Accepted (Phase 0 baseline) | `docs/audit/windows_platform_ci.md:18, 165-167`; `docs/audit/android_architecture.md:653-655`; `docs/audit/ui_navigation_chat.md:1226-1256` | All Android Compose UI is rewritten; design tokens and page assets are reused as specification/assets. |
| ADR-002 | Rust host owns privileged work; WebView2 renders UI and pages | Accepted (Phase 0 baseline) | `docs/audit/windows_platform_ci.md:134, 167-168`; `docs/audit/ui_navigation_chat.md:1234, 1254`; `docs/audit/memory_pages_voice_notifications.md:830-842` | Processes, files, credentials, and the CUA broker stay in Rust; the webview gets no shell-execute capability. |
| ADR-003 | Native Windows runtime; drop Android/Linux privileged machinery | Accepted; other engines deferred | `docs/audit/android_architecture.md:663-690`; `docs/audit/windows_platform_ci.md:170` | `Host`/`Backend`/`phone-agent`/scripts are rewritten; ADB, proot, VdHelper, and WSL are not used. |
| ADR-004 | Default engine Pi 1.10.0 on a bundled portable Node runtime with a locked Pi npm tree | Accepted (Option A, with Bun-build fallback) | `docs/audit/windows_platform_ci.md:20, 117-149`; `android:app/src/main/java/com/adetkov/droid/Engine.kt:45-46`; `android:app/src/main/assets/setup/bin/droid-engine:555-573, 940-981` | Installer ships Node and Pi; users install no tools; build-time staging only. |
| ADR-005 | CUA through Pi's built-in MCP client and a Rust-owned `cua-driver` daemon; TypeScript SDK not used in Phase 1 | Proposed — pending Phase 1 PoC | `docs/audit/cua_integration.md:27-34, 204-225` | Broker gate sits in a Droid-owned Pi extension; TS SDK is a documented fallback, not the PoC path. |
| ADR-006 | New Windows permission and approval model: Full Access, Ask, mandatory foreground approval, no silent UAC bypass, global emergency stop, Take Control | Accepted (new Windows-layer model; not Android parity) | `docs/audit/permissions_settings.md:14-21, 356-405`; `docs/audit/cua_integration.md:332-404` | Broker, approval UI, audit log, and stop semantics are new work. |
| ADR-007 | Reuse the engine-owned memory and instructions files; no duplicate memory system | Accepted (Phase 0 baseline) | `docs/audit/memory_pages_voice_notifications.md:35-52, 179-198, 375-403`; `android:app/src/main/java/com/adetkov/droid/Backend.kt:38-53` | Memory page is a viewer/editor over live agent files in a Droid data root. |
| ADR-008 | Per-user storage split (`%LOCALAPPDATA%\Droid` data, `%APPDATA%\Droid\settings.json` non-secret preferences), preserved JSON formats, credentials in Windows Credential Manager/DPAPI | Accepted (Phase 0 baseline) | `docs/audit/agent_sessions_providers.md:509-521, 626-666`; `docs/audit/android_architecture.md:705`; `docs/audit/permissions_settings.md:188-215` | No plaintext prefs as a credential store; atomic writes; keys never in JSON, argv, or logs. |
| ADR-009 | Native Windows tools through the Rust host, PowerShell tool, Windows `droid` helper, and the CUA broker | Accepted (framework); details open | `docs/audit/windows_platform_ci.md:141, 145-147`; `docs/audit/android_architecture.md:668, 700-701`; `docs/audit/agent_sessions_providers.md:31-48` | `system.md` is rewritten; `powershell` tool mapping; Android shell commands are not shipped as-is. |
| ADR-010 | Packaging: Tauri 2 NSIS per-user x64 installer (`bundle.targets: ["nsis"]`), bundled resources, MSI optional | Accepted; signing/updater open | `docs/audit/windows_platform_ci.md:21, 168-169, 176-178`; `ci.yml:392-425` | No-admin per-user install; no runtime downloads of runtimes. |
| ADR-011 | Stay GPL-3.0; bundle MIT core only; exclude AGPL, non-commercial, and proprietary components | Accepted (Phase 0 baseline) | `docs/audit/licensing.md:12, 103-104, 206, 249-270`; `docs/audit/cua_integration.md:242-252` | No `cua-perception`, no Pocket TTS, no Claude Code in the distribution; notices carried with the app. |
| ADR-012 | Pinned `windows-2025` CI with gated app jobs; honest test tiers; unpreflighted hosted runs do not prove CUA GUI tests (a preflighted GUI job must fail on Session 0) | Accepted (`ci.yml` present) | `ci.yml:18-425`; `docs/audit/windows_platform_ci.md:183-268`; `docs/audit/cua_integration.md:256-303` | Standard hosted CI is free on this public repo; real CUA GUI tests need a proven per-run preflight or a manual/cloud VM. |

---

## 3. ADR detail

### ADR-001 — UI stack: Tauri 2 + React + TypeScript

**Status:** Accepted (Phase 0 baseline).

**Context.** The Android UI is one Compose activity with a hand-written `Screen` enum, Material 3 theme built on a custom palette, Canvas-drawn Dash character, and several Android-only surfaces (`docs/audit/android_architecture.md:254-256`; `docs/audit/ui_navigation_chat.md:26-33`; `docs/audit/design_assets.md:31-65`). There is no ViewModel, Navigation-Compose, or DI framework (`docs/audit/android_architecture.md:21`). The port must produce a responsive desktop application, not a phone-sized shell; the Android reference contains no Windows UI and no desktop breakpoints (`docs/audit/design_assets.md:24-25`).

**Decision.** Build the Windows app as a Tauri 2 application: Rust host (ADR-002) plus a React + TypeScript frontend built with Vite, linted with ESLint, type-checked with `tsc --noEmit`, and unit-tested with Vitest (`docs/audit/windows_platform_ci.md:166`; `ci.yml:148-196`). Tauri at audit date declared `version = "2.13.1"` and `rust-version = "1.92"`; the CI pins Rust `1.92.0` and Node `26.15.1` (`docs/audit/windows_platform_ci.md:18, 165`; `ci.yml:41-51`).

**Rationale.**
- The platform audit validated Tauri 2 + React + TypeScript + Rust + WebView2 as a viable Windows stack (`docs/audit/windows_platform_ci.md:16-18, 161-172`).
- The frontend tests can mock Tauri IPC via `@tauri-apps/api/mocks` without a webview (`docs/audit/windows_platform_ci.md:166, 210`), which keeps the hermetic test tier cheap (ADR-012).
- Page rendering already expects an HTML/CSS/JS engine and a message bridge (`window.DroidNative`); WebView2 provides the bridge APIs needed (`docs/audit/ui_navigation_chat.md:1234`; `docs/audit/memory_pages_voice_notifications.md:830-840`).
- Tauri `bundle.resources` lets the Rust host resolve bundled Node, Pi, and `cua-driver` files without giving the webview shell permissions (`docs/audit/windows_platform_ci.md:132-134`).
- The parts worth carrying over from Android are visual and behavioural specifications (palette tokens, the four-row screen grammar, screen inventory, state → screen mapping) and plain web assets (`droid.css`, `droid.js`, `marked.min.js`), not Compose code (`docs/audit/design_assets.md:31-65, 78-104`; `docs/audit/ui_navigation_chat.md:1226-1256`; `docs/audit/android_architecture.md:670, 653-655`).

**Alternatives considered.**
- *Compose Multiplatform / JVM Kotlin desktop.* Would allow moving pure Kotlin logic such as `Stream`, `Store`, `Runner`, and `Engine` instead of rewriting it (`docs/audit/android_architecture.md:655-662`), but the audited UI, services, and resources are Compose-on-Android with Android imports and platform bindings (`docs/audit/android_architecture.md:653-655, 663-675`). Not selected; the Phase 0 stack validation was for Tauri (`docs/audit/windows_platform_ci.md:161-172`).
- *Electron, WinUI 3/WPF/.NET, native C++.* Not evaluated by the Phase 0 audits; no evidence was gathered for or against them in this phase. Not selected.
- *Web-only/PWA.* Not evaluated; would conflict with the native-runtime requirements (processes, Windows APIs, Credential Manager, CUA daemon) in ADR-002, ADR-003, and ADR-008.

**Consequences.**
- Every Compose screen and surface is rewritten in React (`docs/audit/ui_navigation_chat.md:96-136`), including the Dash character, which is currently a procedural Compose Canvas drawing (`docs/audit/design_assets.md:39-41`; `docs/audit/ui_navigation_chat.md:382-389`). Visual identity is preserved from tokens and reference images, not from Kotlin code (`docs/audit/design_assets.md:59-75`).
- Android-only affordances need desktop replacements: pull-past-top for History, swipe-left "Not now", bottom-sheet drag, touch pointer routing, IME insets, and haptics (`docs/audit/ui_navigation_chat.md:1243-1246`).
- The current inline-answer Markdown parser and HTML/Markdown segmentation (`Markdown.kt`, `Pages.kt`) are pure logic; they are ported as behaviour/spec tests, not copied as Kotlin (`docs/audit/ui_navigation_chat.md:53-56, 663-714`; `docs/audit/android_architecture.md:658-662`).
- Font: the Android app reads the device's `/product/fonts/GoogleSansFlex-Regular.ttf` and bundles no UI font (`docs/audit/design_assets.md:42-45`; `docs/audit/licensing.md:188`). Windows must use a system font or a clearly licensed font and carry its notice (see ADR-011); exact font choice is open (OD-09).

---

### ADR-002 — Rust host and WebView2

**Status:** Accepted (Phase 0 baseline).

**Context.** Tauri on Windows pairs a Rust host with the system WebView2 runtime (`docs/audit/windows_platform_ci.md:18, 168`). Droid needs privileged operations that the UI must not hold directly: spawning and killing agents, file storage, credentials, the CUA driver daemon, approval decisions, and an audit log (`docs/audit/windows_platform_ci.md:167`; `docs/audit/cua_integration.md:327-330`; `docs/audit/permissions_settings.md:376, 385-397`).

**Decision.**
1. The Rust host is the sole owner of privileged operations: process lifecycle (Node adapter, Pi, `cua-driver`, `droid` helper), Job Objects and `CREATE_NO_WINDOW` spawning (`docs/audit/windows_platform_ci.md:141`), the CUA broker and per-session driver daemon (ADR-005), `%LOCALAPPDATA%\Droid` storage (ADR-008), Credential Manager/DPAPI access (`docs/audit/windows_platform_ci.md:148`; `docs/audit/permissions_settings.md:376`), provider snapshot handling (`docs/audit/agent_sessions_providers.md:715`), leases, approvals, emergency stop, and the local audit log.
2. The React UI calls typed Tauri commands and receives events; only the broker-side extension talks to the agent over a private channel (`docs/audit/cua_integration.md:327-330, 344-351`).
3. The webview is not granted shell-execute or sidecar-invocation permissions. Tauri `bundle.resources` plus Rust `std::process::Command` is used instead of `bundle.externalBin`/shell plugin (`docs/audit/windows_platform_ci.md:132-134, 167`).
4. WebView2 is the renderer for both the app UI and the agent-page surface. The agent-page surface reproduces the Android page contract: per-page synthetic origin `https://<host>.droid.page`, request interception serving the page document, Droid CSS/JS, and allowed files; CSP; a `window.DroidNative` shim over `chrome.webview`; main-frame + origin check; 15 s owner-input grace; permission handler bound to origin, liveness, and input; WebView2 `ProcessFailed` recovery (`docs/audit/ui_navigation_chat.md:1234, 1254`; `docs/audit/memory_pages_voice_notifications.md:830-842`; `docs/audit/permissions_settings.md:113`).
5. Target OS floor: Windows 10 1709+ and Windows 11, x64 first; 1803+ is the practical baseline where Tauri documents WebView2 as preinstalled, and 1709 is WebView2's support floor (`docs/audit/windows_platform_ci.md:18, 168, 419`). Tauri's "Windows 7 and later" page text is not relied on (`docs/audit/windows_platform_ci.md:18, 168, 419`). WebView2 installer mode stays Tauri's default `downloadBootstrapper` for online installers (`docs/audit/windows_platform_ci.md:168, 177`).

**Alternatives considered.**
- *Letting the frontend invoke processes through the Tauri shell plugin/sidecar.* Rejected: it puts process spawning inside the webview capability boundary and creates a path around the broker and approval model (`docs/audit/windows_platform_ci.md:134, 167`; `docs/audit/cua_integration.md:330`).
- *Shipping a fixed WebView2 runtime or offline installer by default.* Not chosen: adds large payload (~127 MB offline installer, ~180 MB fixed runtime per the audit) and is only needed if offline support is required (`docs/audit/windows_platform_ci.md:168, 177`).
- *Navigating agent pages inside the main app webview or in the system browser.* Rejected: the Android page model depends on request interception, CSP, and the app-controlled message bridge at a synthetic origin (`docs/audit/ui_navigation_chat.md:1234`; `docs/audit/memory_pages_voice_notifications.md:526-601`).
- *A non-Tauri Rust GUI (e.g. native WinUI).* Not evaluated in Phase 0; not selected.

**Consequences.**
- The minimum supported OS floor is Windows 10 1709+ (WebView2 supported 1709+, preinstalled from 1803; practical baseline 1803+) and Windows 11 x64; no Windows 7/8.1 claim (`docs/audit/windows_platform_ci.md:18, 168`).
- WebView2 Runtime is not listed in the `windows-2025` runner image README; the default bootstrapper should install it, but a runner smoke test must confirm it (`docs/audit/windows_platform_ci.md:195, 428`).
- Two renderer contexts (app UI and page surface) must not share privileges; the page surface only gets the `DroidNative` shim and the request handler (`docs/audit/memory_pages_voice_notifications.md:834-840`).
- The main-window layout is adaptive/responsive; the exact breakpoints and layout rules are fixed in `DROID_DESIGN_SYSTEM.md` and `WINDOWS_ARCHITECTURE.md`.

---

### ADR-003 — Windows runtime integration

**Status:** Accepted (native Windows runtime). Support for engines other than Pi is deferred and open (OD-05).

**Context.** The Android app is a thin controller over external agent processes inside a bundled Alpine Linux environment reached through `su`/chroot (root) or proot over an ADB shell bridge (no root) (`docs/audit/android_architecture.md:22-25`; `docs/audit/windows_platform_ci.md:28-45`). None of `su`, `chroot`, `proot`, ADB self-pairing, `app_process` helpers, or the Android hidden display exists on Windows (`docs/audit/android_architecture.md:663-665, 678-679`; `docs/audit/android_architecture.md:686-690`). A standalone Windows desktop app cannot reproduce the Android app-control surface (hidden virtual display, Android digital assistant role, Wireless ADB pairing) (`docs/audit/android_architecture.md:28`).

**Decision.** Choose the native Windows engine host ("Option A" in `docs/audit/android_architecture.md:686`):
1. No WSL2, container, proot, chroot, or Linux rootfs. The Rust host launches native Windows child processes and implements the portable contracts behind the same seams (`docs/audit/android_architecture.md:637-646, 686`).
2. Preserve the contracts: `Backend`/`Proc` process boundary (`start`, `forget`, docs/memory/fetch/run/reply/apps/chats, line-oriented stdio, lease line) (`docs/audit/agent_sessions_providers.md:31-48`); the stream-json wire protocol (`docs/audit/agent_sessions_providers.md:209-251`); the `droid` event ops (`docs/audit/ui_navigation_chat.md:588-597`; `docs/audit/agent_sessions_providers.md:567-579`); the page bridge contract (`docs/audit/android_architecture.md:644`); conversation/provider file formats (`docs/audit/agent_sessions_providers.md:626-666, 523-528`); the lease semantics that let an orphaned run end if the app dies (`docs/audit/agent_sessions_providers.md:45-48`; `docs/audit/android_architecture.md:700`).
3. Replace platform layers as follows: `Host`/`HostBackend` → Rust process launcher; `phone-agent` → Rust/Node engine host; `droid-engine` → TypeScript adapter in the managed Node runtime (ADR-004); `droid` CLI → bundled Windows helper writing JSON lines to the host over a host-owned private channel; `AlarmManager`/`LaterReceiver` → resident scheduler and/or Task Scheduler; `NotificationManager`/`RemoteInput` → Windows toast/tray with in-app fallback; `AudioRecord`/`AudioTrack`/`TextToSpeech` → WASAPI, Windows speech APIs, or a licensed STT/TTS stack; `WebView`/`shouldInterceptRequest` → WebView2 (`docs/audit/android_architecture.md:692-715`; `docs/audit/ui_navigation_chat.md:1237-1255`).
4. Drop or redesign: `su`/ADB/`Bridge.java`/proot/`VdHelper.java`/`vd-*.sh`/`android-guard`/`android`/`shot`/`tap`/`fill` wrappers (`docs/audit/android_architecture.md:664-665, 678-679`); Android self-grants (`permissions_settings.md:378, 386-391`); hidden display, `droid look` and Watch (`docs/audit/ui_navigation_chat.md:1235-1236`); assistant role, lock-screen gating, and voice match (`docs/audit/ui_navigation_chat.md:1239-1240`); per-app Android icons (`docs/audit/ui_navigation_chat.md:1252`).
5. Default engine: Pi (ADR-004). Other engines (Claude Code, Codex, OpenCode) are not ported in the first runtime milestone. Their Windows CLI availability and flag compatibility are unverified in the source audits (`docs/audit/android_architecture.md:731`; `docs/audit/windows_platform_ci.md:155, 425`), and Claude Code is proprietary (`docs/audit/licensing.md:221, 257`). They may be added later only after each engine's Windows CLI is verified; no engine other than Pi is bundled.

**Alternatives considered.**
- *Option B — keep a Linux runtime under WSL2 or a container.* Preserves `install.sh`, `enter.sh`-equivalent, `phone-agent`, `droid-engine`, `droid`, and the Linux engine CLIs with fewer changes, but adds a WSL/VM dependency, Windows–Linux path and display integration work, and a different security boundary (`docs/audit/android_architecture.md:687`). Not chosen: Pi runs natively on Windows on Node (ADR-004), `cua-driver` has a native Windows backend (ADR-005), and a native runtime keeps one process model and one privilege model (`docs/audit/windows_platform_ci.md:170-172`; `docs/audit/cua_integration.md:25-29`).
- *Hybrid — Windows native for UI/files and WSL for agent commands.* Requires cross-boundary path mapping (`/mnt/c`, `/root/apps`, attachments) and cross-boundary process lifecycle (`docs/audit/android_architecture.md:688`). Not chosen.
- *Porting the Android ADB/proot/bridge stack.* Rejected: Android-only identity and display APIs, no Windows analogue (`docs/audit/android_architecture.md:664-665, 679`); no silent elevation is allowed (ADR-006).

**Consequences.**
- `phone-agent`, `install.sh`, `enter.sh`, `vd-*.sh`, `droid-bridge`, and `android-guard` are not shipped; their responsibilities are reimplemented in the Rust host / Node adapter (`docs/audit/android_architecture.md:666-671`).
- `system.md`, default `CLAUDE.md`, and tool descriptions written for Android shell commands, `/sdcard`, and hidden display must be rewritten for PowerShell, Windows paths, and CUA (`docs/audit/windows_platform_ci.md:155`; `docs/audit/android_architecture.md:672`).
- Android-only voice (sherpa-onnx Android AAR, JNI `libturn.so`, `AudioRecord`) needs Windows native libraries or alternatives; model files remain usable data (`docs/audit/android_architecture.md:673, 677, 709`). Windows sherpa-onnx / ONNX Runtime availability is **not verified** (`docs/audit/android_architecture.md:709`).
- The Android-only `ACCESS.ROOT` vs `ACCESS.ADB` access switch and `protectDev` toggle are dropped; the Windows privilege model is ADR-006 (`docs/audit/permissions_settings.md:75-82`).
- Known adapter parity gaps to fix on Windows: Pi's slash-command list is not populated by `droid-engine` because it emits `system/init` without `slash_commands` (`docs/audit/agent_sessions_providers.md:703`); the Windows adapter should emit commands when Pi exposes them if parity is wanted.

---

### ADR-004 — Pi Agent integration and managed Node runtime bundling

**Status:** Accepted (Option A, with Bun standalone build as named fallback).

**Context.** On Android, Pi (`@earendil-works/pi-coding-agent`) is the default engine: `Engine.of(null|unknown)` returns `PI`, `SetupState.engine` defaults to `PI`, and the preferred fallback order starts with Pi (`android:app/src/main/java/com/adetkov/droid/Engine.kt:45-46`; `docs/audit/windows_platform_ci.md:33-35`). Android installs Node ≥ 22.19 and npm with `apk` and then `npm install -g --prefix /root/.local --ignore-scripts @earendil-works/pi-coding-agent@1.10.0` (`android:app/src/main/assets/setup/bin/droid-install-engine:6-14, 17-66`; `docs/audit/windows_platform_ci.md:74-79`). Pi is invoked per turn as `pi --mode rpc --provider droid-custom [--model M] [--thinking L] [--session-id S]` from a Python adapter, with an isolated per-run agent directory, `PI_OFFLINE=1`, and the provider key only in the child environment (`android:app/src/main/assets/setup/bin/droid-engine:555-573, 940-981`; `docs/audit/windows_platform_ci.md:54-70`). Pi 1.10.0 is MIT and declares `engines.node >= 22.19.0` (`docs/audit/windows_platform_ci.md:90`).

**Decision.**
1. Pi is the default and required engine. Pin `@earendil-works/pi-coding-agent` to `1.10.0` (matching Android's `PI_VERSION`) with a committed lockfile; never fall back to "latest" at runtime as the Android installer does on registry refusal (`docs/audit/windows_platform_ci.md:78, 82`; `android:app/src/main/assets/setup/bin/droid-install-engine:13, 67-79`).
2. **Managed runtime (Option A).** Bundle the official portable Node.js Windows x64 zip plus a locked Pi npm tree under Tauri `bundle.resources` (for example `pi-runtime/node/node.exe`, `pi-runtime/node_modules/...`, `pi-runtime/adapter.js`) (`docs/audit/windows_platform_ci.md:121, 128-134`). Node version baseline: `26.15.1` (current LTS at audit date, satisfies Pi's `>=22.19.0`; same version pinned in CI at `ci.yml:41-45`; `docs/audit/windows_platform_ci.md:121, 129`). Build-time staging only: download the Node zip, verify its SHA-256, `npm ci --omit=dev --ignore-scripts` against the committed `pi-runtime/package-lock.json` (`docs/audit/windows_platform_ci.md:128-131`; `ci.yml:287-298, 378-390`). The app never runs `npm`, `npx`, `pi update`, or any remote installer (`irm ... | iex` or the Pi installer) on the user's machine (`docs/audit/windows_platform_ci.md:82, 149`).
3. **Process model.** The Rust host spawns `node.exe <resource>/adapter.js` with `CREATE_NO_WINDOW` and a Job Object for tree termination; the TypeScript adapter spawns `pi --mode rpc --provider droid-custom ...` per turn with per-run environment: fresh `PI_CODING_AGENT_DIR` (0600-equivalent ACL) containing `models.json` and a copy of `AGENTS.md`, `PI_CODING_AGENT_SESSION_DIR` pointing at shared sessions, `PI_OFFLINE=1`, `PI_SKIP_VERSION_CHECK=1`, `PI_SELF_UPDATE_COMMAND` set to a Droid-chosen non-network override (Pi docs define it only as the command `pi update` runs and as taking precedence over the `selfUpdateCommand` setting, not as a disable switch; exact value and behavior verified in Phase 4), `DROID_PROVIDER_API_KEY` only when a key is configured (otherwise omitted and `models.json` uses the dummy key `droid`) (`docs/audit/windows_platform_ci.md:135-142`; `android:app/src/main/assets/setup/bin/droid-engine:953-981`). Pass a minimal sanitized environment, not a copy of the full host environment. `DROID_PROVIDER_API_KEY` is for the Pi process's `models.json` interpolation only: strip it from the environment of any tool subprocess Pi spawns (`powershell`, the CUA MCP proxy, the `droid` helper) or keep `powershell` disabled until stripping is verified; Pi 1.10.0's child-environment behavior is a Phase 1 verifier.
4. **RPC transcript rules (preserved from Android).** Write one prompt line `{"id":"1","type":"prompt","message":...}`; drain stdout continuously; split on LF only (lone CR preserved; U+2028/U+2029 legal inside JSON strings); treat `message_end` + `tool_execution_start` events as the adapter does; wait for `agent_settled` (or a prompt response with `disposition == "handled"` or failure); then close stdin, drain, wait 5 s for exit, terminate the process tree, remove the run dir, and emit the final `result` on every path. 300 s no-output watchdog; errors when `agent_settled` never arrives (`docs/audit/windows_platform_ci.md:62, 66-70, 142`; `docs/audit/agent_sessions_providers.md:355-358`).
5. **Adapter placement.** Port `droid-engine`'s Pi translator (`Pi.feed`/`Pi._tool`, `pi_model_entry`/`pi_models_config`/`write_pi_models`, session-id check, watchdog, `--replay` fixtures) to TypeScript inside the bundled Pi runtime, so it can reuse Pi's RPC types and ship from the same `npm ci` staging step (`docs/audit/windows_platform_ci.md:143`). The TypeScript adapter is responsible for translating Pi events into the app's stream-json shape and for extending the tool map with `powershell` (`docs/audit/windows_platform_ci.md:63, 145`; `android:app/src/main/assets/setup/bin/droid-engine:606-628`). Regression tests port the recorded fixtures `pi-new.jsonl` and `pi-error.jsonl` (`docs/audit/windows_platform_ci.md:64, 143`).
6. **Windows tools.** Seed each per-run `settings.json` so `defaultTools` removes `bash` and includes `powershell` (Pi's documented built-ins are `read`, `bash`, `powershell`, `edit`, `write`, `grep`, `find`, `ls`); the adapter maps `powershell` tool events to Droid steps/descriptions (`docs/audit/windows_platform_ci.md:113, 145`). This avoids requiring Git for Windows (`docs/audit/windows_platform_ci.md:110-111, 145`). Pi's `bash` tool must not be enabled unless a shell is bundled and explicitly licensed (OD-04). **Path confinement:** Pi's model-controlled file tools (`read`, `write`, `edit`, `find`, `ls`, `grep`) are confined by the Droid-owned `tool_call` path guard to the allowed roots in `WINDOWS_ARCHITECTURE.md` §8.3: read/write for the current chat workspace `%LOCALAPPDATA%\Droid\workspaces\<chat>\`, current chat app folder `%LOCALAPPDATA%\Droid\agent\apps\<conv12>\`, and designated owner-instruction/memory files under `%LOCALAPPDATA%\Droid\agent\home`; read-only for the current conversation's referenced attachments under `%LOCALAPPDATA%\Droid\data\uploads\<id>\<safeName>` and the generated `%LOCALAPPDATA%\Droid\agent\droid\chats.md`. Canonical path resolution rejects `..`, absolute/UNC/device paths, and symlink/junction/reparse-point escapes; everything else is default-deny (per-run agent files, resources/install tree, other chats, other files under `%LOCALAPPDATA%\Droid\data`, providers, credentials, logs/audit, `%APPDATA%\Droid`, replies/system.md, and the rest of `agent\home`). Out-of-policy access is blocked with `{block:true, reason}` in Full Access and Ask alike (`WINDOWS_FEATURE_PARITY.md:401`).
7. **Isolation.** The per-run working directory is a Droid-owned workspace, project-level `.pi` resources are not trusted (Pi's non-interactive default `"ask"` skips them, and Droid must not approve project trust), and only Droid-owned extension files are placed in the per-run agent dir (`docs/audit/windows_platform_ci.md:115, 147`; `docs/audit/cua_integration.md:330`). The per-run extension copy is verified against its recorded SHA-256 before Pi starts; the generated manifest/policy are written by the broker and never read from model-writable paths. Because the per-user `%LOCALAPPDATA%` install is user-writable, runtime integrity verification (SHA-256 and Authenticode for driver files, fail closed on mismatch) detects tampering but is not an OS boundary against same-user code (`WINDOWS_ARCHITECTURE.md` §8.3, §9.1, §9.5).
8. **Credentials.** The provider key is read by the Rust host from Windows Credential Manager/DPAPI and handed to the child only via environment; `models.json` uses `"apiKey": "$DROID_PROVIDER_API_KEY"` or the literal `"droid"` when keyless (`docs/audit/windows_platform_ci.md:148`; `docs/audit/agent_sessions_providers.md:507-521`). Same-user code and child processes that inherit Pi's environment can read the key; the broker/approval layer gates tool calls but is not an OS sandbox, so the stripping requirement in decision 3 and `WINDOWS_ARCHITECTURE.md` §7 apply.

**Alternatives considered.**
- *Option B — Pi standalone binary built with Bun from pinned release source.* Viable fallback: removes the separate Node runtime, but still ships a folder (exe plus WASM, worker entrypoints, native prebuilds), requires Bun in the release environment, and the availability of official prebuilt `pi-windows-x64.zip` assets was not verified (`docs/audit/windows_platform_ci.md:122, 154, 425`). Pre-approved only if Option A cannot be staged.
- *Option C — Node Single Executable Application (SEA).* Rejected: stability `1.1 - Active development`, one embedded script by default, cannot `require()` filesystem modules, native addons need extraction workarounds; unsuitable for Pi's 1,355-file package with WASM and workers (`docs/audit/windows_platform_ci.md:123`).
- *Option D — Pi in-process TypeScript SDK under bundled Node.* Possible future optimisation, but Android's source of truth is the RPC subprocess and the SDK path would replace crash isolation, event translation, the stall watchdog, and the replay fixtures; not selected (`docs/audit/windows_platform_ci.md:124`).
- *Runtime npm install, unpinned latest, or user-installed Node/Git Bash.* Rejected: breaks reproducibility, requires developer tools or runtime network downloads, and reintroduces the Android registry-fallback behavior (`docs/audit/windows_platform_ci.md:82, 149, 230`).
- *Using `PI_CODING_AGENT_DIR` to load user-level `~/.pi/agent` configuration or `mcp.json`.* Rejected: the isolated per-run directory prevents cross-run and user-environment contamination (`docs/audit/windows_platform_ci.md:135-142`; `docs/audit/cua_integration.md:330`).

**Consequences.**
- The installer carries Node plus the Pi package and its locked transitive dependencies (Pi alone is 1,355 files / ~25 MB unpacked per npm metadata; `docs/audit/windows_platform_ci.md:90`). Exact installer size is untested.
- Pi version upgrades mean re-staging the lockfile and re-running the recorded RPC fixtures; the version must stay aligned with CI (`ci.yml:41-45`; `docs/audit/windows_platform_ci.md:157`).
- The transitive dependency tree of Pi 1.10.0 was not audited; `npm audit` on `pi-runtime` and the license review must run once the lockfile exists (`docs/audit/windows_platform_ci.md:153`; `ci.yml:287-298`).
- Pi extension UI dialogs (`ctx.ui.confirm/select/input/editor`) emit `extension_ui_request` and block until answered; Android's adapter ignores those records. Windows uses Droid's own private IPC/UI for approvals rather than Pi RPC extension UI (`docs/audit/cua_integration.md:190`; `docs/audit/windows_platform_ci.md:69, 156`).
- Android's first-install "light install" that skipped Claude Code has no Windows counterpart need; Pi is bundled, not installed (`docs/audit/windows_platform_ci.md:37`).

---

### ADR-005 — CUA integration choice: TypeScript SDK vs MCP through Pi Agent

**Status:** **Proposed — pending Phase 1 PoC (OD-01).** Default to MCP through Pi; the TypeScript SDK is a documented fallback, not the Phase 1 path.

**Context.** CUA is the official `trycua/cua` `cua-driver` component (MIT core) with a native Windows backend: UI Automation for tree/semantic actions, background input through UIA hit-testing/`PostMessage`/synthetic pen-touch, explicit foreground delivery through `SendInput` with brief foreground change and best-effort restore, Windows.Graphics.Capture/PrintWindow/DXGI capture, and an agent-cursor overlay (`docs/audit/cua_integration.md:25-29`). Two integration routes exist: Pi Agent's built-in MCP client (`pi.registerMcpServer`/`mcp.json`, tools named `mcp__<server>__<tool>`, every call through Pi's `tool_call`/`tool_result` pipeline), or the TypeScript SDK `@trycua/cua-driver` 0.79.0 (a Rust-backed UniFFI native Node addon with no MCP facade) (`docs/audit/cua_integration.md:30-34, 171-179, 192-202`). Pi 1.10.0 (the version Android pins) ships built-in stdio/streamable-HTTP MCP support, although `cua-driver`'s own Pi preset still says Pi does not support MCP — a discrepancy that must be tested, not assumed (`docs/audit/cua_integration.md:33, 202`).

**Decision (proposed for Phase 1 PoC).**
1. Integrate `cua-driver` over **MCP through Pi** with the Rust host as the sole broker:
   - The Rust host starts one `cua-driver serve --socket \\.\pipe\droid-cua-<id> --permission-mode bounded --capability-manifest <droid-generated> --approve-capability-manifest` daemon per active Droid session, with a Droid-generated v3 manifest and a static `CUA_DRIVER_POLICY_FILE` (background-only/window-scope defense in depth; `move_cursor` restricted to `scope:"window"` agent-overlay movement, with `scope:"desktop"` denied because pinned upstream `cua/libs/cua-driver/rust/crates/platform-windows/src/tools/move_cursor.rs` routes it to `SetCursorPos` on the real OS pointer and `move_cursor` takes no `target`; observation/session tools have no target or delivery mode). Omit `run_steps`, `run_script`, `bring_to_front`, `kill_app`, `launch_app`, perception, browser, recording, `desktop.display`, and clipboard from the Phase 1 manifest/policy (`docs/audit/cua_integration.md:217, 335-338`).
   - A Droid-owned Pi extension registers the server (`pi.registerMcpServer("cua-driver", { command, args: ["mcp", "--socket", ...], env: <minimal safe env>, exposure: "direct" })`, or the equivalent per-run `mcp.json` in the isolated agent dir) (`docs/audit/cua_integration.md:217`).
   - The same extension's `tool_call` hook is the per-call broker gate: classify every `mcp__cua-driver__*` call, ask the Rust host/UI for approval when required (Ask mode, sensitive action, or foreground-class action), and return `{block: true, reason}` on deny. The extension talks to Droid over a private local IPC, not Pi RPC UI (`docs/audit/cua_integration.md:190, 344-351`).
   - Droid's Tauri UI owns approvals, emergency stop, Take Control, Live Workspace, the edge activity indicator, and the audit log (`docs/audit/cua_integration.md:39, 313-324`).
2. Bundle the Authenticode-signed, version-pinned `cua-driver.exe`, `cua-driver-uia.exe`, and `cua-cursor-theme.exe` from the MIT release zip in per-user app resources; verify SHA-256/signatures in release CI; do not run the upstream `install.ps1`; do not register the default high-integrity Scheduled Task; keep the driver off `PATH`; set `CUA_TELEMETRY=0` and `DO_NOT_TRACK=1`; never bundle or download `cua-perception` (`docs/audit/cua_integration.md:233-236, 252`). Because the per-user `%LOCALAPPDATA%` install is user-writable, re-verify the recorded SHA-256/Authenticode signature before each daemon start and fail closed on mismatch. The bundled `cua-driver-uia.exe` UIAccess sibling is never launched directly by Droid, the broker, or the agent; direct execution/pipe access and its UIAccess behavior from `%LOCALAPPDATA%` are Phase 1 PoC gates (`WINDOWS_ARCHITECTURE.md` §9.5).
3. Do **not** use `@trycua/cua-driver` in Phase 1. It is an application-host API for Droid-owned direct calls, not the agent boundary; it has no MCP facade; loading its N-API addon inside Pi's bundled Node or a separate Node sidecar adds ABI/packaging work and still leaves the agent tool integration to build (`docs/audit/cua_integration.md:178-179, 204-217`).

**PoC acceptance gate (must be run, not assumed).** All items in `docs/audit/cua_integration.md:219-225, 445-458`, including:
- `cua-driver.exe --version` and `doctor` in an interactive session; daemon on a private pipe with a minimal bounded manifest; Pi 1.10.0 `initialize` (`2025-06-18`) + `tools/list` over `mcp --socket`.
- `pi.registerMcpServer` exposes `mcp__cua-driver__*` tools with `exposure: "direct"` and tool events reach the step translator.
- A `tool_call` handler actually blocks a CUA call before it reaches the driver, with no desktop side effect.
- `--socket` exposes the individual tool list (not the packed `apps`/`computer` surface) in the running version; `move_cursor` schema has no `target`, policy blocks `scope:"desktop"`, and `scope:"window"` leaves the real pointer unchanged.
- `revoke --all` suspends later calls (`authorization_suspended`); `cua-driver stop` ends the daemon.
- No bypass: a direct shell attempt to launch the driver or write project `.pi/mcp.json`/extension files fails to authorise anything (`docs/audit/cua_integration.md:330, 452`); verify `cua-driver-uia.exe` behavior from the per-user `%LOCALAPPDATA%` install (whether/when `cua-driver.exe` spawns it, its UIAccess manifest, pipe exposure) and that direct agent/shell execution of or pipe connection to that sibling is blocked or ineffective (no UIAccess/UIPI crossing, no elevation); verify the Pi `tool_call` path guard blocks `read`/`write`/`edit`/`find`/`ls`/`grep` access outside the allowed roots and read-only exceptions in `WINDOWS_ARCHITECTURE.md` §8.3 (allowing the current chat workspace/app folder read/write, current conversation's referenced attachments and `chats.md` read-only, and designated memory/instruction files read/write) or to Droid extension/manifest/policy/resource/secret files (including `..`, absolute/UNC/device and reparse-point escapes), and that extension/manifest/policy/resource SHA-256 verification fails closed on tampering; verify Ask-mode observation approval blocks `list_windows`, `get_window_state`, `verify_state`, `zoom`, and `get_cursor_position` until Droid approves.

**Named fallback.** If the Pi ↔ `cua-driver` MCP handshake or tool exposure fails against pinned Pi 1.10.0, record the exact failure and choose, against the same broker/approval criteria, either the official Pi preset route (one-shot `cua-driver call` through a Droid-controlled tool with server-side policy) or a Droid-owned Node sidecar using the TypeScript SDK. Do not switch silently and do not widen the manifest (`docs/audit/cua_integration.md:34, 202, 217, 458`).

**Alternatives considered.**
- *TypeScript SDK in Phase 1.* Rejected for the PoC: no MCP facade, native addon must match Node/UniFFI versions, `cua_driver_sdk.dll` and `cua_driver_node_runtime.node` (MPL-2.0) would ship, and the agent integration must still be written; it remains the documented route for a future Droid-host-owned direct path (`docs/audit/cua_integration.md:171-179, 204-217`).
- *`cua-driver` `standard` mode as Droid's approval layer.* Rejected: it prompts nothing; `DriverAuthorizationHost` covers only residual boundaries; per-action approvals, foreground approval, sensitive-action classification, and Full Access/Ask are new Droid-layer behaviour (`docs/audit/cua_integration.md:158-167`).
- *`unrestricted` (`yolo`) driver mode.* Rejected: no protection against prompt injection (`docs/audit/cua_integration.md:160`).
- *Exposing the driver or its pipe path to the agent's environment, or letting Pi's shell invoke `cua-driver`.* Rejected: bypasses the broker gate; keep the driver off `PATH` and out of the workspace, disable or tightly allow the shell tool in Phase 1, and deny literal driver paths (`docs/audit/cua_integration.md:40, 330`).
- *`cua-perception` (visual regions).* Rejected: optional extension with an AGPL-3.0-only OmniParser detector and ~425 MB download; do not bundle, install, or offer; `parse_visual_regions` returns `not_installed` (`docs/audit/cua_integration.md:35, 246-252`).

**Consequences.**
- The bridge depends on Pi 1.10.0's MCP implementation and on named-pipe support in `cua-driver` 0.79.0; neither handshake was run in Phase 0 (`docs/audit/cua_integration.md:464-466`).
- `cua-driver` runs as its own process: crash isolation, stdin-EOF lifecycle for bare `mcp`, named-pipe daemon for `revoke --all`/`stop`, and no Node ABI coupling (`docs/audit/cua_integration.md:210, 215`).
- Pinning risk: the audited snapshot is `cua-driver` 0.79.0, while the upstream Windows installer script baked 0.78.0; Droid pins one exact release and verifies its hash/signature (`docs/audit/cua_integration.md:26`).
- Any Droid-owned Pi extension runs with the user's full permissions in Pi's model; its trust does not equal a sandbox, which is why the driver-side bounded manifest and static policy are also required (`docs/audit/cua_integration.md:201, 337-338`).
- Further product work (approval cards, foreground approval, stop, Take Control, Live Workspace, edge indicator, agent-cursor rules) is specified in `CUA_INTEGRATION_ASSESSMENT.md` and grounded in `docs/audit/cua_integration.md:306-437`; approval and stop semantics are fixed in ADR-006.

---

### ADR-006 — Permission and approval model

**Status:** Accepted as a **new Windows-layer model**. Android has no equivalent modes, overrides, or detector (`docs/audit/permissions_settings.md:14-21, 399-405`).

**Context.** Android launches every engine to run autonomously: Codex gets `--dangerously-bypass-approvals-and-sandbox`, OpenCode gets `--auto` ("no permission prompts (nobody to answer)"), Claude gets a tool list plus a settings allow-list covering all of those tools, and Pi is launched in RPC mode with no Droid-side gate (`docs/audit/permissions_settings.md:39-53`; `docs/audit/agent_sessions_providers.md:586`; `android:app/src/main/assets/setup/bin/droid-engine:335-336, 401`). Settings are global only; conversations and runs carry no permission fields; there is no sensitive-action detector; `ConfirmDialog` is only for owner-initiated destructive local actions; stop is per run with no global stop (`docs/audit/permissions_settings.md:64-98, 128-160, 316-352`). Android also self-grants privileged OS changes (`pm grant`, `appops set`, `settings put`, `cmd role`, `deviceidle whitelist`) that must not be translated into silent Windows elevation (`docs/audit/permissions_settings.md:243-261, 378, 386-392`).

**Decision.**
1. **Two Droid modes, new Windows behaviour:**
   - **Full Access** = no per-action Droid prompt for routine, in-manifest, background CUA/tool actions. It is not elevation: it never grants admin rights, never bypasses UAC or OS privacy prompts, never bypasses foreground approval, and never widens the `cua-driver` manifest or policy (`docs/audit/cua_integration.md:339`; `docs/audit/permissions_settings.md:369, 385-395`).
   - **Ask** = every state-changing CUA/tool action and every CUA observation/capture call (`list_windows`, `get_window_state`, `verify_state`, `zoom`, `get_cursor_position`, screenshots) requires an explicit Droid decision before execution. The prompt shows exact tool, target app/window/pid/window_id, element token or coordinates, text/keys, delivery mode, risk class, whether it raises a window or moves the real cursor, and expiry; for observation/capture it warns that a screenshot may include sensitive screen content. Allow once / Deny / Cancel task; timeout or no answer defaults to deny; denial returns `{block: true, reason}` to Pi and the driver is never called (`docs/audit/cua_integration.md:340`; `docs/audit/permissions_settings.md:370, 375`).
2. **Scopes.** Global default in Windows settings; per-conversation override stored with conversation metadata; per-task/per-run override with explicit expiry; never widened implicitly and never set by engine launch flags. Recompute the effective ceiling and regenerate the driver manifest/policy (restart daemon) when it changes. The effective mode and privilege are always visible in the UI (`docs/audit/cua_integration.md:341`; `docs/audit/permissions_settings.md:371-373`).
3. **Sensitive-action detection.** New broker classifier; cannot rely on the agent's self-reporting. Start from `cua-driver`'s risk taxonomy (`R0`–`R4`, `Unclassified` fails closed) and additionally treat as high-risk: any `delivery_mode: "foreground"`, desktop-scope targets (including `move_cursor` with `scope:"desktop"`, which calls `SetCursorPos` on the real OS pointer; `move_cursor` has no `target`), screen observation/capture (`get_window_state`, `verify_state`, `zoom`, `list_windows`, screenshots), `bring_to_front`, `launch_app`, `kill_app`, `set_window_frame`, `invoke_menu`, typing into password/secure fields or terminals, sending messages/purchasing/deleting, clipboard reads, environment-variable/Credential Manager/DPAPI/engine-credential reads (for example `$env:DROID_PROVIDER_API_KEY`), and anything outside the allowed app manifest. In Ask mode, unknown/high-risk fails closed (`docs/audit/cua_integration.md:342`; `docs/audit/permissions_settings.md:374`; upstream `platform-windows/src/tools/move_cursor.rs`). The same classification and gate apply to native Windows tools (PowerShell commands, file deletes/overwrites, process kills, credential reads) by broker policy; exact tool coverage is OD-07.
4. **Foreground approval (mandatory even in Full Access).** Any foreground-class call (`delivery_mode: "foreground"`, desktop target, `move_cursor` with `scope:"desktop"`, `bring_to_front`, launch/menu/frame/kill tools if enabled, shell-owned hotkeys) pauses and shows a dedicated approval card: exact app/window/pid/window_id, action role, coordinates or element, text/keys, reason, and the explicit warning that it may raise the window, change focus, move the real cursor and type through the keyboard with best-effort restoration. Approve once (single-use grant bound to a request digest and short TTL) / Deny / Cancel. No answer, timeout, or close = deny. After approval, the driver performs its own foreground swap; if Windows refuses, the driver returns `foreground_unavailable` and sends no input; Droid re-observes and reports the verified effect, not an assumed success (`docs/audit/cua_integration.md:361-372`).
5. **Background-first.** Default every target-addressed CUA input call to an exact window target with `delivery_mode: "background"`; observation/session/maintenance tools take no delivery mode, and `move_cursor` takes no `target` and is allowed only with `scope:"window"` (agent cursor overlay), never `scope:"desktop"`. `background_unavailable`, `background_occluded`, and `background_uipi_blocked` are structured refusals; Droid never auto-escalates to foreground. `background_uipi_blocked` is terminal for the session; Droid never silently elevates the driver or runs the UIAccess sibling to cross integrity levels (`docs/audit/cua_integration.md:353-359`).
6. **UAC rules.** Droid, the broker, the agent, and `cua-driver` run with the standard user token from a per-user install; per-user NSIS install to `%LOCALAPPDATA%` needs no administrator (`docs/audit/permissions_settings.md:385-397`; `docs/audit/windows_platform_ci.md:149`). Any genuinely administrative action is an explicit user action that produces the normal Windows UAC prompt; cancellation fails the action and is never retried through an elevated service, scheduled task, stored credential, token trick, or simulated click on the secure desktop (`docs/audit/permissions_settings.md:386-394`; `docs/audit/cua_integration.md:372`). Ask-mode approval is Droid consent, not a substitute for UAC; both apply where elevation is involved (`docs/audit/permissions_settings.md:394`).
7. **Confirmation UI.** Keep the Android `ConfirmDialog` pattern for owner-initiated local destructive actions (delete chat, delete all chats, remove data, forget a memory note, delete a voiceprint) as a separate component from the action-approval card. The approval card never mimics a UAC or Windows security prompt (`docs/audit/permissions_settings.md:128-160, 375`).
8. **Global emergency stop.** New, in addition to Android's per-run Stop (`docs/audit/permissions_settings.md:316-352, 379`). Trigger from the Droid window, tray, and optionally a Droid-registered global hotkey; must not require elevation. Ordered, idempotent sequence: mark session suspended and reject new calls/approvals; stop scheduling (no new Pi prompts); send Pi RPC `clear_queue`; send Pi RPC `abort`; for packed watch send `computer({"stop": true})` if used; run `cua-driver revoke --all` on the private pipe; `end_session`; last resort `cua-driver stop` and terminate the daemon/Pi process tree. Preserve the user's physical mouse/keyboard and focal window; report which actions were already executed; never claim undo; no silent resumption (`docs/audit/cua_integration.md:374-386`).
9. **Take Control.** New explicit user action, Android's "Do it myself"/Watch analogue but not identical: user takes the desktop, agent stands down. On entry: broker blocks agent CUA/tool calls (default deny, reason "User has taken control"), cancels queued actions, requests cancellation of in-flight work, sets state `TAKE CONTROL`, preserves physical input. On release: only explicit user action clears it; fresh observation is required; cancelled actions are not replayed; the agent is told the user controlled the desktop; if the driver was revoked, a new runtime generation starts (`docs/audit/cua_integration.md:388-404`).
10. **Audit and truthfulness.** Local audit log records mode changes, approvals/denials, foreground approvals, UAC-triggering attempts and outcomes; an elevated action whose UAC prompt was cancelled is reported as failed, never as succeeded (`docs/audit/permissions_settings.md:396`). Tool results whose effect is not `confirmed` are shown as unverified; escalation hints are never auto-retried (`docs/audit/cua_integration.md:351`).

**Alternatives considered.**
- *Carrying Android's always-autonomous launch flags to Windows as the permission model.* Rejected: Android's autonomy relied on being confined to the owner's phone with the rights granted once at setup (`docs/audit/permissions_settings.md:14-21, 70-73`); a Windows agent with shell and desktop automation has no such confinement. Engine launch flags must not become the place where permissions are widened (`docs/audit/cua_integration.md:341`; `docs/audit/permissions_settings.md:373`).
- *Using `cua-driver` `standard` mode or `DriverAuthorizationHost` as the approval UI.* Rejected: promptless in standard mode, residual-only host callback (`docs/audit/cua_integration.md:158-167`).
- *Reusing `Access.ROOT`/`Access.ADB` as Full Access/Ask.* Rejected: that is a global privilege channel, not an approval policy (`docs/audit/permissions_settings.md:75-82, 97`).
- *Porting Android's self-grants or offering a hidden "run as admin" path.* Rejected under the UAC rules above (`docs/audit/permissions_settings.md:386-394`).

**Consequences.**
- New UI surfaces (mode selector/indicator, approval card, foreground approval dialog, emergency stop, Take Control) and new broker state machines are required; Android has none of them (`docs/audit/permissions_settings.md:399-405`).
- Ask mode and foreground approval add user latency; the prompt must be focus-safe and must not steal keyboard focus from what the user is doing (`docs/audit/permissions_settings.md:375`).
- Background refusals on Chromium/Electron/WPF/Tk/GTK targets are expected behavior, not bugs; the UI must explain them and offer an explicit foreground request (`docs/audit/cua_integration.md:356-357`).
- Approval state is per call and single-use; persisting "allow always" for foreground/high-risk actions requires an explicit scoped rule (`docs/audit/cua_integration.md:349`).

---

### ADR-007 — Memory reuse: one memory system, no duplicate store

**Status:** Accepted (Phase 0 baseline).

**Context.** Android's "What I know about you" page is not a database. It is a viewer/editor over two existing files: the owner's instructions at `/root/.claude/CLAUDE.md` (`Doc.INSTRUCTIONS`) and Claude Code's own memory directory `root/.claude/projects/-root/memory/` with its index `MEMORY.md` and one `.md` note per memory (`android:app/src/main/java/com/adetkov/droid/Backend.kt:38-53`; `docs/audit/memory_pages_voice_notifications.md:35-52, 179-198`). The app process stores no memory content; it reads, edits, and deletes those files through the host on each use (`docs/audit/memory_pages_voice_notifications.md:196-198, 228-291`). The notes are written by the engine (only Claude Code is attributed as writer); the owner's instructions reach every engine each run (`docs/audit/memory_pages_voice_notifications.md:292-347`).

**Decision.**
1. Preserve the exact model: **one memory system** — the engine-maintained instructions/memory files. The Windows Memory page is a viewer/editor over those live files; there is no Windows-side notes store, index database, vector store, cache, or sync job (`docs/audit/memory_pages_voice_notifications.md:375-381`).
2. Keep the file layout relative to a single Droid data root (`%LOCALAPPDATA%\Droid`, ADR-008): the owner's instructions file and the memory directory with `MEMORY.md` + notes, using the same relative names so the page logic and engine view stay identical (`docs/audit/memory_pages_voice_notifications.md:179-198, 375-381`; exact root path fixed in `WINDOWS_ARCHITECTURE.md`, see `docs/audit/android_architecture.md:705`). The Rust host exposes the same `read`, `write`, `memory`, `delete` operations over the files (`docs/audit/agent_sessions_providers.md:37-39`).
3. Preserve the memory page semantics:
   - read instructions + notes on entry; strip frontmatter for display/edit and reattach on save; Save/Discard confirm; Delete/Forget confirm;
   - note list: index entries in index order, then unlisted top-level `.md` files (excluding `MEMORY.md`) sorted by name; missing directory → empty list, no error;
   - delete removes the note file and every `MEMORY.md` line containing `(<filename>)` (the Android `grep -vF` behaviour); empty directory → empty list with no error;
   - frontmatter parser recognizes LF `---\n` delimiters only: files must stay LF (`docs/audit/memory_pages_voice_notifications.md:200-226, 270-291, 382-390, 401-403`).
4. Preserve instruction delivery at every run start: `system.md` + owner instructions are written to the engine's instruction file (Claude reads `CLAUDE.md`; other engines get `AGENTS.md` = filtered `system.md` + owner instructions) (`docs/audit/memory_pages_voice_notifications.md:319-344, 391-394`; `android:app/src/main/assets/setup/bin/phone-agent:152-170`). On Windows the Pi path writes the per-run `AGENTS.md` into the isolated agent dir as in ADR-004 (`docs/audit/windows_platform_ci.md:136-142`; `docs/audit/agent_sessions_providers.md:393`).
5. While no Windows engine writes learned notes, the page shows the existing empty state ("Nothing yet…"); the port does not add a Droid writer to fill that gap (`docs/audit/memory_pages_voice_notifications.md:314-317, 362`).

**Alternatives considered.**
- *A Windows-native memory DB or RAG store.* Rejected: duplicates what the engine already keeps and diverges from the files the engine actually sees; the audit requirement is explicit ("do not create a separate Windows-side notes store, index, or sync") (`docs/audit/memory_pages_voice_notifications.md:375-381`).
- *Caching memory content in the app.* Rejected: Android keeps no app-side copy; reads/writes go to the live files (`docs/audit/memory_pages_voice_notifications.md:196-198, 342-344`).
- *Copying files into a separate export passed to the engine.* Rejected: owner edits would stop reaching the agent at run start (`docs/audit/memory_pages_voice_notifications.md:341-344, 391-394`).

**Consequences.**
- Writes must be atomic (temp file + replace) so a starting agent never reads a half-written file (`docs/audit/memory_pages_voice_notifications.md:253-264`).
- Line endings matter: any Windows tool or editor path that normalizes to CRLF would break the frontmatter display contract; host writes must keep LF (`docs/audit/memory_pages_voice_notifications.md:221-226, 401-403`).
- With Pi as default and no Claude Code on Windows yet (OD-05), learned-memory notes have no writer unless Pi or another engine is given that capability in a future feature; do not build a replacement memory system for this.
- The Memory screen name, strings ("What I know about you", "What you told me", "What I've learned"), and confirmations carry over unchanged (`docs/audit/memory_pages_voice_notifications.md:25-29, 349-373`).

---

### ADR-008 — Storage and credential handling

**Status:** Accepted (Phase 0 baseline).

**Context.** Android stores app-private JSON (`conversations.json`, `later.json`), folders (`shown/`, `stills/`, `models/`, `notes/`, `speaker/`, `uploads/`), and SharedPreferences files (`prefs`, `setup`, `adb`, `updates`); no databases; no preference encryption, but app-private storage with cloud backup disabled (`docs/audit/android_architecture.md:25`; `docs/audit/permissions_settings.md:188-215`; `docs/audit/agent_sessions_providers.md:618-666`). The custom-provider API key is stored in a `provider.key` file (mode 0600) beside an immutable `provider.json` generation, pointed at by `provider.current`; the key is never in `provider.json`, app prefs, or argv (`docs/audit/agent_sessions_providers.md:424-462, 509-521`).

**Decision.**
1. **Data root.** Use a per-user, non-roaming data directory under `%LOCALAPPDATA%\Droid\` for: `data\conversations.json`, `data\later.json`, `data\shown\<chat>\`, `data\stills\<chat>\`, `data\models\`, `data\uploads\<id>\<safeName>`, chat workspaces `workspaces\<chat>\`, agent state `agent\` (home/instructions/memory files, `agent\droid\...`, `agent\apps\<conv12>\`, `agent\pi\...`), provider snapshots, and logs/audit (`docs/audit/android_architecture.md:705`; `WINDOWS_ARCHITECTURE.md` §6.2). Small non-secret preferences live separately at `%APPDATA%\Droid\settings.json` (D-9 in `WINDOWS_ARCHITECTURE.md:48,255-261`). Exact sub-directory names are OD-03.
2. **Conversation persistence.** Keep the Android JSON schema and behaviour: top-level array of conversations with `id`, `title`, `sessionId`, `createdAt`, `updatedAt`, `running`, optional `pinned`/`named`/`app`/`engine`, `messages[]` with `k`, `t`, `ts`, optional `d`, `f` (attachments `n/p/m/s/c`); `Kind` = `USER, AGENT, NOTE, STEP, STATUS, DASH, PAGE, WAKE`; unknown message kinds skipped on load; missing `engine` loads as the legacy default; a conversation left `running` loads with a `STATUS` "Interrupted" message; corrupt/unreadable files are copied to `.bad` before they can be lost (`docs/audit/agent_sessions_providers.md:626-666`; `docs/audit/android_architecture.md:660`). Debounce 1500 ms, urgent `saveNow()` for answers, atomic write through temp file + flush/sync + rename; write UTF-8 without BOM and preserve LF inside file contents (`docs/audit/agent_sessions_providers.md:618-624`).
3. **Scheduled items.** Keep `later.json` shape `{id, conv, at, text, note}` in the data root so scheduled wake-ups and `--at` notifications survive restart; the Windows scheduler mechanism is OD-06 (`docs/audit/android_architecture.md:702`; `docs/audit/ui_navigation_chat.md:1249`).
4. **Settings.** Replace SharedPreferences with `%APPDATA%\Droid\settings.json` (small non-secret roaming preferences; in `%APPDATA%`, not the `%LOCALAPPDATA%\Droid` data root; `WINDOWS_ARCHITECTURE.md:48,258,276`), keeping keys and semantics: `theme`, `engine`, `engineChosen`, `model`/`model_<engine>`, `reasoning_<engine>`, provider metadata (`provider_set`, `provider_url`, `provider_model`, `provider_wire_api`, `provider_models`), `speak`, `home_page`, `locale`, `commands_<engine>`, `not_now`; setup cache is separate state (`docs/audit/permissions_settings.md:188-215`; `docs/audit/agent_sessions_providers.md:404-422`). Settings files are not credential stores (`docs/audit/permissions_settings.md:207, 376`).
5. **Credentials.**
   - Store the custom-provider API key in **Windows Credential Manager** or as a **DPAPI-protected** per-user blob, accessed only through the Rust host (`docs/audit/windows_platform_ci.md:148`; `docs/audit/permissions_settings.md:376`; `docs/audit/agent_sessions_providers.md:715`).
   - Keep the provider snapshot model: immutable generation directory with `provider.json` (no key inside) and a pointer file; keep the legacy single-file fallback/migration if imported; key resolved at spawn time and handed to the engine only as `DROID_PROVIDER_API_KEY` child environment (`docs/audit/agent_sessions_providers.md:424-462, 509-521, 523-528`).
   - Keep key hygiene rules: never in `provider.json`, settings, logs, argv, installer, or repo; redact keys in error messages; drop `Authorization` on cross-origin redirects; reuse a saved key only when the new URL is the same origin; keep the model-fetch URL/candidate/redirect/body-cap behaviour (`docs/audit/agent_sessions_providers.md:466-472, 518-519, 715`).
   - Per-run `models.json` contains the placeholder `"$DROID_PROVIDER_API_KEY"` (or dummy `"droid"` when keyless), never the key; per-run dirs use per-user ACLs equivalent to Android's `0700` dir/`0600` files (`docs/audit/windows_platform_ci.md:137-140, 148`; `docs/audit/agent_sessions_providers.md:509-521`; `android:app/src/main/assets/setup/bin/droid-engine:953-961`).
6. **Public-repository hygiene.** Never commit API keys, tokens, credentials, personal data, conversation data, private screenshots, or local configuration; use synthetic examples. GitHub secret-scanning push protection is enabled on `droid-windows` (`docs/audit/starting_state.md:20`).
7. **No implicit cloud backup.** Droid data stays local; any backup/export is explicit user action (Android disables cloud backup; `docs/audit/permissions_settings.md:120, 312`).

**Alternatives considered.**
- *Keeping Android's Linux files and `0600` modes as the storage contract.* Rejected: the Windows runtime has no Linux rootfs (ADR-003); POSIX modes are replaced by the per-user data root and Windows ACLs. The audit explicitly notes plaintext Android prefs are not a security contract to preserve (`docs/audit/permissions_settings.md:215`).
- *Storing keys in settings JSON, `provider.json`, or installer state.* Rejected by key-hygiene rules (`docs/audit/agent_sessions_providers.md:511, 515`).
- *A SQLite/embedded database instead of the JSON file.* Not chosen: Android uses one JSON file with atomic replace and `.bad` recovery, and keeping the format preserves test and migration parity (`docs/audit/android_architecture.md:25, 660`; `docs/audit/agent_sessions_providers.md:618-666`). Revisit only if measured scale requires it.
- *Roaming `%APPDATA%` for everything.* Not chosen: only the small non-secret `%APPDATA%\Droid\settings.json` roams (D-9; `WINDOWS_ARCHITECTURE.md:48`); conversations, workspaces, sessions, models, logs/audit, and credentials stay machine-local under `%LOCALAPPDATA%\Droid` or Credential Manager/DPAPI, so profile sync of chat data or secrets does not occur.

**Consequences.**
- The Rust host owns all storage writes; the frontend never touches the filesystem directly (ADR-002).
- An interrupted run is marked "Interrupted" on next load, matching Android (`docs/audit/agent_sessions_providers.md:663-665`).
- Importing an existing Android `conversations.json` is possible in principle because the schema is preserved, but it is not part of the Phase 0 baseline (OD-13).
- Exact file paths and directory names beyond the `%LOCALAPPDATA%\Droid` data root and `%APPDATA%\Droid\settings.json` are owned by `WINDOWS_ARCHITECTURE.md`; this ADR fixes the roots, formats, and credential rules.

---

### ADR-009 — Native Windows tools

**Status:** Accepted (framework). Tool enablement lists, shell parity, and a few replacements remain open (OD-04, OD-07, OD-10).

**Context.** Android tools are shell commands inside Droid's Linux (`android`, `shot`, `tap`, `fill`, `droid`) plus engine built-ins (Claude: `Bash, Read, Write, Edit, Grep, Glob, WebSearch, WebFetch`; Pi: `bash, read, write, edit, grep, find, ls`) (`docs/audit/agent_sessions_providers.md:534-579, 581-597`; `android:app/src/main/assets/setup/bin/phone-agent:160-165`). Android defines no Droid-managed MCP servers, extensions, or skills (`docs/audit/agent_sessions_providers.md:21, 601-609`). The Windows port must provide native capabilities: PowerShell, files/folders, process management, app launching, browser interaction, Windows UI automation, CUA actions, MCP servers, and agent extensions/skills.

**Decision.**
1. **Agent shell and built-ins.** Pi runs with its built-in `read`, `write`, `edit`, `grep`, `find`, `ls`, and `powershell` tools; `bash` is removed from `defaultTools` by default (ADR-004). The model-controlled file tools are confined to the allowed roots and read-only exceptions in `WINDOWS_ARCHITECTURE.md` §8.3 by the Droid-owned `tool_call` path guard (ADR-004 decision 6). The `powershell` tool is high-risk/gated and remains disabled in the Phase 1 PoC until the provider key is stripped from tool subprocess environments and environment/Credential Manager reads are classified (ADR-004 decision 3; `WINDOWS_ARCHITECTURE.md` §7 rule 2). Tool events from `powershell` are mapped by the adapter into Droid's step text/work kinds (`docs/audit/windows_platform_ci.md:113, 145-146`; `docs/audit/ui_navigation_chat.md:815-845`).
2. **Process management.** All agent and helper processes are children of the Rust host: spawned without console windows (`CREATE_NO_WINDOW`), guarded by Job Objects with kill-on-close, terminated as a process tree for stop/timeouts, and covered by the lease protocol so a dead app cannot leave runs alive forever (`docs/audit/windows_platform_ci.md:141`; `docs/audit/android_architecture.md:700-701`).
3. **Files and workspaces.** Each chat has a Droid-owned workspace directory `%LOCALAPPDATA%\Droid\workspaces\<chat>\` as the agent's working directory; Pi's project trust is not granted, so workspace `.pi` resources are not loaded (`docs/audit/windows_platform_ci.md:147`; `docs/audit/cua_integration.md:330`). Attachments keep the copy-into-app-store model, sanitized names, 100 MB cap, and max 10 per send, written to `%LOCALAPPDATA%\Droid\data\uploads\<id>\<safeName>` instead of Android external files (`docs/audit/ui_navigation_chat.md:1241`; `docs/audit/agent_sessions_providers.md:676`). Per-chat app folders live at `%LOCALAPPDATA%\Droid\agent\apps\<conv12>\`, and the all-chat mirror at `%LOCALAPPDATA%\Droid\agent\droid\chats.md` (`WINDOWS_ARCHITECTURE.md` §6.2). Shown files and stills keep the same `shown/<chat>/` and `stills/<chat>/` layout under the data root (`%LOCALAPPDATA%\Droid\data\shown\<chat>\`, `...\stills\<chat>\`; `docs/audit/memory_pages_voice_notifications.md:848`).
4. **Windows `droid` helper.** Provide the same agent side-channel ops as Android — `dash`, `show`, `look` (if retained, OD-10), `notify`, `later`, `later_cancel`, `say`, `wait`, `gave_up` — emitting `{"type":"droid","op":...}` JSON lines to the host, with the same id/shape validation and reply semantics (`docs/audit/android_architecture.md:643`; `docs/audit/agent_sessions_providers.md:567-579`). Replace Android's `/proc/$$/fd/1` + non-blocking append emit (`android:app/src/main/assets/setup/bin/droid:100-119`) with a host-owned private channel (inherited write handle or per-run named pipe) and host-written reply files/IPC. Exact transport is fixed in `WINDOWS_ARCHITECTURE.md`; the rule is private to the run, never world-writable, and unavailable outside a Droid task (`docs/audit/ui_navigation_chat.md:1256`).
5. **UI automation and CUA.** All desktop control goes through `cua-driver` under the broker, background-first with mandatory foreground approval (ADR-005, ADR-006). No direct Win32/UI Automation path is exposed to the agent outside the broker. `launch_app`, browser tools, and recording are disabled in Phase 1 and need approval when enabled (`docs/audit/cua_integration.md:335-338, 358`). The Android `android`/`shot`/`tap`/`fill` command wrappers are not recreated; `android-guard`'s display-safety role is replaced by background-first delivery plus explicit foreground approval (`docs/audit/permissions_settings.md:112, 381`; `docs/audit/ui_navigation_chat.md:1236`).
6. **Pages and page actions.** Reuse `droid.css`, `droid.js`, and `marked.min.js` with a WebView2 host implementing the `DroidNative` bridge and the same `send/run/dash/screen/open/close` semantics, renderer crash recovery, and tap/liveness rules (`docs/audit/android_architecture.md:670`; `docs/audit/ui_navigation_chat.md:1234`; `docs/audit/memory_pages_voice_notifications.md:642-694, 830-850`). "Owner gesture authorises page action" becomes a recent-user-input window in the page surface (15 s in Android; desktop policy fixed in the CUA/architecture docs; `docs/audit/ui_navigation_chat.md:1245`).
7. **MCP servers, extensions, skills.** Android manages none (`docs/audit/agent_sessions_providers.md:603-609`). Windows:
   - The only Droid-managed extension is the broker extension from ADR-005, loaded from Droid-owned files in the isolated per-run agent dir (`docs/audit/cua_integration.md:217, 330`).
   - User-installed MCP servers, extensions, and skills are **deferred** to a later feature with its own trust and permission design; until then they are not offered in the UI and project-level Pi resources are not trusted (`docs/audit/windows_platform_ci.md:115, 147`). This avoids giving an agent configuration files it could edit (`docs/audit/cua_integration.md:330, 452`).
   - Extensions must not rely on Pi's `ctx.ui` RPC dialogs because the adapter/session does not implement `extension_ui_response` handling; Droid renders its own UI over private IPC (`docs/audit/cua_integration.md:190`; `docs/audit/windows_platform_ci.md:69`).
8. **Other Android tool surfaces.** `droid look` (hidden-display page QA) and Watch (live hidden display) have no Windows analogue; Live Workspace replaces Watch concept (ADR-005/`CUA_INTEGRATION_ASSESSMENT.md`); `look` is either reimplemented as offscreen page render + lint or dropped (OD-10) (`docs/audit/memory_pages_voice_notifications.md:847`; `docs/audit/ui_navigation_chat.md:1235-1236`; `docs/audit/cua_integration.md:406-420`).

**Alternatives considered.**
- *Bundling Git Bash or a portable shell as the default tool.* Not chosen as default: PowerShell is a Pi built-in on Windows, needs no extra payload, and avoids Git for Windows (`docs/audit/windows_platform_ci.md:110-113, 145`); if Bash parity is later required, a self-contained shell must be bundled and licensed explicitly (OD-04; `docs/audit/windows_platform_ci.md:146`).
- *Shipping Android command names (`android`, `shot`, `tap`, `fill`) as wrappers that shell out to `cua-driver call`.* Rejected: shell-level CUA is hard to broker, loses snapshot/element continuity, and assumes a shell tool; MCP through Pi keeps every call inspectable (ADR-005) (`docs/audit/cua_integration.md:34, 217`).
- *Exposing Tauri's shell plugin to the page/UI layer.* Rejected in ADR-002 (`docs/audit/windows_platform_ci.md:134, 167`).
- *Enabling Pi's `bash` plus a user `PATH` that could contain `cua-driver`.* Rejected: creates a bypass route to the driver; keep it off `PATH` and out of the workspace (`docs/audit/cua_integration.md:40, 330`).

**Consequences.**
- `system.md` is a new Windows brief describing PowerShell, Windows paths, the workspace, the `droid` helper, and CUA usage rules — not a copy of the Android brief (`docs/audit/windows_platform_ci.md:155`; `docs/audit/android_architecture.md:672`).
- No Android hidden display, no `AGENT_DISPLAY`, no protected `/dev`; tool work kinds/tap-animation derivation from Android regexes (`input tap`, `am start`, etc.) must be adapted to CUA/PowerShell commands (`docs/audit/ui_navigation_chat.md:815-845, 1244-1255`).
- The engine tool surface is smaller than Android's for non-Pi engines until those engines are ported (OD-05).

---

### ADR-010 — Packaging

**Status:** Accepted. Code signing, updater policy, and MSI support are open.

**Decision.**
1. **Target and platform:** `x86_64-pc-windows-msvc` first; Windows 10 1709+ (WebView2 support floor 1709+, preinstalled from 1803; practical baseline 1803+) and Windows 11 x64; ARM64 is out of Phase 0 scope (`docs/audit/windows_platform_ci.md:18, 165, 168, 419`).
2. **Installer:** Tauri 2 bundler with `bundle.targets: ["nsis"]` explicitly set; NSIS `installMode` stays `currentUser` (per-user under `%LOCALAPPDATA%`, no administrator); `webviewInstallMode` stays default `downloadBootstrapper` for online installers. MSI is optional and only if enterprise deployment requires it; it needs VBSCRIPT, which was not verified on the runner (`docs/audit/windows_platform_ci.md:21, 168-169, 176-178, 427`; `ci.yml:392-396`; OD-11).
3. **Bundled resources:** portable Node runtime, locked Pi tree and adapter (ADR-004), signature-verified `cua-driver` binaries plus `LICENSE`/`THIRD_PARTY_NOTICES.md` (ADR-005), the Windows `droid` helper, page assets (`droid.css`, `droid.js`, `marked.min.js`, icons, licensed UI/page font), system/document templates, and third-party notices. They go under Tauri `bundle.resources` and are resolved by the Rust host via the path resolver (`docs/audit/windows_platform_ci.md:132-134`; `docs/audit/cua_integration.md:235`; `docs/audit/licensing.md:264-270`).
4. **Build-time staging only.** CI downloads the pinned Node zip and verifies its SHA-256, runs `npm ci --omit=dev --ignore-scripts` in `pi-runtime/` with the committed lockfile, and stages pinned `cua-driver` artifacts with checksums/signature verification. Nothing is downloaded or installed from the internet by the installed app (`docs/audit/windows_platform_ci.md:128-131, 149, 235`; `ci.yml:287-298, 378-390`).
5. **CI artifact:** when the `build_windows_x64` job is active (app and bundled runtime prerequisites present, Phase 4+), `ci.yml` requires `pi-runtime/package.json`, `pi-runtime/package-lock.json`, and `scripts/stage-pi-runtime.ps1`, runs staging, verifies the required `resources/pi-runtime/` files, builds with `tauri build --target x86_64-pc-windows-msvc --bundles nsis --ci`, collects exactly one `*-setup.exe` under `src-tauri/target/**/release/bundle/nsis`, writes `SHA256SUMS.txt`, and uploads both; before Phase 4 the job is skipped and no runtime-less installer is uploaded (`ci.yml:343-425`).
6. **Signing and updates:** not evaluated in Phase 0. Do not ship unsigned installers as a final release; decide code signing (certificate, SmartScreen) and updater mechanism/signing keys before public release (OD-02; `docs/audit/windows_platform_ci.md:179, 430`).

**Alternatives considered.**
- *MSI as primary installer.* Not chosen: VBSCRIPT dependency not verified on the runner; NSIS needs no VBSCRIPT and is smaller (`docs/audit/windows_platform_ci.md:21, 176, 427`).
- *`perMachine`/`both` install.* Rejected: requires administrator, conflicts with per-user no-admin install and the standard-user token model (`docs/audit/windows_platform_ci.md:178`; `docs/audit/permissions_settings.md:397`).
- *Offline WebView2 installer / fixed runtime by default.* Not chosen: large size, only if an offline requirement appears (`docs/audit/windows_platform_ci.md:168, 177`).
- *Running Pi's or `cua-driver`'s upstream install scripts at first launch.* Rejected: runtime network installs, elevation, PATH/Scheduled Task side effects, and supply-chain risk; bundle signed resources instead (`docs/audit/windows_platform_ci.md:82, 149`; `docs/audit/cua_integration.md:234-235`).
- *`bundle.externalBin` sidecars for Node/`cua-driver`.* Not chosen: requires target-triple suffixed binaries and shell-plugin permissions for JS invocation; resources + Rust spawning is used instead (`docs/audit/windows_platform_ci.md:134`).

**Consequences.**
- Installer payload is dominated by the Node runtime, the Pi npm tree, and `cua-driver` binaries; exact size is measured in Phase 4/8.
- Updates stay manual until the signing/updater decision; the update-check concept (`Updates.kt`) can be reused for a Windows release channel once one exists (`docs/audit/android_architecture.md:676`).
- Per-user install avoids elevation for install, run, and bundled-runtime operation (`docs/audit/windows_platform_ci.md:149`).

---

### ADR-011 — Licensing

**Status:** Accepted (Phase 0 baseline). Not legal advice; items flagged for review in `docs/audit/licensing.md` stay for `LICENSING_REPORT.md` and counsel.

**Context.** Droid is GPL-3.0 (root `LICENSE`; `docs/audit/licensing.md:12`). The Android fork carries notices for bundled components and downloads others at runtime (`docs/audit/licensing.md:12-30`). The Windows port bundles new components (Node, Pi, `cua-driver`, Tauri/Rust crates, frontend packages) and must exclude incompatible ones (`docs/audit/cua_integration.md:242-252`).

**Decision.**
1. The Windows repository remains **GPL-3.0**: root `LICENSE` with the project copyright and GPL-3.0 §5(a)/(b) modification/date notice at `LICENSE:1-19` (followed by the GPL text at `LICENSE:21`), a matching prominent notice in `README.md`, and a public source link for binary releases with Corresponding Source/Installation Information where applicable (`docs/audit/licensing.md:101-104, 255, 264`).
2. **Bundled (allowed):** MIT `cua-driver` core with its `LICENSE` and `THIRD_PARTY_NOTICES.md` (including the Inter font SIL OFL 1.1 notice) (`docs/audit/cua_integration.md:245, 252`); MIT Pi (`docs/audit/windows_platform_ci.md:90`); MIT Node.js with its license/notices (`docs/audit/windows_platform_ci.md:121, 131`); the project's own GPL-3.0 code. Tauri, React, Rust crates, and frontend/npm packages are not yet inventoried; their licenses are captured once lockfiles exist, with `cargo deny check` enforcing the Rust policy (`ci.yml:318-326`; `docs/audit/windows_platform_ci.md:218`).
3. **Never bundled:** the `cua-perception` extension and its OmniParser/YOLO AGPL-3.0-only detector (`docs/audit/cua_integration.md:246-252`); Pocket TTS ("for non-commercial use only", `docs/audit/licensing.md:206, 251, 265`); Claude Code (proprietary, user-initiated install only, `docs/audit/licensing.md:221, 257, 265`); the device-specific Google Sans Flex font (`docs/audit/licensing.md:188, 260`); Android `proot`/`talloc` (not used on Windows, `docs/audit/android_architecture.md:678`). Other engines (Codex, OpenCode) are not bundled; if ever distributed, their licenses/NOTICE must be verified (`docs/audit/licensing.md:222-223, 257`).
4. **Notices and in-app licenses.** Ship a third-party notices file and an in-app About/Licenses screen covering every bundled library, native binary, font, and (if downloaded later) model license text — the Android `assets/licenses` gap is not repeated (`docs/audit/licensing.md:208-210, 254, 267`). Keep the independent-project trademark disclaimer (`docs/audit/licensing.md:189, 270`).
5. **License inventory process.** Lockfiles for frontend, Rust, and `pi-runtime`; CI `cargo deny check`, `npm audit`, and `dependency-review-action` (already in `ci.yml:260-341`); a generated license summary of shipped resources checked before adding any binary to `bundle.resources` (`docs/audit/windows_platform_ci.md:215-220`; `docs/audit/licensing.md:269`).
6. **Downloads.** Any future runtime download (voice models, optional engines) is explicit, user-initiated, SHA-256 pinned, and carries its own license/attribution; no silent download of copyleft or non-commercial components (`docs/audit/licensing.md:210-211, 257, 265`).

**Alternatives considered.**
- *Relicensing to a permissive license to simplify bundling.* Rejected: the port is a derivative of GPL-3.0 Droid (`docs/audit/licensing.md:12, 264`).
- *Offering `cua-perception` as an optional in-app download.* Rejected for this port: AGPL-3.0-only detector, ~425 MB download, incompatible with a GPL-3.0 bundle; `parse_visual_regions` returns `not_installed` when absent (`docs/audit/cua_integration.md:252`).
- *Bundling Pocket TTS or Claude Code.* Rejected by license/compatibility terms above.
- *Relying only on app notices without full model license texts.* Rejected: full texts must be included for anything used (`docs/audit/licensing.md:210, 254`).

**Consequences.**
- Some Android voice features cannot be carried over as-is: Pocket TTS is excluded, so TTS must use Windows speech APIs or another clearly licensed engine (OD-08) (`docs/audit/licensing.md:206, 251, 265`).
- Legal-review flags in `docs/audit/licensing.md:23-28, 249-260` (ONNX Runtime third-party notices, GPL notice hygiene, model licenses, Apache NOTICE files, Pi transitive tree) remain open (OD-14) and belong to `LICENSING_REPORT.md` and counsel.
- The TS SDK native package (if ever adopted via the ADR-005 fallback) adds `cua_driver_node_runtime.node` under MPL-2.0 and requires its notice/source offer (`docs/audit/cua_integration.md:176, 245, 252`).

---

### ADR-012 — CI and test strategy

**Status:** Accepted. The Phase 0 workflow exists at `.github/workflows/ci.yml`; later test tiers are planned in `IMPLEMENTATION_PLAN.md`.

**Context.** GitHub-hosted `windows-2025` is a Windows Server 2025 x64 VM (4 CPU/16 GB/14 GB for public repos), free and unlimited on public repositories; Windows VMs run as administrators with UAC disabled and there is no documented interactive console/RDP (`docs/audit/windows_platform_ci.md:187, 238`). Tauri's official WebDriver recipe runs on `windows-latest` (`docs/audit/windows_platform_ci.md:23, 240`), while `cua-driver`'s Windows GUI end-to-end explicitly expects an interactive console or RDP session, and its canonical workflow runs on hosted `windows-latest` only after a strict per-run preflight (`docs/audit/windows_platform_ci.md:23, 241`; `docs/audit/cua_integration.md:36, 260-270`).

**Decision.**
1. **Workflow baseline (`ci.yml`).** Triggers `pull_request` to `main`, `push` to `main`, weekly `schedule`, `workflow_dispatch`; no `pull_request_target`; top-level `permissions: contents: read`; concurrency with cancel-in-progress on PRs; runners pinned to `windows-2025`; actions pinned to full commit SHAs; `persist-credentials: false`; Node `26.15.1`; Rust `1.92.0` (`ci.yml:20-51, 59-63`).
2. **Phase 0 jobs.** `repo_checks` verifies all required Phase 0 documents (`README.md`, all eight root documents, the 11 audit notes, and `ci.yml`) and enforces the forbidden-trigger/runner/read-only-permission invariants; `detect_app` outputs `app` on the presence of `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json` and `runtime` on the presence of `pi-runtime/package.json`, `pi-runtime/package-lock.json`, `scripts/stage-pi-runtime.ps1`, so the documentation-only PR stays green without faking app results (`ci.yml:54-146`).
3. **App jobs once sources exist.** Frontend: `npm ci`, ESLint, `tsc --noEmit`, Vitest single run, production build. Rust: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo test --workspace --locked`. Security: `npm audit --audit-level=high`, `pi-runtime` audit, `cargo audit`, `cargo deny check` with a required `src-tauri/deny.toml`, dependency review on PRs. Build (only when `app` and `runtime` are present, i.e. Phase 4+): requires `pi-runtime/package.json`, `pi-runtime/package-lock.json` and `scripts/stage-pi-runtime.ps1`, stages the Pi runtime, verifies the required `resources/pi-runtime/` files, then builds the NSIS x64 installer and uploads the artifact + checksum; skipped in Phase 2–3 rather than uploading a runtime-less installer (`ci.yml:148-425`).
4. **Lockfiles only.** `npm ci`, `cargo --locked`, committed `pi-runtime/package-lock.json`; no floating versions; no runtime package manager calls (`docs/audit/windows_platform_ci.md:209, 230`; `ci.yml:167-170, 250-257`).
5. **Test tiers** (separated in reporting; never conflated):
   - **Tier 1 — Hermetic, hosted `windows-2025` (required):** compilation, lint, typecheck, unit tests, mocked Tauri IPC (`@tauri-apps/api/mocks`), Pi RPC translation against recorded fixtures (`pi-new.jsonl`, `pi-error.jsonl`), mocked provider endpoints, CUA protocol/broker/permission state-machine tests with no desktop dependency (`docs/audit/windows_platform_ci.md:248-250`; `docs/audit/cua_integration.md:300`).
   - **Tier 2 — App-level WebDriver smoke, hosted `windows-2025` (later, optional job):** Tauri's official recipe (`msedgedriver-tool`, `tauri-driver --locked`) (`docs/audit/windows_platform_ci.md:223, 240, 250`).
   - **Tier 3 — Real CUA Windows background/foreground tests:** build Droid's bundled `cua-driver` plus a Droid-owned fixture harness; run a `verify-user-session`-equivalent preflight (SessionId ≠ 0, `WinSta0`, active input desktop) and **fail, not skip**, when it is absent; assert background UIA/PostMessage state changes with unchanged foreground/z-order/cursor, `move_cursor` `scope:"desktop"` refusal and `scope:"window"` cursor preservation, structured refusals with no side effect, foreground approval path, overlay capture exclusion, emergency stop/revoke, and no shell bypass (`docs/audit/cua_integration.md:270, 300-301, 449-458`). GitHub's hosted-runner docs do not promise an interactive desktop and trycua's own unit workflow sees Session 0 in some contexts, so the preflight is mandatory per run (`docs/audit/cua_integration.md:36, 270`).
   - **Tier 4 — Manual / interactive only, never reported as CI-passed:** UAC prompts and secure desktop, standard-user vs elevated UIPI, human takeover/Take Control with a real person, lock/unlock/RDP reconnect, reboot and logon autostart, Windows 11 desktop-shell fidelity, GPU/display/audio, multi-monitor/DPI, model-backed perception (`docs/audit/windows_platform_ci.md:252-255`; `docs/audit/cua_integration.md:272-283, 302`). Run on a disposable cloud Windows VM (not on the user's PC, never attached to untrusted PRs) or a local Windows 11 machine.
6. **Costs.** Standard hosted `windows-2025` is free/unlimited on this public repo; larger Windows runners are billed even for public repos (4-core $0.022/min and up, Windows 4-core GPU $0.102/min); cloud VM and vendor prices were not verified (`docs/audit/windows_platform_ci.md:260-266`; `docs/audit/cua_integration.md:284-296`). Do not install a self-hosted runner on the user's PC (`docs/audit/windows_platform_ci.md:264, 422`).
7. **Secrets and signing.** No secrets in PR jobs; no real provider API keys in CI; signing material only in a protected release step, following the Android workflow's separation pattern (`docs/audit/windows_platform_ci.md:229, 256`).
8. **CodeRabbit.** Repository review config follows CodeRabbit V3 (`version: 3`, `.coderabbit/instructions/*.md`); owned by `WINDOWS_ARCHITECTURE.md`/infrastructure, not by this ADR (`docs/audit/windows_platform_ci.md:24, 346-407`).

**Alternatives considered.**
- *Unpinned `windows-latest` runner.* Rejected: image migrations would change the toolchain silently; `ci.yml` explicitly enforces `windows-2025` (`docs/audit/windows_platform_ci.md:188`; `ci.yml:101-108`).
- *`pull_request_target` with checkout of PR code.* Rejected: grants write token to untrusted PR code (`docs/audit/windows_platform_ci.md:201`).
- *Running real GUI CUA tests by default on hosted runners without a preflight, or marking Session-0 runs as skipped/passed.* Rejected: would claim results that were not verified (`docs/audit/cua_integration.md:270, 457`).
- *Self-hosted runner on the user's PC.* Rejected: explicit rule; also unsafe for a public repository (`docs/audit/windows_platform_ci.md:264`).
- *Real provider API calls in CI.* Rejected: needs secrets and network; use mocked providers and fixture streams (`docs/audit/windows_platform_ci.md:256`).

**Consequences.**
- CI cost stays at $0 for standard hosted jobs; Tier 3/4 acceptance may need paid cloud VM time or local manual testing (`docs/audit/windows_platform_ci.md:262-265`).
- Hosted CI can prove compile, bundle, unit, mocked IPC, Pi RPC translation, and (later) WebDriver smoke; it cannot prove unprivileged/vs-elevated boundaries or real human approval (`docs/audit/windows_platform_ci.md:246-255, 268`).
- Recommended but not yet present in `ci.yml`: CodeQL (`javascript-typescript`, `rust`) and Dependabot for npm/cargo/github-actions (OD-12; `docs/audit/windows_platform_ci.md:220`).
- `ci.yml`'s Phase 0 required-file list (`ci.yml:69-87`) now includes `README.md` and all eight root Phase 0 documents (including this file, `CUA_INTEGRATION_ASSESSMENT.md`, `LICENSING_REPORT.md`, and `IMPLEMENTATION_PLAN.md`) and is maintained by the CI/infrastructure owner; any new required Phase 0 document must be added there by that owner.

---

## 4. Cross-cutting consequences

### 4.1 Preserved from Android as contracts

| Contract | Evidence |
|---|---|
| `Backend`/`Proc` line-oriented process boundary with lease line | `docs/audit/agent_sessions_providers.md:31-48` |
| Stream-json input line and event shapes (`agent`, `system`, `assistant`, `droid`, `result`) | `docs/audit/agent_sessions_providers.md:209-251`; `docs/audit/ui_navigation_chat.md:473-523` |
| `droid` side-channel ops and reply semantics | `docs/audit/ui_navigation_chat.md:588-597`; `docs/audit/agent_sessions_providers.md:567-579` |
| Page bridge (`DroidNative`, `droid.send/run/dash/screen/open/close`), synthetic origins, CSP | `docs/audit/ui_navigation_chat.md:1234`; `docs/audit/memory_pages_voice_notifications.md:830-850` |
| Conversation JSON schema and recovery behaviour | `docs/audit/agent_sessions_providers.md:626-666` |
| Memory/instruction file model and read/edit/delete semantics | `docs/audit/memory_pages_voice_notifications.md:375-403` |
| Engine ids, model aliases, session-id regexes, reasoning lists | `docs/audit/agent_sessions_providers.md:83-92, 488-496`; `android:app/src/main/java/com/adetkov/droid/Engine.kt:21-47` |
| Design tokens, four-row screen grammar, screen inventory | `docs/audit/design_assets.md:31-65, 80-104`; `docs/audit/ui_navigation_chat.md:26-33, 96-136` |
| Pi RPC adapter behaviour and fixtures | `docs/audit/windows_platform_ci.md:54-70, 143`; `docs/audit/agent_sessions_providers.md:342-389` |

### 4.2 Dropped or redesigned Android behaviour

| Android feature | Disposition | Evidence |
|---|---|---|
| Root/ADB access channel, `su`, `proot`, `Bridge.java`, `app_process` helpers | Dropped | `docs/audit/android_architecture.md:664-665, 678-679` |
| Hidden display, `VdHelper`, `WatchScreen`, `droid look` on hidden display | Dropped / redefined (Live Workspace, optional offscreen lint) | `docs/audit/ui_navigation_chat.md:1235-1236`; `docs/audit/memory_pages_voice_notifications.md:847` |
| Android assistant role, lock-screen gating, Voice Match | Redesigned as desktop hotkey/window; no voice-only unlock | `docs/audit/ui_navigation_chat.md:1239-1240`; `docs/audit/permissions_settings.md:419` |
| Notification channels/`RemoteInput`/`PendingIntent` | Windows toast/tray with in-app fallback | `docs/audit/ui_navigation_chat.md:1237`; `docs/audit/android_architecture.md:703` |
| `AlarmManager` exact alarms | In-process timer/Task Scheduler; keep `later.json` | `docs/audit/ui_navigation_chat.md:1249`; `docs/audit/android_architecture.md:702` |
| Android self-grants (`pm grant`, `appops`, `cmd role`, `deviceidle`) | Dropped; any admin need goes through normal UAC on explicit user action | `docs/audit/permissions_settings.md:378, 386-392` |
| Android system font load | Replaced by system or licensed font | `docs/audit/design_assets.md:42-45`; `docs/audit/licensing.md:188` |
| Pull-to-history, swipe "Not now", touch/haptics/IME insets | Desktop equivalents | `docs/audit/ui_navigation_chat.md:1243-1246` |

### 4.3 Net-new Windows behaviour (no Android equivalent)

- Permission modes (Full Access/Ask), scopes, sensitive-action classifier, approval cards, foreground approval, emergency stop, Take Control, Live Workspace, edge indicator, local audit log (`docs/audit/permissions_settings.md:14-21, 399-405`; `docs/audit/cua_integration.md:332-437`).
- CUA broker, per-session `cua-driver` daemon, driver manifest/policy, Pi broker extension (`docs/audit/cua_integration.md:306-351`).
- Windows Credential Manager/DPAPI credential storage (`docs/audit/windows_platform_ci.md:148`).
- Managed Node + Pi runtime staging and bundled signed `cua-driver` binaries (`docs/audit/windows_platform_ci.md:126-149`; `docs/audit/cua_integration.md:233-236`).

### 4.4 Top risks tracked by these decisions

| Risk | Impact | Mitigation in this ADR set | Evidence |
|---|---|---|---|
| Pi 1.10.0 ↔ `cua-driver` 0.79.0 MCP handshake fails or `--socket` surface differs | ADR-005 blocks | Phase 1 PoC; named fallback; no silent switch | `docs/audit/cua_integration.md:202, 464-466` |
| Hosted runners lack an interactive desktop | Tier 3 CUA tests cannot run | Per-run preflight, fail on Session 0, manual/cloud VM tier | `docs/audit/cua_integration.md:36, 270, 457` |
| cua-driver Pi preset is stale ("Pi does not support MCP") | Misleading docs | Test against exact pinned version; record result for upstream | `docs/audit/cua_integration.md:33, 202, 465` |
| Agent bypasses broker via shell or project config | Permission bypass | Isolated agent dir, project trust off, no shell in Phase 1 or tightly gated, driver off PATH, bounded manifest + policy | `docs/audit/cua_integration.md:40, 330, 337-338, 452` |
| Prompt injection reaches desktop actions | Unauthorized clicks/typing | Background-first, Ask/foreground approvals, stop/Take Control | `docs/audit/cua_integration.md:160, 340, 361-386` |
| GPL/AGPL/non-commercial licensing mistakes | Distribution risk | MIT core only; no perception, no Pocket TTS, no Claude Code; notices; legal review | `docs/audit/licensing.md:249-260`; `docs/audit/cua_integration.md:242-252` |
| Unverified Windows CLI availability for Claude/Codex/OpenCode | Engine scope shrink | Pi is the required default; other engines deferred | `docs/audit/android_architecture.md:731`; `docs/audit/licensing.md:221-224` |
| CRLF rewrite breaks memory frontmatter | Memory page misreads | Host writes LF; parser rule preserved | `docs/audit/memory_pages_voice_notifications.md:221-226, 401-403` |
| cua-driver telemetry/update behaviour unverified | Network/update surprises | Telemetry env off; pin/verify artifacts; audit in implementation | `docs/audit/cua_integration.md:235, 467` |
| Pi npm transitive tree un-inventoried | License/security unknown | Lockfile + `npm audit` + license summary before release | `docs/audit/windows_platform_ci.md:153`; `ci.yml:287-298` |

---

## 5. Decision dependency order

| Order | Decision / deliverable | Depends on | Unlocks |
|---|---|---|---|
| 1 | ADR-003 native runtime + ADR-004 Pi runtime staging + ADR-005 broker PoC | None (Phase 1 PoC) | CUA acceptance, process host design |
| 2 | ADR-002 Rust host + ADR-008 storage/credentials + ADR-001 frontend scaffold | ADR-003 | Phase 2 foundation |
| 3 | ADR-007 memory files + ADR-009 native tools + ADR-001 UI screens | ADR-002, ADR-008 | Phases 3-5 |
| 4 | ADR-006 approval/stop/Take Control UI and broker | ADR-005 PoC result | Phase 6 CUA product integration |
| 5 | ADR-010 signing/updater + ADR-011 license inventory + ADR-012 tiers 2-4 | All above | Phase 8 release |

---

## 6. Open decisions register

| ID | Decision needed | Why it is open | Default if unresolved | Resolve by |
|---|---|---|---|---|
| OD-01 | MCP vs fallback for CUA | Pi ↔ `cua-driver` handshake not yet executed; upstream Pi preset is stale | MCP through Pi with broker extension (ADR-005) | Phase 1 PoC acceptance (`docs/audit/cua_integration.md:219-225, 445-458`) |
| OD-02 | Code signing certificate, SmartScreen handling, Tauri updater mechanism and keys, release channel | Not evaluated in Phase 0 | Manual updates; unsigned installers only for internal testing | Before any public release (`docs/audit/windows_platform_ci.md:179, 430`) |
| OD-03 | Exact installed sub-directory layout under `%LOCALAPPDATA%\Droid` (agent home, workspaces, provider snapshots, logs); `%APPDATA%\Droid\settings.json` is fixed by D-9 | ADR-008 fixes roots/formats only; `WINDOWS_ARCHITECTURE.md` owns paths | `%LOCALAPPDATA%\Droid\` with the layout described in ADR-007/008; settings at `%APPDATA%\Droid\settings.json` | Phase 2 (`WINDOWS_ARCHITECTURE.md`) |
| OD-04 | Shell policy: PowerShell only vs bundling a licensed Bash-compatible shell for Pi `bash` parity | Pi defaults to Git Bash on Windows; ADR-004 removes `bash` by default | PowerShell only; `bash` disabled | Phase 4 (`docs/audit/windows_platform_ci.md:145-146, 155`) |
| OD-05 | Which engines besides Pi (Claude Code, Codex, OpenCode) are ported to Windows and when | Windows CLI availability, flags, and license terms unverified; Claude Code proprietary | Pi only; Memory page shows empty learned notes until an engine writes them | After Phase 4, per engine verification (`docs/audit/android_architecture.md:731`; `docs/audit/licensing.md:221-224`) |
| OD-06 | Windows scheduler for `droid later` / `--at` wake-ups while the app is closed | Task Scheduler vs in-process timer; Android used exact alarms | In-process timer while the app/tray runs; `later.json` retained; scheduling lost if app is fully exited | Phase 7 (`docs/audit/ui_navigation_chat.md:1249`) |
| OD-07 | Default first-run permission mode and exact native-tool coverage of the classifier (PowerShell, file deletes, process kill, environment/Credential Manager/DPAPI reads) | New Windows model; Android has no default to inherit; inherited tool-subprocess environment can expose secrets | Ask-style prompt for destructive/high-risk actions; Full Access only suppresses routine background prompts | Phase 6 product decision (`docs/audit/permissions_settings.md:399-405`) |
| OD-08 | Windows voice scope: STT stack, TTS engine (Pocket TTS excluded), dictation shortcut, no lock-screen voice match | Windows sherpa-onnx/ONNX Runtime availability unverified; TTS licensing | Voice deferred from the first Windows milestone; OS speech APIs considered later | Phase 7 (`docs/audit/android_architecture.md:673, 709`; `docs/audit/licensing.md:251`) |
| OD-09 | UI font choice (system font vs licensed bundled font) and page font mapping | Google Sans Flex is device-specific and cannot be copied | Segoe UI system font for UI; licensed font for pages if design requires | Phase 3 (`docs/audit/design_assets.md:42-45`; `docs/audit/licensing.md:188, 260`) |
| OD-10 | Fate of `droid look` and Watch-specific surfaces on Windows | No hidden Android display; Live Workspace covers user viewing | `look` reimplemented as offscreen render + lint if cheap, otherwise dropped; Watch replaced by Live Workspace | Phase 6/7 (`docs/audit/memory_pages_voice_notifications.md:847`; `docs/audit/cua_integration.md:406-420`) |
| OD-11 | MSI installer and Cloud VM provider/budget for interactive acceptance tests | VBSCRIPT on runner unverified; VM pricing not captured | NSIS only; cloud VM chosen on demand with a cost cap approved before spending | Phase 1/8 (`docs/audit/windows_platform_ci.md:176, 427, 429`) |
| OD-12 | CodeQL and Dependabot adoption | Recommended by audit, not yet in `ci.yml` | Not enabled in Phase 0; enable when app code lands | Phase 2 (`docs/audit/windows_platform_ci.md:220`) |
| OD-13 | Importing an existing Android `conversations.json` | Schema is preserved, so import is possible; not requested yet | Not implemented until requested | Phase 7 (`docs/audit/agent_sessions_providers.md:626-666`) |
| OD-14 | Legal review of GPL notice hygiene, Apache NOTICE coverage, and any future model licenses | Out of scope for engineering; flagged by audit | Carry notices, exclude flagged components, consult before adding | Before release (`docs/audit/licensing.md:249-260, 272-279`) |

---

## 7. Sources and citation index

### 7.1 Workspace audit notes

| Note | Used for |
|---|---|
| `docs/audit/windows_platform_ci.md` | Stack validation (`161-172`), Pi integration and bundling (`28-157`), Tauri/WebView2/packaging (`159-179`), CI baseline (`183-230`), hosted runner capabilities and costs (`234-268`), recommendations and open questions (`416-431`), sources (`435-456`) |
| `docs/audit/cua_integration.md` | cua-driver Windows facts (`23-41, 58-148`), MCP vs SDK (`171-225`), packaging and licensing (`229-252`), hosted GUI tests (`256-303`), broker/approval/stop/Take Control design (`306-437`), PoC criteria (`441-458`), open questions (`462-473`), citation index (`476-550`) |
| `docs/audit/permissions_settings.md` | Android absence of modes (`14-21, 64-98`), engine flags (`39-53`), ConfirmDialog and settings (`128-215`), Android privileged grants (`219-261`), emergency stop (`316-352`), Windows mapping and UAC rules (`356-405`) |
| `docs/audit/licensing.md` | GPL-3.0 and obligations (`12-30, 96-104`), models and Pocket TTS (`196-211`), legal-review flags (`249-260`), implementation notes (`262-270`) |
| `docs/audit/android_architecture.md` | Module/UI/state overview (`20-28, 254-256`), reuse/rewrite table (`637-724`), runtime options (`684-690`), platform mappings (`692-715`), unverified CLI availability (`731`) |
| `docs/audit/agent_sessions_providers.md` | Process/protocol contracts (`31-48, 209-251`), Pi install and per-turn RPC (`289-397`), providers/keys (`400-528`), tools (`534-597`), persistence schema (`613-703`), porting checklist (`717-727`) |
| `docs/audit/memory_pages_voice_notifications.md` | Memory model and requirements (`35-52, 179-198, 375-403`), pages WebView mapping (`830-850`), voice and notifications summaries (`69-101, 1176-1203, 1509-1526`) |
| `docs/audit/ui_navigation_chat.md` | Screens/navigation (`26-33, 96-136`), stream protocol and Runner (`471-607`), Android-to-Windows surface mapping (`1226-1256`) |
| `docs/audit/design_assets.md` | Palette tokens, typography, kit, assets, screenshots (`31-104`) |
| `docs/audit/github_bootstrap.md` | Repository identity and remote (`6-14`) |
| `docs/audit/starting_state.md` | Reference HEAD (`10`), Android 12+ only (`16`), target repo and secret-scanning push protection (`19-20`) |

### 7.2 Android reference source anchors (read-only)

All paths relative to `<android-reference>/`:
- `app/src/main/java/com/adetkov/droid/Engine.kt:21-47` — engine ids, models, session-id regexes, `Engine.of` default `PI`.
- `app/src/main/java/com/adetkov/droid/Backend.kt:38-53` — `Doc.INSTRUCTIONS` and `MEMORY_DIR` definitions.
- `app/src/main/assets/setup/bin/droid-engine:555-573, 940-984` — Pi RPC command line, per-turn run dir, env, prompt flow.
- `app/src/main/assets/setup/bin/droid-install-engine:6-65` — Node ≥ 22.19 and pinned Pi 1.10.0 installation.
- `app/src/main/assets/setup/bin/phone-agent:152-173`, `app/src/main/assets/setup/bin/droid:100-119`, `app/src/main/assets/setup/settings.json:1-6` — instructions delivery, event emit, Claude tool allow-list (as cited in the audit notes).

### 7.3 Upstream documentation

Retrieved by the audit on 2026-12-20 and cited through the notes; not re-fetched for this document:
- Tauri: prerequisites, Windows installer, config reference, resources, sidecar, mocking, WebDriver CI, pipeline docs — `docs/audit/windows_platform_ci.md:448`.
- WebView2: introduction/supported OS, distribution — `docs/audit/windows_platform_ci.md:449`.
- Pi: repository, npm registry metadata, CLI/RPC/environment/configuration/settings/models/SDK/Windows/security docs, standalone build script — `docs/audit/windows_platform_ci.md:450`; MCP/extension docs — `docs/audit/cua_integration.md:516-530`.
- Node.js: downloads, v26.15.1 SHA-256 list, license, SEA status — `docs/audit/windows_platform_ci.md:451`.
- CUA: `trycua/cua`, cua-driver README, permissions MCP/action-support/WINDOWS/RUNTIME docs — `docs/audit/cua_integration.md:480-515`.
- GitHub Actions: hosted runners, billing, larger runners, runner images, security hardening — `docs/audit/windows_platform_ci.md:453`; `docs/audit/cua_integration.md:532-538`.
- CodeRabbit V3 configuration reference and schema — `docs/audit/windows_platform_ci.md:455`.

### 7.4 Checks run for this document

- Read all eleven `docs/audit/*.md` notes and `.github/workflows/ci.yml` (`.github/workflows/ci.yml:1-425`).
- Read the Android reference files listed in §7.2 with read-only file reads.
- Workspace listing/grep commands via the shell wrapper to locate the audit notes and CI file.
- Not run: any build, test, lint, typecheck, installer generation, package manager, Windows API call, GitHub Actions run, or network fetch. No application code was created or modified. The Android reference was not modified.
