# Droid UI, Navigation, Chat, Streaming, Tool Presentation, Composer & Page Hosts Audit

Date: 2026-12-20
Reference (read-only source of truth): `<android-reference>`
Workspace: `<workspace>`

All file paths below are relative to the Android reference repo root
`<android-reference>/` unless marked otherwise. Line numbers were read
from the current checkout (commit not checked; working tree was not modified).

Method and checks:

- This audit is a static reading of Kotlin sources, XML manifest/resources, JS/CSS assets and
  the `droid` Python helper in `app/src/main/`. No Android build, unit test, instrumented UI
  test, or runtime execution was performed: Phase 0 is documentation-only and no toolchain was
  installed or run. Therefore every behavioral claim below is "as written in source", not
  verified by running the app. No check named by the ask exists; nothing was run, so no check
  is reported as passing.
- Screens are Compose UI in one activity (`MainActivity`) plus a few secondary activities and
  Android-specific surfaces (overlay window, hidden-display Presentation, notifications).
- Strings are Android resources in `app/src/main/res/values*/strings*.xml`; this note cites the
  resource ids where helpful but does not copy translations.

## Summary

- The app is a single-activity Compose app. `MainActivity` holds a `Screen` enum of 10 internal
  screens plus three state-driven modes (setup gate, search, chat history) and overlays; two other
  activities (`PageActivity`, `AssistActivity`) and one overlay window host pages/assistant.
  (`app/src/main/java/com/adetkov/droid/MainActivity.kt:175-612`)
- Navigation is a state machine, not Navigation-Compose: `rememberSaveable` screen state,
  `AnimatedContent` transitions, a `rememberSaveableStateHolder` for per-screen state, and 5
  `BackHandler`s with explicit parent mapping (History/Settings→Chat; Account/Know/About/Voice
  match→Settings; Licenses→About; Instructions/Setup→`returnTo`). (`MainActivity.kt:452-478`)
- Screens: Home, Chat (now/turn + live screen + watch), History, Settings, Account, Know,
  Instructions (doc editor), Voice match, About, Licenses, Setup (first-run wizard and
  maintenance), plus full-screen Page, assistant panel, floating page, and hidden-display Look.
  First-run `SetupScreen` takes over the whole app until ready. (`MainActivity.kt:175, 351-357`; `SetupScreen.kt:73-222, 256, 267-478`)
- The chat is turn-based. Message kinds are `USER, AGENT, NOTE, STEP, STATUS, DASH, PAGE, WAKE`
  with `opensTurn` = USER or WAKE. Steps + narration fold into one collapsible work-log
  (`Item.Steps`) per turn; an answer stays a message. (`Store.kt:24-27`; `Items.kt:11-65`)
- Streaming is line-delimited JSON on the agent process's stdout/stdin (Claude Code stream-json
  shape, produced by `phone-agent`). `Stream.kt` maps events into `Ev` sealed types; `Runner.kt`
  owns per-chat processes and state (`running`, `screens`, `doing`); `TurnScreen.kt` derives
  everything the "now" view shows from the message list.
  (`Stream.kt:5-77, 161-187`; `Runner.kt:104-188, 746-832`; `TurnScreen.kt:117-205`)
- Tool calls are shown only as one-line human steps (`Ev.Step`). Tool *inputs/results* are
  deliberately dropped: `type:"user"` lines (tool results) are skipped before JSON parsing, and
  no tool result body is ever rendered; only the final `result` becomes the answer (or a status
  on error). Step text/icon work-type is derived by regex from tool name/input in
  `Stream.kt:80-158`.
- Message rendering is dual: native Compose Markdown (custom block/inline parser, code blocks
  with copy, tables, images/files as `Block.Show`) and HTML answers/pages rendered in an Android
  `WebView` using bundled `marked.min.js` through `droid.js` `_render`. `hasHtml`/`segments`
  decide which path is used; answers with HTML are shown as pages (not Markdown) on now, history
  (still image), full screen, assistant panel and floating page.
  (`Markdown.kt:55-320`; `Pages.kt:142-186`; `PageView.kt:146-162`; `assets/page/droid.js:176-198`)
- The composer is a stateful bar (TalkBar / typing box / ListenBar) with attachments, "/" engine
  command completion, voice-to-text, and page-aware behavior: if the user's screen currently
  shows the chat's app (`OnScreen.APP`), sending reads the page's `_state()` and attaches it to
  the message. (`ChatScreen.kt:487-553, 561-602`; `MainActivity.kt:246-273`; `TurnScreen.kt:185-193`; `droid.js:151-174`)
- Interactive pages are a first-class surface: `PageWebView` serves documents/assets/files at a
  synthetic `https://<host>.droid.page` origin, injects `droid.css`/`droid.js`, exposes a JS
  bridge (`droid.send/run/dash/screen/open/close`) gated to the owner's tap within 15 s and page
  liveness, and keeps view state across in-place reloads (`_keep`/`_restore`). Hosts: chat now
  (`FillPage` SCREEN), history (still image), full screen (`PageActivity` + `PageComposer`),
  overlay (`FloatPage`), assistant panel (`AssistActivity`), hidden display (`LookPage`
  Presentation + `_lint`), and notification buttons (`NoteActivity`).
  (`PageView.kt:169-415, 510-617`; `Surfaces.kt:155-168`; `FloatPage.kt:52-184`; `LookPage.kt:28-159`; `Assistant.kt:207-466`; `Notify.kt:132-314`)
- Screen/Android specifics that need a desktop analogue: hardware Back, modal bottom sheets,
  WebView/WebMessageListener + request interception, overlay/permission windows, hidden display
  & frame stream from the helper, foreground service keepalive, Android notifications with
  RemoteInput/PendingIntent, SAF pickers & camera intent, IME insets, pull-to-scroll and
  swipe-to-dismiss gestures, exact-alarm wakeups, speech/TTS. These are enumerated in §9.

---

## 1. Screen inventory and navigation graph

### 1.1 Top-level hosts

| Host | Type | Trigger | Source |
|---|---|---|---|
| `MainActivity` | `ComponentActivity` + Compose `Root` | launcher, share intents, notification/assistant `EXTRA_CONV` | `MainActivity.kt:112-173`; `AndroidManifest.xml:59-76` |
| `AssistActivity` | `ComponentActivity` in its own task, `ACTION_ASSIST`, show-when-locked | Android VoiceInteractionService session (long-press power) | `Assistant.kt:99-189`; `AndroidManifest.xml:79-92, 102-119` |
| `PageActivity` | `ComponentActivity`, no recents, own task | page "shown full" or opened from history/notification | `PageActivity.kt:45-87`; `AndroidManifest.xml:94-100` |
| `FloatPage` overlay | `WindowManager` `TYPE_APPLICATION_OVERLAY` window (not an Activity) | `droid show --float` | `FloatPage.kt:52-145`; `Surfaces.kt:164` |
| `LookPage` | `Presentation` / overlay window on hidden display | `droid look` | `LookPage.kt:22-159` |
| Notifications | `AgentService` foreground/result notifications; agent `droid notify` notifications; `PairingService` | runs, agent, pairing | `AgentService.kt:100-...`; `Notify.kt:37-314`; `PairingService.kt` |
| `NoteActivity` | windowless Activity for notification tap/button actions that open screens | notification action `do` = `open:`, `page:`, `chat:`, `screen:` | `Notify.kt:296-314`; `AndroidManifest.xml:157-163` |
| `DevOptionsActivity` | windowless activity that opens Developer options/About phone and observes return | "Open settings" in Setup | `DevSettings.kt:77-153` |

`MainActivity` declares `configChanges` for orientation/screenSize/keyboard/uiMode so Compose is
not recreated on rotation or theme change (`AndroidManifest.xml:59-64`); `launchMode="singleTop"`
and handles `onNewIntent` (`MainActivity.kt:147-152`).

### 1.2 Internal screen enum and graph

`private enum class Screen { CHAT, HISTORY, SETTINGS, ACCOUNT, KNOW, INSTRUCTIONS, VOICE_MATCH, SETUP, ABOUT, LICENSES }`
(`MainActivity.kt:175`).

State: `var screen by rememberSaveable { mutableStateOf(Screen.CHAT) }`, `convId`, and
`returnTo` for Instructions/Setup (`MainActivity.kt:198-205`). `fun go(to)` saves current screen
as `returnTo` and switches (`MainActivity.kt:201`).

Navigation graph (solid = explicit `screen` assignment; dashed = internal state / overlay):

```
                 (setup needed or onboarding) ──> SetupScreen(firstRun=true)  [takes over, no nav]
                                │ ready
                                ▼
  ┌──────────────────────── MainActivity.Root ────────────────────────┐
  │ CHAT (home when conv==null or empty; chat now when conv!=null)      │
  │   ├─ query != null  → same CHAT screen, SearchRow + filtered list   │
  │   ├─ Settings (icon on home Where) ──────────────► SETTINGS         │
  │   ├─ History (pull past top of now / chat menu) ─► HISTORY          │
  │   ├─ chat menu sheet rows: History, Not now, Rename, Pin, Compact,  │
  │   │   Share, Delete; ComingUp sheet; Attach sheet                   │
  │   └─ watching / handoff overlay: WatchScreen replaces TurnScreen    │
  │                                                                     │
  │ SETTINGS ── Account ──────────────────────────────► ACCOUNT         │
  │          ├─ Know ─────────────────────────────────► KNOW            │
  │          │    └─ Instructions ────────────────────► INSTRUCTIONS   │
  │          ├─ Voice match ──────────────────────────► VOICE_MATCH     │
  │          ├─ Setup ────────────────────────────────► SETUP           │
  │          └─ About ────────────────────────────────► ABOUT ──► LICENSES │
  └─────────────────────────────────────────────────────────────────────┘

Separate activity/window hosts:
  PageActivity (full page + PageComposer)  <─ history PageStill/PageMessage, presentPage(full),
                                              Notify (page: action), notification button page
  Helper presentPage: full  → PageActivity intent (or note if not resumed/no overlay)
                      float → FloatPage overlay  → PageActivity; home → chat;
                      wait && !resumed → notification (tap chat:)
  AssistActivity panel: voice/typed request, pages shown while waiting, answer, open chat,
                        take over screen (opens MainActivity EXTRA_HANDOFF)
```

Screens rejected/normalized: `HISTORY` with `conv == null` immediately returns to `CHAT`;
`Settings.onDeleteAll` deletes all chats and calls `open(null)` (`MainActivity.kt:483-487, 498-499`).

### 1.3 Back handling (Android Back button/gesture)

Ordered `BackHandler`s in `Root` (`MainActivity.kt:452-462`):

1. Chat open (`conv != null`, `screen == CHAT`, `!watching`) → `open(null)` (chat → its home/new chat).
2. Home searching (`conv == null`, `query != null`, `screen == CHAT`) → `query = null`.
3. Voice listening (`voice.listening`) → cancel listen, `runner.dropWarm()`, restore draft from
   `typed` (the text before voice started).
4. Any screen other than CHAT → mapped: `SETTINGS, HISTORY → CHAT`; `ACCOUNT, KNOW, ABOUT,
   VOICE_MATCH → SETTINGS`; `LICENSES → ABOUT`; anything else → `returnTo`.

Other Back handlers: `HistoryScreen` (`ChatScreen.kt:170`), `WatchScreen` (`WatchScreen.kt:116`),
`DocScreen` (`DocScreen.kt:69`), `VoiceMatchScreen` during recording (`VoiceMatchScreen.kt:88`),
`AssistActivity.Panel` (`Assistant.kt:340`), `SetupScreen` maintenance back when ready
(`SetupScreen.kt:86`), first-run READY → `letsGo()` (`SetupScreen.kt:336`), `PageWebView`-hosted
float window handles Back key in its root view (`FloatPage.kt:102-105`).

`open(id)` clears draft/attachments (discarded if the chat changed), stops voice, switches to
CHAT, closes typing/search, clears focus (`MainActivity.kt:344-348`). `toHistory()` clears focus
first (documented crash workaround) (`MainActivity.kt:334-342`).

### 1.4 Screen list and contents

#### Home (in `CHAT` screen when `conv == null || conv.messages.isEmpty()`)
`MainActivity.kt:506, 522-528`; `Home.kt:62-157`.

- Top `Where` row: search icon (`search_open`), title empty/hint "Find a chat", settings icon
  (`settings`).
- Big Dash line (`DashSize.BIG`) with greeting/status words: listening, "Needs you" plural with
  number words, preparing (`homeChat` running), "Hi" first-run empty, or "Hi" (`Home.kt:92-98,
  119`).
- Search mode (`query != null`): `SearchRow` with focused field, clear/close (`Home.kt:214-229`);
  results list from `match()` against chat name or last USER/AGENT messages (markdown/HTML
  stripped, case-insensitive, snippet with bold match), or an empty state with "Ask me about …"
  chip that sends a message (`Home.kt:87, 101-118, 193-210`; `MainActivity.kt:526`).
- Empty home: "Try saying" starters: 3 tiles (calendar, timer, quiet) that send canned requests
  (`Home.kt:54-59, 120-126`; `MainActivity.kt:526`).
- List sections (all from `appTiles`, sorted needs→working→latest, max unlimited here):
  - **Needs you**: `NotNow` swipe rows + "Needs you" label; call flag for waiting page or
    `dash needs_you` (`Home.kt:128-133`; `Items.kt:142-151, 164-184`).
  - **Coming up**: up to 3 pending wakeups/notifications with time text, chat name subtitle,
    tap opens chat, long-press opens sheet; "N more" row opens full sheet (`Home.kt:134-147`).
  - **Pinned**: 3-per-row tiles with app icon/busy spinner/name (`Home.kt:148-151, 168-186`).
  - **Recent**: regular rows with app icon, name, sub = tile words, busy spinner, long-press menu
    (`Home.kt:152-155, 161-163`).
- `comingUp` sheet from Root (`MainActivity.kt:431-445`; `ComingUp.kt:93-113`).

