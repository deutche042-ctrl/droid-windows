# Phase 0 — Repository setup and audit

**Branch:** `phase-0/repository-and-audit` → `main` in the public repository `deutche042-ctrl/droid-windows` (`docs/audit/github_bootstrap.md:8-14`; `docs/audit/starting_state.md:274-277`).

**Status:** documentation and repository setup only. No application code exists. **Do not merge this PR until the user reviews and approves it.**

## Summary

This PR establishes the Phase 0 foundation for the Droid-for-Windows port:

- **9 root documents** — `README.md` plus the 8 planning, design, licensing, and decision records listed in the documentation index below (`README.md:23-34`; `IMPLEMENTATION_PLAN.md:229`).
- **11 evidence audit notes** in `docs/audit/` covering the Android reference, Linux-side adapter/runtime assumptions, design assets, memory/pages/voice/notifications, permissions/settings, CUA integration, Windows platform/CI, licensing, starting state, and GitHub bootstrap (`README.md:36`).
- **CI baseline** — `.github/workflows/ci.yml`, with Phase 0 repository checks, an app-detection gate, and future application jobs that stay skipped until application sources exist (`ci.yml:1-16,54-146`).
- **Repository setup** — `README.md` (Phase 0 overview, document index, GitHub-first workflow, branch/PR/approval process), GPL-3.0 `LICENSE`, `.gitignore`, CodeRabbit V3 configuration `.coderabbit.yaml`, and nine project review-instruction files under `.coderabbit/instructions/` (`README.md:38-42,75-81`).

**Phase 0 is documentation and repository setup only.** No Windows application code, build system, lockfile, toolchain install, package-manager run, build, lint, typecheck, test, installer, or GitHub Actions run is part of this PR (`README.md:7-11`; `IMPLEMENTATION_PLAN.md:4,36,239-241`). Every stack choice, module, file path, and behavior in the documents is a **design target** grounded in the Android reference and official documentation retrieved on 2026-12-20, not an implementation (`README.md:10`; `WINDOWS_ARCHITECTURE.md:3-4`).

The Android reference at `<android-reference>` (placeholder for the local read-only checkout path, omitted from this public document), HEAD `345d42c63c0235076f3a9ce1a7a80200e0c750f2`, is read-only and was not modified; the audits there used read-only commands only and recorded a clean working tree (`docs/audit/starting_state.md:6,10-16,337-339`). **No Android repository changes were made.**

---

## Deliverables in this PR

| Deliverable | Files |
|---|---|
| Planning and decision documents | `README.md`, `ANDROID_FEATURE_INVENTORY.md`, `WINDOWS_FEATURE_PARITY.md`, `WINDOWS_ARCHITECTURE.md`, `DROID_DESIGN_SYSTEM.md`, `PORTING_DECISIONS.md`, `CUA_INTEGRATION_ASSESSMENT.md`, `LICENSING_REPORT.md`, `IMPLEMENTATION_PLAN.md` (`README.md:23-34`) |
| Evidence audit notes | `docs/audit/android_architecture.md`, `agent_sessions_providers.md`, `cua_integration.md`, `design_assets.md`, `github_bootstrap.md`, `licensing.md`, `memory_pages_voice_notifications.md`, `permissions_settings.md`, `starting_state.md`, `ui_navigation_chat.md`, `windows_platform_ci.md` (`README.md:36`) |
| CI baseline | `.github/workflows/ci.yml` (`README.md:38-42`; `ci.yml:1-424`) |
| Repository hygiene and review setup | `.gitignore`, `LICENSE`, `.coderabbit.yaml`, `.coderabbit/instructions/` (`accessibility.md`, `cua.md`, `data-persistence.md`, `error-handling.md`, `resource-usage.md`, `security-permissions.md`, `tests-regressions.md`, `ui-consistency.md`, `windows-processes.md`), `README.md` (`README.md:38-42`) |

Repository state recorded by the Phase 0 bootstrap audit:

- The repository is public, default branch `main` at `195ccdf332eaae1660448924f6544a5ea10b7a7b`, created 2026-12-20; `origin` is `https://github.com/deutche042-ctrl/droid-windows.git`; the workspace branch is `phase-0/repository-and-audit` tracking `origin/main` (`docs/audit/github_bootstrap.md:8-14,43-53,68-101`; `docs/audit/starting_state.md:319-330`).
- `main` is unprotected and has no rulesets (`docs/audit/starting_state.md:283-295`). The branch/PR/approval workflow is therefore a project rule until branch protection is configured (`README.md:79`; `IMPLEMENTATION_PLAN.md:46,257`).
- Dependabot security updates, secret scanning, and secret scanning push protection are enabled (`docs/audit/starting_state.md:281,297`); this public repository must never contain API keys, tokens, credentials, personal data, conversation data, private screenshots, or local configuration, and examples are synthetic only (`README.md:80`; `.coderabbit/instructions/security-permissions.md:11-15`).
- `.ccode/` is machine-owned and excluded locally through `.git/info/exclude` (`docs/audit/github_bootstrap.md:82`); it is also listed in `.gitignore:77`.
- `LICENSE` starts with the project copyright and GPL-3.0 §5(a)/(b) modification/date notice (`LICENSE:1-19`), followed by the verbatim GNU GPL v3 text copied from the Android reference `LICENSE` (`LICENSE:21-694`; GPL-body SHA-256 `230184f60bae2feaf244f10a8bac053c8ff33a183bcc365b4d8b876d2b7f4809` recorded at `README.md:42`; whole-file SHA-256 `d22b870ecb3a5b4a53a0c6d8918bc0205feae2f21b18982ee16b186070314509`; license facts at `docs/audit/licensing.md:12`).

---

## Documentation index

### Root documents

| Document | Description |
|---|---|
| [README.md](README.md) | Phase 0 overview, planned stack direction, document index, GitHub-first workflow, branch/PR/approval rules, and explicit not-verified list (`README.md:1-98`). |
| [ANDROID_FEATURE_INVENTORY.md](ANDROID_FEATURE_INVENTORY.md) | Inventory of 153 Android features in 19 areas with stable IDs (`NAV-01` … `ACC-06`, `ENG-01`…`ENG-07`), Android source evidence, user-visible behavior, state, and Android-specific dependencies (`ANDROID_FEATURE_INVENTORY.md:7-14,16-41`). |
| [WINDOWS_FEATURE_PARITY.md](WINDOWS_FEATURE_PARITY.md) | Per-feature Windows disposition, target phase, and risks for every feature ID, plus 18 Windows-only `NEW-01` … `NEW-18` requirements; summary counts: 1 reuse concept, 34 port, 70 adapt, 32 rewrite, 8 defer, 8 not applicable (`WINDOWS_FEATURE_PARITY.md:7-13,72-101,372-395`). |
| [WINDOWS_ARCHITECTURE.md](WINDOWS_ARCHITECTURE.md) | Stack validation and deviations, planned repository layout and module boundaries, storage, credentials, Pi runtime, CUA broker boundary, native tools, logging, window/desktop rules, packaging, threat model, CI contract, and open items (`WINDOWS_ARCHITECTURE.md:17-71,170-221,251-317,319-422,426-593,597-612`). |
| [DROID_DESIGN_SYSTEM.md](DROID_DESIGN_SYSTEM.md) | Droid visual and interaction contract transcribed from Android: tokens, typography, components, four-row screen grammar, Dash, motion, reduced motion, desktop layout, DPI, and accessibility (`DROID_DESIGN_SYSTEM.md:7-12,54-67`). |
| [PORTING_DECISIONS.md](PORTING_DECISIONS.md) | Architecture decision record ADR-001 … ADR-012 with status, evidence, rejected alternatives, consequences, cross-cutting risks, and the open-decision register OD-01 … OD-14 (`PORTING_DECISIONS.md:41-56,434-516`). |
| [CUA_INTEGRATION_ASSESSMENT.md](CUA_INTEGRATION_ASSESSMENT.md) | Analysis of official `cua-driver`: MCP-through-Pi versus TypeScript SDK, background/foreground contract, broker design, test tiers, licensing boundary, and Phase 1 PoC recommendation (`CUA_INTEGRATION_ASSESSMENT.md:18-46`). |
| [LICENSING_REPORT.md](LICENSING_REPORT.md) | GPL-3.0 obligations, bundled versus excluded components, notice requirements, third-party licensing evidence, and legal-review flags; evidence only, not legal advice (`LICENSING_REPORT.md:4,18-25,40-60`). |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Phase 0–8 plan with deliverables, acceptance criteria, mandatory PR workflow, three test categories, CI gate rules, security/licensing constraints, hard blockers, risk register R-01 … R-29, and open decisions by phase (`IMPLEMENTATION_PLAN.md:22-41,67-103,107-177,180-218,768-837`). |

