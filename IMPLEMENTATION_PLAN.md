# Droid for Windows — Implementation Plan

Date: 2026-12-20
Status: Phase 0 planning document. No Windows application code exists yet; nothing in this plan has been compiled, installed, built, or run. Every Windows component, phase gate, and acceptance criterion below is a **design target** grounded in the Android reference, the Phase 0 audit notes, and official documentation retrieved for those audits on 2026-12-20.

Companion documents: `WINDOWS_ARCHITECTURE.md` (architecture and boundaries), `WINDOWS_FEATURE_PARITY.md` (feature-by-feature disposition and target phases), `ANDROID_FEATURE_INVENTORY.md` (stable feature IDs), `PORTING_DECISIONS.md` (ADR index and open decisions), `DROID_DESIGN_SYSTEM.md` (visual/design contract), `LICENSING_REPORT.md` (license evidence, not legal advice), `CUA_INTEGRATION_ASSESSMENT.md`, and `docs/audit/*.md` (evidence notes). The CI baseline is `.github/workflows/ci.yml`.

**Citation convention**

- Android paths such as `app/src/main/java/com/adetkov/droid/Engine.kt:45-46` are relative to the read-only reference `<android-reference>` (placeholder for the local read-only checkout path, omitted from this public document) at HEAD `345d42c63c0235076f3a9ce1a7a80200e0c750f2` (`docs/audit/starting_state.md:10-16`). The reference is never modified by this plan.
- Workspace paths such as `docs/audit/windows_platform_ci.md:183-230`, `.github/workflows/ci.yml:54-113`, `WINDOWS_ARCHITECTURE.md:499-556`, and `PORTING_DECISIONS.md:499-516` are workspace files; line references are to the Phase 0 working tree.
- "Audit says" or "the audit read" means a static source/document reading recorded in `docs/audit/`; it does not mean this plan executed or tested anything.
- Claims marked **Assumption**, **Not verified**, or **Open decision** have not been proven.
- External URLs are cited as they were retrieved in the audits (for example `docs/audit/windows_platform_ci.md:447-456`; `docs/audit/cua_integration.md:476-550`).

---

## 1. How to use this plan

This plan runs eight implementation phases (Phases 0–8) after the Phase 0 repository/audit work. Phases are sequential at the level of **milestone completion**, but each phase is delivered as one or more small, coherent pull requests under the mandatory PR workflow in §3. A phase is not "done" until every deliverable is merged, every acceptance criterion has runnable or inspectable evidence, every mandatory CI check is green on the merged work, valid CodeRabbit findings are resolved, and the user has approved the PR(s).

| Phase | Name | Primary outcome | Feature-parity scope (from `WINDOWS_FEATURE_PARITY.md:72-101`) | Exit artifact |
|---|---|---|---|---|
| 0 | Repository and Audit | Evidence base, decisions, CI baseline, plan | Documentation only | Merged Phase 0 PR(s) |
| 1 | CUA Proof of Concept | Proven Pi ↔ `cua-driver` MCP + broker gate on Windows | `NEW-07` PoC (`WINDOWS_FEATURE_PARITY.md:97,399`) | PoC report + runnable harness + test evidence |
| 2 | Windows Foundation | Tauri 2 shell, Rust host seams, storage, credentials, CI app jobs live | 19 features (`WINDOWS_FEATURE_PARITY.md:97`) | Buildable, installable foundation app |
| 3 | Droid UI | Droid desktop UI, theme, screens, navigation, mocked host | 47 features (`WINDOWS_FEATURE_PARITY.md:97`) | UI on a mock host with unit/WebDriver tests |
| 4 | Pi Agent | Bundled Pi 1.10.0 runtime, Node adapter, providers, sessions, instructions | 38 features (`WINDOWS_FEATURE_PARITY.md:97`) | Real Pi end-to-end in the app |
| 5 | Native Windows Tools | PowerShell tool, host run/files/processes/apps/browser/attachments | 7 features (`WINDOWS_FEATURE_PARITY.md:97`) | Native tool layer with tests |
| 6 | CUA Product Integration | Broker, approvals, Full Access/Ask, foreground approval, Stop, Take Control, Live Workspace, indicator | 7 features (`WINDOWS_FEATURE_PARITY.md:97`) | Broker-wired CUA in the product with GUI tests |
| 7 | Remaining Features | Memory page, interactive pages, voice, notifications, scheduling, remaining settings/behaviors | 34 features (`WINDOWS_FEATURE_PARITY.md:97`) | Full parity surface |
| 8 | Quality and Release | Hardening, legal/licensing sign-off, packaging, signing/updater decision, release | 1 feature (`WINDOWS_FEATURE_PARITY.md:97`) | Release candidate + approved release |

Rules that apply to every phase:

1. **Phase 0 is documentation and repository setup only.** No application code, toolchain install, package manager run, build dependency, or binary is added in Phase 0.
2. **No fabricated verification.** A check counts only if it ran in the relevant CI run or was executed and recorded by the developer. Phase 0's CI `repo_checks` and `detect_app` jobs pass on documentation alone; app jobs are gated off until Phase 2 (`ci.yml:54-146`).
3. **Every implementation change goes through a feature branch and a PR** (§3). Never push implementation commits directly to `main`; never merge automatically; never push to any GitHub repository other than `deutche042-ctrl/droid-windows`.
4. **The Android reference is read-only.** No write command (fetch, checkout, reset, rename, delete) is ever run in `<android-reference>`.
5. **The repository is public.** Never commit API keys, tokens, credentials, personal data, conversation data, private screenshots, or local configuration. Use synthetic examples only. Secret scanning push protection is enabled on the repository (`docs/audit/starting_state.md:281,297`), which is a backstop, not permission to be careless.
6. **Assumptions are marked.** When an upstream version, Windows behavior, or price is unknown, the plan says so and assigns the phase that must verify it (`PORTING_DECISIONS.md:499-516`; `WINDOWS_ARCHITECTURE.md:597-612`).

### 1.1 Repository state observed for this plan

- Branch `phase-0/repository-and-audit` tracks `origin/main` at `195ccdf`; remote `origin` is `https://github.com/deutche042-ctrl/droid-windows.git`, public, default branch `main` (`docs/audit/github_bootstrap.md:8-14,64-101`; `docs/audit/starting_state.md:315-330`).
- `main` branch protection is **configured and GitHub-verified**: PR required, strict required checks `Repository checks (Phase 0 baseline)` and `Detect Windows app sources`, force pushes/deletion blocked, admins enforced. Required approving reviews are currently 0 because GitHub forbids self-approval by the sole owner; manual steps to add a reviewer are in `docs/security/repository_protection.md`. Automated agents still never merge or bypass user approval.
- The workspace contains the Phase 0 root documents (`WINDOWS_ARCHITECTURE.md`, `WINDOWS_FEATURE_PARITY.md`, `DROID_DESIGN_SYSTEM.md`, `ANDROID_FEATURE_INVENTORY.md`, `PORTING_DECISIONS.md`, `LICENSING_REPORT.md`, `CUA_INTEGRATION_ASSESSMENT.md`), the eleven `docs/audit/*.md` notes, the architecture contracts (`docs/architecture/permission_model.md`, `docs/architecture/desktop_control_manager.md`, `docs/architecture/memory_compatibility.md`), `docs/security/repository_protection.md`, `.github/workflows/ci.yml`, `README.md`, `.gitignore`, `LICENSE` (GPL-3.0 text with project copyright/modification notice at `LICENSE:1-19`), `.coderabbit.yaml` (V3), `.coderabbit/instructions/`, and this plan.
- `.coderabbit.yaml` selects CodeRabbit V3 (`version: 3`) with `reviews.behavior.auto_approvals.enabled: false`. The CodeRabbit app is installed/active; a manual review of PR #1 completed on 2026-12-20T03:30Z with findings being corrected in the PR branch. Automatic review is gated by repository star count (<10), so a manual trigger may be needed after new pushes; no approval is claimed (`IMPLEMENTATION_PLAN.md` §3.3).
- No Windows build system files, app source, or lockfiles exist; `.github/workflows/ci.yml` is the only workflow (directory listing; `ci.yml:115-146`).

---

## 2. Grounded baseline

The plan preserves these verified Android-side facts and contracts. Each is from the audits or the reference source read for Phase 0.

- **Pi is the default engine.** `Engine.of(null|unknown)` returns `Engine.PI` (`app/src/main/java/com/adetkov/droid/Engine.kt:45-46`), `SetupState` defaults to `Engine.PI`, and `PREFERRED` starts with Pi (`docs/audit/windows_platform_ci.md:34-37`; `Setup.kt:185`). Engine ids are `claude`, `codex`, `opencode`, `pi` with fixed session-id regexes (`Engine.kt:21-35`).
- **Pi is used per turn as an RPC child process.** Android launches `pi --mode rpc --provider droid-custom [--model …] [--thinking …] [--session-id …]` with a fresh per-run agent directory (`models.json`, copy of `AGENTS.md`), shared sessions directory, `PI_OFFLINE=1`, and the provider key only in `DROID_PROVIDER_API_KEY` (`droid-engine:931-1087`; audit summary `docs/audit/windows_platform_ci.md:54-63`). The pinned package is `@earendil-works/pi-coding-agent@1.10.0`, requiring Node `>=22.19.0` (`droid-install-engine:13,17-27`; `docs/audit/windows_platform_ci.md:19,90-115`).
- **The wire protocol is stream-JSON over JSONL pipes.** User input is `{"type":"user","message":{"role":"user","content":"..."}}`; output events are `agent`, `system` (`init`/`status`/`compact_boundary`), `assistant` (`text`/`tool_use`), `droid`, and `result` (`docs/audit/agent_sessions_providers.md:14,45-48,209-251`; `docs/audit/android_architecture.md:642`).
- **The Windows stack decisions are recorded in `PORTING_DECISIONS.md`.** Tauri 2 + React + TypeScript + Rust + WebView2 (ADR-001, ADR-002), native Windows runtime without WSL/container (ADR-003), bundled portable Node 26.15.1 + locked Pi npm tree (ADR-004), CUA through Pi built-in MCP + Rust-owned `cua-driver` daemon + broker gate (ADR-005, proposed pending Phase 1 PoC), new Windows permission/approval model (ADR-006), single engine-owned memory system (ADR-007), `%LOCALAPPDATA%\Droid` storage and Credential Manager/DPAPI secrets (ADR-008), native Windows tools (ADR-009), NSIS per-user x64 installer (ADR-010), GPL-3.0 with MIT-core bundling only (ADR-011), and CI/test tiers (ADR-012) (`PORTING_DECISIONS.md:41-57,62-431`).
- **Android has no permission modes, approval UI, sensitive-action classifier, global emergency stop, Live Workspace, Take Control, or edge indicator.** Engines are launched to run autonomously (`docs/audit/permissions_settings.md:14-21,39-53`). These are new Windows-layer features, not parity (`WINDOWS_FEATURE_PARITY.md:59-66`; `docs/audit/permissions_settings.md:356-405`).
- **CUA Driver facts at audit snapshot.** `cua-driver` Rust workspace `0.79.0` has a native Windows backend (UIA, background PostMessage/synthetic pen-touch, explicit foreground SendInput, WGC/PrintWindow/DXGI capture, click-through agent cursor overlay); MCP is the upstream-designated agent boundary; background is the default per-call delivery mode and refusals are structured (`docs/audit/cua_integration.md:23-41,75-105,135-167`). The optional `cua-perception` extension includes an AGPL-3.0-only OmniParser detector and must not be bundled (`docs/audit/cua_integration.md:35,236,242-252`).
- **Licensing constraints.** Droid is GPL-3.0; Node and Pi and `cua-driver` core are MIT (with preserved notices); Pocket TTS is described as non-commercial use only; Claude Code is proprietary and must not be bundled; model license texts are missing from the Android assets; Pi's transitive npm tree is not yet inventoried (`docs/audit/licensing.md:12-30,100-104,206-211,247-270`; `docs/audit/cua_integration.md:242-252`).

---

## 3. Mandatory PR workflow

This workflow is mandatory for **every** change to the repository, including each phase and each coherent milestone within a phase.

### 3.1 Sequence

1. **Start from an up-to-date `main` and create a feature branch.** Fetch `origin`, create a branch from `origin/main` with a descriptive name. Examples: `phase-0/repository-and-audit` (exists), `phase-1/cua-poc`, `phase-2/foundation`, `phase-3/ui-shell`, `phase-4/pi-agent`, `phase-5/native-tools`, `phase-6/cua-broker`, `phase-7/pages-notifications`, `phase-8/release`. Never commit or push directly to `main`.
2. **Scope the PR to one coherent milestone.** Do not mix unrelated phases or refactors into one PR. If a phase is large, split it into sequential PRs that each leave `main` buildable and testable (frontend, Rust, security, installer gates green).
3. **Implement with evidence.** Add or update tests, docs, and citations as part of the same PR. Do not mark a check or acceptance item as passed without the command and its result (or the CI run URL/job ID) recorded in the PR description.
4. **Commit and push the feature branch** to `origin` (`https://github.com/deutche042-ctrl/droid-windows.git`). Do not force-push shared branches or rewrite history others may have reviewed.
5. **Open a pull request against `main`.** The PR description must state: the milestone/phase, what changed, all commands run locally with results, which acceptance criteria are met and which are explicitly not yet verified, any new risks/assumptions, and any open decision touched (`PORTING_DECISIONS.md:499-516`).
6. **Wait for GitHub Actions to finish on the PR.** Do not interpret a queued or skipped job as a pass. Required jobs and their thresholds are listed in §4.5; the current baseline is `ci.yml:18-424`.
7. **Allow CodeRabbit to review the PR.** CodeRabbit reviews pull requests targeting `main` when its GitHub App is authorized and a V3 config is present (`docs/audit/windows_platform_ci.md:272-412`). Do not request or rely on auto-approval: CodeRabbit `auto_approvals.enabled` must remain `false` (`docs/audit/windows_platform_ci.md:406`). If CodeRabbit has not reviewed after GitHub Actions is green, wait for it or state plainly in the PR that no CodeRabbit review occurred; do not claim it reviewed.
8. **Read every CodeRabbit finding.** Do not skim or silently ignore findings. For each finding, record in the PR thread whether it is valid, partially valid, or invalid/not applicable, with evidence (file/line, command output, or cited doc).
9. **Fix every valid finding** in new commits on the feature branch, then push again. Re-read new CodeRabbit incremental findings and repeat until no valid unresolved findings remain. For invalid findings, explain why with evidence; do not dismiss without a reason.
10. **Confirm all mandatory checks are green on the latest commit.** Verify the PR's head SHA matches the check run that is green. If a check is flaky, re-run it; do not merge on a stale green run of an earlier commit.
11. **Present the PR to the user.** Include the PR link/ID, summary of changes, files changed, test/CI results for the exact head SHA, CodeRabbit finding disposition, acceptance criteria status, manual checks not run, and remaining risks. Do not merge first.
12. **Wait for explicit user approval before merging.** Only the user decides to merge. The agent never merges, never enables auto-merge, never uses `gh pr merge`, never pushes to `main`, and never applies approval bypasses. After the user approves and merges (or explicitly asks the agent to merge), sync local `main` from `origin/main` and create the next feature branch.

### 3.2 PR readiness gate

| Gate | Requirement | Evidence |
|---|---|---|
| Branch | Feature branch from `origin/main`; no commits pushed to `main` | `git log origin/main..HEAD`, `git status` |
| Scope | One coherent milestone; docs updated in the same PR | PR description |
| Build and tests | Every mandatory job in §4.5 green on the PR head SHA | GitHub Actions run for head SHA |
| CodeRabbit | Reviewed; every finding read, valid ones fixed, invalid ones justified | PR threads |
| Security | No secrets, credentials, personal data, conversation data, private screenshots, or local config; least-privilege workflow changes | Secret scanning result; reviewer check |
| Licensing | New dependencies/assets included in lockfiles and license inventory; excluded components not added | `LICENSING_REPORT.md`; `cargo deny`; `npm audit` |
| Honest claims | Passed checks were actually executed; manual-only checks labeled not run in CI | PR description with exact commands/results |
| User approval | Explicit approval posted after all gates; merge performed only by/after the user | PR approval/comment |

### 3.3 CodeRabbit configuration status

- The workspace now contains `.coderabbit.yaml` (V3: `version: 3`, behavior profile/risk instructions, `auto_review` targeting `main`, tools `actionlint`, `clippy`, `eslint`, `gitleaks`, `markdownlint`, `osvScanner`, `psscriptanalyzer`, `yamllint`, and `auto_approvals.enabled: false`; `.coderabbit.yaml:1-90`) and project-specific review instructions under `.coderabbit/instructions/` (`accessibility.md`, `cua.md`, `data-persistence.md`, `error-handling.md`, `resource-usage.md`, `security-permissions.md`, `tests-regressions.md`, `ui-consistency.md`, `windows-processes.md`). This matches the V3 pattern in `docs/audit/windows_platform_ci.md:272-407` (V3 replaces V2 `reviews.path_instructions` and `pre_merge_checks`; unknown keys are schema errors).
- **CodeRabbit review status:** the CodeRabbit GitHub App is installed and active on `deutche042-ctrl/droid-windows`; automatic review was skipped for the new repository (<10 stars) and a manual review was triggered on PR #1. Review `6428024587` completed on 2026-12-20T03:30:21Z with 10 inline comments, 13 outside-diff comments, 3 additional comments, and 4 architecture findings; its findings are being corrected in the existing PR branch. The config was accepted by the service (V3). Any new push may require another manual trigger because auto-review remains gated by repository star count (`docs/audit/windows_platform_ci.md:272-407`).
- The Phase 0 CI baseline already includes `repo_checks` invariants for no `pull_request_target`, pinned `windows-2025`, and `contents: read` (`ci.yml:98-111`). Any addition to required Phase 0 files must update the `$required` list in `ci.yml:69-87` (owned by the CI/infrastructure owner; `PORTING_DECISIONS.md:430`).

---

## 4. Test tiers, GitHub-hosted runners, and CI honesty

Droid's testing is split into **three distinct categories** that must never be conflated in reports or PR descriptions. The categories are also codified as Tier 1–4 in `PORTING_DECISIONS.md:399-431`.

### 4.1 The three test categories