#### Chat "now" (`CHAT` with a non-empty `conv`)
`MainActivity.kt:500-608`; `TurnScreen.kt:96-282`.

Layout (Column):
1. `Where` row: back (`ic_back`) → `watching = false` else `open(null)`; title = `chatTitle(conv, running)`
   (request text while running, else app name); right = `StopButton` while running, else overflow
   icon opening chat menu sheet (`MainActivity.kt:509-519`; `TurnScreen.kt:337-340`).
2. `TurnScreen` (or `HomeScreen` when empty), inside `CompositionLocalProvider(LocalPageCache)` and
   `key(conv.id)`; wrapped with draw suppression + cleared semantics while `watching`
   (`MainActivity.kt:532-550`). It renders:
   - Headline: Dash + words bubble + sub line (latest step or steps line, elapsed while working) +
     steps sheet trigger; Headline words logic in `TurnScreen.kt:355-406`.
   - Optional `ComingUpLine` (pending later items) and `HeldLine` (held screen countdown + Close)
     (`TurnScreen.kt:217-220`; `ComingUp.kt:74-86, 120-136`).
   - Body, one of: `WaitingPage` (agent's `--wait` page), `AppPage` (chat's app, live WebView),
     `big` (agent's hidden screen in ring with optional 6 s "Do it myself" chip and tapped
     button indicator), `hands` (screen with "Do it myself" hand-over), failure body, back-to-app
     chip, live steps list, or nothing (`TurnScreen.kt:226-271`).
   - Failure/stop action rows: "Open setup"/"Try again" or quiet "Try again"
     (`TurnScreen.kt:272-279`).
   - Pull-down past top → History hint and navigation when `onHistory != null` (only if >1 turn)
     (`TurnScreen.kt:170-173, 207-211, 300-309`; `MainActivity.kt:544`).
3. Floating `WatchScreen` replaces the page/turn when `watching && info.port != null &&
   info.token != null` (`MainActivity.kt:552-574`; `WatchScreen.kt:97-158`). Lifecycle observer
   tells `runner.watching(id, on)` on START/STOP; Done closes and, if `handoff`, sends
   `chat_handed_back` as a user message (`MainActivity.kt:559-573`).
4. Big "You said" bubble while listening (`MainActivity.kt:576-579`).
5. `CommandList` overlay above the composer when not watching/searching and the draft begins "/"
   (`MainActivity.kt:581-582`; `ChatScreen.kt:561-581`).
6. Snack (8 s timeout; optional Undo) (`MainActivity.kt:213-214, 583-587`; `Kit.kt:141-151`).
7. `Composer`, hidden while watching or searching (`MainActivity.kt:591-606`; `ChatScreen.kt:487-553`).

Chat menu sheet rows (`MainActivity.kt:414-430`): History (in chat), Not now (when needed and not
the current chat list semantics), Rename, Pin/Unpin, Compact (`/compact` if the engine's command
list contains it and the chat has a sessionId), Share (plain-text transcript), Delete (danger).
Dialogs: delete confirm, rename text dialog (`MainActivity.kt:409-413`;
`Components.kt:151-186`).

#### History (`Screen.HISTORY`)
`ChatScreen.kt:144-219`.

- `Where` row: back + "History · <appName>".
- `LazyColumn` reversed? No: built from `buildItems(messages, running)` and filtered to the
  latest turn while running; opened at the newest (`firstVisibleItemIndex = Int.MAX_VALUE`, state
  not saved) (`ChatScreen.kt:150-169`).
- Item rendering: per-turn `Item.Steps` → `TurnLine` (small Dash, words, sub steps line, tap
  expands timeline + saved still); USER → `UserMessage` (right bubble + attachments); AGENT →
  short answer on TurnLine or `Answer` (Markdown or `PageStill` if HTML); PAGE → `PageMessage`
  (still/line + reply bubble); WAKE → `WakeLine`; STATUS → `StatusRow` (retry/onSetup wired);
  other (NOTE/STEP that fall through? they are folded; unknown) → muted text (`ChatScreen.kt:187-203`).
- Time labels over the first turn and turns ≥1 h after previous (`ChatScreen.kt:161-163,
  191, 244-256`).
- Bottom gradient, "Back to now" chip; pull-down past top to go back (`ChatScreen.kt:208-213`;
  `Pull.kt:19-50`).
- Long-press user/answer opens `MessageSheet` (Copy / Select text); `SelectTextSheet` renders
  `stripMarkdown` text in a selection container (`ChatScreen.kt:217-218, 403-419`).

#### Settings (`Screen.SETTINGS`)
`SettingsScreen.kt:75-156`; `SubScreen` shell (`SettingsScreen.kt:60-68`).

Update banner (if `Updates.newer`), Account row (signed-in identity + engine/model), Know, "Talk
out loud" toggle, "Day page" toggle, Screenshots toggle (if assistant set up), Voice match,
Theme segmented (Phone/Light/Dark), Language row opening `LanguageSheet`, Share Droid, Setup,
About link/version, Delete all (danger). 1-line strings and resource ids are in `strings_settings.xml`.

Sub-screens:
- **Account** (`ACCOUNT`): who is signed in; engine choice among PI, CODEX, OPENCODE, CLAUDE
  (`SettingsScreen.kt:169-257, 190-209`; comment says Pi is default; note `Engine.of` default is
  PI at `Engine.kt:45-46`, while `Conv.engine` default arg is CLAUDE at `Store.kt:58` and
  `Runner` engine default is CLAUDE at `Runner.kt:108`). Model selector: segmented if built-in
  models, else `ModelItem` dropdown/custom text + provider limits; reasoning levels pill grid for
  Codex/Pi; "Other ways to sign in" → Setup (`SettingsScreen.kt:210-256, 415-481`).
- **Know** (`KNOW`): "What you told me" (instructions preview, tap → Instructions) and "What I
  learned" (Claude Code memory notes list via `backend.memory()`); a note opens `DocScreen` in
  edit/delete mode (`DocScreen.kt:121-166`).
- **Instructions** (`INSTRUCTIONS`): `DocScreen` editor for `Doc.INSTRUCTIONS`
  (`root/.claude/CLAUDE.md`), frontmatter kept hidden/restored, Save/dirty confirm-discard
  (`DocScreen.kt:52-113`; `Backend.kt:39-47`).
- **Voice match** (`VOICE_MATCH`): enrollment/try/on-off/delete UI (`VoiceMatchScreen.kt:62-251`;
  `MainActivity.kt:491`).
- **About** (`ABOUT`): renders `assets/about.md` via `Markdown`, licenses row
  (`SettingsScreen.kt:337-348`).
- **Licenses** (`LICENSES`): reads `assets/licenses/*` and renders paragraphs
  (`SettingsScreen.kt:355-376`).
- **Setup** (`SETUP`):
  - First run (`firstRun=true` from the gate): `FirstRun` wizard with pages HELLO, CONNECT, PICK,
    WAIT, CHATGPT, CLAUDE, PI_PROVIDER, FIX, SCREEN, TROUBLE, READY; fixed layout: dots, big Dash +
    headline, animated words/line/code, bottom action area; permission requests via
    `rememberWithPermissions`; auto-install effect (`SetupScreen.kt:253-478`).
  - Maintenance (`firstRun=false`): rows for root/ADB pairing & helper, access switch, Linux
    install/update, Claude sign-in/install, voice download, assistant setup, warnings, "Protect
    Android's /dev", remove Linux, diagnostics copy; busy/error panels (`SetupScreen.kt:74-222`).

#### Other screens/surfaces
- **Full-screen page** (`PageActivity`): top row back "Back to chat" + title (+ "Your turn" when
  the command waits), page `FillPage` in FULL mode, `PageComposer` at bottom (`PageActivity.kt:89-128`).
  `CloseWhenAnswered` auto-closes when the page's answer arrives elsewhere
  (`PageActivity.kt:130-138`). Back/finish behavior: task root → `finishAndRemoveTask`
  (`PageActivity.kt:66-70`).
- **Floating page** (`FloatPage`): bottom card over any app with Dash peeking over the top; header
  title + close; `InlinePage` in FLOAT mode (max 62% screen height); becomes focusable on touch
  (`FloatPage.kt:52-184`).
- **Assistant panel** (`AssistActivity`): bottom sheet over current app/lock screen; Dash, words,
  screen/photo chips (optional screenshot of the app the assistant opened over or camera photo),
  waiting page inline, answer (Markdown or HTML page), unlock-to-send step, Listen/Talk/typed bars,
  Stop during work, Open chat, take-over screen (`Assistant.kt:99-466`). Lock-screen rules and
  `PanelPageActions` gate page actions behind unlock (`Assistant.kt:191-204, 248-269, 315-331`).
- **Watch screen** (part of chat): hidden screen stream at full size with Dash ring, touch
  forwarding, keyboard sink, Done/Back bar (`WatchScreen.kt:88-254`).
- **Look** (not user-visible; hidden display): renders the page on the agent's hidden display with
  the answer layout and reports lint problems (`LookPage.kt:21-159`).

### 1.5 Sheets, dialogs and overlays (all `ActionSheet` = `ModalBottomSheet`)

`ActionSheet` is the single modal primitive (`Components.kt:116-135`). Uses:
- Chat menu sheet (`MainActivity.kt:414-430`)
- Confirm delete chat (`MainActivity.kt:409-412`), Delete all chat confirm
  (`SettingsScreen.kt:90-93`), Doc discard/delete confirms (`DocScreen.kt:71-79`), Voice match
  forget (`VoiceMatchScreen.kt:138-141`), Setup remove (`SetupScreen.kt:88-92`), mic/voice
  permission dialogs (e.g. `MainActivity.kt:447-449`)
- Rename `TextDialog` (`MainActivity.kt:413`; `Components.kt:168-186`)
- Coming-up sheet (`MainActivity.kt:431-445`; `ComingUp.kt:93-113`)
- Attach sheet (`MainActivity.kt:446`; `ChatScreen.kt:632-643`)
- Message copy/select sheet, select-text sheet (`ChatScreen.kt:403-419, 217-218`)
- Steps sheet (`TurnScreen.kt:281, 485-489`)
- Language sheet (`SettingsScreen.kt:139`; `Language.kt:96-109`)
- Picture viewer is a full-screen Compose `Dialog` (`Acts.kt:177-205`)

### 1.6 App launch, intents, and "home" state

`MainActivity.onCreate` parses the intent once (`savedInstanceState == null`) into `Request`
(`MainActivity.kt:103-107, 119-125, 161-172`):
- `EXTRA_CONV` (String) opens a chat; `EXTRA_WATCH` toggles watch; `EXTRA_HANDOFF` sets handoff
  (`AgentService.kt:88-91`; `MainActivity.kt:171`).
- `ACTION_SEND`/`ACTION_SEND_MULTIPLE`: joins `EXTRA_SUBJECT` + `EXTRA_TEXT` with newlines, takes
  `EXTRA_STREAM` URI(s), and on first effect opens a new chat, imports files (max 10 via
  `importShared`), fills draft, and opens the typing composer; failures show a snack
  (`MainActivity.kt:161-170, 374-385`; `Attachments.kt:90`).
- `onNewIntent` re-parses when not `ACTION_MAIN` and triggers effects via `Request.at`
  (`MainActivity.kt:147-152, 366-392`).
- `home=true` request: if chat screen, not watching, draft blank and no files, `open(null)`
  (`MainActivity.kt:369-373`).
- `onRestart` after >15 min away (`AWAY_MS`) with no newer intent posts a home request
  (`MainActivity.kt:109-110, 135-145`).
- Request with conv: opens chat, waits a frame, and if `watch`/`handoff` and a screen port exists,
  enters watching/handoff (`MainActivity.kt:386-392`).
- HomeDay: on empty home, if `prefs.homePage` on and due (since 4 am, ≥3 h since last ask), sends
  a day-page request in the home chat (`MainActivity.kt:394-406`; `Items.kt:110-123`).
- First-run gate: `setup.needed(setup) || onboarding` renders only `SetupScreen(firstRun=true)`
  (`MainActivity.kt:350-357`).
- Notification permission requested once on Android 13+ (`MainActivity.kt:299-300, 358-363`).

---

## 2. Design system, shared components, theme

`Kit.kt` documents the app's four-row grammar: "where you are (`Where`), Dash and his words
(`DashLine`), the page, the bar" (`Kit.kt:81-88`).

### 2.1 Palette and typography (`Theme.kt`)

- `Palette` has bg, drawer, surface, raised, sheet, hairline, text, muted, faint, ink/onInk,
  codeBg/codeHeader, danger, success, call (`Theme.kt:40-65`).
- Hard-coded `DarkPalette`/`LightPalette` values (`Theme.kt:67-87`), including periwinkle `call`
  (`#B3B7FF` dark, `#5A5FD6` light).
- `DroidTheme` picks mode from `prefs.theme` (SYSTEM/LIGHT/DARK), builds a Material3
  colorScheme, sets status/nav bar appearance, provides `LocalPalette`, `LocalContentColor`,
  `LocalTextSelectionColors`; uses `PhraseType` for ja/ko (`Theme.kt:134-170`; `Prefs.kt:10`).
- Typography: uses device font file `/product/fonts/GoogleSansFlex-Regular.ttf` when readable,
  else default (`Theme.kt:99-132`). Sizes: titleLarge 20/28, titleMedium 17/24, bodyLarge 16/24,
  bodyMedium 15/21, bodySmall 13/18, labelLarge 15 etc.
- Derived colors in `Kit.kt`: `Lavender`, `CallText`, `OnCall`, `Ring` (`DashColors.Accent`),
  `BusyTrack` (`Kit.kt:90-103`).
- `rememberHaptic()` = `HapticFeedbackConstants.CONFIRM` (`Theme.kt:172-177`); `rememberCopy()`
  writes plain text to `LocalClipboard` (`Theme.kt:179-185`).

### 2.2 Shared components (`Kit.kt`, `Components.kt`)