### Evidence audit notes (`docs/audit/`)

| Note | Description |
|---|---|
| [android_architecture.md](docs/audit/android_architecture.md) | End-to-end Android architecture: single `:app` module, manual composition root, controller-over-Linux-processes model, storage layout, native code, and reuse/rewrite short form (`docs/audit/android_architecture.md:18-28`). |
| [agent_sessions_providers.md](docs/audit/agent_sessions_providers.md) | Process model, stream-JSON wire protocol, Pi per-turn RPC and Android installation, provider snapshots and key handling, reasoning levels, tools, and conversation persistence (`docs/audit/agent_sessions_providers.md:11-23`). |
| [cua_integration.md](docs/audit/cua_integration.md) | Official `trycua/cua` `cua-driver` facts at pinned snapshots: Windows backend, MCP versus SDK, packaging/licensing, GitHub-hosted GUI test evidence and limits, broker/approval/stop/Take Control design, and Phase 1 PoC criteria (`docs/audit/cua_integration.md:23-41,256-303`). |
| [design_assets.md](docs/audit/design_assets.md) | Visual identity evidence from Android: palette tokens, typography, component kit, Dash character, icons/assets, and reference images; notes the absence of any Windows UI or desktop breakpoints in the Android source (`docs/audit/design_assets.md:15-40`). |
| [github_bootstrap.md](docs/audit/github_bootstrap.md) | GitHub authentication, public repository creation, local workspace initialization, remote/branch setup, and verification command outputs (`docs/audit/github_bootstrap.md:16-101`). |
| [licensing.md](docs/audit/licensing.md) | Android GPL-3.0 baseline, APK-bundled versus runtime-downloaded components, and the highest-priority legal-review flags (`docs/audit/licensing.md:6-30`). |
| [memory_pages_voice_notifications.md](docs/audit/memory_pages_voice_notifications.md) | Memory page over engine-owned files, interactive HTML pages, voice, notifications, and scheduling behavior; also records the Android resource strings (`docs/audit/memory_pages_voice_notifications.md:13-40`). |
| [permissions_settings.md](docs/audit/permissions_settings.md) | Android has no Full Access/Ask modes, no per-conversation permission overrides, no sensitive-action classifier, and only per-run stop; Android permissions/self-grants and their Windows UAC mapping (`docs/audit/permissions_settings.md:12-21`). |
| [starting_state.md](docs/audit/starting_state.md) | Reference repository HEAD/branch/worktree state, remote comparison, GitHub auth, target repository state and protection, and audit caveats (`docs/audit/starting_state.md:6-20,274-297,332-339`). |
| [ui_navigation_chat.md](docs/audit/ui_navigation_chat.md) | Single-activity Compose screens, navigation state machine, turn-based chat, streaming/tool presentation, composer, and page hosts (`docs/audit/ui_navigation_chat.md:11-40`). |
| [windows_platform_ci.md](docs/audit/windows_platform_ci.md) | Stack validation for Tauri 2 + React + TypeScript + Rust + WebView2, Pi bundling facts, Windows installer/packaging, GitHub-hosted runner facts and costs, test tiers, CI baseline, CodeRabbit V3, and open questions (`docs/audit/windows_platform_ci.md:8-24,183-268,409-431`). |

### Repository setup and review files

| File | Description |
|---|---|
| [.github/workflows/ci.yml](.github/workflows/ci.yml) | Phase 0 CI baseline: `repo_checks` and `detect_app` always run; `frontend`, `rust`, `security`, `dependency_review` are gated on app sources and `build_windows_x64` also requires the bundled Pi runtime prerequisites (Phase 4); all are skipped in Phase 0 (`ci.yml:18-424`; `WINDOWS_ARCHITECTURE.md:560-583`). |
| [.gitignore](.gitignore) | Ignores build outputs, `node_modules`, Rust `target`, staged/generated runtime outputs (`pi-runtime/node/`, `resources/`), local configuration, `.ccode/`, secrets, and OS files; lockfiles stay tracked (`README.md:40`; `.gitignore:3-7,37-46,57-77`). |
| [LICENSE](LICENSE) | Project copyright and GPL-3.0 modification/date notice at `LICENSE:1-19`, then the verbatim GNU GPL v3 text copied from the Android reference `LICENSE` at `LICENSE:21-694` (`README.md:42`; `docs/audit/licensing.md:12`). |
| [.coderabbit.yaml](.coderabbit.yaml) | CodeRabbit V3 configuration (`version: 3`) with high-risk guidance, review tools (`actionlint`, `clippy`, `eslint`, `gitleaks`, `markdownlint`, `osvScanner`, `psscriptanalyzer`, `yamllint`), `auto_review` for PRs targeting `main`, and `auto_approvals.enabled: false` (`.coderabbit.yaml:12-90`; `README.md:41,78`). |
| [.coderabbit/instructions/](.coderabbit/instructions/) | Nine path-scoped review instruction files: `accessibility.md`, `cua.md`, `data-persistence.md`, `error-handling.md`, `resource-usage.md`, `security-permissions.md`, `tests-regressions.md`, `ui-consistency.md`, `windows-processes.md` (`README.md:41`; `.coderabbit.yaml:3-9`). |

---

## Answers to the eight review points

### 1. What can be reused

"Reuse" in the parity plan means reusing a concept, specification, format contract, or asset — not lifting Android Compose code (`WINDOWS_FEATURE_PARITY.md:99-101`). Of the 153 Android features, the parity summary records 1 **Reuse concept**, 34 **Port**, 70 **Adapt**, 32 **Rewrite**, 8 **Defer**, and 8 **Not applicable** (`WINDOWS_FEATURE_PARITY.md:72-97`).

- **Design as specification.** Exact light/dark palette tokens, derived semantic tokens, typography rules, the shared component kit, the four-row screen grammar (`Where` → `DashLine` → body → talk bar), the agent-page CSS system, the procedural Dash character (colors, 26 named `Feel` expressions, geometry, motion), motion/reduced-motion semantics, and icons/brand assets are transcribed from Android into `DROID_DESIGN_SYSTEM.md` (`DROID_DESIGN_SYSTEM.md:60-70,162-325,896-1082`; `docs/audit/design_assets.md:31-40`).
- **Plain web page assets.** `droid.css`, `droid.js`, `marked.min.js`, and `icons.woff2` are planned under `assets/` and reused/adapted for the WebView2 page host (`WINDOWS_ARCHITECTURE.md:65,181-182,436`; `DROID_DESIGN_SYSTEM.md:64`).
- **Language-agnostic contracts preserved as specifications even where code is rewritten** (`WINDOWS_ARCHITECTURE.md:59-69`):
  - Stream-JSON wire protocol between the app and all engines: user input `{"type":"user","message":{"role":"user","content":"..."}}`; output events `agent`, `system` (`init`/`status`/`compact_boundary`), `assistant` (`text`/`tool_use`), `droid`, `result` (`WINDOWS_ARCHITECTURE.md:63`; `docs/audit/agent_sessions_providers.md:14`).
  - `droid` side-channel ops `dash`, `show`, `look`, `look_done`, `notify`, `later`, `later_cancel`, `say`, `wait`, `gave_up`, `closed` with existing JSON shapes and id validation (`WINDOWS_ARCHITECTURE.md:64`).
  - Page bridge `window.DroidNative` (`droid.send/run/dash/screen/open/close`), tap grace/liveness rules, per-page synthetic origin, CSP, and file-serving rules (`WINDOWS_ARCHITECTURE.md:65`; `WINDOWS_ARCHITECTURE.md:436`).
  - On-disk formats: conversation JSON (`Store` schema, atomic writes, `.bad` recovery), `later.json`, provider snapshot layout/precedence, engine session-id conventions/regexes (`WINDOWS_ARCHITECTURE.md:66`).
  - Agent instruction/prompt roles (`system.md` + owner `CLAUDE.md` delivered as `AGENTS.md` per run) and the single memory file model (owner instructions + engine memory files; no second store) (`WINDOWS_ARCHITECTURE.md:67-68`; `WINDOWS_FEATURE_PARITY.md:40-51`).
  - Settings semantics: logical preference keys/defaults for theme, engine, per-engine model, reasoning levels, provider metadata, `speak`, home page, commands, etc. (`WINDOWS_ARCHITECTURE.md:69`).
