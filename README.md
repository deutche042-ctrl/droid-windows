# Droid for Windows

Native Windows desktop port of **Droid**, the Android personal-agent app. The Android reference is the fork `deutche042-ctrl/droid-android11` at HEAD `345d42c63c0235076f3a9ce1a7a80200e0c750f2` (`docs/audit/starting_state.md:10-16`); this repository is the public GPL-3.0 `deutche042-ctrl/droid-windows` (`docs/audit/github_bootstrap.md:8-14`; `docs/audit/licensing.md:12,96-104`). **Modification and license notice:** Droid for Windows is a modified version of Droid by AlexanderDetkov (fork `deutche042-ctrl/droid-android11`), with Windows-port modifications made beginning 2026-12-20. Copyright (C) 2026 deutche042-ctrl and Droid for Windows contributors. Released under the GNU General Public License, version 3 (GPL-3.0), with no warranty; see [LICENSE](LICENSE) and [License and modification notice](#license-and-modification-notice).

## Project status

**Phase 0 documents remain the design baseline. The Phase 1 foundation is merged into `main`; Phase 2 Droid interface and core chat is implemented on branch `phase-2/droid-interface-chat` (pending review).**

- The Phase 1 foundation is a Tauri 2 shell with a React/TypeScript frontend and Rust host (`src/`, `src-tauri/`, `package.json`, and lockfiles) providing window configuration, typed IPC commands, startup and window-lifecycle logging, redacted rotating logs, and unit tests. See [docs/implementation/phase-1-foundation.md](docs/implementation/phase-1-foundation.md).
- Phase 2 adds the Droid desktop shell (responsive sidebar, conversation list/search, top bar, theme tokens, accessibility/keyboard behavior), core chat UI (message rendering, Markdown/code blocks, copy actions, streaming/stop/error states, composer with Enter/Shift+Enter and attachment metadata UI) and an explicit typed `ChatService` runtime boundary. The production service reports "runtime not connected" rather than fabricating replies; a deterministic fixture preview is development-only and visibly labelled. See [docs/implementation/phase-2-interface-chat.md](docs/implementation/phase-2-interface-chat.md).
- It does **not** include the Pi Agent runtime, live AI responses, persistence, CUA, voice, or full feature parity. Every stack choice, module, file path, and behavior described in the Phase 0 documents beyond what the Phase 1/2 implementation records cover remains a **design target** validated by static audit against the Android source and official documentation, not implemented or observed.
- `.github/workflows/ci.yml` `Repository checks (Phase 0 baseline)` and `Detect Windows app sources` jobs run on every pull request and push to `main`. Because Phase 1 app sources exist, `detect_app` reports `app=true` and the gated frontend, Rust, security, and dependency-review jobs run; `build_windows_x64` still requires the bundled Pi runtime prerequisites (`detect_app.outputs.runtime == 'true'`, Phase 4) and verifies the staged `resources/pi-runtime/` files before building, so it remains skipped until then (`ci.yml:2-16,54-146,343-390`). The Phase 1 foundation on `main` was merged from PR #2 (`229a2d6e6a3c9b3cc6a8018f556a0bec208d2c96`); Phase 2 CI evidence is recorded under [Verification status](#verification-status) and [docs/implementation/phase-2-interface-chat.md](docs/implementation/phase-2-interface-chat.md).

## Planned product direction

These are validated design targets, not implemented features:

- **Stack:** Tauri 2 shell + React/TypeScript UI + Rust host + WebView2; Windows 10 1709+ and Windows 11, x64 first; NSIS per-user installer (`currentUser`, `%LOCALAPPDATA%`, no admin) (`WINDOWS_ARCHITECTURE.md:17-35`; `docs/audit/windows_platform_ci.md:18-24,165-179`).
- **Default engine:** the real Pi Agent, `@earendil-works/pi-coding-agent@1.10.0`, on a bundled portable Node.js 26.15.1 runtime and locked npm tree. Users install no developer tools, and the app never runs `npm`, `apk`, or remote installers at runtime (`WINDOWS_ARCHITECTURE.md:30-31,327-338`; `docs/audit/windows_platform_ci.md:19-20,117-149`).
- **Computer use:** official `trycua/cua` `cua-driver` (MIT core) owned by a single global `Droid Desktop Controller` and Rust permission broker; one active bounded runtime generation with an exclusive desktop-control lease/queue; Pi receives only broker-owned CUA tools (never the driver path/pipe); background-first delivery with explicit foreground approval; no `cua-perception` (AGPL) and no custom input-injection server (`docs/architecture/desktop_control_manager.md`; `docs/architecture/permission_model.md`; `WINDOWS_ARCHITECTURE.md` §9).
- **Native Windows runtime:** no Android/Linux chroot, `proot`, ADB, root, WSL, or Windows service. Both Full Access and Ask allow ordinary authorized tasks autonomously; Ask adds approval for sensitive/destructive/externally consequential actions; foreground takeover always requires approval; Full Access is never elevation or a UAC bypass (`docs/architecture/permission_model.md`; `WINDOWS_ARCHITECTURE.md:46,531-556`; `docs/audit/permissions_settings.md:14-21`).
- **Data and credentials:** machine-local data under `%LOCALAPPDATA%\Droid`, small non-secret preferences in `%APPDATA%\Droid\settings.json`, and secrets only in Windows Credential Manager or DPAPI (`PORTING_DECISIONS.md:288-291`; `WINDOWS_ARCHITECTURE.md:48,255-261,295-315`).

## Phase 0 documents

| Document | Purpose |
|---|---|
| [ANDROID_FEATURE_INVENTORY.md](ANDROID_FEATURE_INVENTORY.md) | 153 Android features with stable IDs (`NAV-01` … `ACC-06`), source evidence, state, and Android-specific dependencies (`ANDROID_FEATURE_INVENTORY.md:7-40`). |
| [WINDOWS_FEATURE_PARITY.md](WINDOWS_FEATURE_PARITY.md) | Windows disposition, target phase, and risks for every feature ID, plus Windows-only `NEW-NN` requirements (`WINDOWS_FEATURE_PARITY.md:7-35`). |
| [WINDOWS_ARCHITECTURE.md](WINDOWS_ARCHITECTURE.md) | Stack validation and deviations, planned repository layout, module boundaries, storage, CUA broker, threat model, packaging, and CI contract (`WINDOWS_ARCHITECTURE.md:17-71,170-221,370-423,531-593`). |
| [DROID_DESIGN_SYSTEM.md](DROID_DESIGN_SYSTEM.md) | Droid visual identity transcribed from Android: tokens (§2, `:162-325`), typography (§3, `:363-550`), components (§6, `:896-1082`), reduced motion (§7.3, `:1144-1181`), responsive desktop layout/DPI/accessibility (§9, `:1262-1508`) (`DROID_DESIGN_SYSTEM.md:3-25,162-325,363-550,896-1082,1144-1181,1262-1508`). |
| [PORTING_DECISIONS.md](PORTING_DECISIONS.md) | Architecture decision record ADR-001 … ADR-013: accepted directions, rejected alternatives, consequences, and open items (`PORTING_DECISIONS.md:3-8,41-58`). |
| [CUA_INTEGRATION_ASSESSMENT.md](CUA_INTEGRATION_ASSESSMENT.md) | Analysis of official `cua-driver`, MCP-plus-broker vs TypeScript SDK, background/foreground contract, test tiers, and broker design (`CUA_INTEGRATION_ASSESSMENT.md:4-46`). |
| [LICENSING_REPORT.md](LICENSING_REPORT.md) | GPL-3.0 obligations, bundled vs downloaded components, excluded licenses, third-party notices, and legal-review flags (`LICENSING_REPORT.md:4-25`). |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Phase-by-phase implementation plan, gates, and PR rules for Phases 0–8 (`IMPLEMENTATION_PLAN.md:1-41`). |

Implementation record:

- [docs/implementation/phase-1-foundation.md](docs/implementation/phase-1-foundation.md) — Phase 1 foundation scope, file map, CI verification evidence (commit `77961baeb9c82de8cd9f893c548041ed1e77406f`, run `50595219028`), explicit not-verified items, and mapping to `WINDOWS_ARCHITECTURE.md`.
- [docs/implementation/phase-2-interface-chat.md](docs/implementation/phase-2-interface-chat.md) — Phase 2 Droid desktop shell/core chat scope, typed `ChatService` boundary, file map, tests, limitations, and verification record.

Additional architecture contracts:

- [docs/architecture/permission_model.md](docs/architecture/permission_model.md) — Full Access/Ask semantics, foreground/UAC boundaries, `Add Workspace Folder`, `Allowed Applications`, and unified policy for PowerShell/files/processes/CUA.
- [docs/architecture/desktop_control_manager.md](docs/architecture/desktop_control_manager.md) — single global Desktop Controller, exclusive control lease/queue, crash recovery, foreground execution generation, Take Control/Emergency Stop.
- [docs/architecture/memory_compatibility.md](docs/architecture/memory_compatibility.md) — preserving the single memory store with Pi via generated `AGENTS.md`/memory-index view and broker-owned memory tools.
- [docs/security/repository_protection.md](docs/security/repository_protection.md) — actual branch-protection configuration and required manual GitHub settings.

Evidence notes for all of the above are in [docs/audit/](docs/audit/): `android_architecture.md`, `ui_navigation_chat.md`, `agent_sessions_providers.md`, `memory_pages_voice_notifications.md`, `permissions_settings.md`, `design_assets.md`, `cua_integration.md`, `windows_platform_ci.md`, `licensing.md`, `starting_state.md`, and `github_bootstrap.md`.

Repository setup files:

- [.gitignore](.gitignore) — build outputs, `node_modules`, Rust `target`, local configuration, `.ccode/`, secrets and OS files. Lockfiles (`package-lock.json`, `src-tauri/Cargo.lock`) and `docs/`, `.github/`, root documents, and `.coderabbit*` stay tracked.
- [.coderabbit.yaml](.coderabbit.yaml) — CodeRabbit V3 configuration with risk instructions, review tools, and auto-approval disabled. Project-specific review instructions are in [.coderabbit/instructions/](.coderabbit/instructions/).
- [LICENSE](LICENSE) — GNU GPL v3 text copied verbatim from the Android reference `LICENSE` (LF-normalized GPL-body SHA-256 `3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986`; the checked-out CRLF GPL body matches the Android reference `LICENSE` SHA-256 `230184f60bae2feaf244f10a8bac053c8ff33a183bcc365b4d8b876d2b7f4809`; `docs/audit/licensing.md:65,96`), preceded by the project copyright and GPL-3.0 §5(a)/(b) modification/date notice at `LICENSE:1-19` (GPL text starts at `LICENSE:21`).

## Repository layout

The Phase 1+ layout is defined in `WINDOWS_ARCHITECTURE.md:172-188`. In the Phase 1 foundation and Phase 2 interface work, `src/` and `src-tauri/` exist along with the frontend and Rust build/test configuration and lockfiles; `pi-runtime/`, `assets/`, `scripts/`, and `resources/` do not exist yet.

```text
src/                          React + TypeScript UI (Droid desktop shell, chat components, sidebar, hooks,
                              typed IPC bridge, ChatService boundary, theme, tests)
src-tauri/                    Rust host: foundation has IPC commands, logging, and lifecycle hooks; planned AgentHost,
                              Pi runtime manager, storage, providers, credentials, CUA broker, native tools,
                              notifications/scheduler/tray modules are not yet created
pi-runtime/                   Pi Agent staging (planned; not created yet)
  adapter/                    Droid Node adapter (planned; not created yet)
assets/                       Reused/adapted page and prompt assets (planned; not created yet)
scripts/                      Build-time staging/tooling (planned; not created yet)
resources/                    Generated/bundled runtime files placed into Tauri resources at build time (planned; not created yet)
.github/workflows/ci.yml      CI baseline (exists)
docs/audit/                   Phase 0 audit notes (exists)
docs/implementation/          Phase 1 and Phase 2 implementation records (exists)
.coderabbit/                  CodeRabbit V3 review instructions (exists)
```

`pi-runtime/node/` and `resources/` are build outputs and must not be committed; the repository is public and downloaded binaries do not belong in Git (`WINDOWS_ARCHITECTURE.md:188`).

## GitHub-first workflow

No local development toolchain is required to work on this repository:

- Work happens through GitHub: edit or upload files in the browser, or use a clone/GitHub CLI, then open a pull request. Phase 0 documentation and repository setup need no local Rust, Node, or Visual Studio installation.
- Validation runs on GitHub-hosted runners in Actions, pinned to `windows-2025`, not on a developer machine (`ci.yml:15,56,117`; `WINDOWS_ARCHITECTURE.md:560-583`). Standard Windows runners are free for public repositories (`docs/audit/windows_platform_ci.md:196,262`).
- Because Phase 1 application sources exist, CI runs lint, typecheck, Vitest, Rust formatting/Clippy/tests, and dependency and license audits; the x64 NSIS installer build is gated on the bundled Pi runtime prerequisites (Phase 4) and is skipped before then (`ci.yml:148-424`; `WINDOWS_ARCHITECTURE.md:573-581`).
- Do not install a self-hosted runner on a user's PC (`docs/audit/windows_platform_ci.md:264`; `docs/audit/cua_integration.md:38`).
- Current Phase 1 CI has no GUI job. Hosted `windows-2025` runners can run real CUA background/foreground GUI tests only when a strict per-run preflight proves Session 1+, `WinSta0`, and the active input desktop (the job fails, not skips, on Session 0); hosted CI still cannot prove UAC/secure-desktop approval, standard-user boundaries, or Windows 11 desktop/hardware behavior, which need a proven interactive session or manual Windows 11 testing (`WINDOWS_ARCHITECTURE.md:589-593`; `CUA_INTEGRATION_ASSESSMENT.md:42-44,589`; `PORTING_DECISIONS.md:413`).

## Branch, pull request, and approval process

1. **Never commit or push directly to `main`.** Create a feature branch (for example `phase-0/repository-and-audit`; `docs/audit/github_bootstrap.md:13`) and open a pull request targeting `main`.
2. **Automated review first.** CodeRabbit reviews the pull request using [.coderabbit.yaml](.coderabbit.yaml) and [.coderabbit/instructions/](.coderabbit/instructions/); auto-approval is disabled (`reviews.behavior.auto_approvals.enabled: false`). CI must pass; app jobs run now that Phase 1 app sources exist (the installer job remains skipped until the bundled Pi runtime prerequisites exist in Phase 4), and skipped jobs never imply an unrun build (`ci.yml:115-146,343-390`; `WINDOWS_ARCHITECTURE.md:575-583`).
3. **User approval is mandatory before merge.** Only the repository owner/user merges pull requests. Automation and agents do not merge or push to `main`. `main` branch protection is configured and GitHub-verified: PR required, strict required checks `Repository checks (Phase 0 baseline)` and `Detect Windows app sources`, force pushes and deletion blocked, admins enforced. Required approving reviews are currently 0 because GitHub forbids self-approval by the sole owner; add a second reviewer and raise the setting per [docs/security/repository_protection.md](docs/security/repository_protection.md).
4. **Public-repository hygiene.** Never commit API keys, tokens, credentials, personal data, conversation data, private screenshots, or local configuration; use synthetic examples only. Secret scanning push protection is enabled on this repository (`docs/audit/starting_state.md:281,297`; `WINDOWS_ARCHITECTURE.md:315`).
5. **Licensing.** Keep the project GPL-3.0, preserve existing GPL notices and fork attribution, and follow [LICENSING_REPORT.md](LICENSING_REPORT.md) before bundling any third-party component (`docs/audit/licensing.md:100-104,249-270`).

## Verification status

**Phase 2 interface and core chat (branch `phase-2/droid-interface-chat`, PR #3):** Commit `6ac2216ff5609014455f894fa5eb41f500122d55` (including the composer draft-preservation and active-run cancellation fixes and regression tests) passed GitHub Actions run [50621009232](https://github.com/deutche042-ctrl/droid-windows/actions/runs/50621009232) with `Repository checks (Phase 0 baseline)`, `Detect Windows app sources`, `Frontend lint, typecheck and unit tests`, `Rust fmt, clippy and tests`, `Security and dependency checks`, and `Dependency review (pull requests)` all successful; `Build Windows x64 NSIS installer` remained skipped because bundled Pi runtime prerequisites do not exist yet (Phase 4). The PR description records the final documentation commit's own GitHub Actions run. The production chat service is explicitly unavailable until Phase 3; no fake AI replies are claimed. See [docs/implementation/phase-2-interface-chat.md](docs/implementation/phase-2-interface-chat.md).

**Phase 1 foundation (branch `phase-1/windows-foundation`, commit `77961baeb9c82de8cd9f893c548041ed1e77406f`):** GitHub Actions run [50595219028](https://github.com/deutche042-ctrl/droid-windows/actions/runs/50595219028) reports these jobs succeeded: `Repository checks (Phase 0 baseline)`, `Detect Windows app sources`, `Frontend lint, typecheck and unit tests`, `Dependency review (pull requests)`, `Security and dependency checks`, and `Rust fmt, clippy and tests`. `Build Windows x64 NSIS installer` was skipped, as expected, because the bundled Pi runtime prerequisites do not exist yet (Phase 4). Only job conclusions are recorded here; test counts and detailed output are not claimed. See [docs/implementation/phase-1-foundation.md](docs/implementation/phase-1-foundation.md).

**Not verified for Phase 2:** local builds, lint, typecheck, and tests were intentionally not run; no NSIS installer was built; there is no real GUI or WebDriver test; no Pi runtime, live AI chat, persistence, voice, or CUA implementation exists yet; CodeRabbit review and user approval remain separate gates (`docs/implementation/phase-2-interface-chat.md`).

**Not verified for Phase 1:** local builds, lint, typecheck, and tests were intentionally not run in this workflow; no NSIS installer was built; there is no real GUI or WebDriver test; no CodeRabbit review of the Phase 1 changes is awaited or claimed in this workflow; and there is no Pi runtime, chat, persistence, or CUA implementation yet (`docs/implementation/phase-1-foundation.md`).

**Phase 0:** Phase 0 GitHub Actions ran only `Repository checks (Phase 0 baseline)` and `Detect Windows app sources`, because no app sources existed then; app jobs skipped in that period are never counted as passes. CodeRabbit reviewed PR #1 (manual trigger; automatic review is gated by repository star count) and its findings are addressed in the PR branch; no CodeRabbit approval is claimed. Static audit claims (including upstream behavior and hosted-runner behavior) are "as written in source or official documentation retrieved 2026-12-20" and are marked where not verified in the audit notes and root documents (`docs/audit/windows_platform_ci.md:409-412,431`; `docs/audit/cua_integration.md:17,464-472`).

## Eight planning questions (summary)

Concise answers; the full evidence-backed answers are in [docs/pr/phase-0-pr-body.md](docs/pr/phase-0-pr-body.md) ("Answers to the eight review points", `docs/pr/phase-0-pr-body.md:85-284`).

1. **What can be reused:** design as specification, page assets, wire/on-disk contracts, and license/attribution text — not Android Compose code (`WINDOWS_FEATURE_PARITY.md:99-101`; `docs/pr/phase-0-pr-body.md:87-103`).
2. **What must be rewritten:** all Compose UI, Android platform surfaces, the Python host/adapter, prompts, memory implementation, and platform-bound assets (`docs/pr/phase-0-pr-body.md:105-113`).
3. **How Droid's identity is preserved:** transcribed visual tokens/components/Dash, preserved behavioral contracts, truthful state UI, and brand/attribution notices (`DROID_DESIGN_SYSTEM.md:60-70,162-325,896-1082`; `docs/pr/phase-0-pr-body.md:115-122`).
4. **How Pi runs without developer tools:** bundled Node 26.15.1 + locked Pi 1.10.0 as Tauri resources; nothing installed at runtime (`WINDOWS_ARCHITECTURE.md:327-351`; `docs/pr/phase-0-pr-body.md:124-134`).
5. **How CUA Driver is packaged and integrated:** pinned MIT `cua-driver` binaries managed by the single global `Droid Desktop Controller` and permission broker, one active bounded runtime generation with an exclusive control lease/queue; Pi receives only broker-owned CUA tools (never the driver path/pipe); no `cua-perception`; ADR-005 pending the Phase 1 PoC (`docs/architecture/desktop_control_manager.md`; `docs/architecture/permission_model.md`; `docs/pr/phase-0-pr-body.md` §5).
6. **Which CUA tests can run on hosted runners:** categories A/B yes; category C only behind a strict per-run interactive-session preflight that fails rather than skips (`IMPLEMENTATION_PLAN.md:109-117`; `docs/pr/phase-0-pr-body.md:149-173`).
7. **How GitHub Actions builds and tests:** `.github/workflows/ci.yml` with always-on Phase 0 `repo_checks`/`detect_app`, app jobs gated on app sources, SHA-pinned actions, and least privilege (`ci.yml:54-146`; `docs/pr/phase-0-pr-body.md:175-203`).
8. **Known blockers and risks:** see the hard blockers, R-01…R-29 risk register, and OD-01…OD-14 open decisions in `IMPLEMENTATION_PLAN.md` §15-§16 and `docs/pr/phase-0-pr-body.md` §8. CodeRabbit app is active and PR #1 was reviewed on manual trigger; automatic review is gated by repository star count (<10). Main branch protection is configured and verified, with required approving reviews limited to 0 until a second reviewer exists (`docs/security/repository_protection.md`).

## License and modification notice

Droid for Windows is a **modified version of Droid**, the Android personal-agent application originally by [AlexanderDetkov](https://github.com/AlexanderDetkov/droid) and forked by [deutche042-ctrl](https://github.com/deutche042-ctrl) as `deutche042-ctrl/droid-android11`. Windows-port modifications to this repository were made beginning **2026-12-20** (Phase 0 repository and documentation setup) and continue in later commits.

Copyright (C) 2026 deutche042-ctrl and Droid for Windows contributors.

This repository and its distributed binaries are released under the **GNU General Public License, version 3 (GPL-3.0)** and are provided **without any warranty**; see [LICENSE](LICENSE) for the full license text and the project copyright/modification notice. The Android fork's GPL-3.0 license, fork attribution, and credits are preserved. This is an independent project and is not affiliated with or endorsed by Anthropic, OpenAI, or earendil-works. See [LICENSING_REPORT.md](LICENSING_REPORT.md) for third-party notices, excluded components, and legal-review flags (evidence only, not legal advice).