| Component | Purpose / notes | Source |
|---|---|---|
| `Where` | 60 dp top row with Back/left icon, title, right slot; statusBarsPadding; test tags `back`, `title` | `Kit.kt:177-186` |
| `DashLine` | Dash (character) + `SpeechBubble` + grey sub line with Busy spinner, clickable `onSub`, `subTail`, optional `onPoke` (tap Dash to speak); test tags `dash`, `dash_says`, `dash_sub`, `busy` | `Kit.kt:205-236` |
| `SpeechBubble` | Lavender bubble with left tail, animated word change, max 4 lines | `Kit.kt:243-259` |
| `YouBubble` | Right grey bubble; `tap` icon, `big` variant, optional long-press | `Kit.kt:264-275` |
| `NextStep` | 60 dp full-width big button; solid / quiet outline / busy spinner; test tag param (default `next`) | `Kit.kt:282-300` |
| `TalkBar` | Rest bar pill: left type/talk switch (hidden if `typeOnly`), center mic + "Tap to talk"/"Tap to type", right add; test tags `type`, `voice`, `attach` | `Kit.kt:308-323` |
| `ListenBar` | Listening pill (solid call color): left type (`type_instead`), center level bars + "Tap when done" (`done_listen`), right cancel (`cancel_listen`); tag `listening` | `Kit.kt:327-339`; `ChatScreen.kt:615-628` |
| `StopButton` | "Stop" pill in top row while working; shows Busy + "Stopping" and disables when stopping | `Kit.kt:190-198` |
| `KitChip` / `KitSnack` / `KitLabel` / `KitRow` / `KitSwitch` / `Pick` / `PickText` / `Chevron` / `IconTile` / `LetterTile` / `AppIcon` / `NotNow` | Chips, snack with action, section label, list row (lead/sub/busy/trailing/line, click+long-click), switch, choice pill, app-icon loader via PackageManager, swipe-left Not now (40% threshold) | `Kit.kt:128-151, 352-477` |
| `Busy` | Periwinkle arc on lavender ring; frames drive angle; stops when animations off (`rememberCalm`) | `Kit.kt:110-124` |
| `DashSize` | BIG 78×86/22sp, NORMAL 66×74/20sp, SMALL 44×48/17sp | `Kit.kt:168-170` |
| `firstWords` | Deterministic first Dash phrase for a turn from 8 resources | `Kit.kt:154-165` |
| `Spinner`, `IconBtn`, `ShimmerText`, `ActionSheet`, `SheetRow`, `ConfirmDialog`, `TextDialog`, `Avatar`, `Thumb` (24 MB LruCache, sampled decode), `SectionLabel` | generic components | `Components.kt:78-244` |

### 2.3 Dash character (`Dash.kt`)

`DashRig` holds the character animation state (`Dash.kt:277`), `Feel` enumerates expressions/faces
and `Work.feel()` maps tool work kinds to Dash reactions (`Dash.kt:118-227`), `dashPortrait`
renders the notification large icon (`Dash.kt:579`), `rememberDash` creates a rig
(`Dash.kt:616`), `Dash`/`DashScreen` draw him (`Dash.kt:661-678`), `rememberCalm` reads
animations-off (`Dash.kt:603`). This is a purely decorative character with a large bespoke port
surface; the Windows port needs a decision on whether to reproduce it or substitute.

### 2.4 Pull and list gestures