- **Logic to port rather than invent.** Android's Pi RPC translation behavior in the Python `droid-engine` adapter (events, tool-name mapping, per-run `models.json`, session-id validation, stall watchdog, cleanup) and its recorded fixtures `pi-new.jsonl` / `pi-error.jsonl` are the specification for the Windows Node adapter and its tests (`WINDOWS_ARCHITECTURE.md:42,355-359`; `docs/audit/agent_sessions_providers.md:16-17`; `docs/audit/windows_platform_ci.md:62-64`). The `droid` CLI op shapes are reimplemented as a bundled Node script or Rust binary (`WINDOWS_ARCHITECTURE.md:364`).
- **Engine defaults and identities.** Engine ids `claude`, `codex`, `opencode`, `pi`; "none or unknown → Pi"; `PREFERRED` order Pi → Codex → OpenCode → Claude; Pi session-id regex `[A-Za-z0-9](?:[A-Za-z0-9._-]{6,78})[A-Za-z0-9]` (`WINDOWS_ARCHITECTURE.md:323,351`; `docs/audit/windows_platform_ci.md:19,33-37`).
- **License text and attribution.** Root `LICENSE` carries the project copyright and GPL-3.0 modification/date notice at `LICENSE:1-19`, followed by the verbatim GPL-3.0 text from the Android reference at `LICENSE:21-694`; preserve the fork notice and upstream attribution (`README.md:42`; `LICENSING_REPORT.md:44-59`; `docs/audit/licensing.md:12`).
- **Android material that is deliberately not carried over.** ADB/root access channels, `su`, `proot`, `Bridge.java`, `app_process` helpers, `VdHelper`, the hidden display, and Android self-grants are dropped rather than reused (`WINDOWS_ARCHITECTURE.md:57`; `docs/audit/android_architecture.md:24,27-28`; `WINDOWS_FEATURE_PARITY.md:57-66`).

### 2. What must be rewritten

- **All Android Compose UI.** The single-activity Compose UI with a hand-written `Screen` enum and Android-only surfaces is replaced by a React + TypeScript desktop UI in Tauri 2/WebView2, carrying over behavior and design only (`docs/audit/ui_navigation_chat.md:19-36`; `WINDOWS_FEATURE_PARITY.md:99`; `DROID_DESIGN_SYSTEM.md:48-52`).
- **The Android platform surface.** Activities/Services/Receivers, SharedPreferences/Intent/PendingIntent, WebView, Notification/Alarm/Assistant APIs, JDBC-style platform bindings, JNI/sherpa Android AAR, ADB bridge, `proot`/chroot, and `VdHelper` are replaced or dropped (`docs/audit/android_architecture.md:27-28`; `WINDOWS_ARCHITECTURE.md:57`).
- **Host and adapter code.** `Backend`/`Host`/`phone-agent`, the Python `droid-engine` Pi translator, and the Python `droid` CLI are rewritten as a Rust host (`AgentHost`, `pi_runtime`, storage, providers, credentials, CUA broker, native tools), a Node adapter, and a bundled `droid` shim; Windows must not require Python, `su`, WSL, or `proot` (`WINDOWS_ARCHITECTURE.md:40-43,196-204,361-366`; `PORTING_DECISIONS.md:47-49`).
- **Prompts and instructions.** `system.md`, the default `CLAUDE.md` guidance, and page/notification instructions are rewritten for PowerShell, Windows paths, the Droid workspace, `droid` side-channel behavior, and `cua-driver` usage; Android shell commands, `/tmp/screen.png`, `shot`/`tap`/`fill`, `/sdcard`, and hidden-display references are removed (`WINDOWS_ARCHITECTURE.md:446`; `WINDOWS_FEATURE_PARITY.md:387`).
- **New Windows-layer behavior with no Android equivalent** (not parity): Full Access/Ask permission modes and overrides, sensitive-action classifier, action-approval UI, mandatory foreground approval, global emergency stop, Take Control, Live Workspace, edge activity indicator, CUA broker/manifest/policy integration, Credential Manager/DPAPI credential storage, tray/startup presence replacing the Android foreground service, Windows toast/tray notifications and wake-ups (`WINDOWS_FEATURE_PARITY.md:59-66,372-395`; `PORTING_DECISIONS.md:50-52,217-247`).
- **Memory implementation, not the memory model.** The single engine-owned file set is preserved; the Windows host's read/write/memory/delete operations and Windows path resolution are new code. Exact per-engine Windows path resolution is **not verified** and is a Phase 4 gate (`WINDOWS_FEATURE_PARITY.md:40-51`; `WINDOWS_ARCHITECTURE.md:280,603`).
- **Platform-bound assets/tools.** Android voice libraries and JNI code do not carry over; native Windows sherpa-onnx/ONNX Runtime/WASAPI/TTS availability is unverified. Google Sans Flex is device-specific and must not be copied; the default UI font is the Windows system font (`WINDOWS_ARCHITECTURE.md:442,521`; `PORTING_DECISIONS.md:510-511`).

### 3. How the Windows design will preserve Droid's identity

- **Visual identity is transcribed from the Android source, not re-invented.** The design contract carries forward exact light (`bg #FFFFFF / text #0D0D0D / surface #F2F2F2 / call #5A5FD6`) and dark (`bg #101010 / text #ECECEC / surface #242424 / call #B3B7FF`) palette tokens and derived semantic tokens, typography, the shared component kit, the four-row grammar (`Where` → `DashLine` → body → talk bar), the agent-page stylesheet, Dash's colors/26 `Feel` expressions/geometry/motion, motion durations and reduced-motion semantics, and the icon set/brand assets (`docs/audit/design_assets.md:31-40`; `DROID_DESIGN_SYSTEM.md:54-67`).
- **Behavioral identity is preserved through the contracts in question 1**: Pi remains the default engine, the engine-owned memory system is not duplicated, conversation/provider/page-bridge formats stay compatible, engine ids and session-id rules are preserved, and settings keep their logical keys/defaults (`WINDOWS_ARCHITECTURE.md:59-69,323`; `WINDOWS_FEATURE_PARITY.md:40-51`).
- **Droid strings are kept unless a product decision changes them.** Example: the actual source strings "What I know about you" / "Your instructions, and what I've learned" are used rather than the audit request's wording (`WINDOWS_FEATURE_PARITY.md:51`; `docs/audit/memory_pages_voice_notifications.md:25-29`).
- **Desktop adaptation is explicit, not a stretched phone.** The design system adds Windows layout rules: single main window, default 1200 × 820 logical px, minimum 640 × 560, native title bar, sidebar + four-row main column + optional right context pane, compact/medium/expanded/wide breakpoints (640–899 / 900–1199 / 1200–1599 / ≥1600), bottom sheets below 900 px and centered modal dialogs at ≥900 px, logical-px DPI scaling, window/state persistence across resize, and keyboard/accessibility/high-contrast/reduced-motion rules (`WINDOWS_ARCHITECTURE.md:460-495`; `DROID_DESIGN_SYSTEM.md:7-12`).
- **Brand/attribution identity is preserved.** Keep the GPL-3.0 license, fork notices, upstream credits, and independent-project/trademark disclaimer; keep the Material Symbols attribution and other third-party notices; do not bundle Google Sans Flex or vendor logos (`WINDOWS_FEATURE_PARITY.md:68`; `LICENSING_REPORT.md:44-59`; `PORTING_DECISIONS.md:511`).
- **State is shown truthfully.** Distinct loading/empty/running/stopped/interrupted/waiting-for-approval/foreground-active/error states; unconfirmed action effects are shown as unverified, never as success (`.coderabbit/instructions/ui-consistency.md:45-48`; `WINDOWS_ARCHITECTURE.md:409,415`).

### 4. How Pi Agent will run without manual developer-tool installation

