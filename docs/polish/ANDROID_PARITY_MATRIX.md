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
| Soft periwinkle body, hooked antenna, eyes/gaze/blink, blush, rings | Canvas port in `Dash.tsx` + `rig.ts` (TS port of springs/feels) | Improved (Round 8) | Geometry/colors aligned to Android; pixel identity is manual visual acceptance. |
| Idle/Thinking/Reading/Working/Typing/Waiting/Needs user/Error/Takeover/Completed feels | Only thinking/working | Gap fixed (Round 8) | Activity + shell state map to distinct `DashFeelName` values. |
| Entry/exit and idle/work transitions | Present (springs) | Improved (Round 8) | Reduced-motion respected; takeover/driving state added. |
| Dash not replaced by static PNG | Animated canvas | Parity | Preserved. |
| Monochrome brand mark | `DashMark.tsx` uses Android `ic_logo.xml` path | Parity | Verified. |

## 5. Brand assets (`res/drawable/ic_*.xml`)

| Android asset | Windows baseline | Status after polish | Notes |
|---|---|---|---|
| `ic_logo.xml` (24dp monochrome mark) | `DashMark.tsx` inline path | Parity | Verified path geometry equal. |
| `ic_launcher_foreground.xml` (108dp: antenna stroke `#E2E4FF` 2.54, tip `#F1E9FF` + highlight, body linear gradient `#CDD1FF`→`#B9BFFF`, radial highlight, eyes `#16151B` + white highlights) | Manual Pillow redraw approximating geometry | Gap fixed (Round 9) | Icon generator parses literal XML path/color data (no hand redraw); outputs multi-size PNG + ICO. |
| `ic_launcher_background.xml` (108dp linear gradient `#6A70EE`→`#474CC4`, y 18→90) | Manual gradient fill | Gap fixed (Round 9) | Parsed from XML stops. |
| Correct asset for sidebar/window/exe/taskbar/shortcut/Start Menu/installer | `tauri.conf.json` sizes 32/128/ico | Verified by CI in Rounds 17–18 | Generator `--check`, bundle icon refs, installer SHA-256, installed exe metadata and Start Menu shortcut target/icon checks run on hosted Windows; visual size check remains manual. |
| Visible theme tint | Sidebar uses `currentColor` mark | Parity | `DashMark` tinted by CSS `color`. |

## 6. Desktop control / CUA (`Runner.kt`, `AgentService.kt`, `BridgeClient.kt` — conceptual reference only)

| Requirement | Windows baseline | Status after polish | Notes |
|---|---|---|---|
| Persistent driver/session for whole computer task | Spawned and killed per call | Gap fixed (Round 10) | Persistent Rust-owned MCP stdio process, lazy start, restart-on-death, owned Job Object tree. |
| Task-scoped exclusive lease | Global suspend bool + call mutex | Gap fixed (Rounds 10–12, 19–20) | Lease has id/runId/conversationId/createdAt/lastActivity/expiry; second owner refused structurally; 90 s idle TTL renews on same-owner action and a 1 s background watcher emits terminal expiry. |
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

## 8. Blocked manual acceptance items

1. Interactive CUA action in a real desktop session (Notepad type → verify → end) and visual confirmation of agent
   cursor overlay / no clipping / no click interception / hide on completion + Take Control.
2. Take Control visuals during a live multi-step desktop task.
3. UAC/elevated-window behavior and honest refusal messaging.
4. Installed WebView2 clipboard image paste and drag-drop from Explorer.
5. Real paid-provider calls (no credentials used in CI).
6. Target hardware performance/installer experience on i5-3470 / 12 GB RAM / Quadro K620 2 GB / HDD / Windows 10 IoT
   Enterprise LTSC 21H2.
