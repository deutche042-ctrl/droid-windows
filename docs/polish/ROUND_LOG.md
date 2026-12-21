# Droid for Windows — Polish Round Log

Workspace: `C:\Users\Mahmoud\Desktop\droid-windows`
Baseline: `product-recovery/stage-2-3-runtime-tools` @ `c3efa2bfefe080c2e1d6f40b0bafcd64af019d5c`
Polish branch: `product-polish/stage-4-polish` (stacked; `main` and PR #4 untouched)
Validation: GitHub-hosted `windows-2025` CI only. No local builds/tests/toolchains.
Android reference: read-only clone at `%TEMP%\droid-android11-ref` @ `345d42c`.

## Round 0 — Baseline audit (documentation)

- Inspected Android `Store.kt`, `Home.kt`, `Dash.kt`, drawable XMLs and key Windows sources
  (`App.tsx`, `Sidebar.tsx`, `ChatView.tsx`, `Composer.tsx`, `MessageItem.tsx`, `useChatController.ts`,
  `hostService.ts`, `ipc.ts`, `types.ts`, `format.ts`, `store.rs`, `chat_ipc.rs`, `broker.rs`, `cua.rs`,
  `pi_runtime.rs`, `Dash.tsx`, `DashMark.tsx`, `rig.ts`, `global.css`, brand script/config).
- Created `docs/polish/IMPROVEMENT_LEDGER.md`, `docs/polish/ANDROID_PARITY_MATRIX.md`,
  `docs/polish/ROUND_LOG.md`.
- Confirmed source strings are clean UTF-8 (earlier mojibake was PowerShell console output only).
- No source changes in this round (audit only; does not count toward the 20 implementation rounds).

## Round map

| Round | Theme | Ledger IDs |
|---|---|---|
| 1 | Session model/store/IPC: rename, pin, archive, delete, session cleanup, manual rename flag | S-01, S-02, S-05, S-09 |
| 2 | Sidebar: row menu (right-click, hover/focus three-dot), inline rename, archived section, confirmation, keyboard, title sync, search | S-03, S-04, S-06, S-07, S-08, S-10, A-01, A-02 |
| 3 | Session regression coverage: Rust store tests, frontend hostService/controller/Sidebar tests, hosted CI; fmt/clippy fixes | S-01..S-09 |
| 4 | Chat scroll/layout audit and fix: eliminate first-assistant-message upward jump while keeping animation | C-01 |
| 5 | Composer per-conversation drafts, stale-closure attachment fix, stable textarea sizing, responsive | C-02, C-03, C-04 |
| 6 | Message hierarchy: streaming/stopped/error/copy/retry/attachments polish + tests | C-05, C-06 |
| 7 | Hosted CI stabilization and dependency-audit speedup | P-01 |
| 8 | Dash: Android-informed visuals + full state mapping (idle/thinking/reading/working/typing/waiting/needs you/error/takeover/completed) | D-01, D-02, D-03 |
| 9 | Brand: XML-driven icon pipeline (literal Android vectors), icon outputs/config verification | B-01, B-02 |
| 10 | CUA persistent MCP session runtime + owned process tree + session recovery | U-01, U-07 |
| 11 | CUA exclusive task lease + whole-task control-state/edge glow + frontend runId/stale event filtering | U-02, U-03, U-04 |
| 12 | Take Control: cancel active run, revoke lease, deny approvals, block queue, visible state; no silent resume | U-05 |
| 13 | CUA timeouts, instrumentation, structured errors, cleanup/crash recovery tests | U-06, U-08, U-09 |
| 14 | Frontend accessibility/responsive pass (keyboard, focus, ARIA, compact widths, reduced motion) | A-01, A-02, A-03 |
| 15 | Regression consolidation: CUA status and App control-state tests | U-02..U-06 |
| 16 | Desktop-control failure surfacing and diagnostics UX | A-03, U-08 |
| 17 | Brand generator parses Android dimension units; `--check` pipeline stabilized | B-01 |
| 18 | Hosted CI brand asset, installer metadata/checksum and Start Menu shortcut verification | B-02, P-01 |
| 19 | CUA lease idle TTL, expiry events and diagnostics | U-02, U-06 |
| 20 | Background idle-lease sweeper for whole-task glow | U-02, U-06 |
| 21 | Expanded product-quality recovery: CUA active-run heartbeat, v2 Settings center, Sidebar/Welcome/motion polish, brand raster/ICO validation | U-02, U-06, B-02, P-01, A-02 |
| 22 | Exact Android Dash animation port (rig/draw/greeting lifecycle) and Android launcher face as the single Windows icon source from committed originals | D-02, D-05, B-02, B-04, P-01 |

---

## Execution entries

(Each completed round is appended with changed files, commit SHA, hosted CI run/job results, and unverified claims.)

### Round 1 — Session model and mutation APIs (`0adcba7`)

- **Implemented:** persisted `named` and `archived` flags with serde defaults; `rename`, `set_pinned`,
  `archive`, and `delete` conversation APIs; auto-title respects manual rename; delete removes Pi session
  mapping, uploads directory and workspace directory, and is rejected while the conversation has an active run.
- **Files:** `src-tauri/src/store.rs`, `src-tauri/src/chat_ipc.rs`, `src-tauri/src/pi_runtime.rs`,
  `src/lib/chat/types.ts`, `src/lib/chat/hostService.ts`, `src-tauri/src/main.rs` / command registration.
- **Coverage:** Rust store/session tests and TypeScript host-service tests added; hosted CI green before Round 2.
- **Unverified:** no interactive installed-app session-management test; covered by unit tests only.

### Round 2 — Sidebar row actions, inline rename, archived section, delete confirmation (`dc306e5`)

- **Implemented:** hover/focus three-dot menu and right-click context menu with Escape, outside-click and
  focus return; inline rename with Enter/Escape/blur handling; pin/unpin, archive/unarchive, collapsible
  Archived section and confirmation dialog for delete; header/sidebar title sync; search includes archived
  state; menu positioning clamped to viewport.
- **Files:** `src/components/Sidebar.tsx`, `src/App.tsx`, `src/lib/chat/useChatController.ts`,
  `src/lib/format.ts`, `src/styles/global.css`, related tests.
- **Coverage:** Sidebar component tests and controller tests added; hosted CI green before Round 3.
- **Unverified:** interactive right-click/focus UX not exercised on a physical desktop.

### Round 3 — Session regression coverage and Rust fmt/clippy fixes (`4594f23`, `ffca68c`)

- **Implemented:** added regression tests covering session rename/pin/archive/delete lifecycle, sidebar
  keyboard and focus behavior, title sync and active-run guard; fixed rustfmt and Clippy findings in the
  session store changes.
- **Files:** Rust tests, `src/components/Sidebar.test.tsx`, `src/lib/chat/useChatController.test.ts`,
  `src/lib/chat/hostService.test.ts`, `src-tauri/src/store.rs`, `src-tauri/src/chat_ipc.rs`.
- **Coverage:** hosted CI Rust fmt/Clippy/tests and frontend lint/typecheck/tests green.
- **Unverified:** manual deletion against a large production session store not tested.

### Round 4 — Chat scroll anchoring and compact-message layout (`b7a34f6`)

- **Implemented:** replaced forced `scrollTop = scrollHeight` effects with a layout-effect anchor that sets
  `scrollTop = max(0, scrollHeight - clientHeight)`; removed `.message--compact` negative top margin and set
  `overflow-anchor: none` on the message list, eliminating the initial assistant-message upward jump while
  keeping entry animation.
- **Files:** `src/components/ChatView.tsx`, `src/styles/global.css`, chat scroll tests.
- **Coverage:** frontend tests added for scroll anchoring/rendering; hosted CI green.
- **Unverified:** long streaming transcripts with real provider latency remain manual/performance acceptance.

### Round 5 — Per-conversation composer drafts, serialized attachments, stable textarea (`cdcfb7b`)

- **Implemented:** drafts and attachments keyed by `draftKey` (`selectedConversationId ?? "new"`) with a
  ref-backed store; serialized `processFiles` so concurrent picker/drop/paste batches cannot clobber earlier
  chips; layout-effect textarea auto-resize clamped to 52–168 px plus window resize listener.
- **Files:** `src/components/Composer.tsx`, `src/components/ChatView.tsx`, `src/styles/global.css`,
  `src/components/Composer.test.tsx`.
- **Coverage:** composer and chat tests added; hosted CI green.
- **Unverified:** real WebView2 clipboard image paste/drag-drop from Explorer is manual acceptance.

### Round 6 — Message state hierarchy and streaming/stopped indicators (`1338d89`)

- **Implemented:** streaming message uses `typing-dots` instead of a nested Dash; stopped chip has a
  `StopIcon` and `role="status"`; ChatView no longer groups streaming/stopped/error assistant rows; composer
  gained busy hints and button titles (without duplicate `role="status"`); removed obsolete
  `.message__streaming-dash`; copy failure and retry detection polished.
- **Files:** `src/components/MessageItem.tsx`, `src/components/ChatView.tsx`, `src/components/Composer.tsx`,
  `src/styles/global.css`, related tests.
- **Coverage:** unit tests for streaming/stopped/error and copy/retry paths; hosted CI green.
- **Unverified:** visual polish of animated message transitions not inspected in a running GUI.

### Round 7 — Hosted CI stabilization and dependency-audit speedup (`6e2e464`)

- **Implemented:** `security` job downloads checksum-verified prebuilt `cargo-audit` 0.23.0 and `cargo-deny`
  0.21.0 instead of compiling them; workflow concurrency cancels superseded PR/non-main runs.
- **Files:** `.github/workflows/ci.yml`.
- **Coverage:** all hosted CI jobs re-ran green with the new setup; later Rust fixes no longer wait on slow
  audit tool builds.
- **Unverified:** none beyond hosted CI behavior; local workflows intentionally untouched.

### Round 8 — Dash Android feel/state parity (`35c0809`)

- **Implemented:** extended `rig.ts` to all 26 Android `Feel`s with `feelByName`/`feelForChatState`/
  `feelForAgentState` mapping; added listening `pulse`, typing `caret` scan, asleep breath frequency 0.16,
  `beat()`, resting check via `!shows.pulse`; excluded `asleep` from rig poke; error avatar uses `"confused"`.
- **Files:** `src/lib/dash/rig.ts`, `src/components/Dash.tsx`, `src/components/MessageItem.tsx`,
  `src/components/ChatView.tsx`, dash tests.
- **Coverage:** rig/state-mapping tests added; hosted CI green.
- **Unverified:** pixel-level animation parity against Android `Dash.kt` remains manual visual acceptance.

### Round 9 — Brand assets generated literally from Android vector XML (`54bcc32`)

- **Implemented:** vendored authoritative Android vector XMLs under `brand/android/`; rewrote
  `scripts/generate-brand-icons.py` to parse literal pathData, gradients and alphas (with `--check` mode that
  needs no Pillow); generated `public/droid-icon.svg` and `public/droid-logo.svg` from the XML with verbatim
  path data and matching viewBoxes (`0 0 108 108`, `0 0 24 24`).
- **Files:** `brand/android/`, `scripts/generate-brand-icons.py`, `public/droid-icon.svg`,
  `public/droid-logo.svg`, icon config/tests.
- **Coverage:** brand generator check and asset tests run in hosted CI; green.
- **Unverified:** installed icon/shortcut appearance at every Windows shell scale is manual visual acceptance.

### Round 10 — Persistent Rust-owned CUA MCP driver session (`0627b42`)

- **Implemented:** `CuaSession` keeps one `cua-driver mcp --legacy-mcp` child per task inside a Job Object;
  handshake once (20 s init, 90 s call); transport failure closes the session and marks it fatal so the next
  call restarts cleanly; driver-level JSON-RPC/isError stays non-fatal; `close()` terminates the tree, drops
  stdin, kills/waits the child, joins reader threads; `CuaController` Drop shuts down; status reports
  `sessionActive`, `sessionsStarted`, `restarts`, `calls`.
- **Files:** `src-tauri/src/cua.rs`, `src/lib/settings.ts`, tests.
- **Coverage:** Rust session lifecycle/crash-recovery tests; hosted CI green.
- **Unverified:** real agent cursor overlay visibility remains blocked on interactive session evidence.

### Round 11 — Task-scoped exclusive lease and whole-task control state (`c370736`)

- **Implemented:** `ControlLeaseInfo`/`LeaseOutcome` enforce one owner per run+conversation; same-task
  reacquire is idempotent, other tasks receive a structured busy error, empty ids are rejected;
  `release_task_lease`/`take_control` shut down the driver session and advance a monotonic `control_seq`;
  broker acquires the lease before dispatch and emits `control-state` active:true once per task with
  `runId`/`conversationId`/action/seq; run end and shutdown release and emit active:false; frontend reducer
  filters stale seq, foreign-run false events and events while suspended.
- **Files:** `src-tauri/src/cua.rs`, `src-tauri/src/broker.rs`, `src-tauri/src/pi_runtime.rs`,
  `src-tauri/src/chat_ipc.rs`, `src/App.tsx`, `src/lib/controlState.ts`, types/tests.
- **Coverage:** Rust lease/policy/sequence tests and frontend reducer tests; hosted CI green.
- **Unverified:** live glow sequence during a physical multi-step desktop task remains manual.

### Round 12 — Take Control cancels active run and blocks sends (`63a633a`, `b6f03a0`)

- **Implemented:** `ApprovalManager::deny_all`; `cua_take_control` revokes the lease, denies pending
  approvals, cancels the active Pi run and waits up to 5 s for confirmation (force-kills tree otherwise),
  emits suspended control-state with seq; send_message rejects while suspended; topbar shows
  "You have control" + Return control; starter cards and composer disabled with explicit hints; CSS for chip
  and disabled cards; rustfmt fix.
- **Files:** `src-tauri/src/broker.rs`, `src-tauri/src/pi_runtime.rs`, `src-tauri/src/chat_ipc.rs`,
  `src-tauri/src/cua.rs`, `src/App.tsx`, `src/components/ChatView.tsx`, `src/components/Composer.tsx`,
  `src/styles/global.css`, tests.
- **Coverage:** Rust take-control cancel/deny/block test and frontend Composer/ChatView tests; hosted CI green.
- **Unverified:** live cancellation and Take Control visuals with a real running desktop task are manual.

### Round 13 — Structured CUA errors, timeout budgets and diagnostics (`cd2c2d9`, `fed0e8a`)

- **Implemented:** typed `CuaCallError` with stage/code/message/fatal and rendered text
  `CUA error [{code}] during {stage} (action={action}): {message}`; classified handshake/dispatch/timeout/
  write/disconnected/rejected/session-closed/driver-error/unsupported-action/suspended failures; redacted
  error text through `logging::redact`; added `timeouts`, `lastCall` and `lastError` status; guard restarts
  dead sessions; `WaitFailure`; rustfmt fix.
- **Files:** `src-tauri/src/cua.rs`, `src-tauri/src/broker.rs`, `src/lib/settings.ts`, tests.
- **Coverage:** Rust failure-stage/timeout/recovery tests and settings status tests; hosted CI green.
- **Unverified:** exact real driver timeout behavior beyond hosted unit doubles remains manual.

### Round 14 — Accessibility, responsive and reduced-motion hardening (`9527e9f`)

- **Implemented:** `ApprovalModal` traps Tab/focus while busy, ignores Escape while busy, uses
  `tabIndex={-1}`, `aria-describedby`, marks sibling regions `inert` while open and restores previous focus;
  interactive `Dash` canvas is `tabIndex=0` with Enter/Space activation and focus-visible styling; compact
  topbar hides subtitle/control-chip under 560 px; global reduced-motion override.
- **Files:** `src/components/ApprovalModal.tsx`, `src/components/Dash.tsx`, `src/styles/global.css`,
  tests.
- **Coverage:** ApprovalModal/Dash/global CSS tests added; hosted CI green.
- **Unverified:** keyboard/screen-reader usability in installed WebView2 is manual acceptance.

### Round 15 — CUA status and App control-state regression consolidation (`54a938d`)

- **Implemented:** added `settings.test.ts` coverage for full CUA diagnostics payload and control seq values;
  new `App.control.test.tsx` covers control-state events, foreign-run stop filtering, Take Control
  suspension, stale seq filtering and Return control through mocked Tauri listen/invoke.
- **Files:** `src/lib/settings.test.ts`, `src/App.control.test.tsx`.
- **Coverage:** frontend unit tests; hosted CI on successor commit.
- **Unverified:** mocked Tauri bridge only; real IPC validated through Rust tests/installed smoke, not UI e2e.

### Round 16 — Desktop-control failure surfacing and diagnostics UX (`403f180`)

- **Implemented:** topbar Take Control / Return control IPC failures now show a `role="alert"`
  `.control-error` with explicit prefix without faking suspension; Desktop control settings clear stale
  notices on action, show `lastError.message` as an error alert, and render session/actions/timeouts/restarts/
  lease/last-call diagnostics; Runtime diagnostics warns when `logWritable` is false; CSS and tests for all
  new states, including App-level failed Take Control.
- **Files:** `src/App.tsx`, `src/App.control.test.tsx`, `src/components/SettingsModal.tsx`,
  `src/components/SettingsModal.test.tsx`, `src/styles/global.css`.
- **Coverage:** Vitest coverage added in the same commit; validated on hosted CI run
  `50730037203` (https://github.com/deutche042-ctrl/droid-windows/actions/runs/50730037203).
- **Unverified:** live visual appearance of alerts/diagnostics at all zoom/responsive widths is manual.

### Round 17 — Brand generator parses Android dimension units (`60637a1`)

- **Implemented:** added `parse_dimension(value, default)` to `scripts/generate-brand-icons.py`, stripping
  Android `dip`/`dp`/`px`/`sp` suffixes before numeric parsing for width/height/viewports/strokeWidth; fixed
  `--check` so the literal Android XML brand pipeline passes in CI.
- **Files:** `scripts/generate-brand-icons.py`.
- **Coverage:** hosted workflow runs the generator `--check`; validated on hosted CI run
  `50730037203` (https://github.com/deutche042-ctrl/droid-windows/actions/runs/50730037203).
- **Unverified:** installed icon rendering at Windows shell scale factors remains manual visual acceptance.

### Round 18 — Hosted CI brand asset and installer verification (`287308d`, with `0c851b8`)

- **Implemented:** `.github/workflows/ci.yml` verifies required brand assets/non-empty files, runs the
  generator `--check`, validates `tauri.conf.json` bundle icon references, verifies `SHA256SUMS.txt`
  against the built installer hash, checks installed exe `ProductName`/`FileVersion`, and checks the
  Droid Start Menu shortcut target/icon after NSIS install.
- **Files:** `.github/workflows/ci.yml`.
- **Coverage:** every validation runs on GitHub-hosted `windows-2025` in the build job; validated on
  hosted CI run `50730037203` (https://github.com/deutche042-ctrl/droid-windows/actions/runs/50730037203),
  producing artifact `droid-windows-x64-nsis` with `Droid_0.1.0_x64-setup.exe` (43,657,742 bytes,
  SHA-256 `88a3aa9a34b09bd3c9512b86fbb267989dacc066270e912161e021f4895a83a3`, matching bundled
  `SHA256SUMS.txt`).
- **Unverified:** UAC/elevation and target-hardware installer experience remain manual acceptance.

### Round 19 — CUA lease idle TTL, expiry events and diagnostics (`d20ac67`)

- **Implemented:** task-scoped lease now has a 90 s idle TTL (`DEFAULT_LEASE_IDLE_TTL`), monotonic
  `lease_id`, `created_at_ms`, `last_activity_ms`, `expires_at_ms`; same-owner reacquire renews the deadline
  without changing the lease id; `expire_idle_lease()` uses `call_lock.try_lock()` so in-flight actions are
  not torn down, shuts down the task-scoped driver session and rotates the control sequence; broker, status
  and read-turn paths emit `{active:false, suspended:false, expired:true, runId, conversationId, seq}`;
  settings diagnostics show remaining expiry seconds; frontend reducer and settings fixtures cover expiry.
- **Files:** `src-tauri/src/cua.rs`, `src-tauri/src/broker.rs`, `src-tauri/src/pi_runtime.rs`,
  `src/lib/controlState.ts`, `src/lib/controlState.test.ts`, `src/lib/settings.ts`,
  `src/lib/settings.test.ts`, `src/components/SettingsModal.tsx`.
- **Coverage:** Rust tests `idle_lease_expires_releases_owner_and_rotates_sequence` and
  `lease_renewal_refreshes_idle_deadline_without_changing_lease_id`; frontend control-state and settings
  tests; validated by the final hosted CI run after push.
- **Unverified:** real 90 s idle expiry against the live CUA driver in an interactive desktop session is
  manual acceptance.

### Round 20 — Background idle-lease sweeper for whole-task glow (`c62e591`)

- **Implemented:** `PiRuntime::initialize` starts a named background watcher (1 s interval, `Weak`
  reference so it exits with the runtime) that calls the shared `sweep_idle_cua_lease` helper. Expiry now
  emits the terminal `control-state` event even when the agent is quiet and settings are closed; status
  and read-turn paths use the same helper to avoid divergent expiry behavior.
- **Files:** `src-tauri/src/pi_runtime.rs`.
- **Coverage:** Rust regression `lease_sweeper_expires_idle_cua_lease_once` verifies single expiry, owner
  details, monotonic sequence and lease clearing; validated by the final hosted CI run after push.
- **Unverified:** visual clearing of the window edge glow on an installed interactive desktop is manual.

### Round 21 — Expanded product-quality recovery (`a5cb33b`..`249a392`)

- **Implemented:**
  - **CUA lifecycle:** added runtime-owned `heartbeat_cua_lease` tied to the active Pi run, verifying run
    identity, still-running/not-cancelled state and lease ownership; heartbeats renew only the deadline
    (`last_heartbeat_ms`) during legitimate thinking/streaming/waiting and never alter `actions` or `lease_id`.
    Cleanup emits terminal `control-state` reasons (`cancelled`, `crashed`, `abandoned`, `owner_mismatch`,
    `lease_invalid`, `idle_timeout`); immediate Take Control revocation and background-first delivery with no
    foreground retry after refusal are preserved. Regression tests cover >90 s inter-action heartbeats,
    wrong-run/concurrent/failed/cancelled/crashed cleanup and Take Control.
  - **Settings center:** versioned schema v2 with nested `appearance`; backward-compatible v1 flat-theme
    migration in both frontend and Rust host without losing permissions/workspaces/thinking/attachments;
    14-section responsive Settings center (Appearance plus General, Startup, Providers/Models,
    Agent/Permissions, Computer Use, Memory & Data, Voice/Notifications, Accessibility, Privacy, Updates,
    Runtime/Diagnostics, About). Appearance presets are editable value copies, not locked controls; every
    exposed control persists/restores; Save/Cancel/Reset, validation, unsaved indicator and success/error
    feedback are covered. Unimplemented domains are honest read-only/informational sections. Sidebar resize
    (pointer + keyboard, clamp 220–360) persists `appearance.sidebarWidth`.
  - **Welcome, Sidebar and motion:** unified Home/empty-conversation Welcome experience with stable mascot,
    composer and message IDs across rerenders/streamed text; opacity/translate entrances preserve final
    layout without height/position snap; single shared motion runtime (`src/lib/motion.ts`) drives CSS
    attributes and Dash without adding a motion library or duplicate rAF loops; Sidebar has animated Dash
    brand header, primary New Chat/Search, Pinned/Recent/Archived groups, existing accessible context menu,
    stable footer and resizer. Appearance CSS uses data attributes/tokens; blur is opt-in via
    `data-enable-blur`; reduced-motion override remains last. The flagged outdated Chrome-like widget was not
    replaced because its exact component/DOM was not identified; Radix was not added.
  - **Brand and hosted validation:** deterministic conversion from authentic Android vectors only (no
    AI-generated imagery; sources/licences documented in `brand/README.md`); generator `--check` now parses
    and validates PNG dimensions/signatures and multi-size ICO directory entries (16/24/32/48/64/128/256
    in the old set; superseded in Round 22 by the official Tauri CLI ICO with 16/24/32/48/64/256), and CI
    checks the raster/ICO asset list before the installer build.
- **Files:** `.github/workflows/ci.yml`, `brand/README.md`, `scripts/generate-brand-icons.py`,
  `src-tauri/src/{broker,cua,pi_runtime,settings}.rs`, `src/App.tsx`, `src/App.control.test.tsx`,
  `src/App.test.tsx`, `src/components/{ChatView,ChatView.test,Composer,Dash,Dash.test,MessageItem,SettingsModal,SettingsModal.test,Sidebar,Sidebar.test}.tsx`,
  `src/lib/{motion,settings,settings.test,theme,theme.test}.ts`, `src/styles/global.css`,
  `src/styles/global.css.test.ts`.
- **Coverage:** hosted `windows-2025` run
  `50741684756` (https://github.com/deutche042-ctrl/droid-windows/actions/runs/50741684756) succeeded:
  repository checks, Pi adapter protocol tests (18 passed), frontend lint/typecheck/Vitest (23 files,
  195 tests passed) and production build, security/dependency audits, Rust fmt/Clippy/tests
  (`cargo test --workspace --locked`: 100 passed), and Windows NSIS installer build with brand/raster
  validation, installer checksum verification, installed exe metadata and Start Menu shortcut verification.
  Artifact `droid-windows-x64-nsis` (ID `17412933079`) contains `Droid_0.1.0_x64-setup.exe`
  (43,684,389 bytes, SHA-256 `f2c5598d1f72e8766086bfe951d385bc6c23c140397221ebfca2693dad13407d`,
  matching bundled `SHA256SUMS.txt`). Dependency review is skipped on push and runs on PRs.
- **Not verifiable in hosted CI / manual Windows acceptance required:** interactive CUA action against a live
  desktop session, real driver cursor overlay visibility/z-order/click-through/DPI, foreground-takeover
  visuals, UAC/UIPI/elevation behavior, >90 s live heartbeat during real model thinking, installed WebView2
  clipboard/image paste, real paid-provider calls, target-hardware performance, installed icon appearance at
  Windows shell scale factors (shortcut-arrow overlay is not a defect), and all 29 genuine before/after UI
  state screenshots. These remain unverified; no production-ready or visual-complete claim is made while they
  are outstanding.

### Round 22 — Exact Android Dash port and launcher-face icon

- **Implemented:**
  - **Untouched Android originals:** vendored `Dash.kt`, `Home.kt`, the launcher/logo/splash/monochrome
    vectors, adaptive descriptor and `tools/icons.py` byte-exactly from
    `deutche042-ctrl/droid-android11` @ `345d42c63c0235076f3a9ce1a7a80200e0c750f2` under
    `src/assets/mascot/android/` at their upstream relative paths, with `README.md`, `SOURCE.md` and
    `SHA256SUMS.txt`. The old `brand/android/` copies were removed after their references were updated.
  - **Mascot port:** `src/lib/dash/rig.ts` rewritten to match Android `DashRig` (all 23 damped springs plus
    `hop`, enter gestures, moves, gaze/blink/breath/glance life layer, call rings, taps, `settle`/`follow`/
    `poke`/`beat`/lifecycle); new `src/lib/dash/draw.ts` ports `drawDash`/`drawEye`/`drawCall`/`antenna`
    geometry, colours, gradients and shadows one-for-one from `Dash.kt` on Canvas2D. No new runtime
    dependency, remote URL or raster animation; offline and low-end friendly.
  - **Dash lifecycle:** `Dash.tsx` keeps one canvas and one rAF loop across renders and feel changes
    (quick frames per rAF, slow life ~30 fps), pauses when hidden/not intersecting and settles on resume,
    and with reduced motion settles statically without scheduling rAF. A fresh `happy` mount starts from
    IDLE and enters the Android hop so the greeting plays on initial launch/Home/New tab.
  - **Greeting parity with `Home.kt`:** unified Welcome now starts HAPPY on Home/new empty session and
    returns to IDLE after 1400 ms; a new session key restarts the 1400 ms greeting on the same mounted
    canvas without flicker/remount.
  - **Icon source of truth:** `scripts/generate-brand-icons.py` reads the new originals paths and renders
    the exact Android launcher SVG face to a 1024×1024 RGBA master
    `src-tauri/icons/droid-mascot-source.png`; the official Tauri 2 CLI pinned at
    `@tauri-apps/cli@2.13.1` generates `32x32.png`, `128x128.png`, `128x128@2x.png` (256 px) and
    `icon.ico` (16/24/32/48/64/256 32-bit RGBA). `icon.png` and `public/droid-icon.png` are master copies;
    non-Windows/unreferenced CLI outputs were removed. `tauri.conf.json` bundle icons list the 32/128/
    128@2x/ICO set, and NSIS `installerIcon`/`uninstallerIcon` both point at `icons/icon.ico` so the
    installer and uninstaller use the Android face instead of NSIS defaults. `brand/README.md` redirects to
    `src/assets/mascot/`.
  - **Checks:** generator `--check` validates master/sized PNGs are RGBA 8-bit at exact sizes, the ICO has
    the expected 16/24/32/48/64/256 entries with matching payloads, and the originals hashes/tauri config
    match. Hosted CI brand list updated and a new Windows step checks the icon resource pixels on the setup
    EXE, installed EXE, NSIS uninstaller and Start Menu/Desktop shortcuts.
- **Files:** `.github/workflows/ci.yml`, `brand/README.md`, `brand/android/` (deleted), `public/droid-icon.png`,
  `scripts/generate-brand-icons.py`, `src-tauri/icons/{droid-mascot-source.png,32x32.png,128x128.png,128x128@2x.png,icon.png,icon.ico}`,
  `src-tauri/tauri.conf.json`, `src/assets/mascot/**`, `src/components/{Dash.tsx,Dash.test.tsx,ChatView.tsx,ChatView.greeting.test.tsx}`,
  `src/lib/dash/{rig.ts,rig.test.ts,draw.ts,draw.test.ts}`, `src/lib/brand.test.ts`,
  `docs/polish/{ROUND_LOG.md,IMPROVEMENT_LEDGER.md,ANDROID_PARITY_MATRIX.md}`.
- **Local static/asset inspection (not a build):** `python scripts/generate-brand-icons.py --check` passed;
  Pillow inspection confirmed master 1024×1024 RGBA opaque full-bleed, resized PNGs matching master,
  ICO entries equal 32×32/original master 256 payload and 32-bit RGBA; `git diff --check` clean.
- **Coverage:** hosted `windows-2025` CI run `50766942433`
  (https://github.com/deutche042-ctrl/droid-windows/actions/runs/50766942433, run #81, commit
  `a9950d19b8db10dd9e51344491e04bab067dc5db`) completed with conclusion `success` in 9m 8s: repository
  checks, Pi adapter protocol tests, frontend lint/typecheck/Vitest and production build, security/dependency
  checks, Rust fmt/Clippy/tests, and the Windows NSIS installer build (including the new icon resource pixel
  verification on setup EXE, installed EXE, uninstaller and Start Menu/Desktop shortcuts) all passed.
  Artifact `droid-windows-x64-nsis` is reported as 41.7 MB with GitHub artifact digest
  `sha256:d0769ebf87b58a1dd8b6faa17b4cabc50d5daab2b9fb2a56a1903601babc6525`; the installer checksum
  (`artifacts/SHA256SUMS.txt`) was verified inside the successful Windows job. The first hosted run
  `50765311184` (commit `04cbace`) passed every job except the icon check, which exposed that Tauri 2.9+
  leaves the NSIS uninstaller on its default icon unless `uninstallerIcon` is set; `a9950d1` added explicit
  `installerIcon`/`uninstallerIcon` entries and re-ran green. No local builds/tests/typecheck/lint ran.
- **Unverified / manual Windows acceptance required:** interactive launch/Home/New tab/New session animation
  (Tests A–C), minimize/restore/navigation/session-switch/restart lifecycle (Test D), and actual shell/EXE/
  setup/installed shortcut/Start Menu/taskbar/native window/uninstaller icon appearance (Test E), including
  icon rendering at Windows scale factors and UAC/uninstaller GUI. Hosted CI can only verify source,
  resources and icon pixels, not visual animation smoothness or shell rendering.