- `Pull` implements nested-scroll overscroll-to-navigate ("pull past the top" → History, "pull
  past the end" of history → now), moves half the finger distance, triggers past 80 dp
  (`Pull.kt:19-50`; `TurnScreen.kt:170-173`; `ChatScreen.kt:173-174`).
- `ListDrag` + `passVerticalDrags` route vertical drags on inline pages to the enclosing list
  (`PageView.kt:447-501`).

---

## 3. Data model, message types, persistence

### 3.1 Message kinds and records (`Store.kt`)

- `enum class Kind { USER, AGENT, NOTE, STEP, STATUS, DASH, PAGE, WAKE }` (`Store.kt:24`).
  - `NOTE` = agent narration while working; `AGENT` = final answer; `DASH` = Dash JSON
    (`feel`, `words`); `PAGE` = page HTML with `Msg.data` = `PageInfo` JSON; `WAKE` = agent
    self wake-up, starts a turn like USER (`Store.kt:19-27`).
  - `Kind.opensTurn get() = this == USER || this == WAKE` (`Store.kt:27`).
- `Source { FILE, SCREEN, CAMERA }`; `Attachment(name, path, mime, source)`; `isImage =
  mime.startsWith("image/")` (`Store.kt:29-36`).
- `Msg(kind, text, ts, files = [], data: String? = null)`; `data` is page payload JSON or page
  send data (`Store.kt:38-42`).
- `Conv(id, title, sessionId, messages, createdAt, updatedAt, running, pinned, named, app,
  engine = Engine.CLAUDE)` (`Store.kt:44-62`). `app` is the Android package in front at the
  answer; `named` means the user renamed it (wins over page `<title>`).
- Store persistence: one file `filesDir/conversations.json` (`DroidApp.kt:63`); debounced write
  (`wait = 1500 ms`, conflated channel; `saveNow` urgent) with atomic tmp+rename
  (`Store.kt:69-84, 111-131, 194-198`). JSON shape: per message `k/t/ts`, optional `d`, `f`
  array (`n/p/m`, flags `s` screen, `c` camera) (`Store.kt:133-154`). Unknown future kinds are
  skipped on load (`Store.kt:182`). A conversation still marked `running` on load becomes
  `STATUS "Interrupted"` and `running = false` (`Store.kt:162-165`). Missing or blank `engine`
  loads as `Engine.CLAUDE`; an unknown nonblank id is resolved through `Engine.of`, which
  returns `Engine.PI` as its fallback (`Store.kt:187-188`; `Engine.kt:45-46`; verified in
  the reference source). A corrupt file is copied aside `.bad` (`Store.kt:156-161, 200-203`).
- `makeTitle(prompt)`: first line normalized, up to 60 chars, trailing punctuation stripped,
  capitalized, "…" if longer; empty → `settings_new_chat_title` (`Store.kt:205-212`).

### 3.2 UI-level grouping of messages (`Items.kt`)

- `Line(text, note, ts)` — one work-log line: STEP text or NOTE (markdown stripped to one line via
  `plainLine`) (`Items.kt:8, 67-69`).
- `Item` = `Message(index, msg)` (key `m<i>`) or `Steps(stillKey, lines, live, start, end, turn)`
  (key `t<turn>:<start>`) (`Items.kt:11-22`).
- `buildItems(messages, running, firstTurn)`: per turn (from a `USER`/`WAKE` to before the next):
  - `answer` = last AGENT; `live` = running && last turn && (no answer yet or STEP/NOTE after the
    answer); `start` = first message ts; `end` = last non-STATUS ts (so a late "Interrupted"
    doesn't extend duration) (`Items.kt:31-43`).
  - Consecutive STEP/NOTE fold into one `Item.Steps` inserted at position of the first; a PAGE
    before any step inserts an empty Steps first then the page message; DASH messages are dropped
    from rows; when live and no steps exist yet, an empty live `Steps("w<from>")` is appended so a
    live turn row exists (`Items.kt:44-63`).
- Status constants: `STATUS_STOPPED = "Stopped"`, `STATUS_FAILED = "Failed"` (`Items.kt:259-261`);
  `statusShown` localizes these (`Items.kt:263-268`). Failure prefixes `Failed: `, `Error: `,
  `Helper: ` (`Errors.kt:21-28`); `plainStatus` converts provider/engine errors to plain messages
  and flags `setup`/`helper` (`Errors.kt:43-80`).

### 3.3 Outcome, mood, waiting/live helpers

- `Outcome { ASKS, DONE, FAILED, STOPPED }`; `lastOutcome(messages, running)` is null while
  running; STOPPED if last STATUS is "Stopped"; FAILED if status with no later answer; ASKS if
  last mood `calls`; DONE if answer (`Items.kt:209-221`). App never guesses "asks" from the
  answer text (`Items.kt:205-208`).
- `Mood(feel, words)` parsed from DASH message JSON (`{"feel": "...", "words": "..."}` or a face
  JSON) and cached in a 64-entry LRU (`Items.kt:75-97`). `Mood.calls` = `feel.call` (needs_you
  and faces built on it) (`Items.kt:76-77`).
- `waitingPage(messages, running)`: latest PAGE awaited (`droid show --wait` unanswered), any
  turn while the chat runs (`Items.kt:198-203`; `Pages.kt:53-58`).
- `shortAnswer(text)`: single-line non-HTML answer ≤110 chars, markdown stripped
  (`Items.kt:245-246`). Used to put a short answer in Dash's bubble instead of the body.
- `latestStep` / `latestStatus`: latest STEP/NOTE (or Dash words for status), markdown-stripped
  (`Items.kt:239-251`).
- `spokenAnswer`: for an HTML answer use Dash's words, else the answer text (`Items.kt:235-237`).
- `duration(ms)`: "12s", "4m 05s", "1h 02m" (`Items.kt:270-278`).
- `AppTile` (conv, name, words, feel, calls, working, at, aside, app) and `appTiles(...)`
  sorting/filtering; `TileCache` keyed by conv identity; `tileOf` computes row words/feel from
  outcome/mood/steps (`Items.kt:129-184`). `setAside` = `notNow[id] >= last message ts`
  (`Items.kt:135-136`).

---

## 4. Streaming protocol and run state

### 4.1 Process and line protocol

One agent process per chat, launched via `phone-agent` in the device's Linux (host backend or
helper) (`Runner.kt:97-103`; `Backend.kt:314-325`; `Backend.kt:132-158`):
`enter.sh phone-agent [--engine <id>] [--resume <session>] [--model <alias>] [--reasoning <level>]`
with env `DROID_APK` and optionally `DROID_DEV=rw`, plus a lease line. The first stdout line is
`{"type":"agent","pid":...,"port":...,"token":"..."}` (`Stream.kt:5-8, 45-49`).

- **stdin (app → agent)**: one JSON line per user message:
  `{"type":"user","message":{"role":"user","content":"<text>"}}` (`Stream.kt:213-217`), plus a
  lease line `{"type":"lease","until":<epochSec>}` (`Backend.kt:367`; `Runner.kt:599-607`).
- **stdout (agent → app)**: newline-delimited JSON; `Proc.readLines` delivers lines to
  `Runner.handle` (`Backend.kt:371`; `Runner.kt:692, 746-832`). Tool result lines
  `{"type":"user"...}` are skipped unparsed for speed (`Stream.kt:39-41`).
- **stderr**: last non-blank line kept as `Proc.error` for failure status (`Backend.kt:34, 353-354`;
  `Runner.kt:708`).

### 4.2 Event extraction (`Stream.kt:parseLine`, `Ev`)

`sealed interface Ev` (`Stream.kt:5-21`) and `parseLine(line)` (`Stream.kt:39-77`):

| JSON line | Extracted `Ev` | Consumer / transcript effect |
|---|---|---|
| `type:"agent"` | `Ev.Agent(pid, port, token)`; if `new_session` add `Ev.Step(chat_step_new_session)` | Runner sets pid/port/token into `screens`/`running`; repeated as events to update transcript; `apply` ignores Agent; `new_session` becomes a STEP (`Stream.kt:45-49, 161-163`; `Runner.kt:751-762`) |
| `type:"system", subtype:"init"` | `Ev.Session(session_id)`, `Ev.Commands(slash_commands[])` | `apply` copies sessionId; Runner keeps commands list per engine (`Stream.kt:50-53, 163, 168`; `Runner.kt:764, 779`) |
| `type:"system", subtype:"status", status:"compacting"` | `Ev.Step(chat_step_compacting, Work.THINK)` | step row (`Stream.kt:55`) |
| `type:"system", subtype:"compact_boundary"` | `Ev.Compacted(auto=trigger=="auto", before=pre_tokens, after=post_tokens)` | `apply` adds a NOTE with `compactedText` (`Stream.kt:56-58, 24-28, 169`) |
| `type:"assistant"` content items: `"text"` | `Ev.Text(text)` (skips blank) | `apply` adds `Kind.NOTE`; `finishTurn` may promote last NOTE to AGENT (`Stream.kt:60-69, 164, 174-187`; `Runner.kt:775-778`) |
| content item `"tool_use"` | `Ev.Step(stepText(tool), workOf(tool))`; optional `Ev.Tap(x,y)` when command contains a tap pattern | `apply` adds `Kind.STEP`; tap emitted to `taps` flow (`Stream.kt:66, 79-89, 165`; `Runner.kt:763, 771-774`) |
| `type:"droid"` | `Ev.Droid(op, full object)` | Runner performs the `droid` action; `apply` ignores (`Stream.kt:70, 167`; `Runner.kt:766-770, 473-500`) |
| `type:"result"` | optional `Ev.Session(session_id)` + `Ev.Result(is_error, result)` | Runner: result becomes answer or error status; if error, `STATUS = "Error: " + text or "Failed"`; success → `finishTurn(result)` (`Stream.kt:71-74, 170-171`; `Runner.kt:780-830`) |

`Conv.apply(ev, now)` (`Stream.kt:161-172`): Session → copy; Text → add NOTE; Step → add STEP;
Compacted → add NOTE (localized summary); Result → error adds STATUS "Error: ..." else
`finishTurn`.

`finishTurn(result)` (`Stream.kt:174-187`): trims result; if last turn already has an AGENT
message identical to result, no-op; if result equals (or is empty and there is) the last NOTE,
promote that NOTE to `Kind.AGENT` in place (so streaming narration becomes the answer without
duplication); else append a new `Kind.AGENT` message.

`agentText(text, files, data, via)` (`Stream.kt:189-211`) builds what the agent receives:
- with `via`: calls without via and appends `\n\n[via]` (or `[via]` alone).
- with `data`: appends `\n\n[Sent from your page: data]`.
- files: one line each, path rewritten `/storage/emulated/0/` → `/sdcard/` with prefix
  `[Screenshot of my screen: ]`, `[Photo I just took: ]`, `[Attached: ]`.
- blank text + files → lines only; else `text\n\n<lines>`.

`isCommand(text, known)`: a full draft matching `/([A-Za-z][\w:-]*)(?:\s[\s\S]*)?` whose command
name is in the engine's known list is sent as typed without notes (`Stream.kt:30-37`). Commands
bypass repeat-suppression and touched prefix (`Runner.kt:273-275, 291-292`).

### 4.3 Runner state machine (`Runner.kt`)

- Refs: `Store`, `Backend`, model/engine lambdas, `holdFor` (10 min), `shown` dir, screen-in-use /
  app-in-front / hold-screen callbacks, `exitWithin` (30 s), commands get/keep (`Runner.kt:20-44,
  104-124`; `DroidApp.kt:67-69`).
- Constants: `WARM_FOR=120 s`, `WARM_USABLE=150 s`, `HOLD_FOR=10 min`, `LEASE_EVERY=60 s`,
  `LEASE_FOR=150 s`, `LEASE_SLACK=30 s`, `EXIT_WITHIN=30 s`, `REPEAT_WITHIN=10 s` (`Runner.kt:20-59`).
- Flows: `running: StateFlow<Map<convId, RunInfo>>` (working), `screens` (working or holding
  screen, also exiting process with null port), `results` (successful result text),
  `taps` (chat,x,y), `doing: StateFlow<Map<convId, Doing>>`, and request flows `pages`, `wakes`,
  `unwakes`, `notes`, `says`, `looks` (`Runner.kt:125-153`). `RunInfo(pid, port, token, started,
  closesAt)` (`Runner.kt:80-83`); `Doing(work, n, said)` (`Runner.kt:89`); `Wake` (`Runner.kt:91-95`);
  `Look` (`Runner.kt:77-78`).
- Per-run `Run` mutable fields: proc, pid/port/token, session, stdinOpen, gotResult, stopped,
  deleted, queue, engine, idle, closer, exitTimer, watched, touched, closesAt, closeOnAnswer,
  handsOn, heldScreen, leaser (`Runner.kt:155-188`).
- **prewarm/dropWarm/takeWarm**: starts a process for the next message (same engine/session/
  model) before send (voice/typing), dropped after 120 s or on demand; discarded on a run start
  generation mismatch (`Runner.kt:195-255`; `MainActivity.kt:284-295, 594-595, 454, 602`).
- **send(convId, text, files, data, wake, via)** (`Runner.kt:257-303`):
  - creates a chat with engine default if new (`store.create(text.ifBlank { first file name })`);
  - suppresses exact repeat within 10 s with no status/answer since (`Runner.kt:61-71, 267-270`);
  - clears `ownNote`; determines command (`/...` known) vs normal line; prepends `pageDone(id)`
    (pending page taps/did/tell notes) and wake wrapper `[You woke yourself up, as you asked with
    droid later: ...]`; for a new process appends `appNote(id)` (chat app dir + coming note) on
    first message (`Runner.kt:272-276, 367-392`; `Backend.kt:105-106`);
  - under lock: appends USER or WAKE message with `running=true` to the store; if no run: creates
    run and puts a fresh `RunInfo` in `screens` and `running`; if stdin open: writes `userLine`
    (prefixes `TOOK_OVER` note if touched and not command), clears gotResult/idle, marks busy;
    else queues the line; sets `doing = Doing(Work.THINK)` for a fresh run; starts `loop` on the
    first message (`Runner.kt:277-302`).
- **stop(id)** (`Runner.kt:323-348`): if run has result already → `closeOnAnswer` if not idle,
  close/release screen; if queued, clear queue + add STATUS "Stopped" + mark not running; else
  append STATUS "Stopped" (if not already stopped or queue nonempty), mark stopped, close stdin,
  clear queue, and kill process by pid when known. UI keeps a per-chat `stopping` map keyed by
  `RunInfo.started` to show "Stopping" and keep Stop disabled for that run only
  (`MainActivity.kt:215-217, 243, 515-517`).
- **retry(id)** (`Runner.kt:309-316`): only when not running; truncates messages to before the
  last turn-opening message and `send(...)`s it again (preserving wake flag); UI `retryTask`
  deletes stills from that index and starts the service (`AgentService.kt:74-80`).
- **Result handling** in `handle()` (`Runner.kt:780-830`):
  - computes `applied` early when result is non-error with text and no inline `Show` files
    (allows showing answer immediately); otherwise applies after copying shown files;
  - sets `gotResult = true`; `keep` if holdFor > 0, not error, screen port+token exist and
    `inUse(port, token)`; records `app` package in `fromFront`;
  - `held` if `keep && stdinOpen && !closeOnAnswer` → `idle = true` (process & hidden screen stay
    for next message; countdown `holdFor` starts; held screen told `holdScreen(port,token,true)`);
    else `letExit` closes stdin and starts kill timer; removes `doing`; emits success to `results`;
    triggers `keepChats()` write;
  - copies shown files (`fetchShown`) into `files/shown/<conv>/<ts><i>-<name>` and rewrites answer
    paths with `localize`; `store.update` applies and sets `running=false` (or `true` if woken
    meanwhile); `saveNow`; updates `running` minus id, sets `hold(id, run)` / `closing(id)`
    (`Runner.kt:718-731, 780-830`).
- **hold/lease/exit** (`Runner.kt:33-44, 564-634`): a held screen countdown (`closer` job,
  `closesAt`, renewed lease until close+slack); screen told held so it can sleep when unwatched;
  `watching(id, on)` keeps it open while Watch is visible and clears hands-on with `HANDS_OFF`
  (`Runner.kt:353-364`). `touched(id)` marks touched and sends `HANDS_ON` immediately if working
  (`Runner.kt:424-431`). `closing(id)` clears port/token/closesAt in `screens` while process exits
  (`Runner.kt:620`).
- **mid-run messages**: if stdin open, written immediately (`gotResult=false, idle=false`, `busy`
  re-marks running/clears hold); if process is starting/stopping, queued for next process; when a
  result arrives but another message is already queued, `handle` keeps `running=true` and
  `next()` starts a new process with queued lines (`Runner.kt:289-297, 558-562, 734-744, 819-830`).
- **`droid` op dispatch** (`Runner.kt:473-500`): `dash`, `show`, `look`, `look_done`, `later`,
  `later_cancel`, `say`, `notify`, `wait`, `gave_up`, and special `closed` handling (sets
  `stdinOpen=false` so later messages go to a new process) (`Runner.kt:766-770`). Notes:
  `notify` adds `ownNote`, manages `noteWaits` (`--wait`/`--cancel`), adds a STEP line
  "notified: title" for non-cancel/non-progress/non-at notifications, emits to `notes`
  (`Runner.kt:484-495`). `showPage` fetches HTML via backend into `files/shown/<id>/page-<pid>.html`,
  builds `PageInfo`, calls `store.withPage`, emits `pages` (`Runner.kt:508-526`). `lookPage`
  fetches HTML, emits `looks` (`Runner.kt:528-537`). `answerPage` marks PAGE reply, writes
  `pageReply` JSON to `root/.droid/replies/<pageId>.json` (`Runner.kt:460-467`,
  `Backend.kt:262-264`, `Pages.kt:129-132`).
- **Failure paths**: `failed(id, run)` CoroutineExceptionHandler adds STATUS (`Helper: ` or
  `Failed: `), `running=false`, ends waits, removes run, cancels timers/leases, kills process
  (`Runner.kt:639-662`); start failure adds STATUS; process exit without result: exit 0 applies
  `Ev.Result(false, "")` (promotes last narration), else STATUS `Failed` or `Failed: <stderr>`;
  sets `waitingOn(null,false)` (`Runner.kt:664-716`).
- **keepChats**: writes all chats as Markdown text to `/root/.droid/chats.md` (delayed 5 s or
  now) (`Runner.kt:394-409`; `Backend.kt:98-103`; `DroidApp.kt:94`).
- **delete(id)**: stops, deletes store entry, deletes session (`backend.forget`) once inactive,
  removes attachment files after process exit delay (`Runner.kt:433-447`).

### 4.4 Live "now" view derivation (`TurnScreen.kt`)

`TurnScreen` recomputes on messages/running:
- `start` = last turn-opening message index (coerced 0); `items = buildItems(messages, running,
  start)`; `steps` = Steps item at `start`; `live = steps?.live ?: running` (`TurnScreen.kt:117-121`).
- `waiting` = waitingPage; `appAt` = `messages.currentApp()`; `made` = appAt if after `start`,
  excluding a `--wait` page that was answered after the turn's answer; `before` = `appBefore(start)`;
  `answerAt` = last AGENT in this turn; `words` = answer text if non-blank and not HTML;
  `status` = last STATUS after answer; `failed` = status → `plainStatus` / generic "didn't work"
  text, split into first sentence (`failWords`) and rest (`failRest`) using BreakIterator
  (`TurnScreen.kt:122-145`).
- `tapped` = request text of a page-tap user message at `start`; `mood = lastMood`;
  `short = shortAnswer(words)`; `saysAnswer = short != null && mood.words blank`;
  `hasFrame` from `feed.frame`; `big` = working, waiting/made absent, `used` (feed has `app`),
  frame exists; `holds` = held & feed app & frame; `calls`; `hands` = not live, holds, no waiting/
  made/failed, calls (`TurnScreen.kt:146-168`).
- `app` = `made` else `before` when not big/failed and (live or no words or `backToApp`) and no
  waiting page; `inWords` = no waiting/app/big/hands/failed and not live with words not on Dash;
  `behind`/`appBehind` = app hidden behind a words answer with a "Back to the app" chip
  (`TurnScreen.kt:174-183`).
- `onScreen` enum reported via `onShown` (`TurnScreen.kt:185-193, 289-298`):
  WAITING / APP / SCREEN (big or hands) / FAILED / WORDS / NOTHING. Its `.note` string is appended
  to the user's next message by `MainActivity.send()` (e.g. "your app was on my screen") together
  with the page state for APP (`MainActivity.kt:252-268`).
- `SaveStills` saves the run's frame as the turn's still every 10 s and when screen leaves, using
  `steps.stillKey` (`s1`… or `w<start>`) (`TurnScreen.kt:431-454`; `ScreenWindow.kt:79-97`).
- App refresh: when a chat's app is shown and not running, `AppRefresh.run` may run its folder's
  executable `refresh` script if >10 min since last, then re-read the page text
  (`TurnScreen.kt:199-205`; `Surfaces.kt:24-51`).
- `Headline` words priority: listening → working (mood words or deterministic `firstWords`) →
  failWords → own mood words → short answer ("said") → page title / your turn / didn't work /
  okay stopped / here you go; `sub` while working = latest step or "Getting started"; after =
  `stepsLine` ("N steps · duration"); elapsed tail while working (`TurnScreen.kt:342-347,
  354-414`).
- Live steps: while working with no app and steps exist, show `StepsList(lines, live=true)` with
  last line highlighted (`TurnScreen.kt:266-268, 491-514`).
- `ScreenFeed` handles the live hidden-screen stream consumed by `big`/`hands`/Watch
  (`ScreenFeed.kt:32-107, 199-220`; MainActivity uses width 540 fps 2 for the chat mini window
  and Watch uses defaults width 0 fps 10) (`MainActivity.kt:504-505`; `WatchScreen.kt:117`;
  `ScreenFeed.kt:203-207`).

### 4.5 Live-screen channel (hidden display helper)

Not chat streaming but adjacent: `ScreenFeed` connects to `127.0.0.1:<port>` from the first
`Ev.Agent`, performs an HMAC-SHA256 handshake proving knowledge of the run token without sending
it (`a`/`b` nonces, labels `droid-screen-server`/`droid-screen-client`), then sends `v <width>
<fps>` and reads `[4-byte BE length]` frames: negative length = package in front (or `NO_APP`),
positive JPEG bytes up to 8 MB; app sends lines `d X Y`, `m X Y`, `u X Y`, `c`, `k <keycode>`,
`t <text>`, `h 1/0` (held) (`ScreenFeed.kt:33-107, 110, 141-152, 178-197`; `WatchScreen.kt:146-155,
226-254`).

---

## 5. Message rendering

### 5.1 Native Markdown renderer (`Markdown.kt`)

Block parser `parseBlocks(text)` (`Markdown.kt:77-130`) with:
- Fenced code blocks (` ``` ` prefix, captures info string as language) (`Markdown.kt:86-95`);
- GFM-style tables when line contains `|` and next line matches separator (≥3 dashes per column)
  (`Markdown.kt:70, 96-103, 132`);
- Quotes `>` grouped (`104-110`); standalone image/file line (`SHOW_LINE`: `![caption](path)`)
  as `Block.Show` (`111-113`; `Acts.kt:118-119`); horizontal rules (`72, 114-119`);
- Bullet (`- * • +`) and numbered (`1.`/`1)`) list items with `depth = indent/2` after tabs→2
  spaces (`Markdown.kt:68-69, 75, 115-121`);
- Headings `#`–`######` with closing hashes (`71, 122`); paragraphs join non-blank lines (`124`);
  blank lines flush (`123`).
Block types: Para, Heading(text, level), Item(marker, text, depth), Quote, Code(text, lang),
Table(header, rows), Rule, Show(path, caption) (`Markdown.kt:55-66`).

Inline parser (`INLINE` regex + `appendInline`) supports: inline code, `**bold**`, links
`[text](http…)` → URL link and `[text](/path | ~/path)` → clickable that calls
`openFile(File(path))`, `*italic*`, `_italic_`, bare `https?://` URLs (trailing punctuation
trimmed), `~~strike~~`; nested inline recursion for bold/italic/strike (`Markdown.kt:134-166`).
Inline code style: monospace, `codeHeader` background, 14 sp (`Markdown.kt:168-178`). Links are
underlined with `P.text` color (`Markdown.kt:175`).

`Markdown` composable lays out blocks in a `Column` with gaps (0 first; 6 dp between list items;
18 dp before heading; 12 dp otherwise) (`Markdown.kt:219-239`):
- Heading: titleLarge / 18sp titleMedium / titleMedium (`245-252`);
- Item: indented `depth*22dp`, bullet `•` or `◦` nested, numbered markers, muted marker color
  (`253-257`);
- Quote: 3dp left rule + muted text (`258-261`);
- Rule: 1dp hairline (`262`);
- `CodeBlock`: rounded 12 box, header row with language (or "Code") + Copy button with
  check icon for 1.6 s, body horizontally scrollable monospace 13sp/19sp, softWrap false
  (`269-288`);
- `MdTable`: bordered, horizontal scrolling columns sized to widest cell; header row shaded
  `codeHeader`; 42dp cells, 14dp horizontal padding, single-line (`290-320`);
- `Block.Show`: `ShownFile(path, caption)` (`265`).

Plain-text conversions:
- `answerText(text)` strips legacy action links (`[label](reply:…)`, `[label](screen:)` → label),
  puts standalone images on their own line, collapses whitespace (`Acts.kt:67-111`).
- `stripMarkdown(text, spoken=false)` flattens blocks (indent/bullets/tables kept; code blocks
  dropped when spoken; tables " | " or ", "; links become "label (url)" or just label; spoken
  URL becomes localized `chat_spoken_link`), HTML answers first converted by `htmlToText`
  (`Markdown.kt:180-217`).
- `hasHtml(text)`: true if an HTML tag exists outside fenced code and inline code (`Pages.kt:137-150`).
- `segments(text)`: splits into ordered Markdown/HTML segments, handling block-level HTML tags,
  raw blocks (script/style/textarea/pre/template/title), void tags, comments, blank-line
  splitting inside blocks (HTML vs Markdown), inline tag set (`Pages.kt:152-233`).
- `htmlToText(html)`: removes script/style/template/head/title/comments, turns block closings/
  `<br>` into newlines, strips tags, decodes common entities/numeric entities, trims lines
  (`Pages.kt:235-257`).
- `pageTitle(html)`: `<title>` text run through `htmlToText` (`Pages.kt:261-268`).
- `shown` / `answerText` are used for search (`Home.kt:193-210`) and notifications/voice.

### 5.2 Where each kind of answer is rendered

1. **On "now" (chat open)** (`TurnScreen.kt`):
   - Answer with HTML or PAGE in chat → `AppPage` → `FillPage` in `PageMode.SCREEN` (WebView,
     scrolls itself, footer pinned; version reload in place) (`TurnScreen.kt:521-544`; `PageView.kt:113-115, 560-617`).
   - Answer in words (non-HTML) with no app → `inWords` → `WordsBody`: `answerText` then Markdown
     in a selection container; font 20/29 sp if < 320 chars else default (`TurnScreen.kt:553-567`).
   - Short answer (`≤110` chars, single line, no HTML) and no Dash words of its own → shown in
     Dash's `SpeechBubble` ("said") and not in the body (`TurnScreen.kt:133-151, 178-180, 374-384`).
   - Failure → `FailedBody` (rest of failure sentence, muted) (`TurnScreen.kt:548-551`).
   - While working and no app yet → steps list; else nothing (`TurnScreen.kt:266-269`).
2. **History** (`ChatScreen.kt:187-203`):
   - USER message: `UserMessage` right-aligned; attachment thumbnails/chips row above, bubble
     with tap icon if `msg.data != null`, long-press opens menu (`ChatScreen.kt:284-296`).
   - AGENT message: if it's the turn's short spoken answer and turn has no Steps row, `TurnLine`
     without steps; otherwise `Answer` — `hasHtml` → `PageStill` (still image from
     `stills/<chat>/p<index>.jpg` capped by `STILL_WIDTH = 720`, 168 dp tall, tap opens
     `PageActivity` via `answerIntent`) else `Markdown(answerText(text))` (`ChatScreen.kt:324-337,
     355-376`).
   - PAGE message: if `where` is "chat"/"home" → `PageStill` (or `PageLine` if no still file);
     otherwise `PageLine` (title row with screen icon, clickable → `pageIntent`); if `reply`
     non-empty, a `YouBubble(reply, tap=true)` under it (`ChatScreen.kt:339-389`).
   - WAKE: muted line with alarm icon + text ("Droid checked back") (`ChatScreen.kt:391-399`).
   - STATUS: `StatusRow` (see §5.4).
3. **Assistant panel** (`Assistant.kt:438-453`): answer rendered in a 340 dp max scroll box;
   HTML answer → `InlinePage` in `FLOAT` mode; else `Markdown(answerText(answer))`.
4. **Full screen** (`PageActivity.kt:120-127`): PAGE or HTML answer rendered by `FillPage` FULL
   mode with `PageComposer` under it; title is page title/conv title.
5. **Notifications** use `appName`/plain text, not Markdown (`Notify.kt:144-181`); spoken
   answers use `spokenAnswer` (`MainActivity.kt:301-303`; `Assistant.kt:334-339`).

### 5.3 Attachments and shown files/images

- `AttachmentView` (`ChatScreen.kt:298-322`): `Source.SCREEN` → phone-shaped thumb (64×136 dp
  big, 26×56 small) with border; other image → square thumb (132/56 dp, sampled decode 400/168
  px); non-image → 56 dp chip with doc icon, name and uppercase extension (or "File").
- `Thumb` uses `LruCache<String, Bitmap>(24 MB)` and sampled decode off main thread
  (`Components.kt:222-244`).
- `ShownFile` (`Acts.kt:131-171`): extension in `IMAGE` set (png,jpg,jpeg,webp,gif,bmp,heic) →
  image card (ratio from header, max 300×420 dp, decode about 1080 px wide / max 8M pixels),
  caption under; tap opens `PictureViewer` full-screen dialog with pinch/double-tap zoom 1–5×,
  pan clamped, Share and Close buttons, caption at bottom (`Acts.kt:177-245`). Non-image file →
  chip tap calls `openFile` (Android `ACTION_VIEW` via FileProvider) with toast on no handler.
- Shown files are copied into `filesDir/shown/<conv>/` at answer time while the agent's Linux is
  still up and answer paths rewritten (`Runner.kt:718-731`; `Acts.kt:113-129`; `Backend.kt:279-292`).
- Stills: `Stills` writes JPEG 80 to `filesDir/stills/<conv>/<turn>.jpg` via tmp+rename
  (`ScreenWindow.kt:75-97`); `PageStill`/`Timeline`/`Welcome` decode sampled via `rememberStill`
  (`ScreenWindow.kt:99-112`).

### 5.4 Status/failure UI

- `StatusRow(text, engine, retry, onSetup)` (`ChatScreen.kt:421-448`): stopped muted with stop
  icon, else danger with error icon; displayed line is `plainStatus(...)?.text ?: statusShown(text)`;
  click toggles expansion of agent's raw words (`testTag("status_said")`) unless stopped; Retry
  pill if provided and not setup-only; if `plain.setup` shows Setup pill + Retry.
- `TurnScreen` failure body + NextStep actions (`TurnScreen.kt:137-145, 263, 272-278, 546-551`).
- `plainStatus` maps "Interrupted", empty/"Failed", Pi custom-provider, free limit, credit, Claude
  signed-out, helper/Wireless debugging, hidden display failure, Claude usage limit with reset
  time (today/day), busy/529, offline/network errors, 429 rate limit, 5xx, generic JSON/API errors
  (`Errors.kt:30-80`).
- `statusWords` removes `Error: `, `Failed: `, `Helper: ` prefix (`Errors.kt:22-28`).

### 5.5 History ordering, grouping, time labels

Covered in §1.4 / §3.2. Additional details:
- While running, items of the in-progress turn are filtered out of history (the latest turn is
  "now") (`ChatScreen.kt:151-155`).
- Gap between items: 8 dp first, 28 dp before a turn-opening message, else 12 dp
  (`ChatScreen.kt:181-185`).
- `TurnLine` (`ChatScreen.kt:258-282`): small Dash, `talk.words` bubble (agent's `droid dash`
  words, else shortened answer if ≤110 chars and no Dash words — `turnTalks`), sub = `stepsLine`
  or "What I did", tap expands still (72dp) and `Timeline`.
- `Timeline` (`ChatScreen.kt:457-478`): one line per step/note on a 18dp rail with dots; note
  rows draw a rounded square and muted style; step rows are faint.
- `turnTalks` skips mood if the turn has STATUS_STOPPED (`ChatScreen.kt:221-240`).
- `TimeLabel`: today/yesterday/date + locale time using 12/24h setting (`ChatScreen.kt:242-256`;
  `ComingUp.kt:59-66`).

### 5.6 Dash words, moods and speech

- DASH messages are JSON `{feel, words}` written by `runner.dash(id, feel, words)` only if
  `moodOf` can parse it, deduplicating the last DASH in the turn (`Runner.kt:449-458`;
  `Items.kt:84-97`).
- `Feel`/`Mood.calls`: `needs_you` (and faces built on it) means it's the owner's turn; affects
  Home "Needs you", tile `calls`, Headline words ("Your turn"), notification feel, Dash pose
  (`Items.kt:75-78, 164-184, 187-196; TurnScreen.kt:366-403`).
- `firstWords(seed)` picks one of 8 first phrases deterministically by turn timestamp, avoiding
  the previous turn's word (`Kit.kt:154-165`; `TurnScreen.kt:368-376`).
- Speaking: tapping Dash line calls `onSpeak(words)` on now (`MainActivity.kt:542`;
  `TurnScreen.kt:404-405`; `Kit.kt:217-219`), `saysAnswer` short answers go into "said"; after a
  successful result announced aloud via `speakAfter` set when the request was spoken and
  `prefs.speakReplies` on (`MainActivity.kt:288-291, 301-303`; `Items.kt:235-237`).
  Assist panel honors the same preference, not for typed requests (`Assistant.kt:334-339`).
- `droid say` speaks via Droid's own voice or phone TTS (`DroidApp.kt:86-102`; `Runner.kt:483`).

---

## 6. Tool call and tool result presentation

### 6.1 What is captured from the stream

In `parseLine`, an `assistant` content item with `type == "tool_use"` becomes
`Ev.Step(stepText(c), workOf(c))` plus `Ev.Tap` if the Bash command matches a tap regex
(`Stream.kt:60-68, 79-89`).

- **`stepText(tool)`** (`Stream.kt:133-158`):
  1. `input.description` if non-blank;
  2. else for files (`file_path` basename lowercased): Read → "screen" if startsWith `shot` or
     `screen.png`, "picture" for image extensions, else "notes read"; Write/Edit/MultiEdit →
     "page" for .html/.htm else "notes write";
  3. by tool name: Grep/Glob → notes search; TodoWrite → plan; WebSearch → web search; WebFetch →
     web page; Task/Agent → help;
  4. else `name + first 60 chars of command` (whitespace collapsed), or just name.
  String resources are localized (e.g., `chat_step_screen`, `chat_step_notes_search`).
- **`workOf(tool)`** (`Stream.kt:91-131`): enum `Work { THINK, LOOK, TAP, TYPE, SCROLL, OPEN,
  BACK, WAIT, READ, WEB, WRITE, RUN }`.
  - Read → LOOK if filename starts `shot` / ends `.png`/`.jpg`, else READ.
  - Write/Edit/MultiEdit/NotebookEdit → WRITE.
  - Grep/Glob/LS → READ; WebFetch/WebSearch → WEB; TodoWrite/Task/Agent → THINK.
  - Bash → classify command by regex order: OPEN (`am start`, `monkey -p`), TYPE (`input text`,
    keyevent editing keys, `fill`), SCROLL (`input swipe/draganddrop/scroll/roll`), TAP
    (`input tap X Y` or `tap …` at command start), BACK (other `input keyevent`), LOOK
    (`shot`/`uiautomator dump`/`screencap`), WAIT (`sleep N`), WEB (`curl`/`wget`), READ
    (`cat|head|tail|grep|rg|ls|find|less|jq`), else RUN (`Stream.kt:80-131`).
  - Anything else → RUN.
- `Work` drives Dash's live pose (`work.feel()` in `Dash.kt:198-214`), the `Doing(work, n, said)`
  map written in `Runner.handle` for every STEP/TEXT (`Runner.kt:771-778`), and `DashAtWork`
  reactions (`TurnScreen.kt:416-428`).
- `Ev.Tap` taps become `taps` flow entries `(conv, x, y)` and are shown as Dash's eyes looking
  at the normalized screen coordinates (`Runner.kt:763`; `TurnScreen.kt:427`; `WatchScreen.kt:123`).

### 6.2 What is deliberately not shown

- Lines whose first characters are `{"type":"user"` are skipped before JSON parsing; the comment
  says tool results (megabytes of screenshots) tell the app nothing (`Stream.kt:40-41`). No
  `tool_result` content, tool input JSON, thinking blocks, or intermediate assistant tool data are
  rendered.
- Only text blocks become narration NOTE; only the final `result` event produces the answer or
  error status (`Stream.kt:65, 71-74, 161-187`).
- An assistant's narration NOTE is folded into the turn's Steps list as a quieter `note` line
  (`plainLine` strips markdown) (`Items.kt:49, 67-69`).

### 6.3 Where steps appear

- **Now (live)**: `TurnScreen` headline sub = latest STEP/NOTE (or "Getting started") while working
  (`TurnScreen.kt:385-386`; `Items.kt:248-251`); when there is no app/drawing yet, `StepsList`
  pane shows all lines with the last one highlighted in lavender circle + bold while live
  (`TurnScreen.kt:266-268, 491-514`); tapping the sub opens `StepsSheet` (title "Steps so far" or
  steps line, max 420 dp scroll) (`TurnScreen.kt:281, 404, 483-489`).
- **History**: each turn's lines are one collapsible `TurnLine`; sub "N steps · duration" (counts
  non-note lines) when >0 else "What I did"; expanding shows optional still + `Timeline`
  (`ChatScreen.kt:188, 258-282`; `TurnScreen.kt:342-347`).
