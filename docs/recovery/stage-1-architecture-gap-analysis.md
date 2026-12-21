# Stage 1 — Architecture and Gap Analysis (Final)

Date: 2026-12-21
Local Stage 1 branch: `product-recovery/stage-1-architecture-gap-analysis` (created at `d829705`, preserving all pre-existing working-tree changes)
Baseline inspected: `d829705d90888015c7ae7a3778262058c3a5bbb0` (PR #4 head, `phase-3/pi-runtime`)
External references inspected read-only:
- Android Droid reference: `C:\Users\Mahmoud\Desktop\phoneagent` (read-only)
- Rakazo: `elie222/rakazo` `main` at `f0f0af1c40de526492b1ffa6e5cd323ba21b95fb` (Apache-2.0)
- Rattle: `anthropics/rattle` `main` at `3237c1496bb7566637d2bacf51c67d8c984d4e56` (Apache-2.0)

Scope constraints honored: local edits only; GitHub read-only; no push/PR/merge; PR #4 not modified; no subagents; no local builds, tests, or dev toolchains run; CI results below are observed from GitHub, not triggered by this session; Stage 2 not started.

---

## 1. Architecture decision

**Keep Droid's existing Tauri 2 + Rust + React/TypeScript architecture and selectively reuse proven Rakazo patterns.** Do not migrate to Rakazo's Electron/API/Postgres/Docker architecture, do not copy Rakazo source wholesale, and do not adopt Rattle.

- Droid for Windows remains the product and repository; Android Droid remains the visual/behavior reference.
- Preserve proven Phase 3 foundations at `d829705`: DPAPI credential storage, credential-origin binding, immutable provider generations with atomic pointer, atomic conversation writes, Job Object process-tree ownership, startup handshake, streaming/cancellation, and NSIS installed-layout verification.
- No Docker, server stack, database, Electron runtime, or new daemon is introduced.
- Rakazo is an engineering reference only. Any direct code copy later requires explicit approval plus Apache-2.0 `NOTICE`/attribution and transitive-license verification.

---

## 2. Repository and PR #4 state (verified read-only)

### 2.1 Local Git state

- Pre-existing branch before Stage 1: `product-recovery/windows-polish` at `d829705`.
- Working tree preserved unchanged: 25 modified tracked files plus existing untracked recovery files (including `src-tauri/src/broker.rs`, `src-tauri/src/cua.rs`, `src/components/Dash.tsx`, `src/lib/dash/`, `docs/product-recovery/`). These are local in-progress recovery work, **not part of PR #4**.
- Stage 1 branch created with `git switch -c product-recovery/stage-1-architecture-gap-analysis`; no commit, reset, clean, stash, or overwrite was performed.

### 2.2 PR #4 metadata and branch relationship

- PR: `#4` — "Phase 3: Pi runtime integration", state **open**, not draft, **not merged**.
- Base: `main` at `f1b3ac8fe8faca93689748e5b5c3615eb39c80bf`.
- Head: `phase-3/pi-runtime` at `d829705d90888015c7ae7a3778262058c3a5bbb0`.
- Relationship: merge-base equals `main` tip `f1b3ac8`; PR head is **21 commits ahead** of `main` and **0 commits behind**. Local `HEAD` equals PR head.
- Diff size: 43 changed files, `+9360 / -43`.
- Mergeability: `mergeable=true`, `mergeable_state=clean` at inspection time.

### 2.3 PR #4 CI status at `d829705`

All required app/security checks succeeded; two bot review checks were skipped:

- Success: Build Windows x64 NSIS installer; Rust fmt, clippy and tests; Dependency review (pull requests); Security and dependency checks; Pi adapter protocol tests; Frontend lint, typecheck and unit tests; Detect Windows app sources; Repository checks (Phase 0 baseline).
- Skipped: CodeRabbit; Sourcery review.
- Legacy commit status API: `pending`, total_count 0 (no legacy statuses; check-runs are the authoritative result).

### 2.4 PR #4 review threads

- REST API shows 54 review comments: 21 top-level CodeRabbit findings, all 21 with maintainer replies, plus 22 maintainer replies total and bot follow-up analysis comments.
- PR #4 body records: "Original unresolved inline threads: 21. Resolved: 21 (20 fixed and verified; 1 resolved after explicit product-owner scope decision)." The scope-resolved thread is `src-tauri/src/store.rs` Android-exported conversation JSON import, explicitly out of current product scope (`4fad9b1`/`d829705`).
- Residual verification limitation: unauthenticated REST does not expose GraphQL thread `isResolved` booleans; resolution is evidenced by the maintainer replies and PR body, not by an independent GraphQL query in this pass. No unaddressed top-level finding is visible in the API comment data.

---

## 3. PR #4 source verification at `d829705`

### 3.1 Implemented and verified at the commit (source evidence)

| Capability | Evidence at `d829705` | Status |
|---|---|---|
| Bundled portable Node 26.15.1 + Pi 1.10.0 RPC runtime | `pi-runtime/adapter/adapter.js`, `pi-runtime/adapter/provider.js`, `scripts/stage-pi-runtime.ps1`, `docs/implementation/phase-3-pi-runtime.md` | Implemented |
| Passive startup handshake + Job Object ownership | `src-tauri/src/pi_runtime.rs:176` (`ready` event), `:958` (Pi starts only after Job assignment); `src-tauri/src/process_tree.rs:81-149` (`CreateJobObjectW`, `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, `AssignProcessToJobObject`, `TerminateJobObject`, `IsProcessInJob`) | Implemented |
| DPAPI CurrentUser credential storage | `src-tauri/src/credentials.rs:1,23,32,61,98,125-135` (`CryptProtectData`/`CryptUnprotectData`) | Implemented |
| Atomic durability | `src-tauri/src/atomic_file.rs:4-5,32-40,92` (`MoveFileExW(REPLACE_EXISTING | WRITE_THROUGH)`) | Implemented |
| Origin-bound immutable provider generations | `src-tauri/src/provider.rs:3-5,137-141,201-202,403-432` | Implemented |
| Streaming/cancel, bounded diagnostics, early failure finalization, session mapping | `src-tauri/src/pi_runtime.rs`, `pi-runtime/adapter/adapter.js`, tests listed in `docs/implementation/phase-3-pi-runtime.md` §7 | Implemented |
| NSIS packaging + installed runtime check | `.github/workflows/ci.yml` results observed above; `docs/implementation/phase-3-pi-runtime.md` §6-§7 | Implemented |

### 3.2 Partial / intentionally restricted at `d829705`

- **No executable tools exposed to Pi.** `src-tauri/src/provider.rs:393-398` sets `"defaultTools": []`; comment states built-in filesystem/shell tools are withheld until a permission broker can enforce canonical path authorization. `docs/implementation/phase-3-pi-runtime.md` §2 confirms this.
- **Tool translation exists without tools to drive it.** Adapter handles tool events, but no broker-owned tool interface or extension loading exists at this commit (`pi-runtime/adapter/` contains only `adapter.js`, `provider.js`, tests; no `broker.rs`/`cua.rs` in `git ls-tree HEAD src-tauri/src/`).
- **Model vision capability is declared unconditionally.** `src-tauri/src/provider.rs:351` emits `"input": ["text", "image"]` for every model, with no per-model image/vision flag.
- **Thinking configuration is global-list based.** `provider.rs:17,313-334` uses `THINKING_LEVELS` / configured list; `src/components/ProviderSetup.tsx` presents all levels regardless of model capability (`thinkingLevels` default `[...THINKING_LEVELS]`).
- **Attachments are metadata only.** `src-tauri/src/store.rs:23-28` `ChatAttachment { id, name, size, kind }`; `src/components/Composer.tsx:84,143,148` only handles `<input type="file">`; `src-tauri/src/pi_runtime.rs:943-955` sends `"Attached files: <names>"` in prompt text only. No bytes/images field reaches Pi RPC.
- **UI is functional but not product-recovery complete.** `src/components/DashMark.tsx:1-17` is explicitly a static mark; `Composer.tsx` has no drag/drop or paste handlers; generic provider modal; no full settings pages at this commit.

### 3.3 Planned / not implemented at `d829705`

- Droid-owned Pi extension tools + Rust permission broker/approval flow/Full Access/Ask modes.
- CUA broker, desktop-control lease, Take Control, screenshots/actions.
- Per-model capability schema (context window, max tokens, image/vision flag, per-model thinking map) in provider/model configuration.
- Attachment byte/image delivery and image blocks to Pi; attachment persistence/cleanup.
- Multi-provider profile/settings UX.
- Real image/vision and tool execution acceptance tests; paid-provider acceptance tests (CI uses deterministic mocks/loopback).

### 3.4 Unverified at `d829705`

- No real paid-provider network calls in CI; no interactive GUI/WebDriver/CUA tests (`docs/implementation/phase-3-pi-runtime.md` §7-§8).
- Installer is unsigned; signing/updater policy open (see OD-02).
- Legacy provider snapshot migration and Android conversation JSON import are out of current scope.
- CUA driver presence/version on the user machine was noted in the earlier product-recovery document; it was not re-executed in this Stage 1 pass and is not committed to the repository.

---

## 4. Rakazo source inspection and selective reuse recommendations

Inspected at `elie222/rakazo` `main` `f0f0af1c40de526492b1ffa6e5cd323ba21b95fb` (Apache-2.0).

### 4.1 Actual architecture facts

- **Electron desktop shell:** `apps/desktop/package.json` declares `electron 45.7.0`, `electron-builder 26.18.1`, `electron-updater 6.8.12`, `@sentry/electron 8.5.0`.
- **Server/API/DB stack:** `apps/api`, `apps/worker`, `apps/web`, `apps/mobile`, `apps/exact`, `packages/db`, `infra/compose/*`, `infra/sandboxes/*`; root `package.json` requires `pnpm@12.18.0`, Node `^24.24.0 || >=26.15.1`.
- **Docker/Postgres dependency:** `README.md:104-113,164,196-198` requires Docker Engine/Compose and Postgres; `infra/compose/docker-compose.yml` and `infra/compose/docker-compose.*` define the local stack; `README.md:278-292` says desktop "This computer" runs Docker-free only on Apple silicon macOS 26+, while other platforms (including Windows) use Docker Compose and need Docker Desktop/OrbStack/Docker Engine. `README.md:312-314` says the Docker path looks for the `docker` CLI and does not detect Podman.
- **GitHub tree size:** recursive tree has 10,462 entries and is not truncated; this is a large multi-app platform, not a lightweight desktop component library.

### 4.2 Reusable patterns (write Droid code adapted to Tauri IPC/types; do not copy source)

| Rakazo source evidence | Proven pattern | Droid application recommendation |
|---|---|---|
| `apps/web/src/pages/shell/composer/use-composer-file-drop.tsx:7-105`; `apps/web/src/pages/shell/composer/composer.tsx:439-449,582-605` | Chat-column drop zone, drag overlay, window drop/drag cancellation, paste-to-attach, large-paste-to-file threshold | Port behavior into `src/components/Composer.tsx` / chat surface with Tauri-safe file handling, previews, and metadata+bytes pipeline. No code copy needed. |
| `packages/contracts/src/threads/attachments.ts:7-20,85-92,113` | Allowed MIME list, image max edge/quality constants (1600 px/0.7), attachment kind/preview mapping | Define Droid attachment types/limits aligned with Pi RPC image support and storage cleanup. |
| `packages/core/src/models/model-settings-form.ts:30-52`; `packages/contracts/src/models/openai-compatible-ui.ts`; `packages/chat-ui/src/use-compatible-model-discovery.ts` | Per-model fields: `contextWindow`, `maxTokens`, `images`/`visionModelIds`, `maxImagesPerPrompt`, `thinkingLevel`, `modelThinkingLevels`; compatible endpoint URL normalization/discovery | Extend Droid `ProviderModel`/`models.json` generation with per-model capability fields and validation, replacing global `THINKING_LEVELS` assumption; keep DPAPI/origin transaction intact. |
| `packages/core/src/avatars/avatar-life.ts:20-86,409-455`; `packages/core/src/avatars/logo-avatar-motion.ts`; `apps/web/e2e/bots/avatar-motion.spec.ts` | Activity states (`idle`/`working`/`thinking`), motion modes (`static`/`lazy`/`live`/`running`), reduced-motion parking, poke clips | Reference for state mapping/visibility/perf gating only. Droid's Dashboard/Dash geometry must come from Android `Dash.kt` (`DashRig` at `Dash.kt:277`, `Dash` at `:661`), not Rakazo art. |
| `packages/adapters/src/approvals/approval-expiry.ts`; `packages/adapters/src/computers/computer-execution-lease.ts:24-74`; `packages/core/src/runs/action-approval.ts` | Approval cards with expiry, consequential-action classification, fenced execution leases with TTL/heartbeat | Use conceptual model for Droid broker approval/lease records; implement with Droid Rust/IPC types and tests. |
| `apps/web/src/pages/model-settings/compatible-model-fields.tsx`; `packages/chat-ui/src/use-compatible-model-discovery.ts` | Multi-model selection/discovery UI patterns | Inform Droid provider/model settings UX without importing Rakazo's API/billing coupling. |

### 4.3 Explicit non-reuse

- Do not import Rakazo's Electron main process, API server, worker, Postgres/Prisma schema, Compose/sandbox stack, or the broad multi-app monorepo.
- Do not copy Rakazo code without approval and Apache-2.0 `NOTICE`/attribution; even then, prefer patterns because most useful files import `@rakazo/*` server/API/database layers (e.g. `computer-execution-lease.ts` imports Prisma/DB/adapter-kit).
- Do not introduce Docker or require Docker Desktop on Windows.

---

## 5. Rattle assessment (production and Windows limitations)

Inspected `anthropics/rattle` `main` at `3237c1496bb7566637d2bacf51c67d8c984d4e56`, Apache-2.0.

### 5.1 Verified facts from actual repository

- **Status:** `README.md` begins "Research preview. Not maintained and not accepting contributions." It explicitly warns that Rattle is not security audited and must not be used for deployment or verification of untrusted/malicious code.
- **Production warning:** `README.md` security section says AnTT and Rattle have known holes and "Please do not use either for production use cases"; makes no guarantees for programs built without proofs; bootstrap trusts Rust toolchain/AnTT; proofs end at a model of x86 and Linux whose match to real hardware/kernel is tested, not proved, with environmental assumptions unchecked at runtime.
- **Target/platform:** `rattle/README.md` states "Rattle only supports x86-64 Linux." `rattle/docs/GUIDE.md` describes the standard library as incomplete (no process start, limited `os::linux`, no `mmap`/`io_uring`) and incomplete proof generation for some safe code. No Windows target or Windows build path exists in the repository tree.
- **Build cost/requirements:** `rattle/README.md` requires x86-64 Linux with AVX2, 16 GiB memory, ~10 GB disk, network, gcc, Bazelisk, rustup, Bash 4.4+, GNU coreutils; bootstrapping takes 4–6 hours on 12 cores with 32 GiB memory. This is incompatible with the target Windows 10/i5-3470/12 GB RAM machine and the project's no-local-toolchain rule.
- **Threat model:** `rattle/docs/THREAT_MODEL.md` documents known holes including custom axioms in AnTT; the front end is trusted; the x86/Linux model assumptions are not runtime-enforced.
- **Agent skills only:** `README.md` points to `skills/` in Agent Skills format; that is documentation/skill content, not a Windows runtime or Droid dependency.

### 5.2 Decision

**Do not adopt Rattle** for Droid for Windows in this recovery or as a production/runtime dependency. It cannot build or target Windows natively here, is an unmaintained research preview explicitly not for production, and adds no user-facing value to the current product recovery. Revisit only if the product later needs formally verified x86-64 Linux components and a separate architecture/resourcing decision is approved.

---

## 6. Gap matrix vs current product recovery needs

Status legend: **Implemented** (present and verified in source/CI at `d829705`), **Partial** (foundation or pattern exists with material gap), **Planned** (not in `d829705`; recovery work item), **Unverified** (claim/capability not proven in this pass).

| Area | Baseline at `d829705` | Status | Gap / target |
|---|---|---|---|
| Branding/icon | Placeholder 32/128/ICO in `src-tauri/icons/`; static `DashMark` | Partial | Generate exact Droid icon PNG/ICO/SVG and wire window/installer/About/sidebar/favicon. Local untracked brand assets exist in working tree, not in PR #4. |
| Mascot | `src/components/DashMark.tsx` static pill/eyes | Planned | Animated Canvas Dash rig based on Android `Dash.kt` (`DashRig:277`, `Dash:661`), state-driven, 30 fps idle pause, reduced-motion. |
| Chat/shell visual system | Generic sidebar/topbar/boxed bubbles (`ChatView.tsx`, `MessageItem.tsx`, `Sidebar.tsx`, `global.css`) | Partial | Droid visual hierarchy, surfaces, empty/activity states, responsive desktop polish. |
| Composer attachments | Metadata-only chips from file input (`Composer.tsx:84-148`) | Partial | Drag/drop, paste, previews, cleanup; real bytes persisted and delivered. |
| Attachment transport to Pi | Names appended to text (`pi_runtime.rs:943-955`) | Planned | Persist bytes, attach to RPC prompt with Pi `images` blocks (`[{type:"image",data,mimeType}]`), validate limits/MIME. |
| Image/vision capability | `provider.rs:351` hardcodes image input; no per-model flag | Partial | Per-model `input`/vision capability metadata and UI; do not advertise unsupported vision. |
| Tools/execution | `provider.rs:393-398` `defaultTools: []`; adapter event translation only | Planned | Droid-owned Pi extension tools behind Rust permission broker; canonical path guard; Full Access/Ask approvals. |
| Thinking configuration | Global lists (`provider.rs:17,313-334`; `ProviderSetup.tsx`) | Partial | Per-model thinking map/levels from model config, validation, UI shows only supported levels. |
| Providers | Transactional generations + DPAPI/origin binding implemented; single crude modal | Partial | Multi-profile UX while preserving generation/DPAPI invariants; discovery/capability editing. |
| Settings/approvals | No settings pages or approval modal at `d829705` | Planned | Settings pages, workspace roots, permission mode, approval cards, audit hooks. |
| CUA | No production CUA runtime/source at `d829705` | Planned | Broker-owned CUA tool interface, exclusive lease/queue, foreground approval, emergency stop, Take Control. Verification strategy open. |
| Pi runtime security foundation | DPAPI, origin binding, generations, atomic writes, Job Objects, handshake, cancel/streaming | Implemented | Preserve; extend without regressing. |
| Tests/CI | GitHub `windows-2025` jobs all green at `d829705` | Implemented (observed) | Add recovery-specific unit/UI/E2E tests; no local builds/tests; CI changes only with explicit authorization. |
| Rattle | Not present | Not adopted | Research preview, Linux-only, explicitly not production-ready. |

---

## 7. Root-cause detail (source evidence)

- **Static mascot:** `src/components/DashMark.tsx:1-17` renders a static CSS pill/eyes and states animation is deferred. Android reference has spring rig and drawing at `C:\Users\Mahmoud\Desktop\phoneagent\app\src\main\java\com\adetkov\droid\Dash.kt:277` (`DashRig`) and `:661` (`Dash`).
- **Attachments are fake:** `src-tauri/src/store.rs:23-28` stores only `id/name/size/kind`; `Composer.tsx:84-148` accepts files through an input and keeps metadata; `src-tauri/src/pi_runtime.rs:943-955` appends `Attached files: <names>` to `prompt.message`; no `base64`/`images` field reaches Pi RPC.
- **Pi cannot act:** `provider.rs:393-398` sets `"defaultTools": []`; `pi-runtime/adapter/adapter.js` has tool-event translation only and no extension/tool bridge; `src-tauri/src/` at HEAD has no broker/CUA modules.
- **Thinking mismatch:** `provider.rs:17,313-334` uses global `THINKING_LEVELS`/configured list for the selected model; `ProviderSetup.tsx` defaults `thinkingLevels` to `[...THINKING_LEVELS]`; `ProviderModel` lacks an image/vision field while `provider.rs:351` hardcodes `"input": ["text", "image"]`.
- **Composer drag/drop missing:** `Composer.tsx` at HEAD has `handleFiles` and file input only; no `onDrop`/`onDragOver`/paste handlers; dropping a file on the WebView can default-navigate instead of attaching.
- **Limited settings/provider surface:** single `ProviderSetup.tsx` form; no settings pages, permission mode, or workspace-root UI at `d829705`.
- **CUA absent:** no `src-tauri/src/cua.rs`/broker at HEAD; only planning docs exist (`WINDOWS_ARCHITECTURE.md`, `CUA_INTEGRATION_ASSESSMENT.md`, `docs/architecture/desktop_control_manager.md`).

---

## 8. Four unresolved architecture decisions (require product-owner approval)

These are the decisions that block Stage 2/3 implementation details; the overall decision to keep Droid's stack is already fixed.

### AD-1 — Tool execution and permission boundary
- **Question:** Enable Pi built-in file/shell tools behind a path guard, or keep `defaultTools: []` and expose only Droid-owned Pi extension tools routed through a Rust permission broker? What default mode (Full Access vs Ask) and shell policy (PowerShell only vs bundled Bash) apply?
- **Evidence/options:** `provider.rs:393-398` withholds all built-ins; `docs/implementation/phase-3-pi-runtime.md` §2/§8 require broker canonical path authorization before tools; `PORTING_DECISIONS.md` OD-01/OD-04/OD-07 and `docs/architecture/permission_model.md` describe the target model.
- **Recommendation:** keep built-ins disabled; build Droid-owned Pi extension tools + broker with canonical path guard, approval cards/leases, and explicit Full Access/Ask modes; PowerShell remains disabled until provider-key stripping and broker gate are verified. Do not enable Bash without licensing/payload approval.
- **Needs approval:** default permission mode, exact tool set, and shell policy before Stage 3.

### AD-2 — CUA transport and verification path
- **Question:** Connect Droid's broker to `cua-driver` through the Pi MCP/extension route, or use an official CLI/TS SDK sidecar fallback behind the broker? How will interactive/exclusive-lease behavior be verified given hosted CI limits?
- **Evidence/options:** `CUA_INTEGRATION_ASSESSMENT.md` fallback decision point; `PORTING_DECISIONS.md` ADR-005/OD-01; no CUA code exists at `d829705`; `WINDOWS_ARCHITECTURE.md` requires the agent never receive driver path/pipe and requires a single exclusive lease.
- **Recommendation:** implement a broker-owned tool interface that never exposes driver path/pipe to the agent; choose MCP/extension only after a real Pi↔broker handshake PoC, with CLI/TS sidecar fallback considered only on documented failure; plan hosted-runner contract tests plus an explicitly authorized interactive/cloud-Windows acceptance session for real desktop/UAC/foreground checks (OD-11 cost cap).
- **Needs approval:** transport choice, hosted/cloud test budget, and any workflow change.

### AD-3 — Attachment, vision and provider/model schema evolution
- **Question:** How to extend the persisted Windows schema for attachment bytes/images and per-model capability fields (`contextWindow`, `maxTokens`, image/vision, per-model thinking map) while preserving existing provider generations, DPAPI origin binding, and atomic storage? Backward-compatible additive fields or a one-time migration?
- **Evidence/options:** `store.rs:23-28` minimal `ChatAttachment`; `pi_runtime.rs:943-955` names-only prompt; `provider.rs:351` hardcoded image input and global thinking list; `docs/implementation/phase-3-pi-runtime.md` notes legacy snapshot migration is outside Phase 3; Android conversation import is explicitly out of scope (`OD-13`).
- **Recommendation:** additive optional fields with safe defaults and explicit validation, new immutable provider generation writes, atomic attachment storage/cleanup, and CI migration/compatibility tests. Do not reintroduce Android conversation JSON import or break existing provider generations; document any on-disk compatibility guarantee explicitly.
- **Needs approval:** migration/compatibility policy and attachment retention/cleanup limits.

### AD-4 — PR #4 integration and Stage 2 base branch
- **Question:** Merge PR #4 (`phase-3/pi-runtime` @ `d829705`) into `main` before starting Stage 2, or keep Stage 2 stacked on `phase-3/pi-runtime` until merge?
- **Evidence:** PR #4 is open, not merged, mergeable clean, 21 commits ahead of `main` (`f1b3ac8`), all required checks green, 21/21 review threads recorded resolved (20 fixed, 1 scope-excluded). Stage 2 work would otherwise diverge from `main` and require a stacked PR targeting `phase-3/pi-runtime`.
- **Recommendation:** merge PR #4 to `main` first (after your approval on GitHub; Stage 1 did not modify or merge it), then branch Stage 2 from updated `main`; if you choose to keep it stacked, Stage 2's PR base must remain `phase-3/pi-runtime` and must not be merged to `main` independently.
- **Needs approval:** yes, this is a repository/release action outside the current read-only GitHub constraint.

### Related approvals (not counted among the four)

- **Rakazo code-copy license boundary:** current decision is patterns-only (no source copy). If direct reuse is desired, approve Apache-2.0 `NOTICE`/attribution and transitive-license review before copying.
- **Rattle non-adoption:** recommend no adoption; any future evaluation would need a separate decision.
- **CI workflow authorization:** any new or modified GitHub Actions workflow/tests that execute builds/tests must be explicitly authorized by you before running on GitHub Actions.

---

## 9. Implementation sequence

1. **Stage 1 (this document):** completed audit, PR #4 verification, Rakazo/Rattle assessment, architecture decision and open decisions.
2. **Stage 2:** Droid branding/icons, animated Dash, visual redesign, composer drag/drop/paste/previews, visual QA scaffolding.
3. **Stage 3:** attachment bytes/images end-to-end; Pi broker extension + Rust permission broker/approvals; real tools/CUA; per-model thinking/vision; multi-provider/settings UX; diagnostics; tests.
4. **Stage 4:** workflow/E2E/visual/performance validation on GitHub Actions, NSIS installed readiness, final HEAD CI, new PR, honest report.

---

## 10. Hardware, runtime, packaging constraints

- Target machine: Intel i5-3470, 12 GB RAM, Quadro K620 2 GB, HDD, Windows 10 IoT Enterprise LTSC 21H2.
- Keep Tauri/WebView2 + bundled Node 26.15.1 + Pi 1.10.0; no Electron, Docker, server, database, or always-running daemon beyond the turn process.
- Mascot must pause when hidden/offscreen, use low-frequency idle updates, respect reduced motion, avoid heavy GPU work.
- Preserve Phase 3 security/durability invariants: DPAPI CurrentUser, origin binding, transactional provider generations, `MoveFileExW` atomic writes, Job Objects, startup handshake, cancellation/cleanup, NSIS installed verification.
- Builds/tests run only on GitHub-hosted `windows-2025` after explicit authorization; no local toolchains/Docker.

---

## 11. Remaining uncertainty / verification boundaries

- No builds, tests, or dev toolchains were executed locally in this Stage 1 pass; PR #4 green results are observed CI results on GitHub at `d829705`.
- PR thread resolution booleans could not be queried via unauthenticated GraphQL; API comment/reply state and PR body record 21/21 resolved.
- CUA runtime behavior, interactive desktop control, UAC/foreground behavior, and any real `cua-driver` binary behavior remain unverified here.
- Paid-provider network calls remain untested in CI; existing CI uses deterministic mock/loopback endpoints.
- Pre-existing local uncommitted recovery work was preserved untouched; it is not part of `d829705`, PR #4, or the Stage 1 report file.