- **Pi is the default and only bundled engine.** The real `@earendil-works/pi-coding-agent@1.10.0` (MIT; requires Node `>=22.19.0`) remains the default engine, as on Android (`Engine.of(null|unknown)` returns `Engine.PI`) (`docs/audit/windows_platform_ci.md:19,34-37`; `WINDOWS_ARCHITECTURE.md:30,323,332`; `PORTING_DECISIONS.md:148-151`).
- **Bundled runtime shipped as Tauri resources.** Build-time staging produces a portable official Node.js Windows x64 zip at exactly **26.15.1** (SHA-256 recorded in the audit: `d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e`) and a locked Pi npm tree installed with `npm ci --omit=dev --ignore-scripts` from committed `pi-runtime/package.json` + `pi-runtime/package-lock.json` (`WINDOWS_ARCHITECTURE.md:331-332,520`; `PORTING_DECISIONS.md:152`). The runtime is resolved from Tauri `bundle.resources` and spawned by Rust; `bundle.externalBin` sidecars are avoided so the webview never receives shell-execute permission (`WINDOWS_ARCHITECTURE.md:335`).
- **Staging runs only at build/release time.** `scripts/stage-pi-runtime.ps1` (not yet written; Phase 4) downloads the pinned Node zip with SHA-256 verification, runs the locked `npm ci`, and stages `resources/pi-runtime/`. `build_windows_x64` runs only when `pi-runtime/package.json`, `pi-runtime/package-lock.json`, and `scripts/stage-pi-runtime.ps1` all exist (Phase 4), then runs the script and fails if the staged `resources/pi-runtime/node/node.exe`, `node_modules/@earendil-works/pi-coding-agent/package.json`, or `adapter/adapter.js` are missing; before Phase 4 the job is skipped rather than uploading a runtime-less installer (`WINDOWS_ARCHITECTURE.md:520`; `ci.yml:343-390`). Build outputs `pi-runtime/node/` and `resources/` are never committed (`.gitignore:37-46`; `WINDOWS_ARCHITECTURE.md:188`).
- **Per-turn runtime shape.** The Rust host spawns the bundled `node.exe` adapter with `CREATE_NO_WINDOW` in a Job Object; the adapter spawns Pi per turn as `node.exe ...\dist\bundle\cli.js --mode rpc --provider droid-custom [--model …] [--thinking …] [--session-id …]` with a fresh per-run agent directory (isolated `PI_CODING_AGENT_DIR`, `models.json`, generated `AGENTS.md`, Droid extension files), shared sessions directory, `PI_OFFLINE=1`, `PI_SKIP_VERSION_CHECK=1`, and a minimal sanitized `PATH`/environment; the provider key is passed only through the child environment as `DROID_PROVIDER_API_KEY` when configured, otherwise omitted (`WINDOWS_ARCHITECTURE.md:344-351`; `PORTING_DECISIONS.md:153-158`).
- **Nothing is installed or updated at user runtime.** The app never runs `npm`, `npx`, `apk`, `curl | sh`, `irm ... | iex`, Pi self-update (`pi update`), Pi version/catalog network checks, or GitHub "latest" resolution (`WINDOWS_ARCHITECTURE.md:338`; `PORTING_DECISIONS.md:152,164`). Users install no developer tools.
- **Tools adapt to stock Windows.** Pi's `defaultTools` removes `bash` and adds `powershell` (uses `pwsh.exe` if present, otherwise Windows PowerShell), so Git for Windows is not required; the adapter maps `powershell` tool events to Droid steps (`WINDOWS_ARCHITECTURE.md:43,348`; `PORTING_DECISIONS.md:156`).
- **RPC behavior is preserved.** One JSONL prompt line; split stdout on LF only; wait for `agent_settled`; drain stdout continuously; close stdin after settled, wait up to 5 s, then terminate the process tree; 300 s no-output watchdog; delete the run directory; emit a `result` on every failure path; adapt Pi `extension_ui_request` dialogs instead of hanging (`WINDOWS_ARCHITECTURE.md:355-359`).
- **Fallback.** A Bun-compiled Pi standalone build from pinned release source is the named fallback only if Option A cannot be staged; Node SEA is rejected; the in-process TypeScript SDK is not selected (`PORTING_DECISIONS.md:161-164`).
- **Known caveats.** Installed size and runtime memory are unmeasured; Pi's transitive npm tree is not yet inventoried/audited; `extension_ui_request` policy is a Phase 4 decision; Pi/Node upgrades require re-running the recorded-fixture tests (`PORTING_DECISIONS.md:168-171`; `WINDOWS_ARCHITECTURE.md:325,611`).

### 5. How CUA Driver will be packaged and integrated

- **Component choice.** Use the official `trycua/cua` `cua-driver` (MIT core; Rust workspace `0.79.0` at the audit snapshot) with its native Windows backend — UI Automation, background `PostMessage`/synthetic pen-touch input, explicit foreground `SendInput`, Windows.Graphics.Capture/PrintWindow/DXGI capture, and a click-through agent-cursor overlay. Droid does not build its own input-injection server (`CUA_INTEGRATION_ASSESSMENT.md:20-26`; `docs/audit/cua_integration.md:25-41`).
- **Packaging.** Bundle the pinned, Authenticode-signed `cua-driver.exe`, `cua-driver-uia.exe`, and (only if custom cursor themes are offered) `cua-cursor-theme.exe` from the official Windows x64 release zip, plus `LICENSE` and `THIRD_PARTY_NOTICES.md`, in per-user Tauri resources. Verify release SHA-256 and Authenticode signatures at build/release time; pin an exact version (never "latest") (`WINDOWS_ARCHITECTURE.md:377`; `PORTING_DECISIONS.md:188`; `CUA_INTEGRATION_ASSESSMENT.md:22`).
- **Installation rules.** Never run the upstream `install.ps1` (it self-elevates to register a `RunLevel=Highest` autostart task), register no Scheduled Task, keep the driver off user `PATH` and outside the agent working directory, start/stop it only from the broker, and set `CUA_TELEMETRY=0` and `DO_NOT_TRACK=1` (`WINDOWS_ARCHITECTURE.md:378`; `CUA_INTEGRATION_ASSESSMENT.md:26`).
- **Exclusions.** Never bundle, download, install, offer, or enable `cua-perception` (AGPL-3.0-only OmniParser); `parse_visual_regions` returns `not_installed`; no `unrestricted`/yolo driver mode (`WINDOWS_ARCHITECTURE.md:380`; `PORTING_DECISIONS.md:204-206`; `docs/audit/cua_integration.md:35`).
- **Privilege.** The driver runs as a standard-user, Medium-integrity child of the Droid app in the interactive user session (Session 1+; Session 0 refused); it is never elevated; UAC secure desktop is neither captured nor automated; elevated targets refuse with `background_uipi_blocked` (`WINDOWS_ARCHITECTURE.md:379`; `docs/audit/cua_integration.md:29`).
- **Runtime architecture.** A Rust `cua_broker` owns one `cua-driver.exe serve` daemon per active Droid session/run on a private owner-ACL named pipe `\\.\pipe\droid-cua-<id>`, in `bounded` mode with `--capability-manifest <droid-generated manifest>` and `--approve-capability-manifest`, plus a Droid-generated static policy (background/window only as defense in depth). The manifest omits `run_steps`, `run_script`, `bring_to_front`, `kill_app`, `launch_app`, perception, browser tools, recording, display-scope capture/input, and clipboard (`WINDOWS_ARCHITECTURE.md:384-395`; `PORTING_DECISIONS.md:184`).
- **Pi integration.** A Droid-owned Pi extension registers `cua-driver mcp --socket <pipe>` through `pi.registerMcpServer(...)` with `exposure: "direct"` (or an equivalent per-run `mcp.json` in the isolated agent dir), so tools appear as `mcp__cua-driver__*`; the same extension's `tool_call` hook intercepts every CUA call, asks the Rust broker over private local IPC, and returns `{block:true, reason}` on deny (`WINDOWS_ARCHITECTURE.md:396`; `PORTING_DECISIONS.md:185-187`).
- **Broker policy and product behavior.** Background-first default for every call; structured refusals (`background_unavailable`, `background_occluded`, `background_uipi_blocked`, `foreground_unavailable`) are never auto-escalated to foreground; Full Access suppresses routine Droid prompts only for non-foreground, low-risk in-manifest background actions; foreground-class calls always require explicit per-call approval even in Full Access; Ask mode requires an explicit decision and defaults to deny on timeout/close; content-free audit log; global emergency stop uses Pi `clear_queue`/`abort` plus `cua-driver revoke --all`/`stop`/`end_session`/tree termination; Take Control blocks new CUA calls and requires explicit release and fresh observation; Live Workspace and the edge indicator are read-only/status surfaces (`WINDOWS_ARCHITECTURE.md:398-415`; `PORTING_DECISIONS.md:221-235`).
- **Not yet proven.** ADR-005 is **Proposed — pending the Phase 1 PoC (OD-01)**. The Pi 1.10.0 ↔ `cua-driver` 0.79.0 MCP handshake, the `--socket` tool surface, and broker gating are **not verified** in Phase 0. If the handshake fails, document the exact failure and choose the named fallback — the official one-shot CLI/skill route or a Droid-owned Node sidecar using the TypeScript SDK — against the same broker/approval criteria; do not switch silently (`PORTING_DECISIONS.md:49,178,191-199`; `CUA_INTEGRATION_ASSESSMENT.md:30-36`).
- **Phase 1 must verify** (not assume): `--version`/`doctor` in an interactive session; daemon on a private pipe with bounded manifest/policy; Pi MCP `initialize`/`tools/list` and `mcp__cua-driver__*` exposure; `tool_call` blocking a call with no side effect; `--socket` tool list; `revoke --all`/`stop`; shell-bypass attempts (`WINDOWS_ARCHITECTURE.md:421`; `PORTING_DECISIONS.md:191-197`).

### 6. Which CUA tests can genuinely run on GitHub-hosted Windows runners

Tests are split into three categories that must be reported separately and never conflated (`IMPLEMENTATION_PLAN.md:111-117,174`):