| Category | What it covers | Where it can run | Desktop session needed? | Evidence rule |
|---|---|---|---|---|
| **A. Compilation / unit tests** | Frontend lint (`eslint`), `tsc --noEmit`, Vitest unit/component tests with mocked Tauri IPC; Rust `rustfmt --check`, Clippy `-D warnings`, `cargo test --workspace --locked`; Pi adapter unit tests against recorded `pi-new.jsonl`/`pi-error.jsonl` fixtures; mocked provider endpoints; storage/atomic-write tests; installer build/layout checks | GitHub-hosted `windows-2025` (free on public repo) | No | Mandatory required checks; `ci.yml:148-258,343-424` |
| **B. CUA protocol / integration tests** | MCP `initialize`/`tools/list` against a mock or the real driver over stdio/pipe schema; `bounded` capability-manifest and policy generation; broker allow/deny/classifier/approval-digest/TTL state machines; Pi `tool_call` block semantics with a mock MCP server; Stop/Take Control state transitions; `revoke --all`/`session_ended` command handling; refusal-code handling; no desktop side effects asserted via fixture journal | GitHub-hosted `windows-2025` and/or pure unit harnesses; no desktop dependency | No | Mandatory when the CUA broker exists (Phase 1 harness, Phase 6 product); deterministic tests |
| **C. Actual Windows GUI background-control tests** | Real bundled `cua-driver.exe` in an interactive user session driving a Droid-owned fixture window/app: background UIA/PostMessage/pen input changes fixture state while foreground window, z-order, real cursor, and input-leak sentinel stay unchanged; known-dropped targets return `background_unavailable`/`background_occluded` with no side effect and no automatic foreground retry; explicit foreground delivery path; agent cursor overlay click-through/capture-exclusion; broker denial leaves fixture state unchanged | Requires an **interactive Windows session** (Session 1+, `WinSta0`, active input desktop). May work on GitHub-hosted `windows-2025` **only when a per-run preflight proves interactivity** (as trycua's canonical workflow does); otherwise requires a disposable cloud Windows VM with an active RDP session or a local Windows 11 x64 machine | **Yes** | Separate dedicated job; strict preflight that **fails, not silently skips**, on Session 0; never mark GUI tests passed if preflight failed or job was skipped (`docs/audit/cua_integration.md:36,260-270,300-302,457`) |

### 4.2 What GitHub-hosted Windows runners can genuinely run

GitHub-hosted `windows-2025` is a Windows Server 2025 x64 VM (4 CPU / 16 GB RAM / 14 GB for public repositories), running as administrator with UAC disabled; GitHub's docs do not document console/RDP access or promise an interactive desktop (`docs/audit/windows_platform_ci.md:187-196,238`; `docs/audit/cua_integration.md:272-282`). Free and unlimited for this public repository; private-repository standard Windows runners are 2 CPU / 8 GB / 14 GB and billed at `$0.010/min` after included compute (`docs/audit/windows_platform_ci.md:196,262`; `docs/audit/cua_integration.md:290-291`).

Genuinely runnable on hosted `windows-2025`:

- Compilation, lint, typecheck, unit tests, mocked Tauri IPC tests (`@tauri-apps/api/mocks`), and production frontend build (`docs/audit/windows_platform_ci.md:248`; `ci.yml:148-196`).
- Rust `fmt`/`clippy`/`cargo test --workspace --locked`, `cargo audit`, `cargo deny`, `npm audit`, dependency review, and (once Phase 4 runtime prerequisites exist) installer/bundle generation (`ci.yml:197-424`; `docs/audit/windows_platform_ci.md:209-223`).
- Pi protocol translation tests with recorded JSONL fixtures and mocked model endpoints (no API keys) (`docs/audit/windows_platform_ci.md:249`).
- CUA protocol/broker tests with no desktop dependency (`docs/audit/cua_integration.md:300`).
- Tauri's official WebDriver recipe (`msedgedriver-tool`, `tauri-driver --locked`) on `windows-latest`/`windows-2025` (`docs/audit/windows_platform_ci.md:223,240,250`). Note WebView2 Runtime is not listed in the image README; Tauri's default bootstrapper should install it, but a smoke test must confirm (`docs/audit/windows_platform_ci.md:195,428`).
- **Possibly** real Windows GUI background/foreground tests, with strict per-run preflight: trycua's canonical Windows E2E workflow runs on GitHub-hosted `windows-latest`/`windows-2022`/`windows-2025`, but only after `verify-user-session.ps1` proves `SessionId != 0`, `WinSta0`, and the active input desktop; trycua's own unit workflow observes Session 0 in some hosted contexts and skips/fails desktop tests there (`docs/audit/cua_integration.md:36,258-270,469`). **Both audits now state the same conditional boundary:** hosted runners are not guaranteed to provide an interactive desktop; Droid's real GUI job must run a per-run preflight and fail on Session 0, must never treat a skipped Session-0 run as passed, and must have a cloud-VM/manual fallback for acceptance. Do not claim "CUA GUI tests passed in GitHub Actions" unless the specific job's preflight passed on that commit.

### 4.3 What requires an interactive Windows session and is not validated by hosted CI

Per `docs/audit/windows_platform_ci.md:244-256` and `docs/audit/cua_integration.md:272-283`:

- Real UAC prompts, elevation consent, and the UAC secure desktop (the driver can neither see nor click a UAC prompt; hosted VMs run as administrator with UAC disabled).
- Real standard-user vs elevated integrity boundaries and `background_uipi_blocked`/`foreground_unavailable` from a Medium-IL process to a High-IL target (upstream has no canonical elevated fixture and does not count UIPI as covered; `docs/audit/cua_integration.md:118,277`).
- Human-in-the-loop approval UX, physical mouse/keyboard takeover during an action, Take Control with a real person, and physical multi-monitor/DPI/IME/audio/display hardware.
- Lock/unlock, RDP reconnect, reboot + logon autostart flows.
- Windows 11 desktop shell fidelity (hosted `windows-2025` is Windows Server 2025 x64, not Windows 11 desktop; the only hosted Windows 11 image is ARM64; `docs/audit/windows_platform_ci.md:253`).
- Signed installer SmartScreen/first-run UX and real provider API calls (no signing secrets or API keys in PR jobs; use mocked providers and synthetic local tests).
- GPU-accelerated rendering (only paid larger runners have a GPU) and nested virtualization/Hyper-V (not officially supported on hosted runners; `docs/audit/windows_platform_ci.md:254-255`).
- Optional external-app suites (e.g., LibreOffice) and model-backed perception lanes (not used; perception is excluded, `docs/audit/cua_integration.md:280-281`).

### 4.4 Options and costs for interactive Windows testing

Costs and availability are as retrieved on 2026-12-20 in the audits; prices may change and Azure/AWS/vendor prices were not captured (`docs/audit/windows_platform_ci.md:258-268,429`; `docs/audit/cua_integration.md:284-296`).

| Option | What it provides | Official cost basis | Use in this plan |
|---|---|---|---|
| GitHub-hosted standard `windows-2025` | Windows Server 2025 x64 4 CPU / 16 GB / 14 GB; CI build, unit, WebDriver; interactive desktop only if per-run preflight proves it | Free and unlimited on public repositories; private Windows 2-core `$0.010/min` after included compute (`docs/audit/windows_platform_ci.md:196,262`) | Default CI; **$0** for required jobs. Separate CUA GUI job may run here only with strict preflight; failure means GUI acceptance not passed on that run |
| GitHub larger Windows runners | More vCPU/RAM/disk; optional GPU (4-core GPU); partner "Base Windows 11 Desktop" image for 4-vCPU Windows | Team/Enterprise Cloud only; billed even for public repositories; Windows x64 4-core `$0.022/min`, 8-core `$0.042`, 16-core `$0.082`, 32-core `$0.162`, 64-core `$0.322`, 96-core `$0.552`; Windows 4-core GPU `$0.102/min`; minutes rounded up; no documented console/RDP (`docs/audit/windows_platform_ci.md:263`; `docs/audit/cua_integration.md:292`) | Not needed for routine CI; only if hosted standard capacity/GPU/Windows 11 desktop image is required and an org/plan exists |
| Disposable cloud Windows VM with active RDP session (runner installed on the cloud VM, never on the user's PC) | Real interactive desktop, standard-user vs admin tests, real UAC prompts observed by a human via RDP, Windows 11 client desktop if chosen, audio/multi-monitor if configured | Hourly Azure/AWS Windows VM rate plus OS license/disk/networking; official pricing pages render dynamically and no fixed quote was captured (`docs/audit/windows_platform_ci.md:264,429`; `docs/audit/cua_integration.md:38,293`). Must be approved with a cost cap before spending (OD-11, `PORTING_DECISIONS.md:513`) | Manual/interactive acceptance for Phase 1 PoC and Phases 6/7/8 when hosted preflight fails or UAC/standard-user/human tests are needed; deallocate when idle; never attach to untrusted PRs/forks (`docs/audit/cua_integration.md:293`) |
| Third-party cloud desktop/device farm | Managed interactive Windows desktops | Not researched/priced in Phase 0 (`docs/audit/windows_platform_ci.md:266`; `docs/audit/cua_integration.md:294`) | Optional only if a sourced quote is obtained; do not assume cost |
| Local Windows 11 x64 desktop (manual test matrix) | True interactive desktop, real UAC, standard account, audio, DPI, multi-monitor; manual/recorded acceptance | No CI cost; needs a human tester and a Windows 11 x64 environment (`docs/audit/windows_platform_ci.md:265`) | Mandatory for user-facing Windows 11 acceptance and UAC/secure-desktop checks; results recorded in PR/acceptance docs, never claimed as CI-passed |

**Rule:** never install a self-hosted GitHub Actions runner on the user's PC (`docs/audit/windows_platform_ci.md:258-268,422`; `docs/audit/cua_integration.md:38,296`). If a self-hosted runner is ever used for interactive tests, it may exist only on a disposable cloud VM owned for testing and must never be attached to a public repository's untrusted pull requests (GitHub recommends self-hosted runners only for private repositories because public forks can run dangerous code; environment approvals do not isolate self-hosted runners; `docs/audit/windows_platform_ci.md:264`; `docs/audit/cua_integration.md:293`).

### 4.5 Mandatory checks and CI gate rules

- **Runner and triggers:** all jobs run on pinned `windows-2025` (never `windows-latest`); triggers are `pull_request` to `main`, `push` to `main`, weekly `schedule`, `workflow_dispatch`; no `pull_request_target` (`ci.yml:20-35,98-108`; `docs/audit/windows_platform_ci.md:201,228`).
- **Permissions:** top-level `permissions: contents: read`; `dependency_review` adds only `pull-requests: read` (`ci.yml:30-35,328-341`). No `contents: write`, `security-events: write`, or `pull-requests: write` in the PR baseline.
- **Pinning:** actions pinned to full 40-character commit SHAs with version comments; `persist-credentials: false` on every checkout; `NODE_VERSION: "26.15.1"` and `RUST_TOOLCHAIN: "1.92.0"` kept aligned with the staged runtime and `src-tauri/rust-toolchain.toml` (`ci.yml:41-51,59-63`; `docs/audit/windows_platform_ci.md:197,228-230`).
- **Phase 0 mandatory jobs:** `repo_checks` and `detect_app` must pass; app jobs are skipped because no app files exist (`ci.yml:54-146`). Skipped app jobs are not claimed as passes.
- **Phase 2+ mandatory jobs (existing workflow, run once app files exist):** `frontend` (lint, typecheck, Vitest single run, build), `rust` (fmt, clippy `-D warnings`, tests), `security` (`npm audit --audit-level=high`, Pi runtime audit when lockfile exists, `cargo audit`, `cargo deny check` with required `deny.toml`), `dependency_review` on PRs (`ci.yml:148-341`); `build_windows_x64` (NSIS installer + SHA-256 artifact after runtime staging/resources verification) additionally requires `detect_app.outputs.runtime == 'true'`, i.e. Phase 4's `pi-runtime/package.json`, `pi-runtime/package-lock.json`, and `scripts/stage-pi-runtime.ps1`, so it stays skipped in Phase 2–3 instead of uploading a runtime-less installer (`ci.yml:343-424`).
- **Phase 3+ optional/additional jobs (to be added by PR when the feature exists):** Tauri WebDriver smoke job; `pi-adapter` tests using the bundled Node version; CUA protocol/broker tests; CUA real-GUI job with strict preflight. Any new job must follow the same security posture (SHA-pinned actions, read-only permissions, no secrets, `persist-credentials: false`, pinned `windows-2025`).
- **CodeQL and Dependabot** are recommended by the audit but not in `ci.yml` (`docs/audit/windows_platform_ci.md:220`; OD-12, `PORTING_DECISIONS.md:514`). Enabling them is a Phase 2 PR decision; Dependabot does not create alerts for SHA-pinned actions, so action updates need manual periodic review (`docs/audit/windows_platform_ci.md:197`).
- **Release/signing workflows** must not run signing or provider secrets in PR jobs; follow the Android workflow's separation pattern (tests/lint unsigned, signing only after, signing files removed, `persist-credentials: false`) (`.github/workflows/build.yml:13-28,158-246`; `docs/audit/windows_platform_ci.md:229`).

### 4.6 Test evidence rules

1. A check counts as passed only if it was executed on the exact commit being reviewed. A green check from an earlier commit is not evidence for a new commit.
2. The CUA GUI job must run a preflight equivalent to trycua's `verify-user-session.ps1`: reject `SessionId == 0`, non-`WinSta0` window station, or non-active input desktop; on failure, the job **fails** (not silently skips) and the PR records GUI acceptance as not passed (`docs/audit/cua_integration.md:261,270,300-302,457`).
3. Each test category is reported separately: A (compile/unit), B (CUA protocol/integration), C (real Windows GUI background control). A PR must not say "tests pass" when only one category ran.
4. Manual/interactive checks (UAC, standard-user boundary, human Take Control, lock/RDP/reboot, Windows 11 shell, audio/hardware) are listed as **not run in CI** and their date, machine/VM description, and observations are recorded in the PR or a release acceptance record; they are never reported as CI-passed (`docs/audit/windows_platform_ci.md:268`; `docs/audit/cua_integration.md:302`).
5. Real provider API calls, signed-installer SmartScreen tests, and anything requiring secrets are not run in PR CI (`docs/audit/windows_platform_ci.md:256`).

---

## 5. Cross-cutting security, credential, licensing, and supply-chain constraints

These constraints apply to every phase and every PR.

### 5.1 Public-repository hygiene

- The repository is public and has secret scanning and secret scanning push protection enabled, plus Dependabot security updates (`docs/audit/starting_state.md:281,297`). Never commit API keys, tokens, credentials, personal data, conversation data, private screenshots, or local configuration (`README.md`; task rules). Synthetic examples only.
- `.ccode/` is machine-owned and excluded locally via `.git/info/exclude` (`docs/audit/github_bootstrap.md:82`); it must not be committed.
- Downloaded binaries and build outputs (`pi-runtime/node/`, `resources/`, `node_modules/`, `target/`) must not be committed in this public repository; they are produced at build time from pinned sources and checksums (`WINDOWS_ARCHITECTURE.md:172-188`).

### 5.2 Credentials and secrets

- User-provided provider keys are stored in Windows Credential Manager (per-user generic credentials) or DPAPI-protected files under `%LOCALAPPDATA%\Droid\secrets\` — never in `settings.json`, `provider.json`, logs, argv, or the UI (`WINDOWS_ARCHITECTURE.md:295-297`; `docs/audit/windows_platform_ci.md:148`; `docs/audit/permissions_settings.md:207,376`).
- Handoff to engines is environment-only (`DROID_PROVIDER_API_KEY` only when configured; otherwise `models.json` carries the dummy key `droid`), matching Android (`droid-engine:505-510,970-978`; `docs/audit/windows_platform_ci.md:55-61`). The key is for the adapter/Pi process only: strip it from any tool subprocess environment (`powershell`, CUA broker shim, `droid` helper) or keep Pi's shell disabled until stripping is verified (Pi 1.10.0 child-env behavior is a Phase 1 verifier; `WINDOWS_ARCHITECTURE.md` §7 rule 2). Keys must be redacted from errors/logs; cross-origin redirects drop `Authorization`; provider model fetch caps response size at 4 MB and validates URLs — **plain HTTP is allowed only for credential-free requests to localhost/private LAN; never send a provider key over plain HTTP, including the initial model-list request; require HTTPS whenever a key would be attached** (`docs/audit/agent_sessions_providers.md:717-723`; `WINDOWS_ARCHITECTURE.md` §7, §14.1).
- No credentials in CI: PR jobs reference no secrets; real provider API calls are tested only with mocked endpoints and recorded fixtures (`docs/audit/windows_platform_ci.md:256`).

### 5.3 Privilege, UAC, and approval boundaries

- **Full Access is not elevation.** No feature runs the app, helper, broker, or agent with administrator privileges by default, stores an admin token, registers an elevated service/task, or routes around UAC (`docs/audit/permissions_settings.md:383-397`; `WINDOWS_FEATURE_PARITY.md:59`).
- **No Android self-grants are ported as silent elevation.** `su`, `pm grant WRITE_SECURE_SETTINGS`, `appops set` for overlays/exact alarms, global `settings put`, `cmd role`, `cmd deviceidle whitelist` are Android-only and dropped or replaced by least-privilege user-mode mechanisms (`docs/audit/permissions_settings.md:243-261,378,386-392`).
- **Permission and CUA rules (`docs/architecture/permission_model.md`, `docs/architecture/desktop_control_manager.md`):** both Full Access and Ask permit ordinary authorized work autonomously; Ask adds approval before important/sensitive/destructive/externally consequential actions; Full Access is not unlimited silent access, never widens manifest/policy or scopes, and never bypasses UAC; foreground-class actions always require explicit per-call approval even in Full Access with audible notification and a descriptive dialog. One global `Droid Desktop Controller` owns the desktop with an exclusive control lease/queue and one active bounded runtime generation; Pi receives only broker-owned CUA tools (never the driver path/pipe); `move_cursor` takes no `target` and is allowed only with `scope:"window"`, while `scope:"desktop"` (`SetCursorPos` on the real pointer) is denied in Phase 1; structured refusals never auto-escalate; WPF UIA Invoke/SetValue is refused before dispatch unless foreground-approved; approved foreground calls use a temporary single-use foreground generation. `cua-driver` runs at Medium integrity as a child of the standard-user app in Session 1+; no `install.ps1`, no Scheduled Task at `RunLevel=Highest`, no `unrestricted` driver mode, no `cua-perception`; telemetry disabled via `CUA_TELEMETRY=0`/`DO_NOT_TRACK=1` (`docs/audit/cua_integration.md:29,130-131,234-236,334-372`; `WINDOWS_ARCHITECTURE.md` §9).
- **Truthful reporting:** denied approvals, UAC cancellations, CUA refusals, and `effect != confirmed` are reported as such; already-executed actions are never claimed undone (`docs/audit/cua_integration.md:145,385-386,404`).

### 5.4 Licensing constraints (evidence; not legal advice)

- The repository and distribution stay GPL-3.0 with clear copyright/modification notices, Corresponding Source availability, and third-party notices (`docs/audit/licensing.md:100-104,255,264-270`).
- Allowed/bundled core: Node (MIT), Pi `@earendil-works/pi-coding-agent@1.10.0` (MIT) and its locked transitive tree (license inventory required), `cua-driver` core (MIT with `LICENSE` + `THIRD_PARTY_NOTICES.md`, including embedded Inter font under SIL OFL 1.1) (`docs/audit/windows_platform_ci.md:90,121`; `docs/audit/cua_integration.md:242-252`).
- **Unconditionally excluded (never bundle, install, offer, or download; legal review cannot authorize):** `cua-perception`/AGPL-3.0-only OmniParser; Pocket TTS (non-commercial/likeness); proprietary Claude Code; device-specific Google Sans Flex font; `proot`/`talloc`; any other runtime agent binaries (no other agent is bundled/installed/offered/downloaded in the first release) (`docs/audit/licensing.md:206,251,265`; `docs/audit/cua_integration.md:35,236,252`). **Deferred/unbundled:** Codex and OpenCode are not in the first Windows release and no install path is offered; any future addition requires a separate explicit product/licensing decision and an ADR-013 adapter.
- Preserve notices for reused assets: Marked MIT, Material Symbols Apache-2.0 attribution, page `icons-LICENSE.txt`, engine trademark disclaimer (`docs/audit/licensing.md:180-190,256,260`).
- Pi's transitive npm dependency tree was not audited; the committed lockfile + `npm audit` + generated license inventory in Phase 4 feed `LICENSING_REPORT.md` (§6 Phase 4, §7 Phase 8) (`docs/audit/windows_platform_ci.md:153`; `docs/audit/licensing.md:224,257`).
- Voice/model license texts are missing from Android assets; any model downloaded or used on Windows needs full license/attribution texts in About/Licenses and SHA-256 pinning (`docs/audit/licensing.md:210-212,254`).

### 5.5 GitHub Actions least privilege and supply chain

- Top-level `permissions: contents: read`; elevate only per-job where strictly needed (e.g., dedicated protected release job); never use `pull_request_target` with PR checkout; `persist-credentials: false`; actions SHA-pinned; pinned `windows-2025` (`ci.yml:20-35,59-63,98-111`; `docs/audit/windows_platform_ci.md:197,201,228`).
- Lockfile-only installs: `npm ci`, `cargo --locked`, `npm ci --omit=dev --ignore-scripts` for the Pi runtime staging; no floating versions; no `npm install` at app runtime (`docs/audit/windows_platform_ci.md:209,230,129-131`). `cargo-audit`/`cargo-deny`/`npm audit`/dependency-review are mandatory once app code exists (`ci.yml:260-341`).
- Build-time downloads are pinned and verified: Node 26.15.1 zip SHA-256 (`d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e` recorded in `docs/audit/windows_platform_ci.md:129`); `cua-driver` release version pinned with SHA-256 + Authenticode signature verification (release binaries signed by Cua AI, Inc. at audit snapshot; `docs/audit/cua_integration.md:131,233-235`); never run upstream install scripts (`install.ps1`, Pi remote installer, `npm`/`npx`) at app runtime (`docs/audit/windows_platform_ci.md:82,149`; `docs/audit/cua_integration.md:234-235`).
- Runtime network restrictions: `PI_OFFLINE=1`, `PI_SKIP_VERSION_CHECK=1`, `PI_SELF_UPDATE_COMMAND` set to a Droid-chosen non-network override (Pi docs define it as an override, not a disable switch; exact value/behavior verified in Phase 4), `CUA_TELEMETRY=0`, `DO_NOT_TRACK=1` (`WINDOWS_ARCHITECTURE.md:338`; `docs/audit/cua_integration.md:235`).

---

## 6. Phase 0 — Repository and Audit

**Status:** In progress on branch `phase-0/repository-and-audit`; completes when the Phase 0 PR(s) are reviewed and approved by the user. No application code exists.

**Goal:** Establish a grounded evidence base, record architecture/porting decisions, configure a least-privilege Windows CI baseline that does not fabricate app results, and define the implementation roadmap.

### Deliverables

- Root planning documents: `WINDOWS_ARCHITECTURE.md`, `WINDOWS_FEATURE_PARITY.md`, `ANDROID_FEATURE_INVENTORY.md`, `PORTING_DECISIONS.md`, `DROID_DESIGN_SYSTEM.md`, `LICENSING_REPORT.md`, `CUA_INTEGRATION_ASSESSMENT.md`, and this `IMPLEMENTATION_PLAN.md`.
- Audit notes in `docs/audit/`: `android_architecture.md`, `agent_sessions_providers.md`, `cua_integration.md`, `design_assets.md`, `github_bootstrap.md`, `licensing.md`, `memory_pages_voice_notifications.md`, `permissions_settings.md`, `starting_state.md`, `ui_navigation_chat.md`, `windows_platform_ci.md`.
- CI baseline `.github/workflows/ci.yml`: `repo_checks` (all required Phase 0 files non-empty, including `README.md` and all eight root documents; no `pull_request_target`; pinned `windows-2025`; `contents: read`), `detect_app` outputting `app` (gates frontend/rust/security/dependency_review) and `runtime` (additionally gates `build_windows_x64`), and the future app jobs (frontend, rust, security, dependency review, build Windows x64 NSIS installer + checksum when app and runtime prerequisites exist) (`ci.yml:1-146,148-424`).
- Repository setup: public `deutche042-ctrl/droid-windows`, default branch `main`, workspace on `phase-0/repository-and-audit` tracking `origin/main` (`docs/audit/github_bootstrap.md:8-14,64-101`). `README.md` documents Phase 0 status, documents, repository setup files, and the branch/PR approval process (`README.md:1-106`). `LICENSE` carries the project copyright and modification/date notice at `LICENSE:1-19` with the GPL text at `LICENSE:21`.
- Repository hygiene and review setup: `.gitignore` (build outputs, local config, `.ccode/`, secrets, OS files), `LICENSE` (GPL-3.0), `.coderabbit.yaml` (V3, auto-approval disabled), and `.coderabbit/instructions/*.md` (observed directory listing).

### Acceptance criteria

1. All required Phase 0 files listed in `ci.yml:69-87` exist and are non-empty; the CI `repo_checks` job passes on the PR.
2. `detect_app` reports `app=false`; no app job runs or is reported as passed (`ci.yml:115-146`).
3. No application code, dependency install, toolchain install, package manager run, or build generated in Phase 0.
4. Every substantive claim is cited to Android source path/line, audit file/line, or retrieved official URL; unverified items are marked.
5. No secrets, personal data, conversation data, or private screenshots are committed; `.ccode/` excluded; Android reference untouched.
6. The Phase 0 PR is opened against `main`, GitHub Actions is green, CodeRabbit review (if installed) has no unresolved valid findings, and the user approves before merge (§3); `main` is never pushed to directly.

### CI/test gates

- Existing: `repo_checks` and `detect_app` on GitHub Actions `windows-2025` for the Phase 0 PR.
- No unit/integration/GUI tests exist in Phase 0 and none are claimed. The CI workflow was authored in Phase 0; triggering GitHub Actions itself on the PR is the evidence mechanism once pushed. (Phase 0 authoring did not run a build or test; the workflow's YAML invariants and local simulation notes are recorded in `WINDOWS_ARCHITECTURE.md:560-593`.)
- Manual review gate: docs reviewed for claim grounding, contradictions, and completeness; valid review findings fixed before approval.

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| Documentation drift from Android HEAD `345d42c…` | All citations pin the audited HEAD (`docs/audit/starting_state.md:10`); re-check citations before Phase 4+ implementation if the reference changes |
| Required-file check in CI could drift from the Phase 0 document list | `$required` in `ci.yml` now includes `README.md`, all root documents, the 11 audit notes, the 3 architecture contracts, `docs/security/repository_protection.md`, and `ci.yml` (25 paths); CI/infrastructure owner updates `$required` in any later PR that adds a required Phase 0 document |
| CodeRabbit review/coverage | App installed/active; manual PR #1 review completed and findings addressed; auto-review gated by repository star count (<10), so a manual trigger may be needed after new pushes; config V3 accepted; no approval claimed |
| `main` branch protection | Configured and GitHub-verified: PR required, strict required checks (`Repository checks (Phase 0 baseline)`, `Detect Windows app sources`), no force push/deletion, admins enforced; required approving reviews 0 due sole-owner self-approval limit, manual steps in `docs/security/repository_protection.md` |
| Audit notes disagree on the hosted-runner CUA boundary | Resolved in corrections: both audits state the preflight-gated conditional boundary; GUI job fails rather than skips, manual/cloud-VM fallback, no unverified claims |
| Memory audit paths/Pi compatibility | `docs/audit/memory_pages_voice_notifications.md` updated to Windows paths + `docs/architecture/memory_compatibility.md`; Pi reads/updates the single canonical store via generated `AGENTS.md` memory index + broker memory tool; Phase 4/7 tests required, no parity claim before tests |

### Exit / PR

One or more PRs from `phase-0/repository-and-audit` covering documentation/CI/repository setup only, with green checks and user approval. Do not begin Phase 1 code until this PR is merged per §3.

---

## 7. Phase 1 — CUA Proof of Concept

**Entry condition:** Phase 0 PR(s) merged; user approved starting Phase 1.

**Goal:** Prove, with runnable evidence on real Windows, that Droid can drive real Windows GUI apps through the official `trycua/cua` `cua-driver` under a Droid-controlled broker, with background-first behavior and broker-enforced approvals/stop, using the exact pinned Pi `@earendil-works/pi-coding-agent@1.10.0` over built-in MCP — and decide OD-01 (MCP vs fallback) (`docs/audit/cua_integration.md:217-225,441-459`; `PORTING_DECISIONS.md:503`).

### Deliverables

- **PoC workspace** (e.g., `poc/cua/` or an equivalent clearly separated directory; no product UI): pinned `cua-driver` Windows x64 release artifacts staged at build time with SHA-256 + Authenticode verification and preserved `LICENSE`/`THIRD_PARTY_NOTICES.md`; pinned Node 26.15.1 + `@earendil-works/pi-coding-agent@1.10.0` staging with committed lockfile and `npm ci --omit=dev --ignore-scripts`; no `cua-perception`; telemetry disabled (`docs/audit/cua_integration.md:229-236`).
- **Minimal Droid Desktop Controller + broker prototype (Rust preferred):** one authoritative controller for the PoC owns the exclusive desktop-control lease/queue and starts one active bounded runtime generation `cua-driver serve --socket \\.\pipe\droid-cua-<generation> --permission-mode bounded --capability-manifest <manifest> --approve-capability-manifest` with a Droid-generated v3 capability manifest and static policy (background/window only; minimal individual tools; `desktop.display:false`; no clipboard; `expires_after`/`idle_timeout`; omit `run_steps`, `run_script`, `bring_to_front`, `kill_app`, `launch_app` initially, `parse_visual_regions`, `set_config`, `install_extension`, browser tools, recording). It must also implement the temporary single-use foreground generation for an approved foreground call and restore background-only policy afterward (`docs/architecture/desktop_control_manager.md` §2–§5; `docs/audit/cua_integration.md:217,231-236,334-338`).
- **Droid-owned broker-owned CUA tool interface prototype:** Pi never registers `cua-driver mcp --socket` and never receives the driver path/pipe; the Rust broker exposes only individual broker-gated CUA tools (stdio MCP/extension shim) and routes every call through the controller → permission broker → driver; denials return `{block:true, reason}` over private IPC; project trust disabled/isolated `PI_CODING_AGENT_DIR` (`docs/architecture/desktop_control_manager.md` §7; `docs/audit/cua_integration.md:197-200,217,330`). The same broker/permission path must exercise Pi model-controlled file-tool path confinement (`read`/`write`/`edit`/`find`/`ls`/`grep` to the effective roots: current chat workspace, app folder, authorized workspace folders read/write; canonical memory/instruction files and current conversation's referenced attachments/`chats.md` read-only; generic file-tool writes to memory files are forbidden and go through the broker memory interface; resolve canonically first, accept only under an authorized root, reject unresolved `..`, UNC/device forms and symlink/junction/reparse escapes; deny other chats and Droid control/resource/secret files) and verify extension/manifest/policy/resource SHA-256 fail-closed behavior (`WINDOWS_ARCHITECTURE.md` §8.3, §9.5; `docs/architecture/permission_model.md` §2, §5; `docs/architecture/memory_compatibility.md` §4).
- **UIAccess worker and integrity verification controls:** treat `cua-driver-uia.exe` as a driver-internal sibling that Droid, the broker, and the agent never launch directly; verify its behavior from the per-user `%LOCALAPPDATA%` install (whether/when `cua-driver.exe` spawns it, its UIAccess manifest, pipe name/ACL exposure, and that a direct agent shell execution or pipe-connection attempt is blocked or ineffective with no UIAccess/UIPI crossing or elevation); re-verify recorded SHA-256/Authenticode before each daemon start and fail closed on tampering; record evidence in the PoC report (`docs/audit/cua_integration.md:131,467`; `WINDOWS_ARCHITECTURE.md` §9.5).
- **Droid-owned fixture GUI harness** (Win32/WPF, source in repo, synthetic state only) plus a small set of real-GUI tests with oracles for foreground window, z-order, real cursor, input-leak sentinel, fixture-owned state, and structured refusal behavior (`docs/audit/cua_integration.md:300-302,449-458`).
- **Interactive-session preflight script** equivalent to trycua's `verify-user-session.ps1` (reject Session 0, non-`WinSta0`, non-active input desktop), called by the GUI job and failing (not skipping) when absent (`docs/audit/cua_integration.md:261,270,457`).
- **PoC report** (`docs/poc/CUA_POC_REPORT.md` or equivalent) recording exact pinned versions, `cua-driver --version`/`doctor` output, Pi ↔ broker-owned CUA tool interface `initialize`/`tools/list` evidence (and confirmation that driver path/pipe is absent from Pi config/env), tool names exposed, internal `--socket` tool surface, block-before-effect evidence, lease/queue/release and foreground-generation evidence, WPF focus-exception evidence, `revoke --all`/`stop` behavior, shell-bypass test result, hosted-runner preflight result, and the OD-01 decision (broker-owned interface accepted, or documented failure + chosen fallback) (`docs/audit/cua_integration.md:202,219-225,458,464-466`; `docs/architecture/desktop_control_manager.md` §11).
- **Fallback evaluation, only if handshake fails:** document the exact failure and choose either the official Pi preset/CLI route (one-shot `cua-driver call` through a Droid-controlled tool with server-side policy) or a Droid-owned Node sidecar using the TypeScript SDK, evaluated against the same broker/approval criteria; do not silently switch (`docs/audit/cua_integration.md:217,458`).

### Acceptance criteria (from `docs/audit/cua_integration.md:445-459`)

1. Bundled, hash/signature-verified `cua-driver.exe` runs from Droid resources in the user's interactive session; `doctor`/`--version` succeed; no user PATH changes, no Scheduled Task, no admin/UAC prompt, no global install; daemon runs on a private named pipe and `mcp --socket` connects.
2. With exact Pi 1.10.0 and Node ≥22.19 in an isolated `PI_CODING_AGENT_DIR`, the Rust broker exposes only individual broker-gated CUA tools over its owned stdio/extension interface; Pi lists those tools and read-only `list_windows` plus a background UIA `click`/`type_text` on the fixture execute; the driver path/pipe do not appear in Pi config/env/model tools; exact versions and tool list are recorded.
3. Real GUI background test on an interactive session passes via strict preflight: fixture state changes while foreground window, z-order, cursor position, and input-leak sentinel stay unchanged; a known-dropped target returns `background_unavailable`/`background_occluded` with no side effect and no automatic foreground retry; WPF UIA `Invoke`/`SetValue` is refused before dispatch unless foreground-approved.
4. Bounded ceiling + policy enforced: out-of-manifest and desktop-target calls refused; `run_steps`/`run_script`/`bring_to_front`/`kill_app` not callable; an approved foreground call runs in a temporary single-use foreground generation and background-only policy is restored afterward.
5. Permission model and approval work: ordinary authorized actions (workspace edit, normal PowerShell/project command, allowed-app background click/type, permitted-window observation/screenshot, memory read) execute without per-action prompts in both Full Access and Ask. In Ask, high-impact/sensitive/destructive/external actions (delete important data, external send, payment, system-setting change, admin operation, credential access) are blocked until Droid approval; deny/timeout produces no side effect and a blocked Pi call; allow-once executes exactly one action. A foreground call stops before focus change, plays an audible notification, shows target/action/reason/consequences, is blocked until explicit approval **even in Full Access**, executes via the temporary foreground generation, and leaves the desktop untouched on denial. `Add Workspace Folder`/`Allowed Applications` scopes work; temporary task grants expire; only one conversation holds the desktop lease while others queue CUA and continue non-CUA work (`docs/architecture/permission_model.md` §8; `docs/architecture/desktop_control_manager.md` §11).
6. No bypass: an agent attempt to launch the bundled driver directly via shell (if enabled) or write project `.pi/mcp.json`/extensions is blocked/ineffective; or Pi shell is disabled and that mitigation is documented and tested separately.
7. Emergency stop (global controller + optional non-elevated keyboard shortcut UI tested if enabled) marks controller/lease `STOPPED`, blocks new CUA calls from all conversations, cancels queued actions, clears Pi queue (`clear_queue`), aborts Pi (`abort`), attempts in-flight cancellation, revokes driver (`revoke --all`; later calls return `authorization_suspended`), releases the lease safely, leaves no further desktop side effects, requires no elevation, and reports executed actions truthfully (no undo claim).
8. Take Control globally sets `USER_IN_CONTROL`, blocks agent CUA calls, cancels queued/in-flight work, releases the lease, leaves physical input untouched, requires explicit release and fresh observation, does not replay cancelled actions, tells the agent state may have changed, and keeps UI/tray Stop available so the user can always regain control.
9. Agent cursor overlay is visible, click-through, focus/non-input-leaking, and capture-excluded (`WDA_EXCLUDEFROMCAPTURE` or honest `not_excluded`); an edge-indicator may be deferred to Phase 6 with the agent-cursor test still passing.
10. Licensing/packaging hygiene: release zip includes `LICENSE` and `THIRD_PARTY_NOTICES.md`; no `cua-perception` binaries/models/downloads; no credentials or screenshots committed; telemetry env off.
11. CI honesty: hermetic/protocol tests run on hosted `windows-2025`; the real GUI job runs only behind strict preflight and fails on Session 0; UAC/standard-user/human takeover/RDP/lock/reboot checks are listed as manual/cloud-VM and never reported as CI-passed.
12. Fallback decision point handled explicitly (item 2 failure => documented failure and evaluated fallback).
13. UIAccess worker behavior and direct execution: from the per-user `%LOCALAPPDATA%` install, record whether/when `cua-driver.exe` spawns `cua-driver-uia.exe`, its UIAccess manifest and pipe exposure, and that direct agent/shell execution of or pipe connection to the sibling is blocked or ineffective (no UIAccess/UIPI crossing, no elevation); Droid/the broker never launch it directly; SHA-256/Authenticode re-verification before each start fails closed on tampering (`WINDOWS_ARCHITECTURE.md` §9.5).
14. Pi file-tool path confinement and resource integrity: the broker/path guard allows the effective §8.3 roots with their modes (current chat workspace, app folder, authorized workspace folders read/write; canonical memory/instruction files and current conversation's referenced attachments/`chats.md` read-only; memory writes only via broker memory interface) and blocks `read`/`write`/`edit`/`find`/`ls`/`grep` paths outside them or into other chats/Droid control/resource/secret paths, resolving canonically first and rejecting unresolved `..`, UNC/device and reparse-point escapes; extension/manifest/policy/resource hash mismatch fails closed (`WINDOWS_ARCHITECTURE.md` §8.3; `docs/architecture/permission_model.md` §2; `docs/architecture/memory_compatibility.md` §4).
15. Permission behavior: ordinary authorized observation/screenshot/background actions in an allowed task do not prompt in Full Access or Ask; Ask high-impact/destructive/external actions prompt and fail closed on denial/timeout; foreground always prompts even in Full Access; workspace/app grants are honored and temporary grants expire (`docs/architecture/permission_model.md` §8; `CUA_INTEGRATION_ASSESSMENT.md` §9.2–§9.5).

### CI/test gates

- **Category A/B (mandatory on PR, hosted `windows-2025`):** PoC harness unit tests, manifest/policy generation tests, broker allow/deny state-machine tests, extension `tool_call` block test against a mock MCP server with a fixture journal, JSONL parsing/translation tests; no desktop dependency.
- **Category C (dedicated acceptance job, not a branch-protection required check in Phase 1, and not conflated with A/B):** real GUI background/foreground test with fixture harness, oracles, and strict interactive-session preflight. Hosted `windows-2025` only if preflight passes; because hosted interactivity is not guaranteed, this job is not added to required branch-protection checks in Phase 1. On preflight failure the run is red/blocked and the same checks must be executed and recorded on a disposable cloud Windows VM with an active RDP session or a local Windows 11 x64 machine before Phase 1 can complete. Category C evidence is mandatory (passed hosted preflight or recorded manual/cloud-VM result); it cannot be left pending at exit (`docs/audit/cua_integration.md:300-302`).
- **Manual-only:** real UAC prompt/secure desktop, standard-user vs High-IL target, human Take Control with physical mouse/keyboard, lock/RDP reconnect/reboot — list in the PoC report as not run in CI.
- `code_quality` checks from CI are none for a harness-only directory unless added; if the PoC adds Rust code, `cargo fmt`/`clippy`/`test` and `cargo audit`/`deny` apply; if Node code, `npm ci` + audit + tests apply. Actions remain SHA-pinned and least-privilege.

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| Pi 1.10.0 ↔ `cua-driver` 0.79.0 MCP handshake fails or `--socket` tool surface differs (OD-01) | Timebox; record exact failure; evaluate documented fallback against the same criteria (`docs/audit/cua_integration.md:217,458,464-466`) |
| Upstream `cua-driver` Pi preset is stale ("Pi does not support MCP") | Test against the pinned Pi 1.10.0 binary rather than trusting either doc; record result (`docs/audit/cua_integration.md:33,202,465`) |
| Hosted runner has Session 0 or no interactive desktop | Strict preflight fails job; run acceptance on disposable cloud VM/local Windows 11; never install a self-hosted runner on the user's PC (`docs/audit/cua_integration.md:270,293`) |
| `cua-driver` telemetry/auto-update/`cua-driver-uia.exe` spawning and UIAccess behavior from the per-user `%LOCALAPPDATA%` install unverified | Set `CUA_TELEMETRY=0`, `DO_NOT_TRACK=1`; inspect updater/telemetry/version-check code paths in this phase and disable network activity if needed; never expose the UIA worker pipe; never launch the sibling directly; verify spawn/manifest/pipe/direct-execution behavior and fail-closed hash/signature re-verification (`docs/audit/cua_integration.md:131,235,467`; `WINDOWS_ARCHITECTURE.md` §9.5) |
| Pi model-controlled file tools escape the allowed roots (§8.3) or overwrite Droid extension/manifest/policy/resources | Droid `tool_call` path guard (canonical paths, per-root read/write and read-only modes, default-deny, escape tests), per-run extension copy plus SHA-256 verification before Pi starts, broker-owned manifest/policy, fail closed on mismatch (`WINDOWS_ARCHITECTURE.md` §8.3; `WINDOWS_FEATURE_PARITY.md:401`) |
| Agent bypass via shell or project config | Driver off PATH/cwd, isolated agent dir, project trust off, shell gating/disable, bounded manifest + policy, provider key stripped from tool subprocess env (or shell remains disabled); explicit bypass/env-read test (`docs/audit/cua_integration.md:40,330,452`; `WINDOWS_ARCHITECTURE.md` §7 rule 2) |
| UIPI/elevated targets misread as failures | Treat `background_uipi_blocked` as terminal refusal; never elevate the driver or simulate UAC (`docs/audit/cua_integration.md:126,357,372`) |
| Licensing slip (perception, Node ABI package) | No perception; do not bundle TS SDK native packages unless SDK route chosen, then include MPL-2.0 notice/source offer (`docs/audit/cua_integration.md:252`) |

### Exit / PR

One or more PRs (`phase-1/cua-poc`, ...) from the PoC directory to `main`, with the PoC report committed, categories A/B green, and **recorded category C GUI evidence from a passed hosted preflight or a manual/cloud-VM run attached** before Phase 1 can complete (no "pending" category C at exit); CodeRabbit findings resolved, user approval obtained. OD-01 is recorded as resolved in `PORTING_DECISIONS.md` in the same or a follow-up PR (`docs/architecture/desktop_control_manager.md` §11).

---

## 8. Phase 2 — Windows Foundation

**Entry condition:** Phase 1 PoC merged and OD-01 resolved; user approval to proceed.

**Goal:** Create the Tauri 2 + React + TypeScript + Rust + WebView2 application foundation, the privileged Rust host boundaries, per-user storage layout, credential storage, and turn on the gated CI app jobs; the NSIS `build_windows_x64` job activates in Phase 4 once the bundled Pi runtime prerequisites exist (`detect_app.outputs.runtime == 'true'`) (`PORTING_DECISIONS.md:41-57,62-115`; `WINDOWS_ARCHITECTURE.md:170-250,251-317,499-528`).

### Deliverables

- **Repository/app scaffold:** `package.json` + committed `package-lock.json`; Vite + React + TypeScript; ESLint config; `tsconfig.json`; Vitest config; `index.html`; `src/` entry; `src-tauri/Cargo.toml` + `Cargo.lock` (workspace/crate layout matching §5.1 of `WINDOWS_ARCHITECTURE.md`), `src-tauri/rust-toolchain.toml` pinned to Rust `1.92.0` (aligned with `ci.yml:49`), `src-tauri/deny.toml` (advisories/bans/licenses/sources policy for GPL-3.0 app + MIT core), `.gitignore`, `.editorconfig` as needed; `src-tauri/tauri.conf.json` with explicit `bundle.targets: ["nsis"]`, default `installMode: currentUser`, default WebView2 `downloadBootstrapper`, `frontendDist` and `beforeBuildCommand` (`docs/audit/windows_platform_ci.md:21,168-169,176-179`; `ci.yml:115-146,392-425`).
- **Rust host foundations (modules per `WINDOWS_ARCHITECTURE.md:190-220`):**
  - `ipc`: typed Tauri commands/events with input validation; minimal Tauri capability allowlist with no generic shell/fs plugins; no shell-execute capability given to the webview (`docs/audit/windows_platform_ci.md:134,167`).
  - `storage`: split roots `%LOCALAPPDATA%\Droid\` (conversations, scheduled items, agent state, logs/audit) and `%APPDATA%\Droid\settings.json` (non-secret preferences; ADR-008, `PORTING_DECISIONS.md:288-291`; exact sub-directory names under `%LOCALAPPDATA%\Droid` are OD-03); atomic write with temp file + flush + replace (Windows replace semantics, not POSIX rename assumption); directory layout from `WINDOWS_ARCHITECTURE.md:251-292`; JSON settings schema preserving Android logical keys/defaults (no secrets); `.bad` recovery pattern scaffold.
  - `credentials`: Windows Credential Manager/DPAPI wrapper interface with a test-only in-memory backend; no real secrets in tests (`WINDOWS_ARCHITECTURE.md:295-317`).
  - `logging`/`diagnostics`: structured rotating logs with redaction; content-free audit directory scaffold; no secrets/screenshots/typed text (`WINDOWS_ARCHITECTURE.md:450-459`).
  - `lifecycle`: single-instance behavior, clean exit, app-data path resolution helpers; no Windows service, no admin manifest, no elevated task (per-user only; `WINDOWS_ARCHITECTURE.md:552`).
- **App shell window:** minimal responsive main window (Tauri/WebView2) that renders a placeholder shell and calls a typed IPC health command; light/dark theme follows `DROID_DESIGN_SYSTEM.md` tokens; title, minimum size, DPI awareness, and window-state persistence basics (`WINDOWS_ARCHITECTURE.md:460-498`).
- **Staging script skeleton:** `scripts/stage-pi-runtime.ps1` if Pi runtime is staged in Phase 4; in Phase 2 `build_windows_x64` is skipped because `detect_app.outputs.runtime` is false (no `pi-runtime/package.json`, `pi-runtime/package-lock.json`, or staging script yet) (`ci.yml:287-298,378-390`). Keep `NODE_VERSION` and `RUST_TOOLCHAIN` aligned (`ci.yml:41-51`).
- **CI activation:** the presence of `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json` flips `detect_app` to `app=true`, running `frontend`, `rust`, `security`, and `dependency_review`; `build_windows_x64` stays skipped until Phase 4 adds `pi-runtime/package.json`, `pi-runtime/package-lock.json`, and `scripts/stage-pi-runtime.ps1` (`runtime=true`) and then verifies the staged `resources/pi-runtime/` files before building (`ci.yml:115-146,148-424`). Fix any workflow gaps discovered when the jobs first execute, in their own PR.
- **Architecture/process ADRs confirmed in code** (no WSL, no proot, no Android machinery; `PORTING_DECISIONS.md:41-56`; `WINDOWS_ARCHITECTURE.md:53-71`).

### Acceptance criteria

1. `npm ci`, lint, typecheck, Vitest single run, and production frontend build pass locally and in `frontend` job.
2. `cargo fmt --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, and `cargo test --workspace --locked` pass in `rust` job; `deny.toml` makes `cargo deny check` meaningful and green.
3. `security` job passes (`npm audit --audit-level=high`, `cargo audit`, `cargo deny check`); `dependency_review` passes on the PR.
4. `frontend`, `rust`, `security`, and `dependency_review` jobs activate on app sources; `build_windows_x64` remains skipped until Phase 4's bundled runtime prerequisites exist (`detect_app.outputs.runtime == 'true'`), so Phase 2 uploads no runtime-less installer; once active it stages/verifies the runtime resources, produces exactly one NSIS `-setup.exe` under `src-tauri/target/**/release/bundle/nsis`, computes SHA-256, and uploads the installer + checksum (`ci.yml:343-424`).
5. Unit tests prove atomic replace behavior, settings defaults/schema (no secret fields accepted), path resolution, and credential backend abstraction using synthetic data.
6. Manual acceptance on a Windows 10/11 x64 machine (or disposable cloud VM): the app launches, shows the shell, and calls the host health command; unsigned NSIS per-user install acceptance without administrator rights is performed in Phase 4 once `build_windows_x64` is active (or from a locally built unsigned installer), not in the Phase 2 CI gate. (Hosted runners run as admin with UAC disabled, so they cannot prove standard-user/no-UAC non-elevation; record this as a manual check, not CI-passed; `docs/audit/windows_platform_ci.md:238,246-256`.)
7. No secrets, personal data, or local config in repository or artifacts; no Windows service/elevated task; no admin manifest.
8. CodeRabbit findings resolved; user approval; PR merged by/after user.

### CI/test gates

- Existing `ci.yml` jobs become mandatory and must pass: `frontend`, `rust`, `security`, `dependency_review` (PR); `build_windows_x64` remains skipped until the Phase 4 runtime prerequisites exist and is not claimed as passed in Phase 2 (`ci.yml:148-424`).
- Optional in this phase: Tauri WebDriver smoke job (official recipe: `msedgedriver-tool` + `tauri-driver --locked`) to confirm the WebView2 runtime works on `windows-2025`; if WebView2 is missing, the default bootstrapper behavior should be tested and recorded (`docs/audit/windows_platform_ci.md:223,240,428`).
- Manual-only: standard-user install without UAC, SmartScreen first-run behavior (unsigned), upgrade/uninstall behavior.
- Decide and implement OD-12 (CodeQL/Dependabot) in a separate PR if adopted (`PORTING_DECISIONS.md:514`).

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| First real CI run reveals frontend/Rust/security job issues (paths, Node/Rust versions, `deny.toml` policy) | Fix in small follow-up PRs before starting Phase 3; do not disable checks to go green; keep warnings denied |
| Tauri/WebView2 runtime not preinstalled on `windows-2025` | Tauri's default bootstrapper installs it; confirm via WebDriver/smoke test; document if a runner needs bootstrap (`docs/audit/windows_platform_ci.md:195,428`) |
| Rust `1.92.0`/Tauri 2.13.1 version drift | Pin exact versions in `rust-toolchain.toml`, `Cargo.lock`, `package-lock.json`; re-verify against Tauri requirements before upgrading (`docs/audit/windows_platform_ci.md:165`) |
| MSI/VBSCRIPT not verified | Use NSIS only (`bundle.targets: ["nsis"]`); MSI is optional and needs a separate verified PR (OD-11) |
| Credential abstraction accidentally leaking secrets in logs/JSON | Unit tests assert settings/provider JSON have no key fields; redaction tests; code review; never enable Tauri shell/fs plugins |
| Public repo committing generated runtime/build output | `.gitignore` for `node_modules/`, `target/`, `dist/`, `pi-runtime/node/`, `resources/`; CI builds from pinned downloads |

### Exit / PR

Small PRs on feature branches (e.g., `phase-2/foundation-scaffold`, `phase-2/host-storage-credentials`, ...), each with green app jobs and user approval, merged only by/after the user.

---

## 9. Phase 3 — Droid UI

**Entry condition:** Phase 2 merged; app shell and host IPC work in CI.

**Goal:** Rewrite the Android Compose UI as a React + TypeScript desktop UI faithful to the Droid design system, running first against a mock host and replay fixtures, with desktop navigation, responsive layout, accessibility, and the new Windows approval/status surfaces in place (`WINDOWS_FEATURE_PARITY.md:105-165`; `DROID_DESIGN_SYSTEM.md`; `docs/audit/design_assets.md:31-74`; `docs/audit/ui_navigation_chat.md:26-33,96-136`).

### Deliverables

- **Design system implementation:** light/dark/system palettes with exact tokens from `docs/audit/design_assets.md:35-37,78-127`; derived semantic tokens; typography scale (system font default per OD-09 default; licensed font choice is an open decision, `PORTING_DECISIONS.md:511`); radii, heights, spacing, minimal elevation; motion durations and explicit reduced-motion handling (`docs/audit/design_assets.md:54-58,78-160,947-981`); icon set from Material Symbols vector assets with Apache-2.0 attribution; four-row screen grammar (`Where`, `DashLine`, body/page, talk bar) (`docs/audit/design_assets.md:47-51`).
- **Dash character:** faithful React Canvas/WebGL port of `Dash.kt` colors, 26 feelings, spring rig, blink/breath, gesture timings, screen-corner rule, reduced-motion; no `dash.js` exists in the reference, so the port is from `Dash.kt` (`docs/audit/design_assets.md:39-41,802-882,1157-1159`).
- **Navigation/state machine:** single main window with explicit screen state and stack, Back = Alt+Left/Esc/mouse-back with the parent map (`History`/`Settings`→Chat; `Account`/`Know`/`About`/`Voice match`→Settings; `Licenses`→About; `Instructions`/`Setup`→return target), per-screen state preserved on resize/theme (`docs/audit/ui_navigation_chat.md:26-33,96-141,1226-1231`).
- **Screens and surfaces (UI complete against mock host):**
  - Home; Chat (now/turn, steps work-log folding, status/error/empty states, live screen area placeholder for Live Workspace, History, search, chat menu: rename/pin/compact/share/delete/"Not now", Back-to-now);
  - Chat rendering: Markdown renderer ported from `Markdown.kt` behavior (code blocks/copy, tables, shown files/images), HTML-vs-Markdown segmentation per `Pages.kt`; page hosts are wired to WebView2 in Phase 7, but the message/card UI and history still placeholders are in this phase (`docs/audit/ui_navigation_chat.md:53-56,661-765`);
  - Composer: states (TalkBar / typing box / ListenBar), attachments (file picker/drag-drop UI; Rust copy in Phase 5), slash-command completion, Enter sends/Shift+Enter newline, page-aware `_state()` hook placeholder (`docs/audit/ui_navigation_chat.md:895-1002,1243`);
  - Settings, Account (engine cards with Pi only usable; other engines deferred/disabled with truthful explanation per OD-05), model selectors, reasoning chips, custom provider form (UI; backend in Phase 4), Know (memory page UI reading mocked files; real memory in Phase 7), Instructions/Doc editor, Voice match (settings-only or deferred per OD-08), About/Licenses (GPL-3.0 + notices), Setup wizard and maintenance shell adapted for Windows (no root/ADB; Pi provider setup; readiness/status checks), Update banner (manual update flow until OD-02 resolved), ComingUp, notification/toast UI shells;
  - New Windows surfaces: **Permission & Approval** settings screen (global Full Access/Ask, per-conversation/per-task overrides UI, exceptions, audit/stop controls), approval card components (exact tool/args/target/delivery/risk/expiry; Allow once/Deny/Cancel task; countdown), foreground approval dialog copy/template, Stop/Emergency Stop controls, Take Control state components, Live Workspace panel layout, edge-indicator state design (actual overlay window/behavior in Phase 6) (`docs/audit/cua_integration.md:332-437`; `docs/audit/permissions_settings.md:369-405`; `WINDOWS_FEATURE_PARITY.md:393-397`);
  - Secondary windows layout: full-page window placeholder, floating page window shell, assistant panel (global hotkey/window shell; no lock-screen), all matching `DROID_DESIGN_SYSTEM.md` responsive breakpoints (`WINDOWS_ARCHITECTURE.md:460-498`; `docs/audit/ui_navigation_chat.md:1235-1239`).
- **Assets reused/adapted:** `assets/page/droid.css`, `droid.js`, `marked.min.js`, `icons.woff2` + `icons-LICENSE.txt`, engine mark vectors, `about.md`, `licenses/` content (with a new Windows notice file for added components; `docs/audit/licensing.md:180-190,264-267`; `WINDOWS_ARCHITECTURE.md:172-188`).
- **Typography/fonts:** default to system UI font (Segoe UI) unless OD-09 decides a licensed bundled font; do not copy Google Sans Flex (`docs/audit/design_assets.md:1152-1156`; `docs/audit/licensing.md:188,260`).
- **Accessibility:** keyboard navigable controls, focus order/visible focus rings, labels for icon-only buttons, reduced-motion, high-contrast compatibility, logical screen-reader roles, pointer hover/active/disabled states (largely not defined in Compose source; must be designed with the tokens; `docs/audit/design_assets.md:1173-1179`).
- **Reference capture list:** produce the Windows UI captures/checks required by `docs/audit/design_assets.md:1101-1149` during UI work; note there are no genuine dark-theme reference screenshots (`docs/audit/design_assets.md:68-74`).

### Acceptance criteria

1. Every screen/state in `docs/audit/ui_navigation_chat.md:96-136,162-300` is reachable in the mock host with the documented parent mapping and preserved per-screen state; desktop replacements for Android-only gestures are explicit (History button, Back to now chip, Not in Now menu; `docs/audit/ui_navigation_chat.md:1226-1256`).
2. Light and dark themes use the exact palette tokens; components match `DROID_DESIGN_SYSTEM.md`; Dash renders the documented feelings and honors reduced-motion.
3. Chat rendering tests cover Markdown/HTML segmentation, code blocks, tables, step grouping, folded work-log, status/error/empty states, and streaming updates driven by replayed stream-JSON fixtures.
4. Mock IPC tests (`@tauri-apps/api/mocks` or equivalent typed command mocks) demonstrate all UI flows without a real backend; no screen accesses OS privileges directly.
5. Approval card, permission-mode screen, Stop/Take Control state views, Live Workspace shell, and indicator state styling exist and have unit/component tests for every state; they do not claim capabilities not wired until Phase 6.
6. Accessibility checks (automated where possible plus manual keyboard/focus pass) pass; contrast ratios of palette pairings are computed and recorded (`docs/audit/design_assets.md:1177-1179`).
7. No Android-only artifacts (root/ADB/`/dev` toggle/DevOptions, hidden display, lock-screen gating, haptics/IME insets) appear as working features; dropped items are explained or replaced.
8. Tauri WebDriver smoke test (optional job) navigates the main shell on hosted `windows-2025` if WebView2 is available; otherwise the limitation is recorded and manual Windows 11 verification is provided.
9. CodeRabbit findings resolved; user approval; PR merged by/after user.

### CI/test gates

- `frontend` (lint, typecheck, Vitest, build) mandatory; `rust`/`security` remain green; `build_windows_x64` remains skipped until Phase 4 provides the bundled runtime prerequisites (no runtime-less installer is uploaded).
- New tests: component/unit tests for navigation, Markdown/segmentation, steps, composer, approval components, settings forms, permission screen, design tokens; mock-IPC flows; visual regression optional via captured snapshots (synthetic data only).
- Optional dedicated **Tauri WebDriver smoke** job on hosted `windows-2025` using Tauri's official recipe; it validates the app boots and WebView2 works, not real CUA GUI control (`docs/audit/windows_platform_ci.md:223,240,250`).
- Manual: Windows 11 x64 visual review against `DROID_DESIGN_SYSTEM.md`, dark theme, high-contrast, keyboard-only navigation, 100%/125%/150% DPI scaling.

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| No genuine dark-theme or many-screen reference screenshots | Treat `design_assets.md` source tokens/behavior as authority; produce and review Windows captures; do not claim pixel parity with non-existent references (`docs/audit/design_assets.md:68-74,1149-1192`) |
| Dash procedural renderer fidelity (`Dash.kt` only; no `dash.js`) | Port from `Dash.kt` source parameters; add visual test fixtures; keep reduced-motion path |
| Font metrics/licensing (OD-09) | Default to Segoe UI system font; decide/record licensed font before bundling one; include license/notice if added |
| Desktop layout not defined in Android source | Use `DROID_DESIGN_SYSTEM.md` breakpoints; verify at window sizes/DPI; keep centered max-width column or selected layout consistent |
| Scope creep into Phase 4/6/7 behavior | Mock host boundary; engine/provider/page/voice/notification/CUA implementation lands in later phases, only UI shells here |
| WebView2 not available on runner for WebDriver | Keep job optional; record bootstrapper behavior; manual validation on Windows 11 |

### Exit / PR

Split into coherent PRs (e.g., `phase-3/design-kit-shell`, `phase-3/chat-home-history`, `phase-3/settings-setup-approval-ui`, ...) each with green mandatory checks, resolved CodeRabbit findings, user approval.

---

## 10. Phase 4 — Pi Agent

**Entry condition:** Phase 3 UI shell merged (or concurrently if UI uses replay data from this phase, but a single milestone per PR); Phase 1 decision OD-01 recorded.

**Goal:** Make the real Pi Agent (`@earendil-works/pi-coding-agent@1.10.0`) the working default engine in the Windows app with zero user-installed developer tools, preserving Android's per-turn RPC contract, provider snapshot/key handling, reasoning levels, sessions, instructions, and `droid` side-channel (`WINDOWS_ARCHITECTURE.md:319-367`; `docs/audit/windows_platform_ci.md:28-157`; `docs/audit/agent_sessions_providers.md:285-531`).

### Deliverables

- **Bundled runtime staging:** `pi-runtime/package.json` + committed `pi-runtime/package-lock.json` pinning `@earendil-works/pi-coding-agent@1.10.0`; `scripts/stage-pi-runtime.ps1` (build-time only): download pinned Node `26.15.1` Windows x64 zip, verify published SHA-256, extract to `pi-runtime/node/`, stage `resources/pi-runtime/node/node.exe`, `resources/pi-runtime/node_modules/...`, and `resources/pi-runtime/adapter/adapter.js`; run `npm ci --omit=dev --ignore-scripts` in `pi-runtime/`; copy Node/Pi/transitive license/notice files; fail on hash mismatch (`WINDOWS_ARCHITECTURE.md:327-338`; `docs/audit/windows_platform_ci.md:128-131`). Wire into Tauri `bundle.resources` and `build_windows_x64`, which becomes active when these three runtime prerequisite files exist, runs the script, and fails if the staged resources are missing (`ci.yml:343-390`).
- **Node adapter** (`pi-runtime/adapter/`, TypeScript run by bundled Node; D-3, no Python): port Android's Pi translator and lifecycle — `Pi` class lines 555-709 (tool mapping incl. broker tool labels; `powershell` mapping only when enabled), `pi_model_entry`/`pi_models_config` lines 468-510, session-id validation line 946, per-run agent dir lines 948-967 (`models.json` schema with `$DROID_PROVIDER_API_KEY` or literal `droid`; `AGENTS.md` = system brief + owner instructions + generated memory-index view; `settings.json` with `defaultTools` removing `bash` and **omitting `powershell` until provider-key stripping and the permission gate are verified**; Droid broker tool shim file later), turn lifecycle lines 1018-1087 (single JSONL prompt, LF-only stdout split, continuous drain, close stdin on `agent_settled` starting 5 s deadline while stdout drains concurrently, 5 s/2 s exit/kill timing), stall watchdog lines 1000-1015 (300 s → tree kill → error "Pi stopped answering"), error/result paths, `--replay` fixture mode (`droid-engine:931-1087,1097-1115`; `docs/audit/windows_platform_ci.md:62-70,142-143`).
- **Process management (`Rust AgentHost`/`PiRuntime`):** spawn `node.exe <resource>\pi-runtime\adapter\adapter.js` per chat run (warm) with `CREATE_NO_WINDOW` and a Job Object (kill-on-close/tree terminate); per-turn env: `PI_CODING_AGENT_DIR=<per-run dir>`, `PI_CODING_AGENT_SESSION_DIR=%LOCALAPPDATA%\Droid\agent\pi\sessions`, `PI_OFFLINE=1`, `PI_SKIP_VERSION_CHECK=1`, `PI_SELF_UPDATE_COMMAND=<Droid non-network override; exact value/behavior verified in Phase 4>`, `DROID_PROVIDER_API_KEY` only when configured and for the adapter/Pi process only (strip it from any tool subprocess environment or keep `powershell` disabled until verified; `powershell` also stays disabled until the permission broker/approval gate is effective), minimal `PATH` without the `cua-driver` dir/broker env; working dir Droid-owned chat workspace or user-authorized workspace folder; per-run dir deleted at turn end; leftover-run cleanup at startup; warm/hold/lease timers parity (`WINDOWS_ARCHITECTURE.md:340-351`; `docs/audit/agent_sessions_providers.md:31-48`).
- **Pi file-tool confinement and resource integrity:** implement the Droid-owned broker path guard for Pi's model-controlled file tools (`read`, `write`, `edit`, `find`, `ls`, `grep`) before those tools are enabled. Resolve the requested path canonically first, accept only when the resolved target lies under an authorized root, and reject unresolved `..` components, UNC/device forms, and symlink/junction/reparse escapes. Per-root modes from §8.3 and `docs/architecture/permission_model.md`: current chat workspace, current app folder, and user-authorized **Add Workspace Folder** roots read/write; canonical `CLAUDE.md`/memory files, current conversation's referenced attachments under `%LOCALAPPDATA%\Droid\data\uploads\<id>\<safeName>`, and `%LOCALAPPDATA%\Droid\agent\droid\chats.md` read-only. **Generic file-tool writes/edits to memory files are forbidden**; memory updates go through the broker memory interface (`docs/architecture/memory_compatibility.md` §4). Block everything else in Full Access and Ask alike (unrelated personal folders; other chats; other `%LOCALAPPDATA%\Droid\data` files; per-run agent files, extension/manifest/policy, `resources/pi-runtime`, `resources/cua-driver`, providers, credentials, logs/audit). Verify the per-run Droid shim copy SHA-256 before Pi starts and broker-generated manifest/policy integrity, failing closed on mismatch; tests cover escape attempts and tampered/extension-mismatch cases (`WINDOWS_ARCHITECTURE.md` §8.3; `PORTING_DECISIONS.md` ADR-004 decisions 6–7).
- **Pi RPC CLI path:** spawn `node.exe ...\node_modules\@earendil-works\pi-coding-agent\dist\bundle\cli.js --mode rpc --provider droid-custom [--model …] [--thinking …] [--session-id …]` (exact path verified against the locked package at build; `WINDOWS_ARCHITECTURE.md:344`).
- **Extension UI policy:** decide and document handling for Pi `extension_ui_request` dialogs (block until answered/timeout): either implement safe auto-deny/cancel responses in the adapter or ensure no extension requiring interactive UI is loaded; Droid's own approval UI is broker-IPC, not Pi `ctx.ui` (`docs/audit/windows_platform_ci.md:69`; `docs/audit/cua_integration.md:190`; `WINDOWS_ARCHITECTURE.md:357`).
- **Providers & credentials:** provider snapshots under `%LOCALAPPDATA%\Droid\providers\<uuid>\provider.json` (no key; has-key flag), key only in Credential Manager/DPAPI, atomic `provider.current` pointer, legacy fallback/migration if applicable; URL policy (HTTPS; plain HTTP to localhost/private LAN **credential-free only**, and HTTPS whenever a provider key is attached, including the initial model-list request), model-list fetch with manual redirect allowlist, 4 MB cap, key redaction, no `Authorization` across origins; provider form validation (`docs/audit/agent_sessions_providers.md:424-531,717-723`; `WINDOWS_ARCHITECTURE.md` §7, §14.1).
- **Sessions and conversations:** `conversations.json` schema and semantics (`Store` JSON fields `k/t/ts/d/f`, attachments `n/p/m/s/c`, debounce 1500 ms + immediate save after result, atomic replace, `.bad` recovery, `running:true` → `STATUS Interrupted`, missing engine → Claude, unknown kinds skipped; `docs/audit/agent_sessions_providers.md:613-706`); Pi session-id validation/forgetting; history mirror `chats.md` generation (`docs/audit/agent_sessions_providers.md:22-23`).
- **Instructions and memory compatibility (files/paths/bridge; UI in Phase 7):** canonical files at `%LOCALAPPDATA%\Droid\agent\home\.claude\CLAUDE.md` and `%LOCALAPPDATA%\Droid\agent\home\.claude\projects\-root\memory\` (`docs/architecture/memory_compatibility.md`; `WINDOWS_ARCHITECTURE.md` §6.2), `system.md` rewritten for Windows/PowerShell/cua-driver, `AGENTS.md` generated per run from `system.md` + owner `CLAUDE.md` + generated memory-index view. Provide the broker-owned memory tool backed by Rust host `read`/`write`/`memory`/`delete` on the same canonical store so Pi can read/safely update learned notes (frontmatter, LF-only, atomic write, `MEMORY.md` index update); Pi's exact tool-registration and path resolution remain a Phase 4 gate. No second memory store; no silent empty learned section due to engine mismatch (`docs/architecture/memory_compatibility.md` §2–§7).
- **`droid` side-channel CLI:** bundled Node/Rust `droid` command implementing ops `dash`, `show`, `look`, `look_done`, `notify`, `later`, `later_cancel`, `say`, `wait`, `gave_up`, `closed` with existing JSON shapes/id validation; per-run event pipe/adapter write path replacing `/proc/$$/fd/1` (D-10); reply files under `%LOCALAPPDATA%\Droid\agent\droid\replies\<pageId>.json`; runs from agent PowerShell via agent-scoped tools dir; host validates every event as untrusted (`WINDOWS_ARCHITECTURE.md:361-367`; `docs/audit/ui_navigation_chat.md:1256`).
- **UI wiring:** Account engine cards (Pi available/default; other engines disabled/deferred per OD-05), custom provider setup, model list/reasoning levels (`off`→`none`, disabled → `null`, `maxTokens=min(max_tokens,contextWindow)`; `docs/audit/agent_sessions_providers.md:488-506`), chat send/stream/result, session resume/forget, slash commands; Setup wizard Pi path.
- **Fixture-based tests:** port/copy `app/src/test/resources/engines/pi-new.jsonl` and `pi-error.jsonl` (and the Python adapter test expectations in `app/src/test/python/test_droid_engine.py`) into Node/Rust tests; include migrations for new tool names (`docs/audit/windows_platform_ci.md:64,143`; directory listing of `app/src/test/resources/engines/` observed).

### Acceptance criteria

1. A fresh Windows user with no Node, npm, Python, Rust, Git Bash, or other developer tools can use the app's bundled Node + Pi runtime; the app never invokes `npm`, `npx`, remote installers, `pi update`, or version/catalog network checks (`WINDOWS_ARCHITECTURE.md:338`). Verification on hosted runners must isolate `PATH`/temporarily hide system Node to prove bundled runtime use, and note the runner itself is pre-provisioned (not a clean-user machine) — a clean Windows 11 manual/cloud-VM check is required for full evidence.
2. Pi is the default for `null`/unknown engine id; provider/model/reasoning selection, session validation, and `droid-custom` `models.json` match Android behavior in unit tests.
3. Recorded fixture translation matches expected stream-JSON events; adapter tests cover LF-only splitting (including U+2028/U+2029 inside JSON strings), `prompt` response `success` vs `handled`, `agent_settled` completion, missing settle → error, stall timeout with shortened-timer test, stdin close, and run-dir deletion.
4. Job Object/process-tree termination is tested with a synthetic child process tree (no orphaned node/Pi/descendant processes).
5. No provider key appears in JSON, settings, logs, stdout/stderr, or process argv; key injection is env-only for the adapter/Pi process; a key-leak test scans artifacts/logs/env dumps, and Phase 1/4 verifies that Pi tool subprocesses do not inherit `DROID_PROVIDER_API_KEY` (strip it or keep `powershell` disabled and record that mitigation). `powershell` remains disabled until both stripping and the permission broker/approval gate are effective; no unguarded shell execution is enabled in Phase 4.
6. `pi-runtime` lockfile audit runs in `security` job and passes (`ci.yml:287-298`); Pi/Node license notices are included in the installer resources and listed in the license inventory update to `LICENSING_REPORT.md`.
7. Provider URL policy tests cover https, localhost/private-LAN http acceptance/rejection, **a keyed HTTP request to a private-LAN address rejected while the same credential-free request is accepted (including the initial model-list request)**, redirects dropping auth off-origin, body-size cap, and key redaction.
8. Pi cannot read user-wide `~/.pi/agent` config or project `.pi` resources from the chat workspace (isolated agent dir; project trust disabled/verified).
9. Memory compatibility (Phase 4 gate): tests prove per-run `AGENTS.md` contains `system.md` + current owner `CLAUDE.md` + generated memory-index view; Pi reads that file in the isolated agent dir; the broker-owned memory tool reads/creates/updates notes in the canonical memory directory with frontmatter/LF/atomic/`MEMORY.md` semantics; no second store. If exact Pi tool/path resolution cannot be verified, record it and block Phase 7 memory completion accordingly (`docs/architecture/memory_compatibility.md` §7).
10. PowerShell tool configuration is gated: `defaultTools` removes `bash`; `powershell` is added and reported in `settings.json` only when provider-key stripping and the permission broker/approval gate are effective (otherwise it is omitted and the limitation is documented). Once enabled, tool events map to readable steps in the UI; broker CUA tool events map to CUA steps.
11. Pi model-controlled file tools (`read`, `write`, `edit`, `find`, `ls`, `grep`) enforce the effective §8.3 roots and modes (current chat workspace, app folder, authorized workspace folders read/write; memory/instruction files and current chat attachments/`chats.md` read-only; memory writes only through the broker memory interface) and cannot access unrelated personal folders, other chats, or Droid extension/manifest/policy/resource/secret files; path-guard tests cover allowed roots, canonical-first resolution, `..`, UNC/device and reparse-point/junction escapes; per-run extension SHA-256 and manifest/policy/resource integrity checks fail closed on mismatch (`WINDOWS_ARCHITECTURE.md` §8.3; `docs/architecture/permission_model.md` §2; `docs/architecture/memory_compatibility.md` §4).
12. **Engine abstraction:** the Rust host defines the `EngineAdapter` contract (ADR-013) and `PiAdapter` is implemented against it; provider/model/session/tool/permission/extension interfaces are engine-neutral; other engines remain disabled/deferred and no engine parity is claimed (`PORTING_DECISIONS.md` ADR-013).
13. CodeRabbit findings resolved; user approval; PR merged by/after user.

### CI/test gates

- `frontend`, `rust`, `security` (including `pi-runtime` lockfile audit), `dependency_review`, `build_windows_x64` (active now that `pi-runtime/package.json`, `pi-runtime/package-lock.json`, and `scripts/stage-pi-runtime.ps1` exist; runs the script and fails if prerequisites or required staged `resources/pi-runtime/` files are missing; `ci.yml:343-390`) all mandatory.
- New adapter tests run against the bundled Node version (26.15.1; aligned with `ci.yml:45`); no real provider API keys; mocked model endpoints only (local HTTP server with synthetic responses; ensure URL policy allows loopback test endpoints only in tests or via test hook).
- Process-tree cleanup integration test on `windows-2025` (non-GUI).
- Manual: clean Windows 11 x64 user check that the app runs Pi without developer tools, setup completes with a synthetic/local test provider, and no network calls occur when `PI_OFFLINE=1` (network blocked check).

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| Pi Windows behavior differs from Linux (`windows.md`: Git Bash default, PowerShell optional, execution policy precedence) | Keep `powershell` disabled until provider-key stripping and the broker permission/approval gate are effective; then configure `defaultTools` to PowerShell, rewrite `system.md`, test tool execution on Windows, and document admin execution-policy behavior (`docs/audit/windows_platform_ci.md:109-114,145-146`; `docs/architecture/permission_model.md` §5) |
| Pi extension UI dialogs block RPC | Adopt explicit policy in adapter (auto-cancel or no interactive extensions); test that no extension emits unhandled `extension_ui_request` |
| Transitive npm dependency licenses/security unknown | Lockfile + `npm audit` + generate license inventory in this PR; `cargo deny` only covers Rust; review before release (OD-14) |
| Pi/Node upgrade breaks fixtures | Pinned versions; upgrade requires re-running recorded fixture tests and updating `PI_VERSION`/`NODE_VERSION` consistently (`docs/audit/windows_platform_ci.md:157`) |
| Payload size/memory (Node + ~25 MB Pi package, 1,355 files) | Measure installer size and startup/idle memory; report honestly; optimize later only with evidence (`docs/audit/windows_platform_ci.md:91,121`) |
| Windows engine path resolution for memory/instructions unverified | Explicit Phase 4 gate; isolate agent home; test file reads/writes in unit/integration; if Pi does not read `AGENTS.md` in the expected place, fix before Phase 7 |
| `droid` event pipe spoofing by local processes | Per-run token/named pipe ACL; host validates and rejects unauthorized writers; event pipe separate from CUA trust path (`WINDOWS_ARCHITECTURE.md:365`) |
| Pi model-controlled file tools reach Droid extension/manifest/policy/resource files or other app data | Droid `tool_call` path guard confined to the allowed roots and read-only exceptions in `WINDOWS_ARCHITECTURE.md` §8.3 (default-deny, canonical path checks, escape tests); per-run extension copy SHA-256 verified before Pi starts; broker-owned manifest/policy; fail closed on integrity mismatch; note `%LOCALAPPDATA%` is user-writable so these are tamper-detection controls, not an OS boundary (`WINDOWS_ARCHITECTURE.md` §8.3, §9.5) |

### Exit / PR

Split into PRs (e.g., `phase-4/pi-runtime-staging`, `phase-4/pi-adapter`, `phase-4/providers-sessions`, `phase-4/droid-cli-events`) each with green mandatory checks, CodeRabbit findings resolved, user approval.

---

## 11. Phase 5 — Native Windows Tools

**Entry condition:** Phase 4 merged; Pi runs end-to-end; user approval.

**Goal:** Implement the Windows-native tool and capability layer that replaces Android's Linux shell and Android-only commands, respecting the policy/approval architecture and standard-user privilege (`WINDOWS_ARCHITECTURE.md:426-450`; `WINDOWS_FEATURE_PARITY.md:357-361`; `docs/audit/android_architecture.md:692-716`).

### Deliverables

- **Agent shell tool (gated):** Pi's built-in `powershell` tool (`pwsh.exe` if available, else Windows PowerShell, `-NoProfile -NonInteractive -ExecutionPolicy Bypass`) remains omitted from `defaultTools` until **both** provider-key stripping from tool subprocess environments is verified and the permission broker/approval gate is effective (or an equivalent interim gate is implemented in this phase). Only after that gate may it be enabled; once enabled, `system.md` and default `CLAUDE.md` guidance are adapted to PowerShell syntax and Windows paths, and the adapter maps `powershell` tool events to step labels (Android mapping in `droid-engine:606-628` extended); OD-04 default PowerShell only, no Git Bash requirement (`docs/audit/windows_platform_ci.md:109-114,145-146`; `PORTING_DECISIONS.md:506`; `docs/architecture/permission_model.md` §5).
- **Host `run` command (app-initiated):** PowerShell execution via Rust host with Job Object, `CREATE_NO_WINDOW`, 120 s default timeout and 1,000,000-byte output cap (parity with `Backend.kt:92-93,238-256,278-279`), exit code and stdout+stderr capture, UTF-8 output handling, no admin; used by page `droid.run`, notification `run:`, and internal helpers; path quoting through one abstraction (`WINDOWS_ARCHITECTURE.md:430`).
- **Files and folders:** chat workspaces under `%LOCALAPPDATA%\Droid\workspaces\<chat>\`; agent state (home, apps, pi, droid) under `%LOCALAPPDATA%\Droid\agent\`; attachments copy into `%LOCALAPPDATA%\Droid\data\uploads\<id>\<safeName>` (100 MB cap, safe-name rules, 10-attachment limit); shown files under `%LOCALAPPDATA%\Droid\data\shown\<conv>\` (≤25 MB per shown copy); page app folders under `%LOCALAPPDATA%\Droid\agent\apps\<conv12>\`; file read/write/fetch for shown files and page assets; path traversal/dotfile rejection rules matching `PageView.kt:361-372`/`Backend.kt:108-117`; open shown files with default app via `ShellExecute` after validation; file-open dialog, drag-drop, clipboard image/text paste; transcript share/copy (`WINDOWS_ARCHITECTURE.md:437`; `docs/audit/ui_navigation_chat.md:966-992,1241-1242`).
- **Process/application helpers:** process listing/identity for chat naming (Windows app/process identity replaces Android package name, `WINDOWS_FEATURE_PARITY.md:360`); launch/open requests routed through the permission broker and, where user-visible/focus-affecting, the Desktop Controller/foreground approval path (`Allowed Applications` scope; launch always foreground-approved). If a controlled Rust wrapper is used instead of `launch_app`, it must apply the same per-call foreground approval requirement—**recording a launch is not approval**—and include an unapproved-launch test with no side effects (`docs/architecture/permission_model.md` §2.2, §4; `docs/architecture/desktop_control_manager.md` §9). Open external URL in default browser after URL validation (https/mailto/tel; block internal app schemes; `docs/audit/memory_pages_voice_notifications.md:844`).
- **Clipboard/TTS hooks:** native clipboard read/write for explicit app actions (composer paste, copy transcript, page copy); `droid say` speech output may be stubbed until Phase 7 voice; no global input injection in this phase.
- **Interim native-tool permission policy (Phase 4–5):** define and implement the Phase 4–5 behavior explicitly before any shell/native tool is enabled: destructive or state-changing PowerShell/native requests must be **held or denied** until the required approval path exists. Either implement the broker classifier/approval gate early in this phase or keep `powershell` omitted/disabled and restrict file/process/launch operations to authorized scopes. Add a test that a destructive/state-changing native request cannot execute before approval. Full classifier/approval UI wiring remains Phase 6 work; `powershell` also stays disabled until provider-key stripping from tool subprocess env is verified; OD-07 determines default prompt mode (`docs/architecture/permission_model.md` §5; `PORTING_DECISIONS.md:509`).
- **UI wiring:** attachment picker/drag-drop, shown-file cards/open, clipboard paste, composer send-with-state hook, `droid.run` approval/audit flow placeholder (full approval UI in Phase 6), error/status display with the same user-facing wording/behavior.
- **Tests:** Rust/PowerShell integration tests for timeout, output cap, exit codes, path quoting/injection, workspace path traversal rejection, attachment caps/safe names, URL validation, ShellExecute gating (stubbed), clipboard wrappers, encoding (UTF-8/UTF-16 output handling).

### Acceptance criteria

1. When—and only when—provider-key stripping and the broker permission/approval gate are effective, Pi's PowerShell tool works on Windows with `system.md` guidance, tool events render as steps, and no `bash`/Git-Bash dependency is introduced. If either gate is not yet effective, `powershell` remains disabled and this criterion is not claimed as passed; no unguarded shell execution is accepted (`docs/audit/windows_platform_ci.md:145-146`; `docs/architecture/permission_model.md` §5).
2. Host `run` enforces timeout, output cap, exit status, and process-tree kill with tests; no command runs elevated; no `cmd /c start`/shell-string invocation of adapter processes (`WINDOWS_ARCHITECTURE.md:196`).
3. File/path operations cannot escape the effective authorized roots (symlink/junction/traversal tests where feasible), respect limits, and write agent/memory files with LF (critical for memory frontmatter, `docs/audit/memory_pages_voice_notifications.md:401-403`); Pi's model-controlled file tools are confined by the permission broker/path guard to the effective roots and modes in `WINDOWS_ARCHITECTURE.md` §8.3 and `docs/architecture/permission_model.md` §2 (current chat workspace, app folder, authorized **Add Workspace Folder** roots read/write; memory/instruction files and current attachments/`chats.md` read-only; memory updates only via broker memory interface); unrelated personal folders, other chats, Droid extension/manifest/policy/resource/secret paths are denied, and tampered extension/resource hashes fail closed.
4. Attachments follow the copy-into-uploads model, 100 MB cap, safe names, 10-item limit; file-open/drag-drop/clipboard work in manual verification; no OS file association hijack.
5. External URL opening validates schemes and never launches Droid's own internal deep links (`docs/audit/memory_pages_voice_notifications.md:844`).
6. Native tool calls are visible to the permission layer in the shape the Phase 6 classifier expects; no native tool bypasses the host's tool entry (the webview gets no shell/fs plugin).
7. Tests and manual checks on Windows 11 x64 verify PowerShell/attachments/shown-file open; CI runs non-GUI tests on `windows-2025`.
8. CodeRabbit findings resolved; user approval; PR merged by/after user.

### CI/test gates

- `frontend`, `rust`, `security`, `dependency_review`, `build_windows_x64` mandatory; new Rust integration tests run on hosted `windows-2025` (non-GUI PowerShell/process/file tests are appropriate there).
- No secrets or real network in tests; use synthetic files/temp dirs; clean up processes in tests (fail on orphaned children).
- Manual: interactive drag-drop, default-browser open, Explorer "open with" experience, High-DPI, long paths.

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| PowerShell execution policy enforced by admin blocks Pi's PowerShell tool | Document limitation; Pi uses `-ExecutionPolicy Bypass` where permitted; surface command errors clearly; do not disable machine policy or require admin |
| Shell/command injection through quoting/args | Single Rust command launcher with explicit argv, never string concatenation for host-invoked binaries; path/argument escaping tests; PowerShell command text from agent is policy-gated, not trusted |
| Output encoding/CRLF issues | Explicit UTF-8 decoding (with fallback) and tests; LF-only writes for agent/memory files |
| No OS sandbox; policy layer only | State plainly in docs/UI that Ask/Full Access is a Droid policy layer, not an OS sandbox; standard-user token; UAC unaffected (`WINDOWS_ARCHITECTURE.md:540`) |
| Android shell scripts (`android`, `shot`, `tap`, `fill`) have no Windows equivalent | Do not port Android-specific wrappers; document replacements (PowerShell, Pi tools, CUA in Phase 6) and drop the rest explicitly (`WINDOWS_ARCHITECTURE.md:428-437`) |

### Exit / PR

Coherent PRs (e.g., `phase-5/powershell-tool`, `phase-5/files-attachments`) with green mandatory checks, CodeRabbit findings resolved, user approval.

---

## 12. Phase 6 — CUA Product Integration

**Entry condition:** Phase 1 PoC accepted (OD-01 resolved); Phases 2–5 merged; user approval.

**Goal:** Integrate the proven CUA path into the product with Droid's broker, Full Access/Ask permission model, mandatory foreground approval, emergency stop, Take Control, Live Workspace, agent cursor, edge activity indicator, and audit log (`docs/audit/cua_integration.md:306-459`; `WINDOWS_ARCHITECTURE.md:370-424`; `WINDOWS_FEATURE_PARITY.md:316-318,362-365,393-401`).

### Deliverables

- **Bundled `cua-driver` artifacts:** pinned release `cua-driver.exe` + `cua-driver-uia.exe` (+ `cua-cursor-theme.exe` only if custom cursor themes are offered) + `LICENSE` + `THIRD_PARTY_NOTICES.md` in Tauri resources; SHA-256 + Authenticode verification at build/release and recorded SHA-256/Authenticode re-verification before each daemon start (fail closed on mismatch because `%LOCALAPPDATA%` is user-writable); never run `install.ps1`, never register Scheduled Task, never add to user PATH, never expose `cua-driver-uia.exe` pipe, never launch the UIA sibling directly (`WINDOWS_ARCHITECTURE.md:374-380`, §9.1, §9.5; `docs/audit/cua_integration.md:131,233-235`).
- **Rust `desktop_controller` + `cua_broker`:** one authoritative global `Droid Desktop Controller` owns the exclusive desktop-control lease/queue, one active bounded runtime generation on a private named pipe with owner-user ACL, and a temporary single-use foreground generation for approved foreground calls; verifies extension/shim/manifest/policy/binary integrity before trust and fails closed; `revoke --all`, `end_session`, `stop`, process-tree termination; lease timeout/heartbeat/crash recovery/ownership release; session label `droid-<shortConvId>-<runShort>`; `CUA_TELEMETRY=0`, `DO_NOT_TRACK=1`; minimal env; driver off PATH/cwd; no `cua-perception`; Medium integrity, Session 1+; `cua-driver-uia.exe` UIAccess behavior/direct execution verified in Phase 1 (`docs/architecture/desktop_control_manager.md`; `WINDOWS_ARCHITECTURE.md` §9.1–§9.5).
- **`droid-broker` broker tool shim/extension (bundled, Droid-owned):** exposes only broker-owned CUA tools to Pi over stdio/private IPC; **Pi never registers `cua-driver mcp --socket` or receives the driver path/pipe**; every call goes Controller → permission broker → driver; returns `{block:true, reason}` on deny; enforces Pi file-tool confinement to the effective §8.3 roots and authorized workspace folders (canonical-first path guard for `read`/`write`/`edit`/`find`/`ls`/`grep`; current chat workspace/app folder/authorized folders read/write; canonical memory/instruction files and current attachments/`chats.md` read-only; memory updates only via broker memory interface; denies unrelated personal folders, other chats, Droid control/resource/secret paths); per-run shim copy SHA-256 verified before Pi starts; project trust off; not agent-installable (`docs/architecture/desktop_control_manager.md` §7; `docs/architecture/permission_model.md` §2, §5; `docs/architecture/memory_compatibility.md` §4; `WINDOWS_ARCHITECTURE.md` §8.3).
- **Permission model (new Windows layer; source of truth `docs/architecture/permission_model.md`):**
  - Both Full Access and Ask let the agent perform ordinary authorized tasks autonomously (workspace file edits, normal PowerShell/project commands, allowed-app background interaction, permitted-window observation/screenshot, memory use) without per-action prompts. Ask additionally requires approval before important/sensitive/destructive/externally consequential actions: deleting important files/folders, external sensitive sends/uploads, payments/purchases, important system-setting changes, administrative operations, credential/secret access, installs/system-wide changes, and other high-impact actions. Full Access retains explicit safety boundaries and never widens manifest/policy or resource scopes, bypasses UAC, or skips foreground approval.
  - Global default mode, **Add Workspace Folder** grants (canonical read/write or read-only), **Allowed Applications** (user-configurable, picker/running window, not a hardcoded tiny list), per-conversation override, and temporary per-task override with explicit expiry (expires at task end); effective mode/scope visible in UI; engine launch flags never widen permissions.
  - Sensitive-action classifier over tool/arguments/scope: ordinary authorized background/observation/workspace actions are not prompts; high-impact categories as above + out-of-scope workspace/app/driver paths + unknown/unclassified fail closed in Ask. Same policy path for PowerShell, file operations, process management/launch, and CUA; no reliance on agent self-reporting (`docs/audit/cua_integration.md:342`).
  - Foreground approval mandatory even in Full Access: stop before taking over foreground, play an audible notification, show a dedicated dialog identifying target application and requested action, reason, expected consequences/risks (focus/real cursor/keyboard may change briefly; restoration best effort); **Approve once** (single-use grant bound to request digest with short TTL), **Deny**, **Cancel**; timeout/close = deny; execute via the temporary foreground generation and restore background-only policy (`docs/architecture/desktop_control_manager.md` §5, §8; `docs/audit/cua_integration.md:361-372`).
  - Ask approval prompt identifies action, target app/file/destination, reason, consequences/risks, exact tool/args, delivery mode, expiry; allow-once/deny/cancel task; denial blocks before driver/tool call; no automatic retry. Ordinary authorized actions inside an already authorized task do not prompt.
  - Refusal handling: `background_unavailable`/`background_occluded` may offer a new explicit foreground approval, never auto-escalate; `background_uipi_blocked` terminal refusal (no elevation); stale token/screenshot context → re-snapshot; `suspected_noop`/`unverifiable` not success; WPF UIA Invoke/SetValue focus exception refused before dispatch unless foreground-approved (`docs/architecture/desktop_control_manager.md` §5; `docs/audit/cua_integration.md:355-359`).
  - Results: `effect` other than `confirmed` shown as unverified; no automatic escalation (`docs/audit/cua_integration.md:145,351`).
- **Emergency Stop (global + per-run, centralized in the Desktop Controller):** UI/tray plus optional user-enabled, non-elevated keyboard emergency shortcut (must not block normal input); ordered sequence — mark controller/lease `STOPPED`, reject new calls/approvals from all conversations, cancel queued desktop actions, clear approval prompts, stop scheduling, Pi RPC `clear_queue` then `abort`, attempt in-flight cancellation, `cua-driver revoke --all --socket`, `end_session`/`stop`/tree termination as needed, release control lease safely; preserve physical input; no silent resumption; truthful reporting that executed actions cannot necessarily be reversed (`docs/architecture/desktop_control_manager.md` §8; `docs/audit/cua_integration.md:374-386`).
- **Take Control:** global `USER_IN_CONTROL` state in the Desktop Controller; blocks new CUA calls for all conversations; cancels queued/in-flight work; releases lease; Droid injects no input and never hooks physical input; release requires explicit user action, fresh observation, new runtime generation if revoked, no replay; agent told state may have changed (Android `HANDS_ON`/`HANDS_OFF`/`TOOK_OVER` analogue); UI/tray Stop remains available so the user can always regain control (`docs/architecture/desktop_control_manager.md` §8; `docs/audit/cua_integration.md:388-404`).
- **Live Workspace:** read-only panel showing frames/status through the broker (throttled `get_window_state`/capture; no upload to models/telemetry); target identity, delivery mode, session label, run state, last action + `effect`, refusal reason; Take Control/Stop controls; pause polling when hidden/Take Control; Android Watch replaced (`docs/audit/cua_integration.md:406-420`; `WINDOWS_ARCHITECTURE.md:415`).
- **Agent cursor:** default `cua.default` theme kept; sanitized public session label; overlay is a visual aid, not an authorization/approval indicator; reduced-motion honored (`docs/audit/cua_integration.md:422-424`).
- **Edge activity indicator (Droid-owned):** layered click-through non-activating topmost overlay across virtual screen (`WS_EX_TRANSPARENT|LAYERED|NOACTIVATE|TOOLWINDOW`, `SW_SHOWNOACTIVATE`), excluded from captures via `WDA_EXCLUDEFROMCAPTURE` on Win10 2004+; states idle / working-in-background / awaiting-approval / foreground-active / Take Control / stopped-error; never mimics Windows UAC/security UI; no input leak/focus steal (`docs/audit/cua_integration.md:426-437`).
- **Audit log:** `%LOCALAPPDATA%\Droid\audit\cua-audit.jsonl`, content-free entries (tool, target identity, delivery mode, risk class, decision, effect/refusal); mode changes, approvals/denials, stop/Take Control, UAC-triggering attempts/outcomes recorded; no arguments/screenshots/typed text (`WINDOWS_ARCHITECTURE.md:409`; `docs/audit/permissions_settings.md:396`).
- **UI integration:** approval cards/foreground dialog, permission & approval settings screen live state (from Phase 3 shells), mode/workspace/app-scope indicator, per-run Stop, global Emergency Stop, Live Workspace panel with frames, edge indicator window, CUA steps in chat work-log from broker-owned CUA tool events, Take Control controls in main UI/tray.
- **Test harness:** extend the Phase 1 fixture GUI harness with Droid-owned Win32/WPF fixture; add oracles and broker/bridge tests.

### Acceptance criteria

1. All Phase 1 PoC acceptance criteria hold inside the product (handshake, bounded ceiling, no bypass, stop, Take Control, agent cursor, licensing hygiene, CI honesty).
2. **Permission modes:** both Full Access and Ask execute ordinary authorized actions (workspace edits, normal PowerShell/project commands, allowed-app background interaction, permitted-window observation/screenshots, memory use) without per-action prompts. Full Access retains explicit safety boundaries and never widens manifest/policy or resource scopes, never uses `unrestricted`, never bypasses UAC, and always requires explicit approval for foreground-class actions. Ask additionally requires approval before important/sensitive/destructive/externally consequential actions (deleting important data, external sends, payments, system-setting changes, admin operations, credential access, etc.); deny/timeout/close produces a blocked call and no side effect; allow-once executes exactly one action bound to the approved request (`docs/architecture/permission_model.md` §1–§4).
3. **Workspace and application scopes:** `Add Workspace Folder` grants access only to selected canonical roots (read/write or read-only), normal operations inside require no repeated confirmation, unrelated folders are denied, and removing a grant revokes access. `Allowed Applications` is user-configurable via picker/running window (not a fixed tiny allowlist), drives manifest `resources.apps`, and unauthorized apps are denied. Temporary per-task grants expire at task end; no agent action can create/extend a grant.
4. **Background-first:** background input calls (target-addressed click/type/scroll/drag/etc.) must name an exact window target and `delivery_mode:"background"`; observation/session/maintenance calls and `move_cursor` are excluded from that rule (`move_cursor` only `scope:"window"`, no real pointer); no focus/z-order/cursor change in oracles; refusals are structured and never auto-escalated; WPF UIA `Invoke`/`SetValue` is refused before dispatch unless foreground-approved; approved foreground calls use foreground delivery through the temporary foreground generation and a separate approval gate.
5. **Desktop Controller concurrency:** only one conversation holds the exclusive control lease at a time; other conversations queue CUA requests while ordinary non-CUA work continues; a crashed/stalled owner loses the lease within TTL and cannot block the desktop; app crash kills the driver via Job Object and leaves no stale lease; foreground rotation restores the background-only runtime (`docs/architecture/desktop_control_manager.md` §3–§5, §11).
6. Emergency Stop and per-chat Stop perform the full ordered sequence (controller/lease stopped, new calls blocked, queue cancelled, Pi queue cleared/aborted, in-flight attempt, driver revoked, lease released), require no elevation, and leave the run suspended with no silent resumption; UI reports what executed and never claims undo. Optional keyboard shortcut (if enabled) triggers the same action without blocking normal input.
7. Take Control is global through the controller: blocks agent CUA calls, cancels queue/in-flight, releases lease, injects no input, and requires explicit release with fresh observation and no replay; UI/tray Stop remains available so the user can always regain control.
8. Live Workspace shows state/frames without uploading/telemetry; the edge indicator reflects all states accurately and is click-through, non-activating, capture-excluded; the `cua-driver` agent cursor is never presented as approval/security evidence.
9. No perception extension is present, downloaded, or offered; no `install.ps1`; no Scheduled Task; no PATH modification; no `cua-driver` env/paths exposed to the agent; `CUA_TELEMETRY=0`/`DO_NOT_TRACK=1` verified in the daemon environment.
10. Audit log exists, is content-free, and records approvals/denials/stop/Take Control/mode/scope/lease changes; logs redact secrets.
11. Real GUI background/foreground tests pass with strict preflight on an interactive session (hosted only when preflight passes; otherwise cloud VM/manual evidence recorded); UAC/standard-user/human checks documented as manual and never reported CI-passed.
12. `cua-driver-uia.exe` is never launched directly by Droid/broker/agent; per-start SHA-256/Authenticode re-verification fails closed on tampering; Pi file-tool path guard allows only the effective §8.3 roots (including authorized workspace folders) and read-only exceptions and blocks unrelated personal folders, other chats, or Droid control/resource/secret paths, with extension/manifest/policy/resource integrity mismatch failing closed; all covered by tests/evidence (`WINDOWS_ARCHITECTURE.md` §8.3, §9.5; `docs/architecture/permission_model.md` §2).
13. CodeRabbit findings resolved; user approval; PR merged by/after user.

### CI/test gates

- **Category A (compile/unit) mandatory:** Rust/TS unit tests for broker state machine, classifier, manifest/policy generator, approval digest/TTL, UI components.
- **Category B (CUA protocol/integration) mandatory:** MCP schema/initialize/tools/list tests; mock/driver socket handling; extension `tool_call` deny/allow tests; stop/Take Control sequence tests; refusal-code handling; audit-log tests; shell-bypass tests; daemon env/flag tests.
- **Category C (real Windows GUI background/foreground) dedicated job:** fixture harness + oracles; strict preflight that **fails, not skips**, on Session 0; evidence logs/JSON (video optional); hosted `windows-2025` only if preflight proves interactive, otherwise run on disposable cloud Windows VM (active RDP) or local Windows 11 x64 with recorded results; never install a self-hosted runner on the user's PC.
- **Manual-only:** real UAC/secure desktop, standard-user vs High-IL `background_uipi_blocked`, human Take Control physical input, lock/unlock/RDP reconnect/reboot-logon, multi-monitor/DPI, 150% scaling, audio/display hardware, Windows 11 desktop-shell fidelity; record results in PR/acceptance docs.
- No secrets/screenshots in CI artifacts; test fixtures synthetic only.

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| Hosted runner not interactive/Session 0 (observed in some contexts) | Strict preflight fails job; cloud VM/manual fallback; never claim GUI tests passed from a skipped Session-0 run (`docs/audit/cua_integration.md:270,469`) |
| Agent bypasses broker via PowerShell or project config | Isolated agent dir; project trust off; driver off PATH; deny shell commands referencing driver/pipe; bounded manifest + static policy as defense in depth; explicit bypass tests (`docs/audit/cua_integration.md:330,452`) |
| Prompt injection drives desktop actions | Background-first, Ask/foreground approvals, fail-closed classifier, no silent resumption, Stop/Take Control (`docs/audit/cua_integration.md:342,361-386`) |
| Elevated target refusal mistaken for bug; user expects UAC bypass | UI explains `background_uipi_blocked`; never elevate driver or click UAC; instruct user to run target non-elevated or approve via normal UAC outside Droid (`docs/audit/cua_integration.md:357,372`) |
| Overlay/indicator steals focus, leaks input, appears in captures, or looks like UAC | Window styles + `WDA_EXCLUDEFROMCAPTURE`; sentinel tests mirroring `agent_cursor_windows_test.rs:287-347`; design review against `DROID_DESIGN_SYSTEM.md` |
| Performance/CPU from capture polling | Coalesce/throttle frames; pause when panel hidden/Take Control; use `zoom` for detail; measure (`docs/audit/cua_integration.md:419-420`) |
| `cua-driver` update/version drift | Pin exact release version; verify SHA-256/Authenticode at build and re-verify before each start, fail closed; re-run PoC tests on upgrade (`WINDOWS_ARCHITECTURE.md:377`) |
| `cua-driver-uia.exe` UIAccess sibling behavior from per-user `%LOCALAPPDATA%` install or direct agent execution | Never launch it directly (only `cua-driver.exe`); deny shell/extension references; verify UIAccess manifest/pipe/direct-execution behavior in Phase 1; never expose its pipe; hash/signature re-verification fails closed (`WINDOWS_ARCHITECTURE.md` §9.5) |
| Pi file tools escape the allowed roots or tamper with extension/manifest/policy/resources | Droid path guard confined to the §8.3 allowed roots and read-only exceptions (default-deny, canonical paths, escape tests); broker-owned manifest/policy; per-run extension SHA-256 verification; fail closed on mismatch; note `%LOCALAPPDATA%` is user-writable so tamper detection is not an OS boundary (`WINDOWS_ARCHITECTURE.md` §8.3, §9.5) |

### Exit / PR

Coherent PRs (e.g., `phase-6/cua-broker`, `phase-6/approvals-stop-take-control`, `phase-6/live-workspace-indicator`) each with green mandatory tiers, GUI evidence or documented manual/cloud-VM runs, CodeRabbit findings resolved, user approval.

---

## 13. Phase 7 — Remaining Features

**Entry condition:** Phase 6 merged; user approval.

**Goal:** Complete the remaining Droid feature surface — memory page, interactive HTML pages, voice, notifications, scheduling, and remaining settings/behaviors — preserving the single memory system and page/voice/notification contracts (`WINDOWS_FEATURE_PARITY.md:250-255,263-273,281-288,296-302,314,326-332`; `docs/audit/memory_pages_voice_notifications.md:33-101`).

### Deliverables

#### 7.1 Memory page ("What I know about you") — `MEM-01…MEM-06`

- Viewer/editor over the single canonical memory file set under `%LOCALAPPDATA%\Droid\agent\home`: `.claude\CLAUDE.md` instructions and `.claude\projects\-root\memory\` with `MEMORY.md` index and `.md` notes (`docs/architecture/memory_compatibility.md`). **No second memory store, database, index, cache, sync, or vector store** (`WINDOWS_FEATURE_PARITY.md:40-51`; `docs/audit/memory_pages_voice_notifications.md:375-403`).
- Preserve semantics: strip frontmatter for display/edit and reattach on save; list index entries in index order then unlisted top-level `.md` files sorted, ignoring `MEMORY.md`; delete note + remove line containing `(<filename>)` from `MEMORY.md` with confirmation; empty directory → empty list with no error; LF-only frontmatter parsing (write LF, do not corrupt on CRLF); atomic temp-file write; reload on open/save/delete/close; loading/empty/error states (`docs/audit/memory_pages_voice_notifications.md:200-291,375-403`; `WINDOWS_FEATURE_PARITY.md` MEM rows).
- Know/Instructions/Doc screens wired to real host reads/writes; edits reach Pi on the next run through per-run `AGENTS.md` (system brief + owner instructions + generated memory-index view). Pi reads/updates learned notes through the broker-owned memory tool on the same canonical store (frontmatter, LF-only, atomic write, `MEMORY.md` index update). If the canonical store is empty, show the exact Android empty-state copy honestly; the learned section must not appear empty merely because Pi is the default engine. Migration from Android-format files preserves layout/contents, normalizes LF, reports conflicts, backs up originals (`docs/architecture/memory_compatibility.md` §3–§7).
- Memory parity is **not claimed** until the Phase 4/7 tests prove Pi reads the generated instructions/memory and page edits/writes/deletes round-trip with Pi and survive restart (`docs/architecture/memory_compatibility.md` §7; OD-05 `PORTING_DECISIONS.md:507`).

#### 7.2 Interactive HTML/CSS/JS pages — `PAGE-01…PAGE-11`

- **WebView2 page host** with a separate User Data Folder/environment from the app UI; per-page synthetic origin `https://<hash>.droid.page` served through request interception (`CoreWebView2.WebResourceRequested`/filter) with headers incl. CSP `script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; object-src 'none'`; main-frame exact-origin `WebMessageReceived`; `window.DroidNative` shim over `chrome.webview`; `ExecuteScriptAsync`; `PermissionRequested` bound to origin + liveness + user gesture (or deny); `ProcessFailed` recreation; renderer crash recovery (`docs/audit/memory_pages_voice_notifications.md:830-850`; `WINDOWS_ARCHITECTURE.md:436,538`; `docs/audit/permissions_settings.md:113,286-292`).
- Serve reused page assets (`droid.css`, `droid.js`, `marked.min.js`, `icons.woff2` + license, licensed font mapping per OD-09) and allowed files (shown copies ≤25 MB, explicitly named workspace paths, relative files inside the page's app folder with no dotfiles/traversal) (`docs/audit/permissions_settings.md:113`; `WINDOWS_ARCHITECTURE.md:436`).
- JS bridge API `droid.send/run/dash/screen/open/close` gated to owner input within 15 s and page liveness; `droid.open` link sanitization using Windows URL handlers, block self-launch of Droid internal deep links; in-place reload preserving scroll/form state (`_keep`/`_restore`); `_state()` attached to composer when the chat's app is on screen; `_lint` layout checks preserved where applicable (`docs/audit/ui_navigation_chat.md:1003-1225,1234`; `docs/audit/memory_pages_voice_notifications.md:526-829`).
- Host surfaces: chat now inline page (`FillPage`), history still image, full-screen page window (`PageActivity` analogue with page title, back, fill, `droid` composer), floating page window (frameless always-on-top auxiliary window; no Android overlay permission), assistant panel page, notification-button pages; `droid look` redefined as offscreen render + lint or dropped per OD-10 (`docs/audit/ui_navigation_chat.md:1235`; `PORTING_DECISIONS.md:512`).
- Page-update mechanics: re-show under same id, executable `refresh` file in chat app folder, answer to `droid.send`; `droid show --full/--float/--wait/--id` ops; stills naming per `ScreenWindow.kt:79-97` under `%LOCALAPPDATA%\Droid\data\stills\<conv>\` (`docs/audit/memory_pages_voice_notifications.md:695-829`; `WINDOWS_ARCHITECTURE.md:270-271`).
- Tests ported from `PagesTest.kt` semantics (home/chat app selection, page IDs, `Notify.nid`, note waits, page actions) and new WebView2 protocol/security tests (`docs/audit/memory_pages_voice_notifications.md:852-866`; `docs/audit/ui_navigation_chat.md:50-56`).

#### 7.3 Voice — `VOICE-01…VOICE-08`

- Decide and document Windows voice scope (OD-08, `PORTING_DECISIONS.md:510`): Android uses sherpa-onnx on-device STT (Silero VAD v6.2, one language-selected ASR model, Pipecat Smart Turn v3.2 via native `libturn.so`) and Pocket TTS/Android TTS (`docs/audit/memory_pages_voice_notifications.md:68-81,868-1090`). Windows candidates: WinRT/OS speech APIs (STT/TTS) or Windows builds of sherpa-onnx/ONNX Runtime **only after** license/binary availability is verified. The Android AAR is Android-only; Windows native binaries are not verified (`docs/audit/memory_pages_voice_notifications.md:1185-1189`; `WINDOWS_ARCHITECTURE.md:609`).
- **Pocket TTS is unconditionally excluded** (non-commercial/likeness policy; never bundle, install, offer, or download; legal review cannot authorize it under project policy). Default TTS uses Windows SAPI `System.Speech.Synthesis.SpeechSynthesizer` or WinRT `Windows.Media.SpeechSynthesis` for `speak`/`droid say`; sentence-by-sentence playback semantics preserved (`docs/audit/memory_pages_voice_notifications.md:1184`; `docs/audit/licensing.md:206,251`).
- Voice input: mic capture (WASAPI or OS API), live partials if available, composer TalkBar/ListenBar state machine, "read answer aloud" preference, privacy prompt/failure path for microphone (`docs/audit/memory_pages_voice_notifications.md:1176-1192`; `docs/audit/ui_navigation_chat.md:1240`).
- Voice match lock-screen gate is deferred/dropped (no Windows lock-screen equivalent; never present voice as identity or UAC; `WINDOWS_FEATURE_PARITY.md:287`; `docs/audit/permissions_settings.md:419`). Enrollment UI may ship only as a settings-only utility if the product wants it.
- Assistant panel desktop analogue: global hotkey/floating assistant window or tray quick-ask; drop lock-screen/voice-match gating and app screenshot unless emulated (`docs/audit/ui_navigation_chat.md:1239`).
- If OS speech APIs do not meet the bar: deliver voice off by default (feature-flagged) with a truthful "not available" state rather than shipping unverified or non-commercial models.

#### 7.4 Notifications — `NOTIF-01…NOTIF-07`

- Windows toast/AppNotification (or in-app/tray fallback if toasts need packaging/registration that is unavailable unpackaged — **verify in this phase**, assumptions checked) for app run notifications (running/done, Stop/Close actions) and agent `droid notify` fields: title/text, up to 3 buttons (reply counts as one), `run:COMMAND`, `open:URL`, `page:FILE`, `chat:`, `screen:`, `dismiss:`, reply (quick-reply window because Windows toasts lack inline RemoteInput, `docs/audit/memory_pages_voice_notifications.md:1516`), image, progress, ongoing, quiet/urgent approximation, `--at` scheduling, `--wait` replies written to `replies/n-<id>.json`, act-once semantics for non-ongoing, `--id chat` replace/silence (`docs/audit/memory_pages_voice_notifications.md:1206-1526`; `WINDOWS_ARCHITECTURE.md:202`).
- Action execution on user tap: route to same validated handlers as Android (`Notify.act`/Stop); `run:` executes through host `run` with audit; page/chat open routes; never auto-run from a toast activation that was not a user action; no alignment with Android lock-screen auth (not applicable; desktop session).
- Notification setting check: if Windows notifications are disabled, tell the agent on the next message (parity with `Notify.kt:138-140`; `docs/audit/memory_pages_voice_notifications.md:1517`).
- Tray/background: keep app process/tray alive while runs are active; per-run tray/notification state with Stop/Close; no foreground-service equivalent (`docs/audit/windows_platform_ci.md` not applicable; `docs/audit/memory_pages_voice_notifications.md:1520`; `docs/audit/ui_navigation_chat.md:1238`).

#### 7.5 Scheduling / wake-ups (`droid later`, `droid notify --at`)

- Persist `later.json` atomically at `%LOCALAPPDATA%\Droid\data\later.json`; restore at app start (`WINDOWS_ARCHITECTURE.md:269`).
- Default (OD-06): in-process timer while the app/tray runs; optional per-user, non-elevated Task Scheduler task for wake-ups while the app is closed (Task Scheduler behavior/permission is **unverified**; if adopted, use a per-user task in the user's context, never an elevated service, and report failure to the agent like Android's refused alarm; `docs/audit/memory_pages_voice_notifications.md:1521-1522`; `PORTING_DECISIONS.md:508`).
- ComingUp list with cancel; agent event ops `later`/`later_cancel`; no `SCHEDULE_EXACT_ALARM` self-grant; document that scheduling is lost if app fully exits and no task was created (`docs/audit/ui_navigation_chat.md:1249`).

#### 7.6 Remaining settings and behaviors — `SET-*`, `WIN-*`, `ASSET-*`, `ACC-*`

- Setup/readiness state for Windows: runtime present, Pi provider configured, engine usable, Windows permission/notification state; removal of Android root/ADB/`/dev`/DevOptions concepts; provider model fetching/validation (manual redirect allowlist, caps, redaction) (`docs/audit/agent_sessions_providers.md:464-476,717-723`; `docs/audit/permissions_settings.md:69-82`; `WINDOWS_FEATURE_PARITY.md:111,314-315,330`).
- Settings parity: theme, language (decide/ship 15-locale subset or all from Android string resources), speak, home page ("Your day from me"), know/instructions, voice match (if kept), share, setup, about/licenses, delete-all chats, update check/banner (OD-02), permission & approval live screen; home daily chat (`home_chat`, `home_asked`), "Not now" (`not_now` capped 200), compact conversation, chat share/export, search, coming up (`docs/audit/permissions_settings.md:168-215`; `WINDOWS_FEATURE_PARITY.md:287,326-332,393`).
- Windows-native replacements: single-instance/Open-with/drag-drop/second-instance activation; OS date/time formats and 12/24 h; OS clipboard; focus/keyboard behavior; window title/size persistence; app icons in chat rows (record Windows app/process identity or letter tile; `docs/audit/ui_navigation_chat.md:1226-1256`).
- Accessibility completion: keyboard shortcuts, focus, screen-reader labels, high-contrast, reduced-motion, zoom/DPI; `ACC-01…ACC-06` (`WINDOWS_FEATURE_PARITY.md:378-383`).
- Explicitly out of current Windows product scope: Android-exported `conversations.json` import is not implemented or supported, is not scheduled for Phase 4 or any future phase, and has no committed delivery date. It may be reconsidered after a month or more at the product owner's discretion, or permanently omitted (OD-13; `PORTING_DECISIONS.md`).
- Update check: user-initiated/open-link behavior until signing/updater decision (OD-02); do not implement auto-update keys/paths before decision.

### Acceptance criteria

1. Memory page reads/edits/deletes exactly the canonical files (no duplicate store); index order/removal, LF frontmatter, atomic writes, empty/loading/error states tested. Pi's per-run `AGENTS.md` carries current owner instructions + generated memory-index view; the broker-owned memory tool lets Pi read/create/update notes in the same store; a Pi-created note appears in the Memory page and a page edit/delete round-trips to Pi's next run; no silent empty learned section due to engine mismatch; migration fixtures preserve data (`docs/architecture/memory_compatibility.md` §7; `WINDOWS_FEATURE_PARITY.md:40-51`).
2. Interactive pages run in a separate WebView2 environment at synthetic `https://<hash>.droid.page` origins with CSP, main-frame/origin bridge checks, 15 s input grace + liveness, file-serving restrictions, link sanitization, and renderer-crash recovery; `droid.show` and page actions work in chat, full-page, floating page, and notification surfaces; tests cover the security gates (`docs/audit/permissions_settings.md:113,286-292`; `WINDOWS_ARCHITECTURE.md:538`).
3. Voice scope is decided and documented (OD-08); if enabled, STT/TTS work on Windows 11 x64 with explicit OS microphone permission and no non-commercial model bundled; if unavailable/deferred, the UI truthfully states it and does not pretend parity. No lock-screen voice gate (`docs/audit/licensing.md:206,251`; `docs/audit/permissions_settings.md:419`).
4. Notifications cover all `droid notify` fields/actions with validation, reply window, scheduling, wait-reply files, act-once, and disabled-notification feedback; tray/background run state works; manual test on Windows 11 x64 verifies toast activation/actions (or documents the fallback if toasts require packaging registration).
5. Scheduling persists/restores `later.json`, shows ComingUp + Cancel, works while tray runs; if Task Scheduler wake-while-closed is implemented, it is per-user/non-elevated and verified manually; limitations are documented (`docs/audit/ui_navigation_chat.md:1249`).
6. Remaining settings/setup/about/licenses/language/theme/shortcuts pass manual and automated checks; accessibility audit passes; no Android-only setting leaks as active.
7. Tests and captures use synthetic data only; no private screenshots/conversation data committed.
8. CodeRabbit findings resolved; user approval; PR merged by/after user.

### CI/test gates

- Mandatory: `frontend`, `rust`, `security`, `dependency_review`, `build_windows_x64`.
- New automated tests: memory parser/index/delete with synthetic files; page origin/CSP/bridge/security tests (unit + WebView2 WebDriver smoke on hosted `windows-2025` where feasible, using Tauri's official WebDriver recipe); notification action validation/state tests; scheduler fake-clock tests; speech language/model mapping or OS API wrapper tests (mocked); settings defaults/migration tests; accessibility checks (automated linters + manual).
- Manual/interactive (recorded, not CI-passed): toast notifications and quick reply on Windows 11 x64, microphone capture/privacy prompt, TTS playback, floating/full page windows and multi-window focus behavior, tray/background, Task Scheduler while closed (if implemented), localization layout, screen reader/keyboard navigation.

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| Voice licensing/availability (Pocket TTS non-commercial; missing model license texts; Windows sherpa-onnx/ONNX Runtime binaries unverified) | Default to OS speech APIs or defer; **never bundle/install/offer/download Pocket TTS (unconditional exclusion)**; include full license texts/attribution and SHA-256 pins for any model used (`docs/audit/licensing.md:206,210-212,251-254`) |
| Windows toast notifications/quick reply require packaging or registration not available to unpackaged apps (assumption to verify) | Spike early in the phase; if unpackaged toasts cannot do actions/replies, implement in-app/tray notification surface preserving all semantics; document honestly (`docs/audit/memory_pages_voice_notifications.md:1513-1520`) |
| Synthetic `https://*.droid.page` request interception/bridge behavior in WebView2 unverified | Prototype early; tests with `AddWebResourceRequestedFilter`/`WebResourceRequested`; fall back only with documented security-equivalent design (no loss of origin/CSP checks) (`docs/audit/memory_pages_voice_notifications.md:834-841`) |
| CRLF rewrite breaks frontmatter parsing | Write LF-only; parser accepts `---\n` only; tests with Windows paths; never use text-mode rewriting that converts newlines (`WINDOWS_FEATURE_PARITY.md:49`; `docs/audit/memory_pages_voice_notifications.md:401-403`) |
| Memory compatibility with Pi (Claude-specific writer; path resolution; possible empty section) | Use canonical store under `%LOCALAPPDATA%\Droid\agent\home`, generated `AGENTS.md` memory-index view, broker-owned memory tool on the same store, and Phase 4/7 round-trip tests; no parity claim before tests; when other engines are added later, verify each engine's config/home resolution (`docs/architecture/memory_compatibility.md` §7) |
| Task Scheduler while app closed unverified / lost schedules | Default in-process timer; opt-in per-user task with manual verification; show schedule state and failure to user/agent; no elevation (`docs/audit/memory_pages_voice_notifications.md:1521-1522`) |
| Page camera/mic or clipboard abuse | WebView2 `PermissionRequested` denied by default or gated to origin + live + recent user gesture; CSP; shown-file limits; link sanitization (`docs/audit/permissions_settings.md:113`) |
| Feature breadth in one phase | Split into coherent PRs (memory, pages security/host, voice, notifications/scheduling, settings/a11y) each independently gated |

### Exit / PR

Multiple coherent PRs (e.g., `phase-7/memory`, `phase-7/pages`, `phase-7/notifications-scheduling`, `phase-7/voice`, `phase-7/settings-a11y`), each with green mandatory checks, CodeRabbit findings resolved, user approval before merge.

---

## 14. Phase 8 — Quality and Release

**Entry condition:** Phases 0–7 merged; user approval.

**Goal:** Harden the app, complete legal/licensing review and notices, decide and implement packaging/signing/updater, verify on real Windows 11 x64, and publish a release candidate only after user approval (`WINDOWS_ARCHITECTURE.md:499-556`; `docs/audit/windows_platform_ci.md:409-431`; `PORTING_DECISIONS.md:513-516`).

### Deliverables

- **Quality hardening:** fix outstanding defects; full regression pass of categories A, B, C; WebView2 crash recovery (`ProcessFailed`) verification; long-running stability (warm process hold/lease/cleanup, stalled-run kill, orphan process cleanup, log rotation); performance and resource audit (installer/installed size, startup time, idle memory, CUA frame-poll CPU; audit each resource against its own idle-release timer: keep the warm Node adapter's ten-minute hold from `WINDOWS_ARCHITECTURE.md`, and audit idle voice-model release at about three minutes separately without implying they share a timer); path/file edge cases (spaces, Unicode, long paths, permissions); DPI/high-contrast/reduced-motion/multi-monitor; security review (threat model verification, broker bypass tests, local IPC ACLs, secret redaction, dependency audit, secret scanning).
- **Accessibility audit and fixes:** keyboard-only operation, screen-reader labels/roles, focus order, contrast ratios computed for token pairs, reduced-motion, high-contrast theme behavior; record results.
- **Documentation:** README with install/run/build/test instructions and screenshots (synthetic/sanitized), user guide, `how-it-works`, `SECURITY.md` (reporting, threat boundaries, no elevation, CUA foreground approval), `CONTRIBUTING.md` containing the mandatory PR workflow (§3), maintain the Phase 0 GPL-3.0 `LICENSE` (project copyright and §5(a)/(b) modification/date notice at `LICENSE:1-19`; GPL text at `LICENSE:21`) and README notice plus source link, `THIRD_PARTY_NOTICES`/in-app Licenses covering GPL-3.0, Node MIT, Pi MIT + transitive inventory, cua-driver LICENSE + THIRD_PARTY_NOTICES (incl. Inter OFL), Marked MIT, Material Symbols Apache-2.0 attribution, Node/Python? (no Python), and any added assets; preserve independent-project/engine trademark disclaimer (`docs/audit/licensing.md:100-104,255-267,270`).
- **Legal/licensing sign-off (OD-14):** record counsel/product review of GPL modification notices, Apache NOTICE coverage, Pi transitive licenses, and any future model/voice licenses; do not add flagged components (`docs/audit/licensing.md:249-279`; `PORTING_DECISIONS.md:516`).
- **Release decision and engineering (OD-02, OD-11):**
  - Decide code signing (Authenticode certificate), SmartScreen handling, Tauri updater mechanism/keys/release channel; if signing is adopted, create a separate protected release workflow: tests/lint unsigned without secrets; signing secrets decoded only in the protected release job for protected refs/tags; signing files deleted afterward; `persist-credentials: false`; never expose signing/updater secrets to PR jobs (`.github/workflows/build.yml:13-28,158-246`; `docs/audit/windows_platform_ci.md:229`).
  - Confirm primary installer NSIS per-user x64 (`bundle.targets: ["nsis"]`, `installMode: currentUser`, WebView2 `downloadBootstrapper`); MSI optional only if OD-11 requires and VBSCRIPT is verified on the runner; define upgrade/uninstall data-retention policy for `%LOCALAPPDATA%\Droid` and `%APPDATA%\Droid\settings.json` (`docs/audit/windows_platform_ci.md:169,176-179,427`).
  - Release artifacts: NSIS `-setup.exe`, `SHA256SUMS.txt`, license/notices files, and (if required) Corresponding Source offer/source link; verify installer layout/hash; installer versioning strategy.
- **Acceptance matrix execution:** run the final manual Windows 11 x64 test matrix (real desktop) including: fresh per-user install without admin, upgrade/uninstall, first-run setup with Pi default, chat/streaming/steps/attachments, provider setup with a synthetic/local endpoint, PowerShell tool, memory page, interactive pages, notifications/actions/reply, scheduling/ComingUp, voice (if enabled), CUA background action, Ask/Full Access approval, foreground approval, Emergency Stop, Take Control, Live Workspace, edge indicator, agent cursor, audit log, diagnostics export; plus disposable cloud Windows VM (active RDP) if the user's local machine lacks a clean standard-user environment or for UAC/standard-user checks; never install a self-hosted runner on the user's PC.
- **Final CI/security pass:** weekly scheduled dependency/security checks, `npm audit`, `cargo audit`, `cargo deny`, dependency review, CodeQL/Dependabot if adopted; SBOM/license inventory generated and reviewed; secret scanning clean; version pins recorded; release checklist signed off by the user.
- **Release PR:** documentation/notice/release-workflow updates merged via §3; release publication only after explicit user approval; never auto-merge or auto-publish.

### Acceptance criteria

1. All prior phase acceptance criteria remain satisfied; no open blocker from §15 that gates release (signing/updater decision recorded; legal review recorded; voice licensing resolved or feature excluded).
2. Final manual acceptance matrix executed and recorded with machine/VM identity, date, and results; any item not run is explicitly listed as not verified with reason.
3. Installer verified: per-user install without administrator rights, launch, upgrade/uninstall data-retention behavior, SHA-256 verified; SmartScreen behavior for the chosen signing state documented.
4. Accessibility, performance, and security audit results recorded; no secrets/screenshots/personal data in repo, logs, installer, or CI artifacts.
5. License/notice files complete and shown in-app; GPL-3.0 Corresponding Source available via the public repository/license notice; modification notice present.
6. CI mandatory checks green on the release commit; release workflow uses protected secrets only in a protected job/ref; release PR approved by the user before merge and release.
7. README/CONTRIBUTING/SECURITY/user documentation accurate and non-stale; all "not verified" claims explicitly labeled.

### CI/test gates

- Mandatory: all existing app jobs (`frontend`, `rust`, `security`, `dependency_review`, `build_windows_x64`), plus phase-added tests (Pi adapter, CUA protocol, pages/notifications/memory as applicable), plus dedicated GUI job with preflight or documented cloud-VM/manual evidence, plus release-workflow dry run (unsigned).
- Security/licensing: `cargo deny check`, `npm audit --audit-level=high` (frontend + `pi-runtime`), `cargo audit`, dependency review, CodeQL (if OD-12 adopted), secret scanning; SBOM/license inventory checked against `LICENSING_REPORT.md`.
- Manual-only (recorded, never CI-passed): standard-user no-admin install, UAC/standard-user-vs-elevated boundary, human Take Control/physical input, lock/RDP/reboot-logon, Windows 11 shell fidelity, multi-monitor/DPI/audio/hardware, SmartScreen signed-installer UX, real provider API calls.

### Risks and mitigations

| Risk | Mitigation |
|---|---|
| Signing certificate/updater procurement delays (OD-02) | Decide early in Phase 8; default to unsigned internal/RC builds only with clear SmartScreen warning; public release waits for user decision |
| MSI/VBSCRIPT requirement (OD-11) | Ship NSIS only unless enterprise requirement verified; test MSI separately before enabling |
| Late discovery of Windows 11-specific UI/GUI defects | Manual acceptance matrix earlier (Phases 6–7), not only at the end; fix in feature PRs |
| GPL/Apache/license obligations incomplete | Dedicated notice/SBOM PR; legal review OD-14; in-app Licenses screen content checked; no excluded components |
| Cloud VM/hardware test availability and cost | User-approved cost cap before spending; local Windows 11 manual tests where possible; never self-host runner on user PC |
| Overstating "done" due to untested manual paths | Acceptance matrix lists executed vs not run; PR evidence rules (§4.6) |

### Exit / PR

Release-readiness PR(s) (`phase-8/quality-docs-release` etc.) with green checks and user approval; release/tag publication only after explicit user sign-off.

---

## 15. Blocker and Risk Register

### 15.1 Hard merge/release blockers

1. Any mandatory check in §4.5 red on the PR head SHA, or a check not run/skipped without explicit, user-acknowledged justification (e.g., a gated app job before Phase 2).
2. Any unresolved valid CodeRabbit finding (or a review that was never run but was claimed as passed).
3. Missing explicit user approval before merge; any direct push to `main`; any auto-merge; any push to a repository other than `deutche042-ctrl/droid-windows`.
4. Any secret, credential, personal data, conversation data, private screenshot, or local config detected in the diff or artifact; secret scanning alert unresolved.
5. Any change that adds an unconditionally excluded component (`cua-perception`/AGPL, Pocket TTS, Claude Code binaries, `proot`/`talloc`, Google Sans Flex, or other uncleared runtime agents) or runs upstream installers/`npm`/`pip`/`irm` at app runtime. Codex/OpenCode are deferred and not in the first release; adding either requires a separate explicit product/licensing decision.
6. Any elevation bypass: admin manifest, elevated service/task, stored admin token, UAC automation, silent self-grants, `unrestricted` CUA mode, `install.ps1` execution, or a broker that can widen permissions from an agent request.
7. Any claim of CUA GUI acceptance passed without an interactive-session preflight pass (or recorded manual/cloud-VM run).
8. Phase-gate blockers: OD-01 unresolved before Phase 6; Phase 4/7 memory compatibility tests not passed before memory parity/UI completion; legal review not recorded before public release.
9. Any per-conversation independent CUA controller/daemon without the single global `Droid Desktop Controller` exclusive lease/queue/crash recovery, or any exposure of the driver path/pipe to Pi/agent.
10. Any regression to the permission model: requiring approval for every ordinary authorized action in Full Access/Ask, omitting mandatory foreground approval even in Full Access, allowing unrestricted silent Full Access beyond safety boundaries, or missing `Add Workspace Folder`/`Allowed Applications` scope enforcement (`docs/architecture/permission_model.md`).

### 15.2 Risk register

| ID | Risk / open blocker | Phase | Impact | Status / evidence | Mitigation | Trigger to act |
|---|---|---|---|---|---|---|
| R-01 | Pi 1.10.0 ↔ broker-owned CUA tool interface handshake and driver `--socket` surface unverified (OD-01) | 1, 6 | Blocks ADR-005 CUA product path | Open; not executed in audit (`docs/audit/cua_integration.md:202,464-466`; `docs/architecture/desktop_control_manager.md` §7) | Timeboxed Phase 1 PoC; documented fallback (official CLI/skill route or TS SDK sidecar, still behind broker interface) only on concrete failure | PoC item 2 fails |
| R-02 | Hosted runner interactive desktop not guaranteed; Session 0 observed in some contexts | 1, 6, 8 | Real GUI CI unreliable; false "passed" risk | Open; GitHub docs give no GUI/session guarantee; trycua preflight (`docs/audit/cua_integration.md:36,270,469`) | Per-run preflight that fails not skips; cloud VM/manual fallback; report category C separately | Preflight fails on PR job |
| R-03 | Audit disagreement on whether hosted runners can run CUA GUI control | 1, 6 | Conflicting expectations | Noted: `docs/audit/windows_platform_ci.md:23,241,251` vs `docs/audit/cua_integration.md:36,260-270` | Conservative resolution in §4.2; never claim unverified pass | Any report claims hosted CUA GUI pass without preflight evidence |
| R-04 | Upstream `cua-driver` Pi preset claims Pi lacks MCP | 1 | Misleading docs; wrong fallback decision | Open (`docs/audit/cua_integration.md:33,202,465`) | Verify against exact pinned Pi binary; record result for upstream | PoC runs |
| R-05 | Agent bypasses broker via shell/project config/extensions | 1, 6 | Permission/approval bypass, prompt injection to desktop | Open design risk (`docs/audit/cua_integration.md:40,330,452`) | Driver off PATH/cwd, isolated agent dir, project trust off, shell gating/disable, bounded manifest + policy; Pi file-tool path guard to §8.3 allowed roots and read-only exceptions; extension/manifest/policy/resource integrity verification; explicit bypass tests | Any CUA tool call not passing the Pi gate |
| R-06 | Prompt injection via screen content/web pages drives actions | 1, 6, 7 | Unintended clicks/typing/sends | Assumed possible (`docs/audit/cua_integration.md:160`) | Background-first, Ask/foreground approvals, classifier fail-closed, Stop/Take Control, content treated as untrusted | Design/review of approval flows |
| R-07 | Full Access mistaken for elevation / UAC bypass | 2, 6, 8 | Security and compliance violation | Design rule (`docs/audit/permissions_settings.md:383-397`) | UI mode indicator, tests, review rules, no admin manifests/tasks | Any elevated process/helper proposal |
| R-08 | Elevated target UIPI refusals (`background_uipi_blocked`) after tool runs | 6 | User-visible failures; expectation mismatch | Accepted OS boundary (`docs/audit/cua_integration.md:126,357,372`) | Terminal refusal + clear UI explanation; user must run target non-elevated or use normal UAC outside Droid | Repeated user confusion |
| R-09 | `cua-driver` telemetry/auto-update/`cua-driver-uia.exe` behavior unverified | 1, 6 | Unexpected network/update/process behavior; UIAccess sibling misuse | Open (`docs/audit/cua_integration.md:131,235,467`) | Env off; inspect code paths in PoC; pin version; verify signature/hash (re-verify before each start, fail closed); never launch UIA sibling directly; never expose UIA pipe; verify its UIAccess behavior from per-user `%LOCALAPPDATA%` install and direct agent execution/direct pipe access blocked in Phase 1 | PoC/phase audit |
| R-10 | Pocket TTS non-commercial license conflicts with GPL-3.0 distribution | 7, 8 | Legal/distribution risk | Highest-priority legal flag (`docs/audit/licensing.md:23,206,251`) | **Unconditionally excluded (never bundle/install/offer/download; legal review cannot authorize)**; OS TTS fallback | Any voice bundling proposal |
| R-11 | Voice models' license texts missing; Windows STT/ONNX Runtime binaries unverified (OD-08) | 7 | Voice scope/legal risk | Open (`docs/audit/licensing.md:24-26,210-212,254`; `WINDOWS_ARCHITECTURE.md:609`) | Defer voice or use OS APIs; include full texts + hashes; decide OD-08 | Phase 7 voice planning |
| R-12 | Pi transitive npm dependency licenses/security not inventoried | 4, 8 | License/security unknown | Open (`docs/audit/windows_platform_ci.md:153`; `docs/audit/licensing.md:224`) | Lockfile, `npm audit`, generated license inventory, SBOM; `cargo deny`/`npm audit` in CI | Phase 4 lockfile added |
| R-13 | GPL modification/copyright notices and Apache NOTICE coverage incomplete | 8 (earlier docs) | License compliance risk | Partially mitigated in Phase 0: project copyright and §5(a)/(b) modification/date notice added to `LICENSE:1-19` and README; per-file notices/Apache NOTICE/counsel review remain open (L-01; `docs/audit/licensing.md:25-28,255-257`) | Add Android-derived source headers where counsel advises, full notices inventory, legal review OD-14 | Before public release |
| R-14 | WebView2 Runtime not listed on runner; synthetic `*.droid.page` interception/bridge unverified | 3, 7 | WebDriver/page host feasibility | Not verified (`docs/audit/windows_platform_ci.md:195,428`; `WINDOWS_ARCHITECTURE.md:604`) | Bootstrapper; early spike; WebView2 tests; fallback design preserving origin/CSP | Phase 3 WebDriver / Phase 7 pages prototype |
| R-15 | Windows availability/flags of Codex/OpenCode unverified (OD-05); Claude Code proprietary and excluded | 4+ | Engine scope limited to Pi | Open (`docs/audit/android_architecture.md:731`; `PORTING_DECISIONS.md:507`) | Pi only bundled in first release; Codex/OpenCode deferred/unbundled with no install path; Claude Code unconditionally excluded; engine ids preserved, disabled UI explains; future engine requires separate product/licensing decision | Any request to enable another engine |
| R-16 | Memory compatibility with Pi: Claude-specific memory writer, path resolution, possible empty learned section, CRLF risk | 4, 7 | Memory page/instructions broken, empty, or duplicated | Open (`docs/architecture/memory_compatibility.md` §7) | Canonical store under `%LOCALAPPDATA%\Droid\agent\home`; generated `AGENTS.md` memory-index view; broker-owned memory tool on same store; LF-only writes/atomic writes; Phase 4/7 round-trip tests; no parity claim before tests | Phase 4/7 acceptance |
| R-17 | MSI/VBSCRIPT availability on `windows-2025` unverified (OD-11) | 2, 8 | Installer format limited | Open (`docs/audit/windows_platform_ci.md:169,427`) | NSIS primary; MSI only after verification | Enterprise MSI request |
| R-18 | Code signing, Tauri updater keys, SmartScreen first-run UX undecided/unresearched (OD-02) | 8 | Release/signing blocked; trust UX | Open (`docs/audit/windows_platform_ci.md:179,430`) | Decide in Phase 8 with user; protected release job only; test unsigned first | Before public release |
| R-19 | CodeRabbit review coverage/status | 0–8 | Automated review missing or misconfigured | App installed/active; manual review on PR #1 completed with findings; auto-review gated by repository star count (<10), so new pushes may need manual trigger | Keep config V3-valid; request manual review when needed; resolve valid findings; never claim approval without evidence | Any push where review is expected/absent |
| R-20 | `main` branch protection / required checks | 0–8 | Procedural approval rule could be bypassed by mistake | Observed unprotected at audit; see `docs/security/repository_protection.md` for current configured state and manual steps | Apply/document branch protection requiring PR + CI checks; prevent force pushes/deletion; keep user approval mandatory; verify via GitHub API/UI | Any direct-push risk or accidental merge |
| R-21 | Accidental self-hosted runner on user's PC or committed binaries/`node_modules`/`.ccode` | 0–8 | Rule violation, public repo leak | Rule (`docs/audit/windows_platform_ci.md:264,422`; `docs/audit/github_bootstrap.md:82`) | No self-hosted runner unless disposable cloud VM; `.gitignore`; review; never attach public PRs | Any runner/binary addition |
| R-22 | Task Scheduler wake-while-closed behavior unverified (OD-06) | 7 | Scheduled tasks lost when app closed | Open (`WINDOWS_ARCHITECTURE.md:608`; `docs/audit/memory_pages_voice_notifications.md:1521`) | Default in-process timer; opt-in per-user task with manual verification; document limitation | Phase 7 scheduling |
| R-23 | Pi `extension_ui_request` dialogs can block RPC | 4, 6 | Hung turns | Known (`docs/audit/windows_platform_ci.md:69`; `docs/audit/cua_integration.md:190`) | Adapter policy (auto-cancel/deny) or no UI-requiring extensions; test | Phase 4 adapter |
| R-24 | Pi Windows default tool is Git Bash; `system.md`/steps assume Bash/POSIX | 4, 5 | Commands fail on stock Windows | Known (`docs/audit/windows_platform_ci.md:109-114,145-146,155`) | Keep `powershell` disabled until provider-key stripping and permission broker/approval gate are effective; then enable PowerShell tool + rewritten prompt + step labels; no Git requirement; unguarded shell never enabled | Phase 4/5/6 |
| R-25 | Over-claiming verification in docs/PRs (no code/CI run in Phase 0) | 0–8 | Misleading user/audit | Rule; Phase 0 static only (`docs/audit/windows_platform_ci.md:431`) | Evidence rule §4.6; exact commands/results in PRs; manual checks labeled | Every PR |
| R-26 | Public repo data leakage/secrets | 0–8 | Security/privacy incident | Push protection enabled (`docs/audit/starting_state.md:281,297`), not a substitute | No secrets/screenshots/personal data; synthetic fixtures; review; secret scanning | Any detected alert |
| R-27 | OS baseline Windows 10 1709+/11 x64 vs hosted Windows Server 2025 behavior differences | 2–8 | Untested desktop-shell behavior | Known (`docs/audit/windows_platform_ci.md:18,253,419`) | Manual Windows 11 x64 matrix; no Windows 7/8.1 claims; x64 first | Release acceptance |
| R-28 | Cloud VM/budget for interactive acceptance unverified (OD-11) | 1, 6, 8 | Manual acceptance may lack environment | Open (`docs/audit/windows_platform_ci.md:264,429`; `docs/audit/cua_integration.md:293`) | User-approved cost cap; local Windows 11 fallback; no runner on user PC | Need for interactive/UAC testing |
| R-29 | Pi/Node version drift and lockfile maintenance burden | 2–8 | Reproducibility/security | Observed pins (`ci.yml:45-49`; `WINDOWS_ARCHITECTURE.md:331-332`) | Pin exact versions; Dependabot/manual review; fixture re-runs on upgrades | Version bump PR |

---

## 16. Open decisions resolved by phase

Decisions are tracked in `PORTING_DECISIONS.md:499-516`; this plan assigns the resolving phase. "Default if unresolved" is the fallback behavior until the decision is recorded.

| ID | Decision | Resolve in phase | Default if unresolved |
|---|---|---|---|
| OD-01 | Broker-owned CUA tool interface vs fallback | Phase 1 PoC | Broker-owned CUA tool interface through the Desktop Controller; no raw driver MCP registration (ADR-005) |
| OD-02 | Code signing, SmartScreen, Tauri updater/keys, release channel | Phase 8 (start early) | Manual updates; unsigned installers only for internal testing |
| OD-03 | Exact `%LOCALAPPDATA%\Droid` sub-layout | Phase 2 | Layout in `WINDOWS_ARCHITECTURE.md:251-292` |
| OD-04 | PowerShell only vs bundled licensed Bash-compatible shell | Phase 4 | PowerShell only; `bash` disabled |
| OD-05 | Deferred engines (Codex/OpenCode) on Windows; Claude Code is unconditionally excluded | After Phase 4, per-engine verification + separate product/licensing decision | Pi only in first release; Codex/OpenCode deferred/unbundled; Claude Code excluded; memory compatibility via Droid memory adapter on the single canonical store; future engine via ADR-013 adapter |
| OD-06 | Windows scheduler for `droid later`/`--at` while app closed | Phase 7 | In-process timer while app/tray runs; `later.json` retained |
| OD-07 | Default first-run permission mode and exact classifier coverage | Phase 6 | Both modes allow ordinary authorized work autonomously; Ask prompts for sensitive/destructive/external actions; Full Access keeps safety boundaries and always prompts for foreground; same policy for native tools/CUA |
| OD-08 | Windows voice scope (STT/TTS, no lock-screen match) | Phase 7 | Voice deferred from first milestone; OS speech APIs if adopted |
| OD-09 | UI font choice + page font mapping | Phase 3 | Segoe UI system font; licensed font only if design requires |
| OD-10 | Fate of `droid look` and Watch-specific surfaces | Phase 6/7 | Live Workspace replaces Watch; `look` offscreen render + lint if cheap, else dropped |
| OD-11 | MSI installer and cloud VM provider/budget | Phase 1/8 | NSIS only; cloud VM on demand with approved cost cap |
| OD-12 | CodeQL and Dependabot adoption | Phase 2 | Not enabled in Phase 0; enable when app code lands |
| OD-13 | Importing Android `conversations.json` | Not scheduled (out of current scope) | Explicit product-owner scope decision: not implemented or supported, no committed phase/date; optional future reconsideration only |
| OD-14 | Legal review of GPL notices, Apache NOTICE, model licenses | Before release (Phase 8) | Carry notices; exclude flagged components; consult before adding |

---

## 17. Phase-to-feature mapping notes

- Feature IDs and dispositions are defined in `WINDOWS_FEATURE_PARITY.md:72-101` (153 Android features, 18 Windows-only requirements) and `ANDROID_FEATURE_INVENTORY.md`. Phase counts are listed in `WINDOWS_FEATURE_PARITY.md:97`; phases in this plan match the target-phase legend at `WINDOWS_FEATURE_PARITY.md:25-27`.
- Mandatory memory preservation (`WINDOWS_FEATURE_PARITY.md:40-51`) binds Phase 4 (file/path delivery) and Phase 7 (viewer/editor UI) together: neither phase may introduce a second memory store.
- New Windows requirements (`NEW-01…NEW-20`, including Full Access/Ask, workspace/application scopes, overrides, sensitive-action detection, emergency stop, Take Control, Live Workspace, edge indicator, and the global Desktop Controller) are delivered across Phases 2–6 per `WINDOWS_FEATURE_PARITY.md` §21, `docs/architecture/permission_model.md`, and `docs/architecture/desktop_control_manager.md`.
- Dropped Android mechanisms (`PERM-06` and other Not applicable entries; ADB/root/proot/VdHelper/assistant role/self-grants) are not reimplemented in any phase (`WINDOWS_FEATURE_PARITY.md:57-68`).

---

## 18. Evidence, assumptions, and verification status

### 18.1 What was read/run for this plan

- Read in full: `docs/audit/windows_platform_ci.md`, `docs/audit/github_bootstrap.md`, `docs/audit/starting_state.md`, `docs/audit/licensing.md`, `docs/audit/cua_integration.md`, `docs/audit/permissions_settings.md`, `.github/workflows/ci.yml`, `README.md`, and the referenced sections of `WINDOWS_ARCHITECTURE.md`, `WINDOWS_FEATURE_PARITY.md`, and `PORTING_DECISIONS.md`.
- Read in part (summary, headings, and key sections relevant to this plan): `docs/audit/android_architecture.md`, `docs/audit/agent_sessions_providers.md`, `docs/audit/design_assets.md`, `docs/audit/memory_pages_voice_notifications.md`, `docs/audit/ui_navigation_chat.md`.
- Read from the read-only Android reference: `app/src/main/java/com/adetkov/droid/Engine.kt` (full), `app/src/main/assets/setup/bin/droid-install-engine` (lines 1-100), `app/src/main/assets/setup/bin/droid-engine` (lines 1-70 and 931-1119), `.github/workflows/build.yml` (full), and used read-only `grep`/directory listings to verify `Setup.kt:185`, `engine: Engine.PI` presence, the `app/src/test/resources/engines/` fixtures, and `app/src/test/python/` tests. No write command was run in the reference repository.
- Observed workspace: directory listing, `README.md:1-106`, `.coderabbit.yaml`, `.coderabbit/instructions/` (nine files), `LICENSE` (`LICENSE:1-694`: project notice `:1-19`, verbatim GPL text `:21-694`), `.gitignore`, `.github/workflows/` containing only `ci.yml`, presence of the Phase 0 root documents and audit notes. `.gitignore` contents were not audited beyond the directory listing and README references; verify them in the Phase 0 PR.

### 18.2 Explicitly not verified / not run here

- No build, test, lint, typecheck, installer generation, package manager, toolchain install, or GitHub Actions run was executed while writing this plan; Phase 0 forbids them and no app code exists. Therefore **no check is reported as passed by this plan**.
- GitHub-hosted runner interactive-desktop behavior, `cua-driver` Pi handshake, Tauri/WebView2 page-host APIs, Windows toast behavior unpackaged, Task Scheduler behavior, speech APIs, signing/SmartScreen, and cloud VM pricing are all unverified as noted in the risks and `WINDOWS_ARCHITECTURE.md:597-612`.
- CodeRabbit app is installed/active and the V3 config was accepted; manual reviews of PR #1 completed with findings addressed; automatic review remains gated by repository star count (<10).
- Hosted CUA GUI boundary: both `docs/audit/windows_platform_ci.md` and `docs/audit/cua_integration.md` now state the same conditional per-run preflight rule; this plan requires a failing-on-Session-0 preflight, a cloud-VM/manual fallback, and honest reporting.
- Memory architecture note: `docs/audit/memory_pages_voice_notifications.md` and `docs/architecture/memory_compatibility.md` now follow the native Windows runtime with canonical paths under `%LOCALAPPDATA%\Droid\agent\home`; exact Pi tool/path resolution and round-trip behavior remain a Phase 4/7 verification gate.

---

## 19. Sources and citation index

- **Audit notes:** `docs/audit/windows_platform_ci.md` (stack, Pi bundling, CI, hosted runners/costs, CodeRabbit); `docs/audit/cua_integration.md` (cua-driver Windows facts, MCP vs SDK, packaging/licensing, hosted GUI tests, broker/approval/stop/Take Control/Live Workspace/indicator, PoC criteria); `docs/audit/permissions_settings.md` (Android permission reality, settings/prefs, self-grants, stop, UAC rules); `docs/audit/licensing.md` (GPL-3.0, dependencies, models, flags); `docs/audit/android_architecture.md` (Android structure, reuse vs rewrite, runtime decision); `docs/audit/agent_sessions_providers.md` (protocol, Pi integration, providers, persistence); `docs/audit/memory_pages_voice_notifications.md` (memory, pages, voice, notifications, scheduling); `docs/audit/ui_navigation_chat.md` (screens, rendering, composer, page hosts, Android→Windows analogues); `docs/audit/design_assets.md` (tokens, kit, Dash, pages CSS, gaps); `docs/audit/github_bootstrap.md`; `docs/audit/starting_state.md`.
- **Workspace documents:** `WINDOWS_ARCHITECTURE.md`; `WINDOWS_FEATURE_PARITY.md`; `PORTING_DECISIONS.md`; `DROID_DESIGN_SYSTEM.md`; `ANDROID_FEATURE_INVENTORY.md`; `LICENSING_REPORT.md`; `CUA_INTEGRATION_ASSESSMENT.md`; `.github/workflows/ci.yml`.
- **Android reference (read-only, paths relative to `<android-reference>`):** `app/src/main/java/com/adetkov/droid/Engine.kt:21-47`; `Setup.kt:185,317-334`; `app/src/main/assets/setup/bin/droid-engine:54-63,931-1087,1097-1115`; `app/src/main/assets/setup/bin/droid-install-engine:6-14,17-95`; `.github/workflows/build.yml:13-28,158-246`; `app/src/test/resources/engines/pi-new.jsonl`, `pi-error.jsonl`; `app/src/test/python/test_droid_engine.py`.
- **Official web sources** (retrieved 2026-12-20; full URL lists in `docs/audit/windows_platform_ci.md:447-456`, `docs/audit/cua_integration.md:476-550`, `docs/audit/licensing.md`, and the other audit sections): Tauri prerequisites/Windows installer/WebDriver CI/pipeline; WebView2 supported OS/distribution; Pi repository/npm metadata/RPC/CLI/windows/security/settings/models/MCP/extensions docs; Node downloads/SHASUMS256/SEA; `trycua/cua` LICENSE/cua-driver README/WINDOWS.md/RUNTIME.md/permissions/action-support/test-matrix; GitHub-hosted runners/billing/minute multipliers/larger runners/security hardening/workflow syntax; CodeRabbit V3 configuration reference/schema; npm ci/audit; cargo test/rustfmt/Clippy/cargo-audit/cargo-deny; Vitest.