- **Steps line plural/duration**: `stepsLine(steps)` = `chat_steps_line` plural with n and
  `duration(end - start)` (`TurnScreen.kt:342-347`).
- **Assistant panel**: only the latest line in Dash sub (`Assistant.kt:410-412`); full steps are
  not shown in the panel.
- **Notifications/Home tile words**: latest step (`Items.kt:174, 249-251`).

### 6.4 Engine slash commands and the `/` menu

- `Ev.Commands(names)` from `system:init` `slash_commands` is saved per engine through
  `keepCommands` (`Runner.kt:764`; `DroidApp.kt:67-69`).
- `CommandList`/`commandsFor`: offered only when the entire draft matches `/([\w:-]*)`; empty
  query shows up to 4 everyday commands present in engine list in fixed order (compact, context,
  clear, model, effort, usage); with letters, matches starting with typed plus others sorted,
  max 5; tapping inserts `"/name "` (`ChatScreen.kt:555-602`).
- Commands have human descriptions in `COMMAND_HELP` resources (`ChatScreen.kt:583-591`).

### 6.5 Stop, retry, failure (tool-adjacent state)

- Stop button in chat top row while running, with `stopping` per-run guard (`MainActivity.kt:515-517`).
- Retry wired from StatusRow and TurnScreen failure/stopped; repair path requires `helperUp` for
  helper failures (`TurnScreen.kt:272-278`; `ChatScreen.kt:439-446`; `MainActivity.kt:541`).