| Category | What it covers | Can it genuinely run on GitHub-hosted `windows-2025`? |
|---|---|---|
| **A. Compilation / unit tests** | Frontend ESLint, `tsc --noEmit`, Vitest with mocked Tauri IPC; Rust `rustfmt --check`, Clippy `-D warnings`, `cargo test --workspace --locked`; Pi adapter tests against recorded `pi-new.jsonl`/`pi-error.jsonl` fixtures; mocked provider endpoints; storage/atomic-write tests | **Yes** — no desktop needed (`IMPLEMENTATION_PLAN.md:113-115`; `docs/audit/windows_platform_ci.md:246-250`). |
| **B. CUA protocol / integration tests** | MCP `initialize`/`tools/list` against a mock or the real driver over stdio/pipe schema; bounded manifest/policy generation; broker allow/deny/classifier/approval-digest/TTL state machines; Pi `tool_call` block semantics with a mock MCP server; Stop/Take Control transitions; `revoke --all`/`session_ended` handling; refusal-code handling; fixture journal asserting no desktop side effects | **Yes** — deterministic tests with no desktop dependency (`IMPLEMENTATION_PLAN.md:116`; `docs/audit/cua_integration.md:300`). |
| **C. Actual Windows GUI background-control tests** | Real bundled `cua-driver.exe` driving a Droid-owned fixture window/app in an interactive session: background UIA/`PostMessage`/pen input changes fixture state while foreground window, z-order, real cursor, and input-leak sentinel stay unchanged; known-dropped targets refuse with `background_unavailable`/`background_occluded` and no side effect; explicit foreground delivery; agent cursor overlay; broker denial leaves fixture unchanged | **Only if a strict per-run preflight proves an interactive desktop.** A dedicated job must verify Session 1+ (reject Session 0), `WinSta0`, and the active input desktop and **fail, not silently skip**, when absent. Do not assume hosted runners are interactive (`IMPLEMENTATION_PLAN.md:117,130,173`; `docs/audit/cua_integration.md:258-270`). |

Details and caveats:

