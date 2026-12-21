# Android → Windows Parity Matrix

Reference: `deutche042-ctrl/droid-android11` at `345d42c` (read-only clone).
Target: Droid for Windows `product-polish/stage-4-polish` (stacked on `product-recovery/stage-2-3-runtime-tools` / PR #4).

Status values: **Parity**, **Improved**, **Gap fixed**, **Gap**, **Blocked** (manual/interactive verification),
**N/A** (platform difference).

## 1. Conversation store and session behavior (`Store.kt`)

| Android behavior | Android source | Windows baseline | Status after polish | Notes |
|---|---|---|---|---|
| `Conv` has `pinned`, `named` (manual rename wins over `makeTitle`), `engine`, `sessionId`, attachments | `Store.kt` data model | Windows `Conversation` had only `pinned`; no `named`/`archived` | Gap fixed (Round 1) | Windows adds `archived` (requested feature; Android has no archive field) and `named` flag persisted with `#[serde(default)]` for backward compatibility. |
| `Store.rename` sets `named = true` | `Store.kt::rename` | No rename API | Gap fixed (Round 1) | `chat_rename_conversation` trims, bounds length, sets `named=true`; empty name rejected with structured error. |
| Auto-title from first user message (`makeTitle`) bounded + capitalized | `Store.kt::makeTitle` | Auto-title existed but could overwrite manual title | Gap fixed (Round 1) | Rust `make_title` + `named` guard; explicit rename never overwritten. |
| `setPinned` does not change activity ordering except pinned section | `Store.kt::setPinned` | `pinned` existed, no mutation API | Gap fixed (Round 1) | Pin toggles flag only; `updated_at` unchanged. |
| `delete` removes conversation and saves | `Store.kt::delete` | No delete | Gap fixed (Round 1) | Deletes conversation, Pi session mapping, per-conversation uploads; cancels active run if it is the target. |
| Archive/unarchive with recoverable Archived section | Not present in Android `Store.kt` | Not present | Gap fixed (Rounds 1–2) | Windows-specific requirement. |
| `Store` JSON file persistence | `Store.kt` save/load | Atomic temp-file replace + `.bad` backup | Parity | Existing `atomic_file.rs`. |
| Session mapping (`sessionId` per conversation) | `Conv.sessionId` | `sessions.json` map; derived Pi session id | Parity | Windows `SessionStore::remove` added in Round 1. |

## 2. Chat list and search (`Home.kt`)

| Android behavior | Windows baseline | Status after polish | Notes |
|---|---|---|---|
| Search over conversation title/content | Search over title/preview | Improved (Round 2) | Also searches preview + archived filter; title/preview strict. |
| Pinned and Recent sections | Pinned and Recent sections | Parity | Headings already existed. |
| Row rename/pin/delete interactions | No row actions | Gap fixed (Rounds 1–2) | Hover/focus three-dot menu + right-click context menu, inline rename, pin/unpin, archive/unarchive, delete confirmation with keyboard/Escape/outside click. |
| Archived section/filter | Absent | Gap fixed (Round 2) | Collapsible "Archived (n)" section, recoverable via unarchive. |

## 3. Composer, chat, attachments (`ChatScreen.kt`, `Attachments.kt`)

| Android behavior | Windows baseline | Status after polish | Notes |
|---|---|---|---|
| Per-conversation draft/attachments | Single shared Composer state | Gap fixed (Round 5) | Drafts keyed by conversation id; restored on switch; cleared on successful send. |
| Stable multiline growth | Resize effect only | Gap fixed (Round 5) | Height recomputed from draft and viewport; capped; stable on switch. |
| Enter send / Shift+Enter newline / Ctrl+K focus | Present | Parity | Verified in tests. |
| Attachment chips/previews/removal/paste/drag-drop | Present but stale closure dropped earlier chips | Gap fixed (Round 5) | Functional state updates; paste/drop/picker merge without loss. |
| Send/stop/retry/copy/error/stopped | Present, minimal hierarchy | Improved (Round 6) | Clearer streaming/stopped/error states, copy failure handling, retry affordances. |
| First assistant message does not jump | Upward/positional jump from forced scroll + negative margin | Gap fixed (Round 4) | Animated scroll anchored while keeping polish transitions. |

## 4. Dash mascot (`Dash.kt`)

| Android behavior | Windows baseline | Status after polish | Notes |
|---|---|---|---|
| Soft periwinkle body, hooked antenna, eyes/gaze/blink, blush, rings | Canvas port in `Dash.tsx` + `rig.ts` (TS port of springs/feels) | Improved (Rounds 8, 22) | `rig.ts`/`draw.ts` now port `DashRig`, `drawDash`/`drawEye`/`drawCall`/`antenna` formulas, colors, gradients and shadows from the vendored `Dash.kt`; static parity reviewed line-by-line. Live pixel/motion identity remains manual visual acceptance. |
| Idle/Thinking/Reading/Working/Typing/Waiting/Needs user/Error/Takeover/Completed feels | Only thinking/working | Gap fixed (Round 8) | Activity + shell state map to distinct `DashFeelName` values. |
| Greeting: `rememberDash()` at IDLE, HAPPY for 1400 ms (hop), then current feeling (`IDLE`/`LISTENING`/`READING`) | Welcome stayed HAPPY | Gap fixed (Round 22) | Unified Welcome starts HAPPY on Home/empty session, returns to IDLE after 1400 ms, restarts for a new session key on the same mounted canvas. Interactive launch/new-tab/new-session playback is manual acceptance. |
| Entry/exit and idle/work transitions, 23 springs + hop, gestures, life layer, settle/follow | Approximate springs/feels | Gap fixed (Round 22) | Full Android rig port; single stable rAF loop, quick frames per rAF, slow life ~30 fps, pause on hidden/not intersecting and settle on resume, reduced motion static without rAF. |
| Dash not replaced by static PNG | Animated canvas | Parity | Preserved. |
| Monochrome brand mark | `DashMark.tsx` uses Android `ic_logo.xml` path | Parity | Verified. |

## 5. Brand assets (`res/drawable/ic_*.xml`)

| Android asset | Windows baseline | Status after polish | Notes |
|---|---|---|---|
| `ic_logo.xml` (24dp monochrome mark) | `DashMark.tsx` inline path | Parity | Verified path geometry equal. |
| `ic_launcher_foreground.xml` (108dp: antenna stroke `#E2E4FF` 2.54, tip `#F1E9FF` + highlight, body linear gradient `#CDD1FF`→`#B9BFFF`, radial highlight, eyes `#16151B` + white highlights) | Manual Pillow redraw approximating geometry | Gap fixed (Round 9) | Icon generator parses literal XML path/color data (no hand redraw); outputs multi-size PNG + ICO. |
| `ic_launcher_background.xml` (108dp linear gradient `#6A70EE`→`#474CC4`, y 18→90) | Manual gradient fill | Gap fixed (Round 9) | Parsed from XML stops. |
| Correct asset for sidebar/window/exe/taskbar/shortcut/Start Menu/installer | `tauri.conf.json` sizes 32/128/ico | Improved in Round 22; CI automated, visual shell check manual | Originals moved to `src/assets/mascot/android/**` (upstream commit `345d42c6`, hashes in `SHA256SUMS.txt`); master 1024×1024 RGBA from exact Android launcher SVG via Edge, official Tauri CLI 2.13.1 generates 32/128/128@2x PNG and 16/24/32/48/64/256 32-bit RGBA ICO; `tauri.conf.json` bundle icons list 32/128/128@2x/ICO and NSIS `installerIcon`/`uninstallerIcon` point at `icons/icon.ico`. Generator `--check` validates originals hashes, master/sized PNGs, ICO entries/payloads and tauri config; hosted CI checks bundle assets and samples icon pixels on setup EXE, installed EXE, NSIS uninstaller and Start Menu/Desktop shortcuts. Authentic Android artwork only, no AI-generated imagery; interactive shell scale-factor check remains manual (shortcut-arrow overlay is not a defect). |
| Visible theme tint | Sidebar uses `currentColor` mark | Parity | `DashMark` tinted by CSS `color`. |

## 6. Desktop control / CUA (`Runner.kt`, `AgentService.kt`, `BridgeClient.kt` — conceptual reference only)

| Requirement | Windows baseline | Status after polish | Notes |
|---|---|---|---|
| Persistent driver/session for whole computer task | Spawned and killed per call | Gap fixed (Round 10) | Persistent Rust-owned MCP stdio process, lazy start, restart-on-death, owned Job Object tree. |
| Task-scoped exclusive lease | Global suspend bool + call mutex | Gap fixed (Rounds 10–12, 19–21) | Lease has id/runId/conversationId/createdAt/lastActivity/heartbeat/expiry; second owner refused structurally; runtime-owned heartbeat renews only while the active Pi run is verified alive/not cancelled and still owns the lease, covering legitimate thinking/streaming/waiting; background watcher remains defensive; terminal reasons distinguish cancelled/crashed/abandoned/owner_mismatch/lease_invalid/idle_timeout. |
| Serialized actions | `call_lock` mutex | Parity/Improved | Single worker thread per session guarantees request ordering. |
| Whole-task edge glow | Per-tool-call emit | Gap fixed (Round 11) | `control-state` tracks `runId`/`conversationId`/`leaseId`; frontend filters stale/delayed events. |
| Glow stops on completion/failure/cancel/crash/lease release | Only per-call false | Gap fixed (Rounds 11–12, 19–20) | Lease release / run end / take control / timeout / idle expiry emit terminal state; background sweeper clears glow while idle. |
| Take Control revokes lease, aborts work, blocks queue, visible state | Suspend bool only | Gap fixed (Round 12) | Cancels active run, denies pending approvals, terminates driver tree, blocks queued calls, emits suspended state. |
| No silent resume | Resume command clears flag only | Parity/Improved | Resume explicit; user-visible Take Control state; no auto-resume. |
| Timeouts/instrumentation/cleanup | Partial | Improved (Rounds 13, 19–20) | Per-call, read, startup and lease TTLs; structured error stages; process-tree cleanup; status exposes lease expiry countdown. |
| Agent cursor real overlay visibility | Assumed per-call | **Blocked** | Requires interactive desktop preflight; never faked with CSS. |
| No global physical input disabling | Compliant | Parity | Not changed. |
| Pi never gets executable/pipe/manifest | Compliant (broker allowlist) | Parity | Preserved; no new Pi capability. |

## 7. Platform differences (N/A)

- Android `AdbHelper`, device pairing, notifications, share intents, foreground service, system caret/accessibility
  overlays: N/A on Windows (existing Windows-native equivalents remain out of this polish scope).
- Android conversation JSON export/import: explicitly out of Windows product scope (unchanged).

## 8. Product-quality recovery (Round 21)

| Area | Android reference / product requirement | Windows result after Round 21 | Verification |
|---|---|---|---|
| Home / New Session | Unified welcome/empty-conversation experience with consistent Dash entrance/exit, idle breathing, blink/gaze/antenna motion, responsive and reduced-motion behavior | Unified `Welcome` across Home and empty conversation; stable mascot across transition; no placeholder flash or duplicate rAF loops; calm/reduced-motion mode stops scheduling canvas frames. | Vitest `ChatView.test.tsx`, `Dash.test.tsx`, `global.css.test.ts`; hosted CI run `50741684756`. Visual motion quality remains manual. |
| Sidebar | Clear hierarchy: Dash brand header, primary New Chat/Search, Pinned/Recent/Archived groups with states, accessible row context menu, stable footer, expanded/collapsed/compact/resize/light/dark | Animated Dash brand header, grouped conversations and collapsed Archived state, existing accessible context menu retained, footer actions/status, pointer+keyboard resizer (220–360 px) persisted as `appearance.sidebarWidth`, compact hiding <=899 px. Old Chrome-like widget left untouched until exact DOM identified; Radix not added. | Vitest `Sidebar.test.tsx`, `App.test.tsx`, `global.css.test.ts`; hosted CI. Visual review of all states remains manual. |
| Settings / Appearance | Versioned scalable center; palettes (including OLED/custom accent), solid/glass/acrylic/frosted/minimal materials, motion style/intensity/speed/reduced/follow-Windows, density/sidebar width/spacing/window prefs, typography, opt-in effects; editable presets; migration; persistence/validation/feedback | Schema v2 nested `appearance` with legacy v1 migration frontend + Rust; 14 sections; appearance tokens/data attributes; presets copy editable values; Save/Cancel/Reset, validation and unsaved/success/error states; unimplemented domains shown honestly read-only. Blur only opt-in on modals/dialogs; existing drag overlay light blur retained. | Vitest `SettingsModal.test.tsx`, `settings.test.ts`, `theme.test.ts`, `global.css.test.ts`; Rust `settings.rs` tests; hosted CI. |
| Chat / composer motion | Reserve final layout before entrance; opacity/translate only; stable IDs across streaming; no scroll snap; bottom-follow only when already at bottom; reduced motion | Layout-reserving entrance classes on message rows/composer; stable Welcome mascot/message/composer nodes across rerenders and streamed text; reduced-motion universal override last. | Vitest `ChatView.test.tsx`, `MessageItem.test.tsx`, `global.css.test.ts`; hosted CI. Live interactive scroll feel remains manual. |
| CUA heartbeat / lease | Runtime-owned heartbeat for active run; verify owner/run/cancel; cleanup distinct from abandoned/crashed; immediate Take Control; real driver cursor overlay only; background first; respect UAC/UIPI | `heartbeat_cua_lease` + `LeaseRelease` terminal reasons; active-run guard; Take Control and background-first policy preserved and tested. No CSS cursor fake. | Rust fmt/Clippy/tests (100 passed) on hosted `windows-2025`; real interactive CUA/cursor/overlay/UAC behavior remains **Blocked / manual acceptance**. |
| Before/after visual evidence | Genuine before/after screenshots for 29 listed UI states | Not produced in this non-interactive hosted environment; no synthetic/faked screenshots substituted. | **Not verifiable in hosted CI / manual acceptance required.** |

## 9. Android mascot and launcher icon restoration (Round 22)

| Area | Android reference / product requirement | Windows result after Round 22 | Verification |
|---|---|---|---|
| Mascot source of truth | Exact `Dash.kt` rig/draw/feel/gesture/life semantics; originals preserved untouched | `src/assets/mascot/android/**` byte-exact originals; `src/lib/dash/rig.ts` + `draw.ts` full port used by every Dash surface; old `brand/android/` removed. | `SHA256SUMS.txt`, `brand.test.ts` originals/config checks, `rig.test.ts`, `draw.test.ts`, hosted CI. |
| Initial launch / Home / New tab / New session | Android Home greeting starts at rest, enters HAPPY (hop) on mount then IDLE after 1400 ms | Single `Dash` canvas/rAF implementation; fresh HAPPY mount enters hop; Welcome returns to IDLE after 1400 ms and restarts per session key without remounting. | `Dash.test.tsx`, `ChatView.test.tsx`, `ChatView.greeting.test.tsx`, hosted CI. Interactive playback Tests A–C remain **manual acceptance**. |
| Lifecycle / reduced motion / efficiency | Pause offscreen/hidden, settle on resume, reduced motion static, no heavy deps/duplicate loops | Persistent rAF loop keyed only on calm/active/intersecting/visibility, ~30 fps slow life, quick gestures per frame, no new dependency, reduced motion no rAF. | `Dash.test.tsx`, `rig.test.ts`; minimize/restore/restart visuals Test D remain **manual acceptance**. |
| Windows icon everywhere | Exact Android launcher smiling face for EXE/window/installer/uninstaller/shortcuts/taskbar/favicon/metadata | 1024×1024 RGBA master from exact launcher SVG; Tauri CLI 2.13.1 icon set (32/128/128@2x + ICO 16/24/32/48/64/256), master copies for `icon.png`/`public/droid-icon.png`, config bundle list updated. | `generate-brand-icons.py --check`, `brand.test.ts`, hosted CI icon pixel check on setup/installed EXE, uninstaller and shortcuts. Shell/taskbar/title-bar/UAC visuals Test E remain **manual acceptance**. |

## 10. Blocked manual acceptance items

1. Interactive CUA action in a real desktop session (Notepad type → verify → end) and visual confirmation of agent
   cursor overlay / no clipping / no click interception / hide on completion + Take Control.
2. Take Control visuals during a live multi-step desktop task.
3. UAC/elevated-window behavior and honest refusal messaging.
4. Installed WebView2 clipboard image paste and drag-drop from Explorer.
5. Real paid-provider calls (no credentials used in CI).
6. Target hardware performance/installer experience on i5-3470 / 12 GB RAM / Quadro K620 2 GB / HDD / Windows 10 IoT
   Enterprise LTSC 21H2.
7. Genuine before/after screenshots for all 29 listed UI states (Home/New Session, Sidebar, Settings, chat/composer
   motion, light/dark/compact/small-window/DPI variants). Hosted CI cannot capture interactive visual states.
8. Live >90 s CUA heartbeat/lease behavior during real model thinking/streaming/waiting, background-first refusal
   with no foreground retry, and edge-glow lifecycle on an installed interactive desktop.
9. Installed icon inspection at Windows shell scale factors across Desktop, Taskbar, Start Menu, window title,
   File Properties, setup/uninstaller UAC GUI (the standard shortcut-arrow overlay is not a defect).
10. Interactive Dash playback acceptance: initial launch/Home animation (Test A), New tab (Test B), New session
    (Test C) and minimize/restore/navigation/session-switch/restart lifecycle (Test D), including reduced-motion
    static rendering and smoothness on normal Windows/WebView2.
