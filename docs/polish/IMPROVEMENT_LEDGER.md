# Droid for Windows — Polish Improvement Ledger

Baseline: `product-recovery/stage-2-3-runtime-tools` at `c3efa2bfefe080c2e1d6f40b0bafcd64af019d5c`
(stacked on PR #4; PR #4 and `main` remain untouched).
Audit date: 2026-12-21.
Reference: read-only Android repository `deutche042-ctrl/droid-android11` at `345d42c`
(cloned to `%TEMP%\droid-android11-ref`).

Severity legend: **Critical** (data loss, security, broken core promise), **High** (major UX/parity/reliability
defect), **Medium** (noticeable polish gap or edge-case bug), **Low** (minor polish), **Verified** (confirmed
working in code), **Blocked** (cannot be verified in this environment; requires manual/interactive evidence).

Validation policy: source edits only in this workspace. No local builds, tests, compilers or installers are run on
the owner's PC. All executable validation is on GitHub-hosted `windows-2025` Actions.

---

## 1. Sessions (sidebar, header, persistence)

| ID | Severity | Finding | Evidence (baseline) | Disposition |
|----|----------|---------|---------------------|-------------|
| S-01 | **Critical** | No rename/pin/archive/delete APIs exist on Windows. Users cannot manage conversations beyond create/select. | `src-tauri/src/chat_ipc.rs` exposes list/get/create/send/cancel only; `src-tauri/src/store.rs` has `create/get/list/append/update`; `src/lib/chat/types.ts` `ChatService` has no mutation methods. | Fixed in Round 1 |
| S-02 | **High** | Conversation model lacks `named` (manual rename) and `archived` flags. Auto-title would overwrite a manual rename. | `store.rs::Conversation` has `pinned: Option<bool>` only; `append_messages` rewrites title whenever `title == "New chat"`. | Fixed in Round 1 |
| S-03 | **High** | Sidebar rows are plain select buttons with no right-click menu, hover/focus three-dot menu, inline rename, archive/unarchive, or delete confirmation. | `src/components/Sidebar.tsx::ConversationRow`. | Fixed in Rounds 1–2 |
| S-04 | **High** | No Archived section/filter; archiving is not recoverable. | `Sidebar.tsx` renders Pinned and Recent only; `format.ts::sortConversations` ignores archive. | Fixed in Round 2 |
| S-05 | **High** | Deleting a conversation does not clean up Pi session mapping, per-conversation workspace/uploads, or an active run. | `SessionStore` has no `remove`; `store.rs` has no `delete`; `broker.rs::prepare_attachment` writes `uploads/<conversationId>`; no active-run guard in chat IPC. | Fixed in Round 1 |
| S-06 | **Medium** | Search only matches title and preview; archived conversations are not distinguishable/filterable. | `Sidebar.tsx` filter over `title`/`preview`; no archived filter control. | Fixed in Round 2 |
| S-07 | **Medium** | Sidebar/header title can disagree after rename because header reads `controller.conversation` while sidebar reads summaries, and mutations do not refresh both. | `App.tsx` title memo; `useChatController.ts` has no mutation handlers. | Fixed in Round 2 |
| S-08 | **Medium** | Row menu lacks Escape/outside-click/focus-return and viewport clamping; keyboard users cannot reach row actions. | No menu component in `Sidebar.tsx`. | Fixed in Round 2 |
| S-09 | **Medium** | Auto-title runs only on user message append, with no explicit "first user message unless manually renamed" flag. | `store.rs::append_messages`. | Fixed in Round 1 |
| S-10 | **Low** | Sidebar "New chat" creates a persisted empty conversation even when an empty one is already selected. | `useChatController.ts::createConversation`. | Reviewed in Round 2 (keep explicit creation; add safe active-chat handling on delete) |
| S-11 | Verified | Atomic persistence with temp-file replace and corrupt-store `.bad` backup preserving read-only state. | `store.rs::load/save/commit`, `atomic_file.rs`. | Keep; extend tests |

## 2. Chat, composer, attachments, message rendering

| ID | Severity | Finding | Evidence (baseline) | Disposition |
|----|----------|---------|---------------------|-------------|
| C-01 | **High** | First assistant message can jump upward/positionally because scroll effects force `scrollTop = scrollHeight` on conversation/content/messageCount changes plus ResizeObserver, while `.message--compact` applies negative top margin. | `src/components/ChatView.tsx` scroll effects; `src/styles/global.css` `.message--compact { margin-top: -10px }`. | Fixed in Round 4 (`b7a34f6`) |
| C-02 | **High** | Draft and attachments are single component state shared across conversations; switching chats leaks draft/attachments into another conversation. | `src/components/ChatView.tsx` holds `draft`/`attachments` inside `Composer`; no per-conversation keying. | Fixed in Round 5 (`cdcfb7b`) |
| C-03 | **High** | `addFiles` uses a stale `attachments` closure, so dropping/pasting/picking multiple batches can drop earlier chips. | `src/components/Composer.tsx::addFiles`. | Fixed in Round 5 (`cdcfb7b`) |
| C-04 | **Medium** | Composer textarea auto-resize is not stable across conversation switches/window resizes and can collapse mid-stream. | `Composer.tsx` resize effect. | Fixed in Round 5 (`cdcfb7b`) |
| C-05 | **Medium** | Send/stop/retry affordances and streaming indicator can be ambiguous; stopped/error/attachments states need clearer hierarchy. | `ChatView.tsx`, `MessageItem.tsx`. | Fixed in Round 6 (`1338d89`) |
| C-06 | **Medium** | Copy failure/error state and retryable message detection are minimal. | `MessageItem.tsx`, `useChatController.ts` `retryableMessageIds`. | Fixed in Round 6 (`1338d89`) |
| C-07 | Verified | Enter sends, Shift+Enter inserts newline, Ctrl+K focuses composer, paste/drag-drop wired, stop cancels run. | `Composer.tsx`, `useChatController.ts`. | Keep; add regression tests |
| C-08 | Verified | User/assistant strings are valid UTF-8; earlier mojibake was a PowerShell console rendering artifact. | `read`/`rg` on source files. | Note in round log |

## 3. Dash mascot and states

| ID | Severity | Finding | Evidence (baseline) | Disposition |
|----|----------|---------|---------------------|-------------|
| D-01 | **High** | Activity mapping only distinguishes `working` vs `thinking`; Idle/Reading/Waiting/Needs user/Error/Takeover/Completed are not represented as distinct Dash feels. | `ChatView.tsx`, `Dash.tsx` state selection; `src/lib/dash/rig.ts`. | Fixed in Round 8 |
| D-02 | **Medium** | Dash visual identity (proportions, antenna hook, eyes/gaze/blink, colors/shading, entry/exit) must be verified against Android `Dash.kt`; Windows canvas is a port, not proven pixel-identical. | `Dash.tsx` vs Android `Dash.kt`. | Improved in Round 8; visual pixel parity remains manual acceptance |
| D-03 | **Medium** | Take Control/driving state does not change Dash expression; completion/error transitions are abrupt. | `Dash.tsx`, `App.tsx`. | Fixed in Round 8 |
| D-04 | Verified | `DashMark.tsx` already uses the literal Android `ic_logo.xml` path geometry. | `DashMark.tsx`. | Keep |

## 4. Brand assets

| ID | Severity | Finding | Evidence (baseline) | Disposition |
|----|----------|---------|---------------------|-------------|
| B-01 | **High** | Icon pipeline (`scripts/generate-brand-icons.py`) manually re-draws coordinates with Pillow instead of parsing the authoritative Android XML vectors. Drift risk for gradients/alpha/proportions. | `scripts/generate-brand-icons.py`; Android `ic_logo.xml`, `ic_launcher_foreground.xml`, `ic_launcher_background.xml`. | Fixed in Round 9 |
| B-02 | **Medium** | Need to verify ICO/PNG sizes, sidebar/window/taskbar/shortcut/installer icon mapping and visible theme tint. | `src-tauri/tauri.conf.json`, `src-tauri/icons/`, `public/droid-icon.*`. | Automated checks added in Rounds 17–18 (generator `--check`, bundle icon config, installed shortcut target/icon); visual shell check remains manual |
| B-03 | Verified | Animated Dash is canvas-rendered and is not replaced by a static PNG. | `Dash.tsx`. | Keep |

## 5. CUA runtime lifecycle, lease, control-state, edge glow

| ID | Severity | Finding | Evidence (baseline) | Disposition |
|----|----------|---------|---------------------|-------------|
| U-01 | **Critical** | Every tool call spawns a new `cua-driver mcp --legacy-mcp` process, performs handshake, runs one call, then kills the process tree. This can destroy driver session/overlay state between calls and adds seconds of latency per action. | `cua.rs::CuaController::call_tool`, `run_mcp_call`. | Fixed in Round 10 (persistent owned MCP session with lifecycle + restart) |
| U-02 | **Critical** | No task-scoped exclusive lease: no owner run/conversation/runId tracking, no per-action/overall TTL, no overlap guard, no cleanup on cancel/crash. | `cua.rs` has only a `call_lock` mutex and global `suspended` bool. | Fixed in Rounds 10–12; idle TTL and background expiry added in Rounds 19–20 |
| U-03 | **High** | `control-state` emits `active:true` and `active:false` around each call, producing per-call glow instead of whole desktop task. | `broker.rs::execute_desktop_control`. | Fixed in Round 11 |
| U-04 | **High** | Frontend ignores `runId`, `conversationId`, ordering and stale/delayed events; a late `active:false` from an earlier call clears glow during an active later call. | `App.tsx` listener lines 119–126; `layoutClass` lines 262–268. | Fixed in Round 11 |
| U-05 | **High** | Take Control only sets `suspended` and kills the current process; it does not cancel the active Pi run, deny pending approvals, or block queued actions with structured state. | `pi_runtime.rs::cua_take_control`; `cua.rs::take_control`. | Fixed in Round 12 |
| U-06 | **High** | Hangs/timeouts are partly instrumented but not end-to-end: no driver readiness handshake budget split, no per-action vs lease timeout distinction, limited diagnostics for dispatch/response/verification/cleanup. | `cua.rs::wait_for_response` (20s init, 90s call), broker HTTP timeout 240000ms. | Fixed in Rounds 13, 19–20 (idle TTL, expiry diagnostics, background sweeper) |
| U-07 | **High** | Agent cursor / overlay lifecycle is not tracked: it is assumed to come from the per-call process, so killing the process each call guarantees overlay teardown each call. | `cua.rs` process termination per call. | Fixed architecturally by Round 10; real overlay visibility is **Blocked** (manual interactive acceptance) |
| U-08 | **Medium** | Errors are generic strings ("Could not start the CUA driver.", "Timed out…") without stage/action metadata or explicit refusal reasons. | `cua.rs`, `broker.rs`. | Fixed in Round 13 |
| U-09 | **Medium** | No automatic background→foreground switching exists (good), but policy claims should be locked with tests. | `broker.rs::desktop_control_policy`. | Keep; extend tests |
| U-10 | **Blocked** | Interactive session CUA GUI validation (Notepad type/verify/end) requires runner preflight proving Session 1+, WinSta0, active input desktop. Hosted runners cannot prove this. | CI environment constraint. | Manual acceptance / preflight-gated test |

## 6. Errors, accessibility, responsive, performance, installer

| ID | Severity | Finding | Evidence (baseline) | Disposition |
|----|----------|---------|---------------------|-------------|
| A-01 | **Medium** | Sidebar row actions need full keyboard access, focus trap compatibility, Escape/outside-click, and ARIA menu semantics. | `Sidebar.tsx` focus trap selector; no menu. | Fixed in Round 2 |
| A-02 | **Medium** | Composer/sidebar responsive sizing at compact widths needs verification after adding row menus and per-chat drafts. | `global.css` media queries. | Fixed in Rounds 2, 6 |
| A-03 | **Low** | Error copy consistency across chat/broker/CUA/brand. | Mixed strings. | Addressed in Rounds 7, 13 |
| P-01 | Verified | Hosted CI exists for lint/typecheck/Vitest, Pi adapter tests + mock-provider E2E, Rust fmt/Clippy/tests, audits, NSIS build + smoke install. | `.github/workflows/*`. | Reused every round |
| P-02 | **Blocked** | Target-hardware performance (i5-3470, 12 GB RAM, Quadro K620 2 GB, HDD, Windows 10 IoT Enterprise LTSC 21H2), installed WebView2 clipboard/image paste, real paid providers, UAC/elevation behavior cannot be measured here. | Environment constraint. | Manual acceptance list |

---

## 7. Expanded product-quality recovery (Round 21)

| ID | Severity | Finding | Evidence (baseline) | Disposition |
|----|----------|---------|---------------------|-------------|
| R-01 | **Critical** | CUA lease was renewed only when the owning run dispatched another action, so legitimate model thinking/streaming/waiting >90 s could expire ownership, while abandoned/crashed runs were cleaned up through the same generic idle path. | `cua.rs` idle TTL, Round 19–20 sweeper. | Fixed in Round 21: runtime-owned `heartbeat_cua_lease` verifies active run identity/still-running/not-cancelled/lease ownership, renews deadline only, and cleanup emits explicit terminal reasons; immediate Take Control revocation preserved. Live interactive-driver validation remains manual. |
| R-02 | **High** | Settings lacked a versioned, scalable appearance/configuration center; appearance controls, presets, reset/validation/unsaved feedback and sidebar width persistence were absent. | `settings.rs` flat v1 schema; single-panel `SettingsModal.tsx`. | Fixed in Round 21: v2 nested `appearance` with frontend + Rust v1 migration, 14-section responsive center, editable presets, full persistence/validation/feedback, honest read-only domains, persisted 220–360 px sidebar resize. |
| R-03 | **High** | Home/empty-conversation experience, sidebar hierarchy and chat/composer entrance motion were inconsistent; remounts/flash and layout jumps risked breaking streaming stability. | `ChatView.tsx`, `Dash.tsx`, `Sidebar.tsx`, `Composer.tsx`, `MessageItem.tsx`, `global.css`. | Fixed in Round 21: unified Welcome, stable mascot/composer/message identity, layout-reserving opacity/translate entrances, shared lightweight motion runtime, Sidebar brand/groups/footer/resizer, opt-in blur tokens and reduced-motion override. |
| R-04 | **Medium** | Brand validation relied on XML/SVG checks without verifying generated PNG raster dimensions/signatures or multi-size ICO directory entries. | `scripts/generate-brand-icons.py --check`, CI brand list. | Fixed in Round 21: stdlib PNG/ICO validation (16/24/32/48/64/128/256) in generator check and hosted CI. Installed shell visual scale-factor inspection remains manual. |
| R-05 | **Medium** | Genuine before/after screenshots for 29 UI states, live cursor overlay, real hardware/WebView2/provider/UAC acceptance cannot be produced or proven by hosted CI. | Environment constraint (no interactive desktop/browser visual session on hosted runner). | **Blocked / manual acceptance**; explicitly unverified and not claimed complete. |

---

## 8. Android mascot and launcher icon restoration (Round 22)

| ID | Severity | Finding | Evidence (baseline) | Disposition |
|----|----------|---------|---------------------|-------------|
| D-05 | **High** | Windows Dash used an approximate port: rig/draw formulas, spring set, life layer, gestures and entry transitions differed from Android `Dash.kt`; Welcome showed HAPPY forever and did not return to IDLE after the Android 1400 ms greeting. | `src/lib/dash/rig.ts`, old `Dash.tsx`, `ChatView.tsx` Welcome, Android `Dash.kt`/`Home.kt`. | Fixed in Round 22: full `DashRig` and Canvas2D `drawDash` port; stable single canvas/rAF loop; fresh HAPPY mount enters Android hop; Welcome returns to IDLE after 1400 ms and restarts for a new session on the same canvas; reduced motion settles statically. Interactive animation smoothness/lifecycle remains **manual acceptance**. |
| D-06 | **Low** | Android originals were partially copied under `brand/android/` without mascot code, provenance hashes or extraction method. | `brand/android/` old copies. | Fixed in Round 22: untouched originals (`Dash.kt`, `Home.kt`, launcher/logo/splash/mono XMLs, adaptive descriptor, `tools/icons.py`) at upstream paths under `src/assets/mascot/android/` with `README.md`, `SOURCE.md`, `SHA256SUMS.txt`; old folder removed. |
| B-04 | **High** | Windows executable/installer/shortcut icon was not guaranteed to be the exact Android launcher smiling face; old manual/vector conversion was not the shared source of truth. | `src-tauri/icons/`, `public/droid-icon.*`, `scripts/generate-brand-icons.py`. | Fixed in Round 22: 1024×1024 RGBA master rendered from exact Android launcher SVG, official Tauri CLI 2.13.1 generates 32/128/128@2x PNG + 16/24/32/48/64/256 RGBA ICO, `icon.png`/`public/droid-icon.png` master copies, bundle icon list updated, NSIS `installerIcon`/`uninstallerIcon` set to `icons/icon.ico`, generator `--check` and hosted CI verify assets plus setup/installed EXE/uninstaller/shortcut icon pixel samples. Shell scale-factor/visual icon acceptance remains **manual**. |
| B-05 | **Medium** | No automated check read icon pixels from the built setup EXE, installed app EXE, NSIS uninstaller or shortcuts. | `.github/workflows/ci.yml`. | Improved in Round 22: hosted Windows step extracts associated icons and checks Android periwinkle field and light body samples on setup EXE, installed EXE, uninstaller and Start Menu/Desktop shortcuts. Interactive taskbar/title-bar/UAC icon visuals remain **manual**. |

---

## Severity summary at baseline

- Critical: S-01, U-01, U-02 (3)
- High: S-02, S-03, S-04, S-05, C-01, C-02, C-03, D-01, B-01, U-03, U-04, U-05, U-06, U-07 (14)
- Medium: S-06, S-07, S-08, S-09, C-04, C-05, C-06, D-02, D-03, B-02, U-08, U-09, A-01, A-02 (14)
- Low: S-10, A-03 (2)
- Blocked: U-10, P-02 (2)

All non-blocked findings above were implemented across Rounds 1–21: Rounds 1–13 cover the baseline findings,
Rounds 14–16 accessibility/regression/failure-surfacing polish, Rounds 17–18 brand and installer CI verification,
Rounds 19–20 CUA idle-lease expiry and background sweeper reliability, and Round 21 the expanded recovery items
(R-01..R-04). Blocked items (U-07 overlay visibility, U-10 interactive CUA, P-02 hardware/WebView2/provider/UAC
acceptance, and R-05 screenshot/live visual acceptance) remain explicitly unverified; hosted CI validates code and
builds only and does not prove interactive CUA/cursor or visual behavior.