- **The evidence on category C is mixed and is resolved conservatively.** trycua's canonical Windows E2E workflow runs on GitHub-hosted `windows-latest`/`windows-2022`/`windows-2025` using a strict `verify-user-session.ps1` preflight, and its release gate uses the hosted default; trycua's own unit workflow shows a hosted Windows runner can be in Session 0 in some contexts (`docs/audit/cua_integration.md:36,258-270`). The platform audit instead records the `cua-driver` README requirement of "an interactive console or RDP session" and lists real hosted CUA GUI automation as not runnable (`docs/audit/windows_platform_ci.md:23,241,251`). The plan does not paper over this: hosted runners are not guaranteed to provide an interactive desktop, so Droid's category C job must preflight per run and fail on Session 0; a skipped Session-0 run never counts as passed (`IMPLEMENTATION_PLAN.md:130`; `CUA_INTEGRATION_ASSESSMENT.md:42`).
- **Fallback for category C acceptance:** a disposable cloud Windows VM with an active RDP session (runner installed on that cloud VM, never on the user's PC and never attached to untrusted public PRs) or a local Windows 11 x64 machine with recorded results (`IMPLEMENTATION_PLAN.md:153-157`; `docs/audit/windows_platform_ci.md:264-265`).
- **What hosted CI cannot genuinely validate** (`docs/audit/cua_integration.md:272-282`; `docs/audit/windows_platform_ci.md:251-256`; `IMPLEMENTATION_PLAN.md:136-143`):
  - Real UAC prompts, elevation consent, and the UAC secure desktop — hosted Windows VMs run as administrators with UAC disabled, and the driver can neither see nor click a UAC prompt.
  - The real standard-user versus elevated integrity boundary and `background_uipi_blocked` — upstream has no canonical elevated fixture and does not count UIPI as covered.
  - Human-in-the-loop approval UX, physical mouse/keyboard takeover, and physical multi-monitor/DPI/IME/audio devices.
  - Lock/unlock, RDP reconnect, and reboot-plus-logon autostart flows.
  - Windows 11 desktop-shell fidelity — standard `windows-2025` is Windows Server 2025 x64, not a Windows 11 client desktop.
  - GPU-accelerated rendering (only paid larger runners offer a GPU) and nested virtualization/Hyper-V (not officially supported).
  - Optional external-app suites and the model-backed perception lane (no provisioned weights; perception is excluded from Droid).
  - Signed-installer SmartScreen/first-run behavior and real provider API calls (no signing secrets or API keys in PR jobs; use mocked providers and synthetic data).
- **Runner/cost facts.** Standard `windows-2025` is Windows Server 2025 x64 (4 CPU / 16 GB / 14 GB for public repositories) and is free and unlimited for this public repository; larger Windows runners are billed even for public repositories; cloud Windows VM pricing was not captured; never install a self-hosted runner on the user's PC (`docs/audit/windows_platform_ci.md:187,196,262-266`; `IMPLEMENTATION_PLAN.md:151-157`).
- **No CUA test was executed in Phase 0** — no driver, Pi, or GitHub Actions run was performed (`CUA_INTEGRATION_ASSESSMENT.md:4`; `docs/audit/cua_integration.md:17`).

### 7. How GitHub Actions will build and test the application

The baseline is `.github/workflows/ci.yml` (`ci.yml:1-424`; `WINDOWS_ARCHITECTURE.md:560-587`).

**Workflow posture**

- Triggers: `pull_request` targeting `main`, `push` to `main`, weekly `schedule`, and `workflow_dispatch`; no `pull_request_target`, no workflow_run, no secrets referenced (`ci.yml:20-28`; `WINDOWS_ARCHITECTURE.md:565`).
- Top-level `permissions: contents: read`; `dependency_review` adds only `pull-requests: read` (`ci.yml:30-31,334-336`).
- One run per ref with PR runs cancelled in progress; default shell `pwsh` (`ci.yml:33-39`).
- Every job runs on pinned `windows-2025`, never `windows-latest`; actions are pinned to full commit SHAs with version comments; every checkout uses `persist-credentials: false` (`ci.yml:15,56,60-62,117,152,201,264,332,347`; `WINDOWS_ARCHITECTURE.md:564-567`).
- Workflow-level pins: `NODE_VERSION: "26.15.1"` and `RUST_TOOLCHAIN: "1.92.0"`; these must stay aligned with the staged Node zip and `src-tauri/rust-toolchain.toml` added in Phase 2 (`ci.yml:45-49`; `WINDOWS_ARCHITECTURE.md:569`).

**Jobs**

| Job | Runs when | What it does | Evidence |
|---|---|---|---|
| `repo_checks` | Always (Phase 0 green) | Verifies 21 required Phase 0 files (`README.md`, all eight root documents, 11 audit notes, and `ci.yml`) exist and are non-empty; verifies `ci.yml` contains no forbidden trigger or runner literal and declares `contents: read`. Reports only repository checks, never an app result. | `ci.yml:54-113` |
| `detect_app` | Always | Sets `outputs.app=true` only when `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json` all exist, and `outputs.runtime=true` only when `pi-runtime/package.json`, `pi-runtime/package-lock.json`, and `scripts/stage-pi-runtime.ps1` all exist; otherwise logs the missing files. | `ci.yml:115-146` |
| `frontend` | App detected | `actions/setup-node` with Node 26.15.1 and npm cache; `npm ci`; `npm run lint` (ESLint); `npm run typecheck` (`tsc --noEmit`); `npm run test` (Vitest single run); `npm run build`. | `ci.yml:148-195` |
| `rust` | App detected | Sets up Node and `npm ci` + `npm run build` for frontend assets; installs Rust 1.92.0 with `rustfmt`/`clippy`; caches `src-tauri -> target`; `cargo fmt --all -- --check`; `cargo clippy --workspace --all-targets --locked -- -D warnings`; `cargo test --workspace --locked`. | `ci.yml:197-258` |
| `security` | App detected | `npm ci` then `npm audit --audit-level=high`; if `pi-runtime/package-lock.json` exists, `npm ci --prefix pi-runtime --omit=dev --ignore-scripts` + `npm audit --prefix pi-runtime --audit-level=high --omit=dev`; installs `cargo-audit` and `cargo-deny` with `--locked`; `cargo audit`; requires `src-tauri/deny.toml` and runs `cargo deny check`. | `ci.yml:260-326` |
| `dependency_review` | Pull request with app detected | `actions/dependency-review-action` v5.0.1 with `fail-on-severity: high`; does not check out PR code. | `ci.yml:328-341` |
| `build_windows_x64` | App and bundled Pi runtime prerequisites detected, and `frontend`, `rust`, `security` passed | `npm ci`; requires `pi-runtime/package.json`, `pi-runtime/package-lock.json`, and `scripts/stage-pi-runtime.ps1`, runs `scripts/stage-pi-runtime.ps1`, and verifies `resources/pi-runtime/node/node.exe`, `resources/pi-runtime/node_modules/@earendil-works/pi-coding-agent/package.json`, and `resources/pi-runtime/adapter/adapter.js` exist before building; skipped in Phase 2–3 while runtime prerequisites are absent; builds with `.\node_modules\.bin\tauri.cmd build --target x86_64-pc-windows-msvc --bundles nsis --ci`; requires exactly one `*-setup.exe` under `src-tauri/target/**/release/bundle/nsis`; computes its SHA-256, writes `artifacts/SHA256SUMS.txt`, and uploads the installer + checksum (`if-no-files-found: error`, retention 14 days). | `ci.yml:343-424` |

- **Phase 0 execution behavior.** Only `repo_checks` and `detect_app` run; all application jobs are skipped by `if: needs.detect_app.outputs.app == 'true'` (and `build_windows_x64` additionally by `needs.detect_app.outputs.runtime == 'true'`) because no application or runtime files exist (`ci.yml:151,200,263,331,346`; `WINDOWS_ARCHITECTURE.md:576-583`). A skipped job is not a passed job and is never reported as one (`IMPLEMENTATION_PLAN.md:164`).
- **Application contract required to activate the jobs** (defined in `WINDOWS_ARCHITECTURE.md:585-587`): `package.json` scripts `lint`, `typecheck`, `test` (Vitest single run), `build`; a local `@tauri-apps/cli` dev dependency so `node_modules/.bin/tauri.cmd` exists; committed `package-lock.json`, `src-tauri/Cargo.lock`, and `src-tauri/deny.toml`; `tauri.conf.json` with explicit bundle targets (`["nsis"]`) and `beforeBuildCommand`/`frontendDist`; `pi-runtime/package.json` + `pi-runtime/package-lock.json` and `scripts/stage-pi-runtime.ps1` when the bundled runtime lands (Phase 4; required for `build_windows_x64` to activate); aligned Node/Rust versions.
- **Jobs to be added by later phase PRs, not present now:** Tauri WebDriver smoke tests (`msedgedriver-tool` + `tauri-driver --locked`, Tauri's official Windows recipe); `pi-adapter` tests; CUA protocol/broker tests; the dedicated CUA real-GUI job with strict interactive-session preflight. Any new job must keep the same hardening posture (SHA-pinned actions, read-only permissions, no secrets, `persist-credentials: false`, pinned `windows-2025`) (`IMPLEMENTATION_PLAN.md:166`; `WINDOWS_ARCHITECTURE.md:566,591`; `docs/audit/windows_platform_ci.md:223,240,250`).
- **Not in the baseline:** CodeQL and Dependabot adoption are recommended by the audit but are not in `ci.yml`; that is open decision OD-12, deferred to Phase 2 (`IMPLEMENTATION_PLAN.md:167`; `PORTING_DECISIONS.md:514`).
- **Required-file coverage resolved:** the `$required` list in `ci.yml:69-87` now covers `README.md` and all eight root documents (`WINDOWS_ARCHITECTURE.md`, `WINDOWS_FEATURE_PARITY.md`, `DROID_DESIGN_SYSTEM.md`, `ANDROID_FEATURE_INVENTORY.md`, `PORTING_DECISIONS.md`, `CUA_INTEGRATION_ASSESSMENT.md`, `LICENSING_REPORT.md`, `IMPLEMENTATION_PLAN.md`), all 11 audit notes, and `ci.yml`; future additions still update `$required` (`IMPLEMENTATION_PLAN.md:103,255`).

### 8. Every known blocker and technical risk

#### 8.1 Hard merge/release blockers

`IMPLEMENTATION_PLAN.md:768-779` defines these as blockers:

1. Any mandatory check red on the PR head SHA, or a check not run/skipped without explicit, user-acknowledged justification (`IMPLEMENTATION_PLAN.md:772`).
2. Any unresolved valid CodeRabbit finding, or a review that never ran but was claimed as passed (`IMPLEMENTATION_PLAN.md:773`).
3. Missing explicit user approval before merge; any direct push to `main`; any auto-merge; any push to a repository other than `deutche042-ctrl/droid-windows` (`IMPLEMENTATION_PLAN.md:774`).
4. Any secret, credential, personal data, conversation data, private screenshot, or local configuration in the diff or artifact; unresolved secret scanning alert (`IMPLEMENTATION_PLAN.md:775`).
5. Adding an excluded component (`cua-perception`/AGPL, Pocket TTS without clearance, Claude Code binaries, `proot`/`talloc`, Google Sans Flex) or running upstream installers/`npm`/`pip`/`irm` at app runtime (`IMPLEMENTATION_PLAN.md:776`).
6. Any elevation bypass: admin manifest, elevated service/task, stored admin token, UAC automation, silent self-grants, `unrestricted` CUA mode, `install.ps1` execution, or a broker that can widen permissions from an agent request (`IMPLEMENTATION_PLAN.md:777`).
7. Any claim of CUA GUI acceptance passed without an interactive-session preflight pass or a recorded manual/cloud-VM run (`IMPLEMENTATION_PLAN.md:778`).
8. Phase-gate blockers: OD-01 unresolved before Phase 6; Phase 4 memory path-resolution gate not passed before memory UI completion; legal review not recorded before public release (`IMPLEMENTATION_PLAN.md:779`).

#### 8.2 Technical and delivery risk register (R-01 … R-29)

Each row comes from `IMPLEMENTATION_PLAN.md:781-814`; the citation in the last column is the register row.

| ID | Risk / open blocker | Mitigation / trigger |
|---|---|---|
| R-01 | Pi 1.10.0 ↔ `cua-driver` 0.79.0 MCP handshake and `--socket` tool surface unverified (OD-01); blocks ADR-005 because it was not executed in the audit | Timeboxed Phase 1 PoC; named fallback (official CLI/skill route or TS SDK sidecar) only on concrete failure; trigger: PoC item 2 fails (`IMPLEMENTATION_PLAN.md:785`) |
| R-02 | Hosted runner interactive desktop not guaranteed; Session 0 observed in some hosted contexts; false "passed" risk | Per-run preflight that fails, not skips; cloud VM/manual fallback; report category C separately; trigger: preflight fails (`IMPLEMENTATION_PLAN.md:786`) |
| R-03 | Audit notes disagree on whether hosted runners can run CUA GUI control (`docs/audit/windows_platform_ci.md:23,241,251` vs `docs/audit/cua_integration.md:36,260-270`) | Conservative resolution in `IMPLEMENTATION_PLAN.md:130`; never claim an unverified pass; trigger: any report claims a hosted CUA GUI pass without preflight evidence (`IMPLEMENTATION_PLAN.md:787`) |
| R-04 | Upstream `cua-driver` Pi preset claims Pi lacks MCP | Verify against the exact pinned Pi binary; record result for upstream; trigger: PoC runs (`IMPLEMENTATION_PLAN.md:788`) |
| R-05 | Agent bypasses broker via shell, project config, or extensions | Driver off `PATH`/cwd; isolated agent dir; project trust off; shell gating/disable; bounded manifest + policy; explicit bypass tests; trigger: any CUA tool call not passing the Pi gate (`IMPLEMENTATION_PLAN.md:789`) |
| R-06 | Prompt injection via screen content or web pages drives actions | Background-first; Ask/foreground approvals; classifier fail-closed; Stop/Take Control; screen content treated as untrusted; trigger: design/review of approval flows (`IMPLEMENTATION_PLAN.md:790`) |
| R-07 | Full Access mistaken for elevation or UAC bypass | UI mode indicator, tests, review rules, no admin manifests/tasks; trigger: any elevated process/helper proposal (`IMPLEMENTATION_PLAN.md:791`) |
| R-08 | Elevated-target UIPI refusals (`background_uipi_blocked`) after tool runs | Terminal refusal with clear UI explanation; user acts outside Droid; trigger: repeated user confusion (`IMPLEMENTATION_PLAN.md:792`) |
| R-09 | `cua-driver` telemetry/auto-update/`cua-driver-uia.exe` behavior unverified | Telemetry env off; inspect code paths in PoC; pin version; verify signature/hash; never expose the UIA pipe; trigger: PoC/phase audit (`IMPLEMENTATION_PLAN.md:793`) |
| R-10 | Pocket TTS non-commercial license conflicts with GPL-3.0 distribution | Exclude from bundle/offer until legal clearance; OS TTS fallback; trigger: any voice bundling proposal (`IMPLEMENTATION_PLAN.md:794`) |
| R-11 | Voice model license texts missing; Windows STT/ONNX Runtime binaries unverified (OD-08) | Defer voice or use OS APIs; include full texts + hashes; decide OD-08; trigger: Phase 7 voice planning (`IMPLEMENTATION_PLAN.md:795`) |
| R-12 | Pi transitive npm dependency licenses/security not inventoried | Lockfile, `npm audit`, generated license inventory/SBOM; `cargo deny`/`npm audit` in CI; trigger: Phase 4 lockfile added (`IMPLEMENTATION_PLAN.md:796`) |
| R-13 | GPL modification/copyright notices and Apache NOTICE coverage incomplete | Partially mitigated in Phase 0: project copyright and GPL-3.0 §5(a)/(b) modification/date notice added to `LICENSE:1-19` and README; add Android-derived source headers as counsel advises, full notices inventory, legal review OD-14; trigger: before public release (`IMPLEMENTATION_PLAN.md:797`) |
| R-14 | WebView2 Runtime not listed on the runner; synthetic `*.droid.page` interception/bridge unverified | WebView2 bootstrapper; early spike; WebView2 tests; fallback design preserving origin/CSP; trigger: Phase 3 WebDriver / Phase 7 pages prototype (`IMPLEMENTATION_PLAN.md:798`) |
| R-15 | Windows availability and flags of Claude Code/Codex/OpenCode unverified (OD-05) | Pi only bundled; engine ids preserved, others disabled with explanation; verify each before adding; trigger: request to enable another engine (`IMPLEMENTATION_PLAN.md:799`) |
| R-16 | Engine memory/instruction path resolution on Windows unverified; CRLF risk | Phase 4 gate proving Pi reads/writes the expected files; LF-only writes; tests; trigger: Phase 4 acceptance (`IMPLEMENTATION_PLAN.md:800`) |
| R-17 | MSI/VBSCRIPT availability on `windows-2025` unverified (OD-11) | NSIS primary; MSI only after verification; trigger: enterprise MSI request (`IMPLEMENTATION_PLAN.md:801`) |
| R-18 | Code signing, Tauri updater keys, SmartScreen first-run UX undecided/unresearched (OD-02) | Decide in Phase 8 with the user; protected release job only; test unsigned first; trigger: before public release (`IMPLEMENTATION_PLAN.md:802`) |
| R-19 | CodeRabbit GitHub App authorization and live V3 config not confirmed | Confirm app authorization; validate config against the V3 schema; keep auto-approvals off; record the first review honestly; trigger: first PR where CodeRabbit is expected (`IMPLEMENTATION_PLAN.md:803`) |
| R-20 | `main` unprotected, no required status checks | Follow the PR workflow; recommend branch protection/ruleset requiring CI + review (admin action, not done); trigger: direct-push risk or accidental merge (`IMPLEMENTATION_PLAN.md:804`) |
| R-21 | Accidental self-hosted runner on the user's PC or committed binaries/`node_modules`/`.ccode` | No self-hosted runner unless a disposable cloud VM; `.gitignore`; review; never attach public PRs; trigger: any runner/binary addition (`IMPLEMENTATION_PLAN.md:805`) |
| R-22 | Task Scheduler wake-while-closed behavior unverified (OD-06) | Default in-process timer; opt-in per-user task with manual verification; document limitation; trigger: Phase 7 scheduling (`IMPLEMENTATION_PLAN.md:806`) |
| R-23 | Pi `extension_ui_request` dialogs can block RPC | Adapter policy (auto-cancel/deny) or no UI-requiring extensions; test; trigger: Phase 4 adapter (`IMPLEMENTATION_PLAN.md:807`) |
| R-24 | Pi Windows default tool is Git Bash; `system.md`/steps assume Bash/POSIX | PowerShell tool + rewritten prompt + step labels; no Git requirement; trigger: Phase 4/5 (`IMPLEMENTATION_PLAN.md:808`) |
| R-25 | Over-claiming verification in docs/PRs (no code/CI run in Phase 0) | Evidence rules; exact commands/results in PRs; manual checks labelled; trigger: every PR (`IMPLEMENTATION_PLAN.md:809`) |
| R-26 | Public-repo data leakage/secrets; push protection enabled is not a substitute for care | No secrets/personal data/screenshots; synthetic fixtures; review; secret scanning; trigger: any detected alert (`IMPLEMENTATION_PLAN.md:810`) |
| R-27 | OS baseline Windows 10 1709+/11 x64 differs from hosted Windows Server 2025 behavior | Manual Windows 11 x64 matrix; no Windows 7/8.1 claims; x64 first; trigger: release acceptance (`IMPLEMENTATION_PLAN.md:811`) |
| R-28 | Cloud VM/budget for interactive acceptance unverified (OD-11) | User-approved cost cap; local Windows 11 fallback; no runner on the user's PC; trigger: need for interactive/UAC testing (`IMPLEMENTATION_PLAN.md:812`) |
| R-29 | Pi/Node version drift and lockfile maintenance burden | Pin exact versions; Dependabot/manual review; fixture re-runs on upgrades; trigger: version bump PR (`IMPLEMENTATION_PLAN.md:813`) |

#### 8.3 Open decisions (OD-01 … OD-14)

From `PORTING_DECISIONS.md:499-516`:

| ID | Decision needed | Default if unresolved | Resolve by |
|---|---|---|---|
| OD-01 | MCP vs fallback for CUA | MCP through Pi + broker extension (ADR-005); upstream Pi preset is stale and the handshake is unexecuted | Phase 1 PoC (`PORTING_DECISIONS.md:503`) |
| OD-02 | Code signing, SmartScreen handling, Tauri updater mechanism/keys, release channel | Manual updates; unsigned installers only for internal testing | Before any public release (`PORTING_DECISIONS.md:504`) |
| OD-03 | Exact installed sub-directory layout under `%LOCALAPPDATA%\Droid` | Root/formats from ADR-008; layout in `WINDOWS_ARCHITECTURE.md` | Phase 2 (`PORTING_DECISIONS.md:505`) |
| OD-04 | Shell policy: PowerShell only vs a licensed Bash-compatible shell | PowerShell only; `bash` disabled | Phase 4 (`PORTING_DECISIONS.md:506`) |
| OD-05 | Which engines besides Pi are ported and when | Pi only | After Phase 4, per-engine verification (`PORTING_DECISIONS.md:507`) |
| OD-06 | Windows scheduler for `droid later`/`--at` while the app is closed | In-process timer while app/tray runs; `later.json` retained; scheduling lost if fully exited | Phase 7 (`PORTING_DECISIONS.md:508`) |
| OD-07 | Default first-run permission mode and native-tool coverage of the classifier | Ask-style prompt for destructive/high-risk actions; Full Access only suppresses routine background prompts | Phase 6 (`PORTING_DECISIONS.md:509`) |
| OD-08 | Windows voice scope (STT stack, TTS engine, dictation shortcut) | Voice deferred from the first Windows milestone; OS speech APIs considered later | Phase 7 (`PORTING_DECISIONS.md:510`) |
| OD-09 | UI font choice and page font mapping | Segoe UI system font; licensed font only if design requires | Phase 3 (`PORTING_DECISIONS.md:511`) |
| OD-10 | Fate of `droid look` and Watch-specific surfaces | `look` as offscreen render + lint if cheap, else dropped; Watch replaced by Live Workspace | Phase 6/7 (`PORTING_DECISIONS.md:512`) |
| OD-11 | MSI installer and cloud VM provider/budget for interactive acceptance | NSIS only; cloud VM chosen on demand with an approved cost cap | Phase 1/8 (`PORTING_DECISIONS.md:513`) |
| OD-12 | CodeQL and Dependabot adoption | Not enabled in Phase 0; enable when app code lands | Phase 2 (`PORTING_DECISIONS.md:514`) |
| OD-13 | Importing an existing Android `conversations.json` | Not implemented until requested | Phase 7 (`PORTING_DECISIONS.md:515`) |
| OD-14 | Legal review of GPL notice hygiene, Apache NOTICE coverage, and future model licenses | Carry notices, exclude flagged components, consult before adding | Before release (`PORTING_DECISIONS.md:516`) |

#### 8.4 Additional unverified gaps and recorded inconsistencies

- **Pi prebuilt Windows release assets and Bun availability.** The Pi release page's asset list did not load in the audit, so a published `pi-windows-x64.zip` could not be confirmed; building from pinned source with Bun is documented but Bun was not verified on `windows-2025` (`docs/audit/windows_platform_ci.md:425`; `PORTING_DECISIONS.md:161`).
- **Node pin.** Node 26.15.1 is the LTS observed on 2026-12-20 and the selected pin (>= 22.19.0 required by Pi); CI, the staged runtime, and the frontend toolchain must stay aligned (`docs/audit/windows_platform_ci.md:426`; `WINDOWS_ARCHITECTURE.md:331,569`; tracked as R-29).
- **VBSCRIPT, WebView2 runtime, VM pricing, signing, and missing runs.** VBSCRIPT on `windows-2025` (R-17), WebView2 Runtime not listed in the image README (R-14), Azure/AWS VM prices not captured (R-28), code signing/SmartScreen not researched (R-18), and no build/test/Actions run executed in Phase 0 (R-25) are recorded at `docs/audit/windows_platform_ci.md:427-431`.
- **Inconsistency 1 — hosted-runner CUA boundary.** `docs/audit/windows_platform_ci.md:23,241,251` records the interactive console/RDP requirement and concludes hosted runners cannot validate real CUA GUI control; `docs/audit/cua_integration.md:36,260-270` records trycua's canonical hosted Windows E2E with a strict per-run preflight. The plan resolves this conservatively: preflight-gated dedicated job that fails rather than skips, manual/cloud-VM fallback, and no unverified claims (`IMPLEMENTATION_PLAN.md:130,258,863`; R-03).
- **Inconsistency 2 — memory audit predates the native-Windows decision.** `docs/audit/memory_pages_voice_notifications.md:377-394` describes a Linux environment for memory paths; the accepted native-Windows architecture controls the path under the Droid agent home (`%LOCALAPPDATA%\Droid\agent\home\...`), and exact engine path resolution remains a Phase 4 verification gate (`IMPLEMENTATION_PLAN.md:259,864`; `WINDOWS_ARCHITECTURE.md:280,603`; R-16).
- **Process gaps rather than technical blockers:** `main` is unprotected with no required checks (R-20; `docs/audit/starting_state.md:283-295`), and CodeRabbit GitHub App authorization is unverified (R-19; `docs/audit/windows_platform_ci.md:412`).

---

## What was actually verified in Phase 0 — and what is deliberately not claimed

### A. Checked directly while preparing this PR body (read-only, workspace only)

- **Required Phase 0 files exist and are non-empty.** The `$required` list in `.github/workflows/ci.yml:69-87` lists 21 paths (`README.md`, the eight root documents including `PORTING_DECISIONS.md`, `CUA_INTEGRATION_ASSESSMENT.md`, `LICENSING_REPORT.md`, and `IMPLEMENTATION_PLAN.md`, the 11 `docs/audit/*.md` notes, and `.github/workflows/ci.yml`); presence/non-emptiness is enforced by `repo_checks`.
- **License hashes verified.** `certutil -hashfile LICENSE SHA256` returned `d22b870ecb3a5b4a53a0c6d8918bc0205feae2f21b18982ee16b186070314509` for the whole workspace file (which includes the project notice at `LICENSE:1-19`); the embedded GPL body (`LICENSE:21-694`) matches the Android reference `LICENSE` byte-for-byte with SHA-256 `230184f60bae2feaf244f10a8bac053c8ff33a183bcc365b4d8b876d2b7f4809`, which is the reference-file hash recorded at `README.md:42`.
- **CI invariant greps.** A grep of `.github/workflows/ci.yml` for `pull_request_target|windows-latest|contents: *read` returned only lines 31 (`contents: read`), 110 (the `repo_checks` message string), and 335 (`pull-requests` job permissions `contents: read`): no `pull_request_target` or `windows-latest` literal is present, and `contents: read` is declared at `ci.yml:31,335`.
- **No application sources exist.** `src-tauri` and `package.json` are absent from the workspace, matching `detect_app`'s expected `app=false` path (`ci.yml:132-146`).
- **Branch/commit state at body-writing time.** Current branch is `phase-0/repository-and-audit`; `HEAD` and `origin/main` both resolve to `195ccdf332eaae1660448924f6544a5ea10b7a7b`; `git status --short` shows `README.md` modified and the Phase 0 files/docs as untracked working-tree changes that make up this PR.
- **Android reference untouched in this session.** No commands were issued against `<android-reference>` while preparing this body; only workspace files were read.

### B. Recorded by the Phase 0 audit notes (static, read-only, retrieved 2026-12-20; not re-run here)

- Reference repository HEAD `345d42c63c0235076f3a9ce1a7a80200e0c750f2` on `main`, equal to `origin/main`, clean working tree, only read-only git commands used (`docs/audit/starting_state.md:6,10-16,110-126,337-339`).
- GitHub CLI authentication; public repository creation; local workspace init with `.ccode/` excluded via `.git/info/exclude`; `origin` remote and `phase-0/repository-and-audit` branch setup and verification; no tokens written to files or remote URLs (`docs/audit/github_bootstrap.md:20-30,43-62,68-101,103-108`).
- Target repository state: public, default branch `main`, `main` unprotected with no rulesets, Dependabot security updates, secret scanning, and secret scanning push protection enabled (`docs/audit/starting_state.md:274-297`).
- All Android source, upstream `cua-driver`/Pi, and official documentation facts in the audit notes and root documents are static source/document readings performed for Phase 0; no build, install, package manager, toolchain, or runtime execution was used for them (`docs/audit/windows_platform_ci.md:10`; `docs/audit/cua_integration.md:17`; `docs/audit/android_architecture.md:11-13`; `CUA_INTEGRATION_ASSESSMENT.md:4,60`).
- `WINDOWS_ARCHITECTURE.md:593` records that the workflow YAML was validated as YAML and the `repo_checks` script was simulated locally during document authoring; that was not re-run in this session.

### C. Deliberately not claimed

- **No Windows application build, lint, typecheck, unit test, installer generation, package-manager run, or toolchain install** was executed. The repository has no application code; `npm`, `cargo`, and `tauri` commands were not run (`README.md:9-11`; `IMPLEMENTATION_PLAN.md:4,36-37,239`; `docs/audit/starting_state.md:338`).
- **No GitHub Actions run is claimed in this PR body.** No workflow run for this PR was executed or observed while writing this body. The Phase 0 expectation — `repo_checks` and `detect_app` pass, all app jobs skipped (`ci.yml:54-146`; `WINDOWS_ARCHITECTURE.md:583`) — is an expectation, not an observed result; see the PR Checks tab for the actual run.
- **No CodeRabbit review has been run** and CodeRabbit GitHub App authorization on `deutche042-ctrl/droid-windows` is unverified; `.coderabbit.yaml` has not been validated against the live V3 schema by a review service here (`docs/audit/windows_platform_ci.md:409-412`; `IMPLEMENTATION_PLAN.md:102`).
- **No CUA, Pi, `cua-driver`, Tauri, WebView2, NSIS, or Windows API behavior was executed.** Upstream and runner behavior is "as written in source or official documentation retrieved 2026-12-20" (`CUA_INTEGRATION_ASSESSMENT.md:4`; `docs/audit/cua_integration.md:17`; `docs/audit/windows_platform_ci.md:431`).
- **No real UAC/secure-desktop, standard-user/elevated boundary, Windows 11 desktop, multi-monitor/DPI/IME/audio hardware, or human-takeover behavior is verified**; hosted CI cannot prove those (`WINDOWS_ARCHITECTURE.md:591-593`; `IMPLEMENTATION_PLAN.md:136-143`).
- **No legal conclusion is claimed.** `LICENSING_REPORT.md` is evidence for review, not legal advice; flagged items require qualified counsel before distribution (`LICENSING_REPORT.md:4,25`; `docs/audit/licensing.md:22-30`).
- **No upstream URLs were re-fetched for this body.** Upstream facts are cited through the Phase 0 audits as retrieved on 2026-12-20 (`WINDOWS_ARCHITECTURE.md:13`; `CUA_INTEGRATION_ASSESSMENT.md:12`).
- **No secret scan was run by the author of this body.** Repository-side secret scanning and push protection are enabled (`docs/audit/starting_state.md:281,297`), but that is a backstop, not a review result.
- **No push, merge, or other GitHub write is performed as part of writing this body.**

---

## Merge and approval note

- This PR is **documentation and repository setup only**: no application code, no build dependencies, no toolchain or package-manager installation, and **no Android repository changes** (`IMPLEMENTATION_PLAN.md:36`; `README.md:7-11`; `docs/audit/starting_state.md:6,337-338`).
- **Do not merge this PR until the user reviews and approves it.** Only the repository owner/user merges pull requests; automation and agents do not merge, do not enable auto-merge, and do not push to `main` (`README.md:77-81`; `IMPLEMENTATION_PLAN.md:84`; `IMPLEMENTATION_PLAN.md:774`).
- Because `main` is currently unprotected, this approval workflow is a procedural project rule until the user configures branch protection or rulesets with required checks (`README.md:79`; `docs/audit/starting_state.md:283-295`; `IMPLEMENTATION_PLAN.md:46,257`).
- Expected merge gate for this PR: GitHub Actions green for the PR head SHA (`repo_checks` and `detect_app` pass; app jobs skipped and not counted as passes), CodeRabbit review if installed with every valid finding resolved or invalid ones justified, and explicit user approval (`IMPLEMENTATION_PLAN.md:86-98,237-242`). Phase 1 code work must not begin until this PR is merged and the user approves starting Phase 1 (`IMPLEMENTATION_PLAN.md:263,269`).