- `repeats()` suppresses accidental duplicate identical request within 10 s (`Runner.kt:61-71`).
- `Interrupted` status inserted on load of a chat left running (`Store.kt:162-165`); translated
  (`Errors.kt:48`).

---

## 7. Composer and attachments

### 7.1 Root-level state and send flow

`Root` state (`MainActivity.kt:198-224`):
- `draft` (`rememberSaveable` String) and `files` (`remember` list of `Attachment`; not saveable),
  `typing`, `attaching`, `query`, `watching`, `handoff`, `stopping`, `snack`.
- `rememberPickers(denied = { snack = Snack(it) }) { files = files + it }` built at root
  (`MainActivity.kt:223`; `Attachments.kt:116-138`).
- `send(text, via)` (`MainActivity.kt:246-273`):
  - returns null if text blank and no files;
  - clears `stopping` for current chat, stops speaker, haptic tick, switches to CHAT screen;
  - builds `shows` from `shownNow` (only if same conv) and `note(seen)` = via and/or screen note
    (append `, with <state>` when page state is read);
  - if `OnScreen.APP` and `ScreenPage.view(conv)` exists: clears draft/files, evaluates
    `window.droid && droid._state ? droid._state() : ''` in the page with a 1500 ms fallback
    timeout, sends once with the state appended via `ownerSend(..., note(seen))`; discards files
    if send returns null;
  - otherwise `ownerSend(ctx, convId, text.trim(), files, note())`, sets `convId`, clears draft,
    files, and search query.
- `ownerSend(ctx, conv?, text, files, via)` (`Surfaces.kt:93-104`): if the chat has a waiting page
  and no files, answers that page (`pageSend`) and returns chat id; else `startTask` →
  `AgentService` → `runner.send` (`AgentService.kt:27-33`; `Runner.kt:263-303`).
- Composer `onText` callback (`MainActivity.kt:591-597`): cancels listening if typing while
  listening; transitioning blank→non-blank calls `runner.prewarm(convId)`; non-blank→blank calls
  `dropWarm()`; stores draft.
- Draft/attachment lifecycle: switching chat or `open(id)` discards files and clears draft
  (`MainActivity.kt:344-348`); removing attachment discards its file (`MainActivity.kt:598`);
  lifecycle observer drops/prewarms warm process when app stops/starts with a non-blank draft
  (`MainActivity.kt:307-323`); `typing` is set true from HomeSearch "Ask" chip, share intent,
  "Type instead" dialog (`MainActivity.kt:449, 383, 526`).
- `onSend` composer: cancels voice, `send(draft)`, `typing=false`, clears focus
  (`MainActivity.kt:600`).

### 7.2 Composer component states

`Composer(...)` (`ChatScreen.kt:486-553`):
- While `listening` → `ListenBar(level, onFinishListening, onCancelListening, onType =
  onTyping(true))` (`ChatScreen.kt:497`; `Kit.kt:327-339`).
- At rest (`!typing && text.isEmpty() && files.isEmpty()`) → `TalkBar(onVoice, onType =
  onTyping(true), onAdd = onAttach, typeOnly = typeOnly)` (`ChatScreen.kt:500-503`).
  `typeOnly = !setup.voice` hides the mic path and shows "Tap to type" (`MainActivity.kt:605`).
- Otherwise the expanded lavender pill:
  - attachments `LazyRow` of `AttachmentView(big=false)` with a remove "X" badge → `onRemove(a)`;
  - row: talk-instead mic (unless typeOnly) → `onVoice`; input area `BasicTextField` with
    placeholder "Message Dash" when empty; `maxLines = 6`; font 18sp/25sp; cursor `P.call`;
    capitalization Sentences; IME action Send; `KeyboardActions(onSend)` when canSend; hardware
    key preview: Enter (without Shift) while `canSend` sends, Shift+Enter falls through to
    newline (`ChatScreen.kt:504-546`);
  - right: `RoundAction` send button (48dp, `P.call` background, testTag `send`) when
    `canSend = text.isNotBlank() || files.isNotEmpty()`, else add attachment icon button (52dp,
    testTag `attach`) (`ChatScreen.kt:547-549, 604-611`).
  - request focus when `typing` becomes true; leaving focus while empty (and no files) closes it
    back to the talk bar via `onTyping(false)` (`ChatScreen.kt:504-507, 541`).
- `text` may be injected from outside (voice partials, share text): if the field's text differs,
  it's rebuilt with cursor at end (`ChatScreen.kt:535-536`).

### 7.3 Voice/typing interaction (root)

- `listen()` (`MainActivity.kt:279-296`): stops speaker, clears focus, `typing=false`, remembers
  `typed = draft.trim()`, prewarms `convId`, starts `voice.start(null, onPartial, onFinal,
  onNothing, onError)`. Partial results update draft as `typed + " " + partial`; final text sends
  with `"I said this aloud"` via note (or `"I said this aloud, and your answer is read aloud to me"`
  when `prefs.speakReplies`), adds chat to `speakAfter` and prepares speaker; no speech/error
  restores draft and drops warm process; toasts error or "didn't catch".
- Typing while listening cancels voice (`MainActivity.kt:593`); ListenBar type button also
  cancels via `onTyping` (`MainActivity.kt:604`).
- `talk()` checks speech installed → else `needVoice` dialog offering Setup/download or
  "Type instead" → requests mic via `rememberWithMic` (`MainActivity.kt:297-298, 447-449`).
- `LevelBarsImpl` draws 4 animated bars driven by `voice.level()` (`ChatScreen.kt:613-628`).

### 7.4 Attachments pipeline (`Attachments.kt`)

- `MAX_BYTES = 100L shl 20` (≈105 MB) (`Attachments.kt:30`); files stored in
  `getExternalFilesDir("uploads")/<8-char UUID>/<safeName>` (fallback `filesDir/uploads`)
  (`Attachments.kt:32-39`).
- `safeName`: ASCII `[A-Za-z0-9._-]`, extension ≤10 alnum chars kept separately, base up to
  80 chars (79−ext length if ext), trims `._`, fallback `"file"`; non-ASCII names become
  `file.<ext>` (`Attachments.kt:41-52`).
- `import(ctx, uri)`: queries DISPLAY_NAME/SIZE, rejects reported size > MAX; MIME or
  `application/octet-stream`; extension from MIME via `MimeTypeMap`; copies with `copyAtMost`
  (streaming cap; over-cap returns false and leaves partial file, caller drops it); returns
  `Attachment(name, path, mime)` with default Source.FILE; failures return null and delete slot
  (`Attachments.kt:54-87`).
- Pickers: photos via `PickMultipleVisualMedia(10)` (ImageAndVideo), files via
  `OpenMultipleDocuments()` with `*/*`; camera via `rememberCamera` → `TakePicture()` with
  FileProvider URI, saves to slot `photo_<epoch>.jpg`, Source.CAMERA, needs CAMERA permission
  (`Attachments.kt:115-161`). `rememberPickers` imports each URI off main thread, shows toast
  `chat_attach_failed` if any fail, appends successful ones (`Attachments.kt:117-138`).
- Share import `importShared(ctx, uris)` takes first 10 (`Attachments.kt:89-90`;
  `MainActivity.kt:374-385`).
- Discard: `discard(a)` deletes file + parent slot folder (`Attachments.kt:107-111`); called for
  unsent files on remove/chat switch/delete/send failure.
- Attachment rendering in composer and `UserMessage` (§5.3); transcript text lists file names
  (`Attachments.kt:170-182`).
- `AttachSheet` rows: Camera, Photos, Files (`ChatScreen.kt:630-643`; `MainActivity.kt:446`).

### 7.5 Page answer input

- `PageActivity.PageComposer(hint, onSend)`: single-line lavender pill, clears after send,
  `ImeAction.Send` (`PageActivity.kt:140-156`).
- `PageActivity` send: `pageSend(ctx, conv, pageId, text, null)`, then `openChat` + close
  (`PageActivity.kt:126`).
- Assistant `TypedRequest`: multi-line (max 6) bordered field with mic (if voice), send button,
  auto-focus (`Assistant.kt:468-494`).

---

## 8. Interactive page hosts and pages

### 8.1 Page model and lifecycle rules (`Pages.kt`, `Surfaces.kt`)

- A page is a `Kind.PAGE` message whose `text` is the HTML and `data` is `PageInfo` JSON
  (`Pages.kt:14-39`). Fields: `id`, `wait`, `where` (default "chat"; others
  "full", "float", "home", "notify" from `droid notify` page buttons), `title`, `reply`
  (null until answered; empty when answered as a message), `note` (notification id for a
  notification page), `base` (app folder in Linux, for relative files), `path` (file re-readable
  by refresh), `past` (earlier showing kept only for history, HTML dropped) (`Pages.kt:23-39`).
- Answer with HTML (`Kind.AGENT` containing HTML) is also a live page ("chat's app") (`Pages.kt:60-64`).
- `Conv.page(pageId)`, `pageIndex(pageId)` (latest non-past PAGE with that id) (`Pages.kt:41-45`).
- `awaits(index, working, noteWaited)`: a PAGE that is unanswered, non-past, wait=true (or
  notification-gated via `note`), no later STATUS, while working (`Pages.kt:53-58`).
- `currentApp()`: newest AGENT-with-HTML or PAGE with where chat/home and non-past (`Pages.kt:64`).
- `appBefore(start)`: previous app kept into a new turn unless a non-HTML AGENT after it opened a
  new turn or a non-stopped STATUS occurred (`Pages.kt:68-76`).
- `pageLive(index, working, noteWaited)`: an answered PAGE is dead; otherwise live if in the
  latest turn, or it is the chat's current app, or awaited (`Pages.kt:78-88`). Single liveness
  test used by all surfaces via `Surfaces.pageLive` (`Surfaces.kt:60-71`).
- `withPage(info, html)`: new PAGE; or same id updated in place if in latest turn; else old
  showing becomes `past` (text cleared, html dropped) and new showing appended (`Pages.kt:90-103`).
- `withPageText(pageId, html)`: refresh in place, update title (`Pages.kt:105-111`).
- `answered(pageId, reply)`, `waitingOn(pageId, on)` (`Pages.kt:113-127`).
- `pageReply(text, data)` JSON `{text, data}` with `data` parsed as JSON if possible (`Pages.kt:129-132`).
- App folder: `appDir(apps, conv)` under `/root/apps`; `appBase(apps, path)` if `path` is under
  it (≥2 parts, no `.`/`..`); `appName(conv)` = named title, else current app `<title>`, else conv
  title (`Backend.kt:105-117`; `Pages.kt:270-280`). `droid show` on a path under `/root/apps/...`
  defaults id to `"app"` so re-showing updates in place (`assets/setup/bin/droid:218-222`).
- `chatOrigin(conv, info)` = `app:<conv>` for where chat or no info, else `page:<conv>:<id>`; a
  single origin per chat keeps localStorage across versions; `pageOrigin(name)` = SHA-1 prefix of
  name + `.droid.page` (`Pages.kt:270-276`; `PageView.kt:164-166`).
- `presentPage` routing from `Runner.pages` (`DroidApp.kt:86`; `Surfaces.kt:155-168`): "full" →
  if app resumed or overlay permission is granted, start `PageActivity`; else notification with
  tap `page:<id>`; "float" → overlay if allowed else same notification; anything else → if
  `wait && !resumed`, notification "waiting for answer" tap `chat:` (`Surfaces.kt:162-167`).
  `canOverlay` checks `Settings.canDrawOverlays` and tries `appops set ... SYSTEM_ALERT_WINDOW
  allow` through the host (`Surfaces.kt:170-177`).
- `droid send` / `droid.show --wait` handshake: agent's `droid show FILE --wait` writes the page
  request object to its stdout (`emit(op="show", path, id, where, wait)`) and polls
  `/root/.droid/replies/<pid>.json` (timeout 540 s default) (`assets/setup/bin/droid:200-232,
  172-198`). Runner answers via `answerPage` / `pageReply` (`Runner.kt:460-467`); a page or
  notification button can answer (`Notify.answer` writes `n-<id>` reply) (`Notify.kt:278-284`).
- `Notify` page buttons: `droid notify --button LABEL page:FILE` copies the page at prepare time
  under a notification-derived id `n-<id>-<hash>`, posts it into the chat when the notification
  is posted (where "full", `note = notification id`), and a button opens it through
  `NoteActivity` → `pageIntent` (`Notify.kt:84-94, 148-157, 296-314`). The page's send answers
  the waiting notification if `noteWaited` (`Surfaces.kt:84-91`; `Pages.kt:53-58`).

### 8.2 `PageWebView`: security, serving, JS bridge (`PageView.kt`)

**Host setup and serving** (`PageView.kt:184-415`):
- `PageWebView(ctx, origin)` extends `android.webkit.WebView`: JS enabled, DOM storage enabled,
  media playback no user gesture, file/content access disabled, scrollbars/overscroll off,
  transparent background (`PageView.kt:235-245`).
- Index and assets are served via `shouldInterceptRequest` for `https://<origin>` (host must
  match exactly, method GET): `/` → current document; `/_droid/marked.js`; `/_droid/font.ttf`
  (`/product/fonts/GoogleSansFlex-Regular.ttf` if readable); `/_droid/icons.woff2`; otherwise
  file lookups (`PageView.kt:344-359, 407-414`).
- File lookup (`file(path)`): local files only if inside `actions.shown` dir; absolute paths
  named in the page (`namedPaths`) fetched from the agent's Linux through `actions.fetch`;
  relative paths resolved against the app folder `base` (no dotfiles, no traversal), also via
  `actions.fetch` (`PageView.kt:361-372`; `Pages.kt:262-263, 287-292`; `Surfaces.kt:131-136`).
  Missing files return 404; every served response carries CSP:
  `script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; object-src 'none'`
  (`PageView.kt:169-176, 409-411`).
- Every response has `PAGE_CSP`; scripts off-origin (web) are blocked, images/styles/fetch/frames
  load from anywhere (`PageView.kt:171-176`).
- Native bridge: `WebViewCompat.addWebMessageListener(this, "DroidNative", setOf("https://*.droid.page"))`
  only when feature supported; messages accepted only when `mainFrame && from.host == origin`
  (`PageView.kt:247-250`). `window.DroidNative` is checked by `droid.js` (`droid.js:16-24`).
- Links: main-frame navigation to other hosts allowed only while within tap grace and only via
  `browsable()` (rejects non-BROWSABLE intents, clears component/selector) then
  `actions.open(url)` (`PageView.kt:374-378, 682-694`). `openLink` blocks intents resolving to
  Droid itself and strips URI grants (`PageView.kt:666-680, 696-711`).
- Camera/mic: `WebChromeClient.onPermissionRequest` grants video/audio capture only for the page
  origin, while live, within tap grace (`PageView.kt:398-405`).
- Tap tracking: touches and IME text count as taps with `TAP_GRACE = 15_000 ms`
  (`PageView.kt:168-169, 280-299`).
- Live/done state: `live` setter re-arms if live again; `markDone` toggles `droid-done` class on
  `<html>` when sent or not live (dims controls, CSS disables pointer events) (`PageView.kt:193-209,
  301-307`; `droid.css:147-150`). `working` setter calls `droid._settle()` when work stops
  (`PageView.kt:210-216`).
- Height/footer reports: JS posts `{op:"height", h}` (CSS px × density) and `{op:"footer", on}`;
  host stores `pageHeight`/`hasFooter`, invokes `onHeight`/`onFooter` (`PageView.kt:217-224,
  309-321`).
- Reload in place (`reload(document, paths, folder, ver)`): if version differs and loaded/not
  dead, calls `droid._keep()` (scroll + changed fields), snapshots the current view via
  `Bitmap.draw`, overlays that picture, loads new doc; on `onPageFinished` calls `droid._restore`
  then fades cover after 120 ms (`PageView.kt:258-278, 380-387`; `droid.js:69-102`).
- Renderer crash → `dead = true`, removes view, calls `onGone`; host recreates a new WebView
  (`PageView.kt:389-395`; `PageView.kt:527-534, 603-614`).
- `PageCache`: LRU of `PageWebView`s by key with `keep` limit; heights cached; `clear()`
  destroys views; `LocalPageCache` composition local (`PageView.kt:417-440`). `MainActivity`
  creates a chat-scoped cache with `keep = 2` (`MainActivity.kt:230-234`); `TurnScreen` has its
  own `PageCache()` for app views (`TurnScreen.kt:195-198`); `InlinePage` uses local cache or own
  (`PageView.kt:510-541`); `FillPage` uses `shared ?: LocalPageCache ?: own` (`PageView.kt:560-579`).

**JS bridge message handling** (`onMessage`, `PageView.kt:309-342`):

| `op` | Checks | Action / reply |
|---|---|---|
| `height` | — | store scaled height, call `onHeight` |
| `footer` | — | store `hasFooter`, call `onFooter` |
| `dash` | — | `actions.dash(feel, words)`; answer true |
| `close` | — | `actions.close()`; answer true |
| `send`, `run`, `screen`, `open` | actions non-null; `byTap()` (within 15 s); `op != "open"` requires `actions.live`; errors `"Not available here"`, `"droid.<op> works from the owner's tap"`, `"This page was answered already"` | `send`: `actions.send(text, data)`, mark sent/done if no longer live; `screen`: `actions.screen()`; `open`: `actions.open(url)` + `actions.did(label, "opened <url>")`; `run`: background thread `actions.run(command)` → `{out, code}`, `actions.did(label, "ran `cmd` (exit code)")` |

Replies post `{id, result|error}` to the JS `DroidNative` reply proxy (`PageView.kt:311-316`).

**`droid.js` (injected into every page and answer)** (`assets/page/droid.js`):
- Public API: `droid.send(text, data)`, `droid.run(command)` → `{out, code}`, `droid.dash(feel,
  words)`, `droid.screen()`, `droid.open(url)`, `droid.close()`, `droid.dark`
  (`droid.js:1-12, 60-67`).
- Calls go through `call(op, args)` which posts `{op, id, ...}` to `DroidNative`; marks the
  pressed button `.droid-busy` (spinner in CSS), removes it and adds `.droid-done` (check) on
  success for non-`send` calls; labels `run`/`open` from the button text for the agent
  (`droid.js:25-57`; `droid.css:219-223`).
- Internal helpers called by host: `_settle()` (clear busy), `_keep()` / `_restore(k)` (scroll +
  field values unless new version changed them), `_lint()` (layout QA: overflow, cut-off, small
  tap targets, overlap/touch, small text, bad icon names; returns up to 12 strings),
  `_state()` (summary of contenteditable drafts, checked boxes/radios, input/select values as
  English phrases, for `LookPage` and `MainActivity.send`), `_render(segs)` (fills `#droid`
  with `marked.parse(t, {gfm:true, breaks:true})` for Markdown segments and raw HTML for HTML
  segments, then runs scripts in order, fires DOMContentLoaded/load) (`droid.js:69-199`).
- Housekeeping: field tracking (`orig` WeakMap) for `_keep`; height reporting via
  ResizeObserver + `load`; footer detection (last element a `<footer>` with controls, reports
  footer present; reserves bottom padding in `screen` mode); `tidy()` groups adjacent buttons
  into `.row.droid-buttons`; `rise()` adds `.droid-rise` to first 6 blocks; MutationObserver
  re-tidies (`droid.js:201-273`).
- The page's own inline scripts run after render in order; `droid.js` runs before the document
  loads because the host injects it in `<head>` (`PageView.kt:137-140`).

**`droid.css`** (`assets/page/droid.css`): injects theme CSS variables from the app palette
(`PageView.kt:125-134`), `@font-face` "Droid Sans" (system font file) and "Droid Icons" (Material
Symbols ligature font in assets) (`droid.css:10, 183-200`); mode-specific padding/overflow
(`html.inline/screen/full/float`) (`droid.css:21-28`); typography, cards, `.big`, `.row`,
`.stack`, controls (`button/.button`, `.primary`, `.quiet`, `.danger`, `:disabled`), `.tiles`,
`.hero`, `.item`, `.value`, `.avatar`, `.chips`, `.more`, `.progress`, `input.switch`,
`footer` (fixed on `screen` mode with gradient + `droid.js` padding), `droid-done` dimming,
form inputs, `label.option`, icons, `.photo`/`.thumb`, `.bubbles`, `.me`, contenteditable,
`.droid-busy`/`.droid-done` indicators, `.droid-rise` animation (`droid.css:30-232`).

### 8.3 Host surfaces in detail

1. **Chat now — `AppPage` (`TurnScreen.kt:516-544`)**:
   - Determines message at index (made or before); `version = "${kind}:$at:${text.hashCode()}:$refreshed:$dark"`.
   - If PAGE: `ChatPageActions(ctx, conv.id, info.id, onScreen = onTakeOver)`, `FillPage` key
     `app:<conv>:<dark>`, origin `chatOrigin(conv.id, info)`, document
     `pageDocument(cx, m.text, dark, PageMode.SCREEN)`, namedPaths, base from PageInfo, live =
     `pageLive(app, conv, at)`, screenOf = conv id, shared cache, still (kept while `keepsStill`),
     working = live.
   - If AGENT with HTML: same with `answerDocument`, origin `chatOrigin(conv.id)`,
     `ChatPageActions(ctx, conv.id, null, isLive = { pageLiveNow(...) }, onScreen)`.
   - `Going` overlay shows the tapped button's label busy while working on the app when the
     message is not this turn's app (`TurnScreen.kt:316-324`).
   - `ScreenPage.set/clear` registers the shown WebView as the chat's page so `send()` can read
     `_state()` (`PageView.kt:581-585, 654-664`; `MainActivity.kt:256-265`).
2. **Waiting page (`TurnScreen.kt:569-580`)**: PAGE awaited mid-turn fills screen via `FillPage`
   key `screen:...`, `PageMode.SCREEN`, `ChatPageActions` with `onScreen = onTakeOver`; title
   from `PageInfo`.
3. **History page** (`ChatScreen.kt:329-389`): image still (kept by `FillPage`/`keepStill`
   PixelCopy) or a line; tap opens `PageActivity` (`pageIntent` / `answerIntent`, `Surfaces.kt:139-147`).
4. **Full-screen page (`PageActivity.kt:89-128`)**: resolves page by id or answer index; if chat/
   page gone closes; `awaited` flag shows "Your turn" under title; `ChatPageActions` with
   `onScreen = { openChat(ctx, conv, handoff=true); onClose() }`, `onClose`, `onSent = { openChat
   (handoff=false); onClose() }`; `FillPage` FULL mode; `CloseWhenAnswered` closes on reply;
   `PageComposer` sends via `pageSend` and reopens chat.
5. **Floating page (`FloatPage.kt:147-184`)**: overlay window (params at `FloatPage.kt:63-73`);
   `FloatCard` collects convs/running, computes `waits`/`live`, closes on reply or missing chat/
   page; `DashMini` handle over a 28dp-rounded card with title row and close; `InlinePage` in
   FLOAT mode with max height 62% of screen height (`FloatPage.kt:167-180`); root view toggles
   `FLAG_NOT_FOCUSABLE` on touch and restarts IME when focused (`FloatPage.kt:101-136`).
   One at a time; same page updated in place (`FloatPage.kt:58-60`).
6. **Assistant panel pages (`Assistant.kt:427-453`)**: waiting page → `InlinePage` FLOAT (max
   420 dp) with `PanelPageActions`; answer with HTML → `InlinePage` with `LocalListDrag`;
   `PanelPageActions` defers `send/open/screen` to `unlocked`, and refuses `run` on lock with a
   message (`Assistant.kt:191-204, 315-331`).
7. **Look (`LookPage.kt:33-159`)**: draws the page on the agent's hidden display via
   `Presentation` (if display supports it) or overlay; fixed top/bottom margins (TOP_DP =
   28+60+104, BOTTOM_DP = 28, TALK_DP = 78) with placeholder Dash/talk text rows; waits for
   `onLoaded`, then after 700 ms checks `web.hasFooter` to show/hide the talk bar; after 500 ms
   runs `droid._lint()` and replies `{ok, problems}`; auto-hides after 60 s; actions no-op except
   `fetch` (`LookPage.kt:47-153`). `droid look` prints screenshot path + "Droid noticed: …"
   (`assets/setup/bin/droid:235-270`).
8. **Notification-opened pages (`Notify.kt`)**: page HTML pre-fetched at prepare, inserted into
   chat with `note = notification id` when posted; the page's `send` answers the waiting
   notification rather than starting a task (`Surfaces.kt:78-91`; `Notify.kt:147-157, 279-284`).
9. **App refresh (`AppRefresh`, `Surfaces.kt:24-51`)** and `keepStill` (`PageView.kt:619-650`):
   only for pages from an app folder with `path`; `refresh` script run in folder via
   `backend.run`, HTML re-fetched and stored (`withPageText`), and the screen reloads in place
   (`TurnScreen.kt:199-205, 529, 612`).
10. **Answer rendering pipeline for HTML answers** (`PageView.kt:145-162`): `answerDocument`
    produces doctype + `<head>` preamble (theme vars, CSS, droid.js) + `marked.min.js` +
    `<main id="droid">` + `droid._render(segmentsJson(text))`; PAGE documents have the preamble
    inserted into their existing `<head>` / `<html>` / wrapped in body (`pageDocument`);
    `segmentsJson` JSON arrays with `<` escaped by `scriptSafe` (`Pages.kt:282-285`;
    `PageView.kt:142-162`).

### 8.4 `PageActions` implementations

- `ChatPageActions` (`Surfaces.kt:111-137`): `send` guarded by `live`, calls `pageSend` then
  `onSent`; `run` = `app.backend.run(command)`; `dash` = `runner.dash` if live; `screen` posts
  `onScreen` to main; `open` = `openLink`; `close` posts `onClose`; `did` = `runner.pageDid(conv,
  label, what)`; `fetch` = `backend.fetch` into `files/shown/<conv>/linux-<sha1(name)>-<name>`;
  `shown` = `Shown.dir(conv)`; `live` lambda.
- `PanelPageActions` (`Assistant.kt:196-204`) wraps above with unlock checks.
- `LookPage.lookActions` (`LookPage.kt:140-153`): all mutations no-op; `fetch` copies into
  `Shown.dir(app, conv)`.
- `pageSend(ctx, conv, pageId, text, data)` (`Surfaces.kt:78-91`): cancels page notification;
  if page is live and awaited → answers (notification path if `page.note` non-empty, else
  `runner.answerPage`); else starts a task with `data = data ?: "{}"`; marks PAGE `answered`;
  if page was not `currentApp` also marks answered (empty reply for message case); otherwise
  current app goes on live.
- `runner.pageDid`/`pageDone`/`tell` feed agent the owner's taps and system notes with next
  message (`Runner.kt:379-392, 411-422`).
- Handing over the hidden screen from a page (`droid.screen()`): `onScreen` in chat is
  `MainActivity` `onTakeOver = { handoff = true; watching = true }` (`MainActivity.kt:540`);
  `PageActivity` opens chat with `EXTRA_WATCH/EXTRA_HANDOFF`; `Assistant` starts MainActivity
  with `EXTRA_HANDOFF` (`PageActivity.kt:108-110, 162-165`; `Assistant.kt:321-326`).

---

## 9. Android-specific behavior needing a Windows analogue

| Android mechanism (source) | Behavior | Windows equivalent to design |
|---|---|---|
| Single Activity + Compose state machine, `BackHandler`, `AnimatedContent`, `rememberSaveableStateHolder` (`MainActivity.kt:175, 452-478`; `AndroidManifest.xml:59-64`) | 10 internal screens, no URL/router; explicit parent map; state preserved per screen; config changes don't recreate | Single main window with explicit screen state/stack (or equivalent), Back = Alt+Left/Esc/mouse back; preserve per-screen UI state; do not reset on resize/theme |
| `onNewIntent` + intent extras (`EXTRA_CONV`, `EXTRA_WATCH`, `EXTRA_HANDOFF`; `EXTRA_PAGE`, `EXTRA_AT`), `launchMode=singleTop`, `FLAG_ACTIVITY_CLEAR_TOP/SINGLE_TOP` (`MainActivity.kt:147-172`; `PageActivity.kt:162-165`; `Surfaces.kt:139-147`) | External entry opens a chat/page in the existing instance; page reused for same `data` URI | Deep-link/command-line/second-instance activation via single-instance app + IPC/CLI args; open chat/page by ids; reuse existing window |
| Share sheet `ACTION_SEND`/`SEND_MULTIPLE` (`MainActivity.kt:161-170`; `AndroidManifest.xml:70-75`; `Attachments.kt:89-90`) | Shared text/files prefill a new chat draft, import up to 10 | Accept files/URLs/text via OS "Open with"/drag-drop or CLI; prefill draft with attachments, max 10 |
| Compose UI + Material3 `ModalBottomSheet` (`Components.kt:119-135`) | All sheets are bottom modals with title/rows; sheet closing animates | Desktop dialogs/popovers/side sheets or an in-window modal; preserve ActionSheet semantics (dismiss, title, danger rows, text dialog preselection) |
| Android `WebView`, `WebViewClient.shouldInterceptRequest`, `WebViewCompat.addWebMessageListener`, `shouldOverrideUrlLoading`, `onRenderProcessGone`, `WebChromeClient` permissions (`PageView.kt:184-415`) | Synthetic `https://<origin>.droid.page` served by app; `window.DroidNative` bridge; CSP; file serving; navigation guard; renderer crash recovery | Use WebView2 (or similar) with virtual host name mapping (e.g. `*.droid.page` → in-app resource handler) and a `window.chrome.webview` bridge exposed as `window.DroidNative`; enforce same CSP and origin checks; recreate control on renderer crash; permission prompts from user gesture |
| Android `Presentation` / `TYPE_APPLICATION_OVERLAY` (`FloatPage.kt:52-145`; `LookPage.kt:47-119`; `Surfaces.kt:162-177`) | Floating page over other apps; page drawn on hidden display; `appops` self-grant | Desktop: frameless always-on-top auxiliary window for floating pages; no hidden-display equivalent — `droid look` for page QA must be redefined (e.g. offscreen render/headless page + layout lint in-app) or dropped |
| Android hidden display + `VdHelper` frame socket (`ScreenFeed.kt:32-197`; `WatchScreen.kt:88-158`) | Live phone screen frames from 127.0.0.1 helper with HMAC token handshake; touch/key forwarding; held signal | Desktop port targets Windows agents with no virtual Android display; Watch/live-screen surfaces have no direct analogue and should be omitted or adapted if the Windows backend exposes a similar stream; if a stream exists, reuse the length-prefixed frame + line-command protocol and HMAC handshake |
| `POST_NOTIFICATIONS`, channels, `Notification.Builder`, `PendingIntent`, `RemoteInput`, `BigPictureStyle`, progress, `NoteActivity`, `deleteIntent` (`Notify.kt:30-314`; `AgentService.kt:100-...`) | Agent notifications with buttons/reply/progress/image/lock-screen privacy; notification actions run commands or send messages; page buttons answer via notification | Windows toast notifications / Action Center (or tray) with buttons and text input inline; map actions (`run:`, `open:`, `page:`, `chat:`, `screen:`, `dismiss:`), reply, progress, image, `--at` scheduling, `--wait` reply; a notification with inline text input is the RemoteInput analogue |
| Foreground service keepalive `AgentService` with ongoing per-run notification (`AgentService.kt:100-...`; `AndroidManifest.xml:120-127`) | Keeps process alive while any run is up; ends when no runs | Windows: keep app process alive in tray/background (no OS forced freeze like Android), show run status in tray/taskbar; no foreground-service concept needed |
| `AssistActivity` as VoiceInteractionService overlay (`Assistant.kt:99-466`; `AssistService.kt`; `AndroidManifest.xml:79-92, 102-119`) | Long-press power opens panel over other apps/lock screen with screenshot of app underneath | Windows: global hotkey/floating assistant window or tray quick-ask; drop lock-screen/voice-match gating and app screenshot unless deliberately emulated; preserve panel's states (listening/typing, waiting page, answer, Open chat, take over) |
| Android voice: `Speech`/sherpa-onnx STT, `Speaker`/TTS, `VoiceMatch`, mic permission, `RECORD_AUDIO`, Bluetooth (`Voice.kt`, `Speech.kt`, `Speaker.kt`, `VoiceMatch.kt`; `AndroidManifest.xml:14-16`) | Tap-to-talk, live partials, speaker-toggle barge, read-aloud replies, voice lock-screen verification, local speech model download | Windows: use WinRT/OS speech APIs or bundle an STT; remove lock-screen voice match and Bluetooth specifics; preserve composer state machine (TalkBar/ListenBar, typed+voice mix, "read answer aloud" pref) |
| Camera app via `TakePicture` + FileProvider; SAF photo/file pickers (`Attachments.kt:116-161`; `AndroidManifest.xml:174-182`) | Camera, photo/video multi-pick up to 10, document multi-pick; files copied to app uploads folder | Windows: file-open dialogs (multi-select), optional camera capture via OS camera UI; keep copied-into-uploads model, 100 MB cap, safeName, file naming slots |
| `FileProvider` + `ACTION_VIEW`/`ACTION_SEND` for shown files and Share chat transcript (`Acts.kt:211-232`; `Attachments.kt:163-182`) | Open a shown file with default app; share transcript via chooser | Windows: ShellExecute/open-with and share/copy text; transcript generation can be reused verbatim |
| IME insets (`imePadding`, `navigationBarsPadding`, `statusBarsPadding`), `BasicTextField` IME actions, hardware Enter/Shift+Enter handling (`MainActivity.kt:507`; `ChatScreen.kt:537-545`; `PageActivity.kt:112`; `WatchScreen.kt:105-156`) | Composer/full-screen/sheet keyboard avoidance; Enter sends, Shift+Enter newline on hardware keyboards; IME Send action | Normal desktop layout: Enter sends, Shift+Enter newline (match), no soft-keyboard insets; handle global shortcut conflicts (e.g. Enter inside page/editor fields) |
| Gestures: pull-to-scroll past top → History, pull past bottom of History → now (only via nested scroll, pages keep their own); swipe-left row 40% → "Not now"; bottom sheets drag (`Pull.kt:19-50`; `ChatScreen.kt:173-178`; `Kit.kt:428-447`; `TurnScreen.kt:170-173`; `PageView.kt:475-501`) | Mobile-only affordances; mouse wheel/trackpad cannot pull | Replace with explicit History button (already in chat menu) and "Back to now" chip; keep "Not now" as menu action (exists in chat sheet); optional wheel-overscroll gesture |
| Touch pointer routing for inline pages (`passVerticalDrags`), page touch/lift tracking (`PageView.kt:280-299, 475-501`) | Drags over inline page scroll the chat list unless sideways; taps within 15 s authorize page actions | Mouse/wheel scroll works naturally; preserve "owner gesture authorizes page action" as the recent user-input window with the **15 s tap grace, exact-origin, and liveness checks retained without relaxation** for agent-authored pages; remove any desktop option to bypass the recent-input gate |
| Haptic feedback, clipboard (`Theme.kt:172-185`) | Confirm tick on send/stop/copy; Compose clipboard | Omit haptics on Windows; clipboard via OS clipboard |
| Status/nav bar appearance + edge-to-edge (`Theme.kt:151-159`; `MainActivity.kt:120`; `AndroidManifest.xml:59-64`) | Light/dark system bar icons; insets handled by layouts | Standard window title bar / dark-light theme; no insets logic |
| Locale: Android per-app locale or wrapped contexts, `LanguageSheet` options sorted by collator, `dateText`/`clock` using `DateFormat.getBestDateTimePattern` and system 12/24h (`Language.kt:31-109`; `ComingUp.kt:40-66`) | 15 languages; all UI strings from resources; date idioms from Android's locale patterns | Windows: ship equivalent `.resx`/resource strings + locale picker; use OS locale date/time formats and 12/24h setting; replicate 15 languages or subset deliberately |
| Exact alarm wakeups (`Later`/`LaterReceiver`, `SCHEDULE_EXACT_ALARM`; `AndroidManifest.xml:20-21, 164-172`; `DroidApp.kt:87-92`) | `droid later` wakes a chat at a time; `--at` notifications post later; listed in Coming up with Cancel | Windows: in-process timer / Task Scheduler; while app closed, Windows scheduled task or note that scheduling is lost — must decide; preserve Coming-up list and Cancel semantics |
| `PageActivity` no-recents/affinity, `TaskStack` semantics, `isTaskRoot` close (`PageActivity.kt:66-70`; `AndroidManifest.xml:94-100`) | Full-screen page closes back to chat or returns to prior app | Single-window: navigate back to chat or restore previous foreground; decide whether full-screen page is a route or a separate window |
| Android resource system `strings_chat.xml` etc. (1252 lines in English values) (`app/src/main/res/values*/strings*.xml`) | All UI text/plural resources; `chat_number_words` array; `Duration` and time formats | Port strings into desktop resources; retain pluralization and parameter ordering |
| Android app icon extraction in chat rows (`Kit.kt:369-379`; `Pages.kt`/`Runner.kt` app package) | Home/chat row shows the Android app package's icon where agent worked | Windows analogue: show app icon of the Windows app the agent worked in (if recorded), else letter tile; app field persisted as package name (Store JSON `app`) |
| `devWritable`, `Protect Android's /dev` toggle, `Host` root/helper selection, `DevOptionsActivity` (`SetupScreen.kt:197-210`; `DevSettings.kt:77-153`) | Android-only root/adb/helper settings | Remove/replace with Windows backend/engine configuration UI; keep general setup shell (engine pick, models, provider, sign-in, update) |
| Android `WebView` media/camera grants (`PageView.kt:398-405`, `AndroidManifest.xml:22-25`) | Page can request camera/mic from a tap | Windows: WebView2 permission request handler gated to same origin and user gesture; likely deny or prompt |
| Theme: device font `/product/fonts/GoogleSansFlex-Regular.ttf` fallback (`Theme.kt:99-109`; `PageWebView` `/_droid/font.ttf` `PageView.kt:354`) | App uses Pixel system font if present; pages reference same font | Windows: bundle a licensed font or use Segoe UI/system font; ensure `droid.css` font-face URL maps to the bundled font |
| `droid` CLI communicates via stdout JSON `emit` and replay files in Linux `/root/.droid/replies/<id>.json` (`assets/setup/bin/droid:1-48, 172-198, 200-232`; `Backend.kt:262-264`) | Agent requests pages/notifications; page answers written to file | Backend-agnostic: the Windows backend must offer the same `droid` command contract (stdout JSON ops + reply files/pipe) for the UI to consume; host-specific IPC under the hood may differ |

---

## 10. Gaps, assumptions, and not-verified items

- No Android build/unit/UI tests were run, and no runtime behavior was observed. Assertions like
  "opens at the newest", "follows to the end", or rendering fallback behavior are from source.
- The exact `phone-agent` output for non-Claude engines (Codex/OpenCode/Pi) is normalized by
  `droid-engine` outside the files read here; `Stream.kt` is the app-side contract only. Reader
  should treat `docs/how-it-works.md` and `assets/setup/bin/*` as separate audits.
- `Dash.kt` (1159 lines) was only skimmed for declarations/outline; its animation geometry and
  face drawing were not audited in detail. The Windows port needs an explicit decision (recreate,
  simplify, or omit) based on visual-parity requirements.
- `Speech.kt`, `Speaker.kt`, `Voice.kt`, `VoiceMatch.kt` and `AssistService.kt` were not fully
  read; their UI touchpoints are documented only as referenced by `MainActivity`/`Assistant`.
  `VoiceMatchScreen` internals beyond the top-level structure were not detailed.
- `AgentService.kt` notification-building details after line 130 were not fully read; behavior
  summaries come from its declarations and `Runner` interactions.
- `Prefs.kt` (settings storage) and `Updates.kt` were not read except where referenced; settings
  state keys are not exhaustively documented.
- `Pairs`/`PairingService.kt` setup flow, `Setup.kt` state machine internals, and `AdbHelper.kt`
  are outside this UI-focused read; SetupScreen's calls into them are cited but not verified.
- Resource strings were read only for `strings_chat.xml` keys; all other resource IDs are cited
  from code. Localized variants (15 locales) were not reviewed.
- No checks or tests were executed, and none are reported as passed. The only commands run were
  read-only directory listings, line counts, greps, and file reads on the read-only Android
  reference.
