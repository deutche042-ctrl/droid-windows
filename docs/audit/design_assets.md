# Droid Visual Design & Assets Audit

Date: 2026-12-20
Reference (read-only source of truth): `<android-reference>`
Workspace: `<workspace>`

Path conventions used below: all paths are relative to the Android reference root
`<android-reference>/` unless stated otherwise.

- `droid/` = `app/src/main/java/com/adetkov/droid/`
- `res/` = `app/src/main/res/`
- `page/` = `app/src/main/assets/page/`
- `docs/readme/` = `docs/readme/`

Method and limits:

- This was a static reading of Compose sources, Android resources, drawables, the page
  stylesheet/script and the reference image files. Phase 0 is documentation-only, so no
  Android build, emulator, unit test or runtime UI capture was run. Visual claims are "as
  written in source" unless they come from a reference image.
- Reference images were inspected by reading the image files and by a read-only Python/PIL
  script sampling sizes/colors (commands and outputs are recorded in §11). No file in the
  Android reference was modified.
- The reference repo contains no Windows UI, no desktop breakpoints and no bundled app font
  (only the icon web font). This is documented under gaps in §12.

---

## 0. Summary (for document writers and implementers)

- **Design identity:** "quiet neutrals, one strong ink for primary actions, and Dash's
  periwinkle where he calls you" (`droid/Theme.kt:40`). The app uses a custom 15-color
  `Palette` for light and dark, not a stock Material color scheme; Material 3 is only used
  for its `Typography` baseline and a few widgets (`Theme.kt:40-95, 111-170`).
- **Core colors:** light `bg #FFFFFF / text #0D0D0D / surface #F2F2F2 / call #5A5FD6`;
  dark `bg #101010 / text #ECECEC / surface #242424 / call #B3B7FF`
  (`Theme.kt:67-87`). Derived semantic tokens: `Lavender`, `CallText`, `OnCall`, `Ring`,
  `BusyTrack` (`droid/Kit.kt:90-103`).
- **Character:** Dash is a procedural Canvas creature/frame, not a bitmap (`Dash.kt`). His
  10 brand colors, 26 named `Feel` expressions, spring rig, gesture durations, blink/breath
  timings and `screenCorner()` rule are in `droid/Dash.kt:90-171, 225-300, 466-568, 753-761`.
- **Typography:** the app tries to load the phone's own variable font from
  `/product/fonts/GoogleSansFlex-Regular.ttf` and otherwise falls back to the platform
  default (`Theme.kt:99-109`). Sizes are sp, mostly 13–22 sp in UI chrome and 17–20 sp body,
  19 sp for the big action button, 22 sp for the big Dash headline (`Kit.kt:168-170`,
  `Theme.kt:111-128`).
- **Kit:** every screen is built from the same "four rows": top bar (`Where`), Dash + words
  (`DashLine`), the body/page, and the talk bar (`TalkBar`/`ListenBar`/`Composer`)
  (`Kit.kt:81-88`, `Kit.kt:176-348`, `ChatScreen.kt:480-553`). The kit defines all major
  radii (3, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 28, 30, 32, 50% pill), heights (40/44/48/56/60/64
  dp) and paddings (mostly 20 dp page gutter) in one file (`Kit.kt`).
- **Elevation is minimal:** most UI is flat with 1–1.5 dp hairline borders; explicit
  shadows exist only on snack (12 dp), floating command card (16 dp), floating "back to now"
  chip (10 dp), "do it myself" chip (8 dp) and floating page card (16 dp).
- **Motion:** Compose transitions (260 ms horizontal, 300 ms vertical for History, small
  fades), spring-driven Dash, 900 ms spinner/busy arc, 30 fps slow-life frame clock, and
  explicit reduced-motion handling (`droid/Theme.kt`, `MainActivity.kt:467-477`,
  `Dash.kt:601-648`, `Kit.kt:109-124`).
- **Agent-authored pages** share the app's look through `page/droid.css` (17 px base,
  lavender `--pick`, periwinkle `--call`, 22–30 px radii, 56–60 px controls, 44–56 px hero
  numerals) with theme variables injected at runtime from the same `Palette`
  (`PageView.kt:125-140`, `page/droid.css:1-232`).
- **Assets:** 66 vector drawables in `res/drawable/` (52 from Material Symbols Rounded +
  1 from Material Symbols, 4 hand-drawn engine marks, and 9 custom/brand UI icons: Dash
  mark, 3 launcher layers, splash, status-bar icon, keyboard, menu, tap), one icon web
  font (`page/icons.woff2`, Apache-2.0 license text in `page/icons-LICENSE.txt`), and no
  other images or fonts in the app source.
- **Reference screenshots found:** 8 files in `docs/readme/` (two 1600×1080 composites, two
  900×900 animated WebP demos, logos/download badge/social preview). **Important finding:**
  `screens-dark.png` differs from `screens.png` only in the top heading band (pixel diff
  bbox `(171, 0, 1582, 49)`); the three phone screens in both files are the light theme.
  There are no genuine dark-theme reference screenshots and no screenshots of Settings,
  Setup, History, sheets, assistant, full/floating page, etc. The capture list in §11.4
  states what must be captured/compared during Windows UI development.

---

## 1. Color system

### 1.1 `Palette` tokens (light / dark)

Literal hex values are in `droid/Theme.kt:67-87`. `palette(dark)` exposes them outside
Compose (`Theme.kt:91-92`).

| Token | Role (source comments) | Light | Dark |
|---|---|---|---|
| `bg` | page background | `#FFFFFF` | `#101010` |
| `drawer` | (named drawer; used in Material surface mapping) | `#F7F7F7` | `#171717` |
| `surface` | "User bubbles, the composer, cards." (`Theme.kt:46`) | `#F2F2F2` | `#242424` |
| `raised` | "Selected rows, pressed chips, the scroll-to-bottom button." (`Theme.kt:48`) | `#E9E9E9` | `#2C2C2C` |
| `sheet` | "Menus and sheets." (`Theme.kt:50`) | `#FFFFFF` | `#1E1E1E` |
| `hairline` | dividers, outlines, borders | `#E3E3E3` | `#2E2E2E` |
| `text` | primary text | `#0D0D0D` | `#ECECEC` |
| `muted` | secondary text / placeholder / labels | `#6B6B6B` | `#9A9A9A` |
| `faint` | tertiary text, disabled icons, chevrons | `#9E9E9E` | `#6A6A6A` |
| `ink` | primary buttons / checks / switches | `#0D0D0D` | `#F2F2F2` |
| `onInk` | text on `ink` | `#FFFFFF` | `#0D0D0D` |
| `codeBg` | code block background | `#F7F7F7` | `#181818` |
| `codeHeader` | code/table header background, inline code | `#EDEDED` | `#222222` |
| `danger` | error / destructive | `#D93025` | `#F28B82` |
| `success` | done ticks (Setup pairing) | `#1E8E3E` | `#81C995` |
| `call` | Dash's periwinkle: "your turn", primary action | `#5A5FD6` | `#B3B7FF` |

Source: `app/src/main/java/com/adetkov/droid/Theme.kt:42-87`.

### 1.2 Derived semantic tokens

Defined in `droid/Kit.kt:90-103`:

| Token | Definition | Notes |
|---|---|---|
| `Lavender` | `P.call` at alpha `0.22` (dark) / `0.12` (light), `compositeOver(P.bg)` | Dash's bubble, talk bar, picked chips, busy button. Computed at runtime; no literal hex. |
| `CallText` | `#C7CBFF` dark / `#3F44B8` light | Text on `Lavender`. |
| `OnCall` | `#0D0D0D` dark / `#FFFFFF` light | Text/icon on solid `call`. |
| `Ring` | `DashColors.Accent` = `#A9B0FF` | Ring around Dash's screen and picked option borders. |
| `BusyTrack` | `#4A4C6E` dark / `#D9DBFA` light | Track under the busy arc. |

Additional constants:

- `KitChip`/snack: snack background `#3A3C70` dark, `#26285C` light; snack text white;
  snack action `#C7CBFF` (`Kit.kt:140-151`).
- Dash's accent frame/ring `#A9B0FF` (`Dash.kt:100-101`); confirmed in page CSS as `--ring`.
- Danger button text on `P.danger`: dark `#0D0D0D`, light white
  (`Components.kt:158`); `ConfirmDialog` uses `P.call`/`OnCall` for non-danger.
- Launcher/splash colors are separate art constants — see §9.

### 1.3 Theme wiring and system integration

- `DroidTheme` reads `prefs.theme` (`ThemeMode.SYSTEM|LIGHT|DARK`, `Prefs.kt:10`) and
  resolves dark from `isSystemInDarkTheme()` for `SYSTEM` (`Theme.kt:134-139`).
- Material 3 scheme mapping (`Theme.kt:140-150`):
  `primary=ink`, `onPrimary=onInk`, `background=bg`, `onBackground=text`, `surface=bg`,
  `onSurface=text`, `surfaceVariant=surface`, `onSurfaceVariant=muted`,
  `surfaceContainerLowest=bg`, `surfaceContainerLow=drawer`, `surfaceContainer=sheet`,
  `surfaceContainerHigh=sheet`, `surfaceContainerHighest=raised`,
  `secondaryContainer=raised`, `onSecondaryContainer=text`, `outline=hairline`,
  `outlineVariant=hairline`, `error=danger`.
- `LocalContentColor` is forced to `P.text`; text selection colors are
  `P.text` and `P.text.copy(alpha = .25f)` (`Theme.kt:163-166`).
- Status/navigation bar icons are set light/dark via `WindowCompat` (`Theme.kt:151-159`);
  `MainActivity` calls `enableEdgeToEdge()` (`MainActivity.kt:120`). Window background is
  `@color/bg`: `#FFFFFF` in `res/values/colors.xml:1-4`, `#101010` in
  `res/values-night/colors.xml:1-3`. Android 12+ splash uses the same background and
  `@drawable/ic_splash` (`res/values-v31/themes.xml:1-10`).
- Android's own theme: `Droid` extends `android:Theme.DeviceDefault.DayNight`, no title/action
  bar (`res/values/themes.xml:1-6`); `Assist` is translucent, no window animation, transparent
  system bars, cutout always (`themes.xml:7-16`).
- Prefs also push the chosen theme to `UiModeManager.setApplicationNightMode`
  (`Prefs.kt:164-168`).
- All text uses `AppFont`, except conditionally in Japanese/Korean where a phrase-break
  `LineBreak` is also applied (`Theme.kt:111-129, 161`). Locale list has 15 languages
  (`Language.kt:32-33`).

### 1.4 Agent page CSS variables (`PageView.themeVars`)

Generated from `palette(dark)` at page load (`PageView.kt:125-134`):

`--bg --surface --raised --sheet --hairline --text --muted --faint --ink --on-ink
--code-bg --code-header --danger --success --call --on-call --pick --pick-text --ring`

`--on-call` is `#0D0D0D` dark, `#FFFFFF` light; `--pick` is `call` at `0.22`/`0.12` alpha
composited over `bg`; `--pick-text` is `#C7CBFF` dark, `#3F44B8` light; `--ring` is
`DashColors.Accent` (`#A9B0FF`) (`PageView.kt:131-133`). `page/droid.css:1-8` documents the
same variable roles and design rule.

---

## 2. Typography

### 2.1 App font

- Font family: `AppFont` tries `File("/product/fonts/GoogleSansFlex-Regular.ttf")`
  (`Theme.kt:103-109`). If readable, it registers that one variable font at weights 400,
  500, 600, 700 using `FontVariation.weight(w)`; otherwise `FontFamily.Default`.
- The same file path is served to pages as `/_droid/font.ttf` (`PageView.kt:354, 408`).
- No `.ttf`/`.otf` is shipped in the repo; the only font file is `page/icons.woff2` (verified
  by searching for font extensions in the reference repo).
- CSS font stack: `"Droid Sans", "Google Sans", Roboto, system-ui, sans-serif`
  (`page/droid.css:10,17`); mono: `"Droid Mono", ui-monospace, monospace`
  (`page/droid.css:46`).

### 2.2 Compose type scale (Material 3 `Typography` with overrides)

`type(phrases)` starts from `Typography()` and applies explicit overrides below; anything
not listed keeps Material 3 defaults with `AppFont` (`Theme.kt:111-129`).

| Style | Size | Line height | Weight | Letter spacing | Source |
|---|---|---|---|---|---|
| `headlineSmall` | 24 sp | 32 sp | Medium | — | `Theme.kt:118` |
| `titleLarge` | 20 sp | 28 sp | SemiBold | — | `Theme.kt:119` |
| `titleMedium` | 17 sp | 24 sp | SemiBold | — | `Theme.kt:120` |
| `titleSmall` | 15 sp | 20 sp | Medium | — | `Theme.kt:121` |
| `bodyLarge` | 16 sp | 24 sp | — | 0.1 sp | `Theme.kt:122` |
| `bodyMedium` | 15 sp | 21 sp | — | 0.1 sp | `Theme.kt:123` |
| `bodySmall` | 13 sp | 18 sp | — | 0.1 sp | `Theme.kt:124` |
| `labelLarge` | 15 sp | — | Medium | — | `Theme.kt:125` |
| `labelMedium` | 13 sp | — | Medium | — | `Theme.kt:126` |
| `labelSmall` | Material default | Material default | Material default | Material default | `Theme.kt:127` |
| `displayLarge/Medium/Small`, `headlineLarge/Medium` | Material defaults | Material defaults | Material defaults | Material defaults | `Theme.kt:116-117` |

Ja/Ko alternative `PhraseType` adds `LineBreak.Paragraph` with
`wordBreak = LineBreak.WordBreak.Phrase` (`Theme.kt:113-114, 161`).
Text selection uses `p.text` (`Theme.kt:165`).

### 2.3 Component-level type sizes (all sp; most override the M3 style inline)

| Usage | Size / line height / weight | Source |
|---|---|---|
| `Where` screen title | 17 / titleMedium (SemiBold) | `Kit.kt:182-183` |
| `StopButton` label | 16 / Bold | `Kit.kt:195-196` |
| Dash speech (`DashSize.BIG / NORMAL / SMALL`) | 22/28, 20/26, 17/22, all Bold | `Kit.kt:168-170, 253-255` |
| Dash grey sub-line | bodyMedium 15/21, muted | `Kit.kt:227-229` |
| `YouBubble` normal / big | 16/21 Medium; 20/27 SemiBold | `Kit.kt:271-272` |
| `NextStep` | 19 Bold (quiet: SemiBold) | `Kit.kt:297-298` |
| `TalkBar`/`ListenBar` centre label | 20 Bold | `Kit.kt:317-318, 334-335` |
| `KitChip` label | 16 Bold | `Kit.kt:132` |
| `KitLabel` section heading | 15 SemiBold, muted | `Kit.kt:352-354` |
| `KitRow` title / sub | 18/24 SemiBold; 15/20 muted | `Kit.kt:410-414` |
| `LetterTile` letter | 17 Bold | `Kit.kt:387-388` |
| `PickText` | 16, Bold when picked / SemiBold off | `Kit.kt:472-473` |
| `NotNow` background label | 15 Bold | `Kit.kt:444` |
| `KitSnack` text / action | 16 regular white; 16 Bold `#C7CBFF` | `Kit.kt:147-150` |
| `SheetQuestion` title / body | 22 Bold; 16/23 muted | `Components.kt:191-194` |
| `SheetButton` | 18 Bold | `Components.kt:202` |
| `TextDialog` input | 18 | `Components.kt:179` |
| `ActionSheet` title | 15 SemiBold muted | `Components.kt:129-130` |
| `ConfirmDialog` dismiss | 17 SemiBold | `Components.kt:161` |
| Composer placeholder / input | 18; input 18/25 | `ChatScreen.kt:533, 542` |
| Search field text / placeholder | 17 | `Home.kt:222-224` |
| `StatusRow` | bodyMedium 15/21, danger or muted | `ChatScreen.kt:436-437` |
| History `TimeLabel` | 13 SemiBold muted, centred | `ChatScreen.kt:254-255` |
| Timeline step text | bodyMedium 15/21; narration muted, steps faint | `ChatScreen.kt:474` |
| Steps sheet text | 17/23 (note 16/23); current Bold; note muted | `TurnScreen.kt:507-510` |
| Failed body | 17/25 muted | `TurnScreen.kt:549-550` |
| Words answer (`<320` chars) | bodyLarge overridden to 20/29 | `TurnScreen.kt:561-563` |
| Settings update card title / text | 18 Bold / 15 | `SettingsScreen.kt:105-106` |
| `AiOption` name / sub | 18 Bold / 15 | `SettingsScreen.kt:271-275` |
| `Segmented` / thinking pills | labelMedium, Bold on / Medium off | `SettingsScreen.kt:472-475, 492` |
| `DocScreen` editor | bodyMedium | `DocScreen.kt:106` |
| `KnowScreen` instructions preview | 17/24 | `DocScreen.kt:146-147` |
| Setup `Step` title / detail | titleSmall 15/20; bodySmall 13/18 | `SetupScreen.kt:644-645` |
| Setup `Choice` title / detail | titleMedium Bold / bodySmall | `SetupScreen.kt:510-511` |
| Setup `Action` pill | labelLarge (15 Medium) | `SetupScreen.kt:660` |
| Setup device code | `headlineMedium` + Medium + 2 sp tracking | `SetupScreen.kt:382-383` |
| `PageComposer` | 18 | `PageActivity.kt:148-150` |
| `TypedRequest` (assistant) | 18/25 | `Assistant.kt:477` |

### 2.4 Agent page CSS type scale (`page/droid.css`)

Base body: **17 px / 26 px / letter-spacing .1 px** (`droid.css:16-20`).
Headings: h1 26/32 (-.3 px), h2 21/28, h3–h6 18/26 weight 600; heading top margin 18 px,
weight 700, tracking -.1 px (`droid.css:34-38`). `strong/b` 600. Lists padding-left 22,
muted markers (`droid.css:41-43`). Blockquote left 3 px hairline, padding 14, muted
(`droid.css:44`). Inline code: "Droid Mono" 14 px, `--code-header`, radius 4, padding 1×4
(`droid.css:46`). Pre: padding 14, `--code-bg`, 1 px hairline, radius 12; inner code 13/19
(`droid.css:47-48`). Tables: radius 12, cells height 42, padding 0×14, 15/21, header
`--code-header` weight 600 (`droid.css:49-52`). Captions/small 13/18 muted (`droid.css:55`).
`.big` 44/50 Bold (-.5 px, tabular-nums); `.hero .big` 56/62 (-1 px), `.tiles .big`
32/38 (`droid.css:62, 93, 97`). h6 quiet label 13/18 weight 600 muted, tracking .3 px
(`droid.css:217`).

### 2.5 Line breaking / text behaviour

- Compose Markdown body uses `bodyLarge` (16/24) (`Markdown.kt:222, 244`), with H1
  `titleLarge` (20/28), H2 18 sp, H3+ `titleMedium` (17/24) (`Markdown.kt:245-252`).
- Long text truncated with `TextOverflow.Ellipsis` throughout; e.g. titles single line
  `Kit.kt:411`, sub 2 lines `Kit.kt:415`, snack 2 lines `Kit.kt:148`, speech bubble 4 lines
  `Kit.kt:255`.
- Inline conversation bubbles cap at 5 lines only in the big listening state (`Kit.kt:272`).
- Default app strings say "…" as ellipsis character (e.g. `strings_chat.xml:142`).
- Japanese/Korean phrase line breaking only (`Theme.kt:113-114`).

---

## 3. Spacing, radii, elevation and layout rules

### 3.1 Layout skeleton

"Every screen is four rows: where you are (`Where`), Dash and his words (`DashLine`), the
page, and the bar (`TalkBar`). Dash's line is the only headline; the grey line under it is
always his steps. There is one next step (`NextStep`), just above the bar."
(`Kit.kt:81-88`)

- `Where`: `fillMaxWidth().statusBarsPadding().height(60.dp).padding(start=6, end=8)`,
  vertical centre; back icon button 48 dp with 24 dp icon; no-back spacer 14 dp; title starts
  +4 dp, end 8 dp (`Kit.kt:176-186`).
- Home list gutter 20 dp (`Home.kt:99-100`); most screens use 20 dp horizontal padding
  (`SettingsScreen.kt:96, 178`, `SetupScreen.kt:97`, `ChatScreen.kt:186, 201, 332`).
- Chat `Column` applies `imePadding()` and `navigationBarsPadding()` is applied to the
  composer (`MainActivity.kt:507, 604`). Setup applies status/navigation/IME padding
  (`SetupScreen.kt:370`).
- `DashLine`: `fillMaxWidth`, padding start 16 (SMALL) or 12, end 20, top 4; Dash box left;
  words column padding start 6 (`Kit.kt:214-221`). Sub-line indent: start 14 when there is
  a bubble, +4 otherwise; top 6 when bubble (`Kit.kt:223`).
- History/step indent: content starts at 72 dp / ends 20 dp (aligns under Dash text); list
  bottom padding 112 dp (`ChatScreen.kt:179, 275, 290, 369`), home bottom 24 dp (`Home.kt:101`).
- Dialog/sheet horizontal gutter: 20–24 dp; sheet rows `padding(horizontal=20.dp)`
  (`Components.kt:129-130, 140`).
- No desktop/tablet max-width, columns, or breakpoints exist; layouts use
  `fillMaxWidth()` with fixed phone gutters. `BoxWithConstraints` is used only to fit Dash's
  ringed screen (`TurnScreen.kt:461-464`). This is a design decision the Windows port must
  make explicitly (§12).

### 3.2 Radii

Source tokens are literal `RoundedCornerShape(n.dp)` (no `Shapes` object). Inventory:

| Radius | Used by | Source |
|---|---|---|
| 3 dp | speech-bubble tail; stop square | `Kit.kt:247, 194` |
| 4 dp | page CSS inline code, progress | `droid.css:46,125`; `Assistant.kt:499` |
| 6 dp | chat avatar thumbnail in camera chip | `Assistant.kt:513` |
| 8 dp | file icon tile; code copy button | `ChatScreen.kt:314, 277` |
| 10 dp | screen attachment thumb (small); grey sub clickable region; about/delete-all links | `ChatScreen.kt:304,223`, `SettingsScreen.kt:146,150` |
| 12 dp | code blocks, Markdown tables, port/sign-in fields, fetched-model rows, cancel snack action | `Markdown.kt:274,295`, `SetupScreen.kt:558,789,973`, `Kit.kt:149` |
| 14 dp | icon tiles/avatars (`IconTile`, `AppIcon`, `LetterTile`), page link, screen image attachment (big), image attachments (small), file chip | `Kit.kt:359,377,386`, `ChatScreen.kt:303,308,310,382` |
| 16 dp | `KitRow`, `NotNow` background, snack, setup error/warning cards | `Kit.kt:405,442,144-145`, `SetupScreen.kt:180,190,685,701` |
| 18 dp | text-dialog input, dropdown menu | `Components.kt:178`, `SettingsScreen.kt:425` |
| 20 dp | pinned tiles, `KitChip`, page still, instruction card, AI option, stop button | `Home.kt:173`, `Kit.kt:130,192`, `ChatScreen.kt:366`, `DocScreen.kt:103`, `SettingsScreen.kt:263` |
| 22 dp | status/pick pills (44 dp tall), `Pick`, CSS `.card`/`.more`/tiles | `Kit.kt:192,464`, `droid.css:57,87,116,122` |
| 24 dp | search field, `CommandList` card, round icon button (48/40) | `ChatScreen.kt:564`, `Home.kt:219`, `PageActivity.kt:153` |
| 28 dp | bottom sheet top corners, confirm dismiss, assistant sheet top, float card, CSS button/footer | `Components.kt:125,159`, `Assistant.kt:383`, `FloatPage.kt:171`, `droid.css:70,137` |
| 30 dp | `NextStep` (60 dp pill), `SheetButton`, `LookPage` bar, `TypedRequest` | `Kit.kt:284`, `Components.kt:200`, `LookPage.kt:70`, `Assistant.kt:479` |
| 32 dp | talk bar (64 dp pill), composer pill, setup `Choice` | `Kit.kt:309,328`, `ChatScreen.kt:511`, `SetupScreen.kt:503` |
| 50% / Circle | badges, `Segmented` pills, language row, `Action` setup pills, avatars, round buttons | `SettingsScreen.kt:272,486`, `SetupScreen.kt:654`, `Components.kt:209` |
| custom | user bubble `topStart 20, topEnd 20, bottomEnd 6, bottomStart 20`; speech bubble 20; code "No-in-place" shapes | `Kit.kt:266`, `Kit.kt:248` |

(`droid.css` radii are CSS px: card 22, button 28, input 18, option 20, etc. — see §8.)

### 3.3 Heights, sizes, hit targets

| Element | Dimension | Source |
|---|---|---|
| Top bar | 60 dp high | `Kit.kt:179` |
| Icon button default | 40 dp box, 22 dp icon; `Where` uses 48/24 | `Components.kt:93-94`, `Kit.kt:180` |
| `NextStep` | height 60 dp, horizontal padding 20/6 outer; inner horizontal 20; icon 20 | `Kit.kt:286-296` |
| Talk bar / Listen bar / Page composer | height 64 dp, radius 32, outer padding 16/16/6/12; side 64 dp square; centre icon disc 40 dp (icon 21); ListenBar close icon 22 | `Kit.kt:309-347`, `PageActivity.kt:145-154` |
| Composer (typing) | min row 60 dp; mic 56 dp/icon 22; send 48 dp/icon 22; add 52 dp/icon 24 | `ChatScreen.kt:529-549, 606-610` |
| `KitChip` | min height 40 dp, padding h18 v8 | `Kit.kt:130-131` |
| `Pick` / `Action` / `Small` text button / `Segmented` | 44 dp; Setup `Small` 44 dp; Setup `Action` horizontal 16, vertical 8 (pill) | `Kit.kt:465`, `SetupScreen.kt:518, 658` |
| `StopButton` | height 44 dp, radius 22, padding start 14 end 16; square 11 dp | `Kit.kt:192-194` |
| `KitRow` | padding h4 v13; leading tile 42 dp; gap 14 dp | `Kit.kt:405-408` |
| `IconTile`/`AppIcon`/`LetterTile` | 42 dp, radius 14, icon 21; `Avatar` default 32 (42 in Settings) | `Kit.kt:358-390`, `Components.kt:208`, `SettingsScreen.kt:122,189` |
| `KitSnack` | min height 56 dp, padding start 18 end 6, text vertical 14; action pad h14 v12 | `Kit.kt:143-150` |
| `SheetButton` | height 60 dp, radius 30 | `Components.kt:200` |
| `ConfirmDialog` dismiss | height 56 dp, radius 28 | `Components.kt:159` |
| Attach sheet row | via `KitRow`; camera/photos/files icons 24 (`IconTile` 21) | `ChatScreen.kt:632-642`, `Kit.kt:358-361` |
| Attachment preview | screen: 64×136 big / 26×56 small, radius 14/10; image: 132 / 56 sq, radius 18/14; file chip 56 dp high, max width 220, icon box 32 radius 8 | `ChatScreen.kt:301-321` |
| Page still (history) | full width inset 72/20, height 168 dp, radius 20, 1.5 dp hairline, bottom 48 dp gradient | `ChatScreen.kt:369-374` |
| Page link | padding 12/16/10/10 radius 14, icon 18 | `ChatScreen.kt:382-386` |
| Search field | 48 dp high, radius 24, leading 16, trailing 4 | `Home.kt:219-226` |
| Pinned tile | radius 20, padding 12/12/14/12; grid 3 columns, 10 dp gaps | `Home.kt:169-181` |
| Bottom sheet drag handle | 36×4 dp hairline | `Components.kt:126` |
| Assistant sheet | top radius 28, top padding 10, grabber 36×4 in 40 dp row; chips row padding 20 top 14 | `Assistant.kt:381-420` |
| Float page card | top radius 28, shadow 16 dp, top padding 46 for Dash mini 56 dp, bottom 8/left 8/right 8, max height 62% screen | `FloatPage.kt:167-181` |
| Full page (`PageActivity`) | header row 56 dp, horizontal 4; bottom `PageComposer` | `PageActivity.kt:113-126` |
| `Dashboard` (hidden display mock) | TOP 28+60+104 = 192 dp, BOTTOM 28 dp, TALK 78 dp; bar 60 dp, radius 30, side margins 16, bottom 12 | `LookPage.kt:155-158, 62-75` |
| `DashSize` box | BIG 78×86 dp; NORMAL 66×74 dp; SMALL 44×48 dp | `Kit.kt:168-170` |
| `DashMini` / `DashNotch` | `DashMini` only call site in main sources is the 56 dp float handle (`FloatPage.kt:170`); `DashNotch` is 80×44 dp and has no call site in main sources (grep) | `Dash.kt:1108-1127, 1119-1159` |
| `DashNotch` | 80×44 dp Canvas head (sheet-grabber art); **defined but no call site found in main sources** (grep across `droid/*.kt` shows only the definition; the assistant panel uses `DashLine`, not `DashNotch`) | `Dash.kt:1119-1159` |

### 3.4 Elevation / shadows

Everything is flat by default. Explicit Android `Modifier.shadow` usages found:

| Component | Shadow | Shape | Ambient / spot | Source |
|---|---|---|---|---|
| `KitSnack` | 12 dp | radius 16 | black .12/.20 | `Kit.kt:144` |
| History "Back to now" chip | 10 dp | radius 20 | black .10/.14 | `ChatScreen.kt:212` |
| `CommandList` card | 16 dp | radius 24 | black .25/.30 | `ChatScreen.kt:569` |
| "Do it myself" chip over screen | 8 dp | radius 20 | default | `TurnScreen.kt:251` |
| Float page card | 16 dp | radius 28 | default | `FloatPage.kt:171` |

Borders (1 dp hairline; 1.5 dp for interactive outlines; 2 dp for focused/mode fields;
4 dp ring around Dash's screen; 3 dp assistant frame) carry most separation.
`ActionSheet` and `DropdownMenu` are Material 3 components with default tonal
elevation (no explicit elevation override) — choose Windows equivalents accordingly.

### 3.5 Icon and image inside shapes

- Icons are tinted via Compose `Icon(..., tint = ...)`; typical tints `P.text`, `P.muted`,
  `P.faint`, `CallText`, `OnCall`, `P.danger`, `P.call`.
- Thumbnails are `ContentScale.Crop` with `P.raised` placeholder background
  (`Components.kt:226-236`); page still uses `FillWidth` top-center (`ChatScreen.kt:371-372`).
- `RingedScreen` (Dash's live frame): `RoundedCornerShape(screenCorner(width))`, background
  `P.surface`, image `ContentScale.Fit`, 4 dp `Ring` border (`TurnScreen.kt:470-481`).
- `ScreenWindow` (still): same `screenCorner`, 1 dp hairline, `ContentScale.Crop` top-centre
  (`ScreenWindow.kt:49-63`).
- `screenCorner(wPx, density) = (wPx * 0.1f).coerceIn(5*density, 28*density)` — one rule
  for frame and still (`Dash.kt:760-761`). In CSS pages, `img.photo` 16:10 radius 22,
  `img.thumb` 48×48 radius 12 (`droid.css:202-205`).

---

## 4. Component kit tokens (Windows equivalents)

Everything below is in `droid/Kit.kt` unless noted; cite lines per row.

| Component | Spec |
|---|---|
| `Where` | `Where.kt` not separate; in `Kit.kt:176-186`. See §3.1. Uses `IconBtn` size 48. |
| `StopButton` | `Kit.kt:188-198`: pill h44 r22; bg `P.surface`; when `stopping`: bg `Lavender`, 14 dp `Busy`, text `chat_stopping` in `CallText`; else 11 dp rounded square `P.text` + 8 dp gap + "Stop" 16 Bold. |
| `DashLine` | `Kit.kt:204-236`: row with Dash box; `SpeechBubble` if words; `sub` row with `Busy` 14 dp if busy, animated text bodyMedium muted, optional tail (elapsed time), optional 16 dp chevron `P.faint`; clickable if `onSub`. |
| `SpeechBubble` | `Kit.kt:242-259`: lavender bubble radius 20; 16 dp rotated 45° rounded-3 tail at x -6; padding NORMAL 16×12, SMALL 13×9; text Bold P.text. |
| `YouBubble` | `Kit.kt:262-275`: right aligned, row padding start 72/end 20/top 6; bubble `P.surface`, radii 20/20/6/20; padding normal 14×9, big 16×12; optional 16 dp `ic_tap` muted; text normal 16 Medium / big 20 SemiBold. |
| `NextStep` | `Kit.kt:281-300`: radius 30, h60, outer 20 h / 6 v; solid `P.call` + `OnCall` (bold 19), quiet `border 1.5 hairline` + `P.text` (SemiBold), disabled `P.raised` + `P.faint`, busy `Lavender` + `CallText` + `Busy` 20; optional 20 dp icon. |
| `TalkBar` | `Kit.kt:307-323`: lavender pill h64 r32, outer 16 h, 6 top, 12 bottom; left keyboard side; centre clickable area: 40 dp `P.call` circle with 21 dp mic/keyboard `OnCall`, label 20 Bold `CallText`; right add side or 64 spacer; `typeOnly` left spacer. |
| `ListenBar` | `Kit.kt:325-339`: same pill in solid `P.call`; `LevelBars` + text 20 Bold `OnCall`; left `ic_keyboard` when `onType`; right close 22 dp. |
| `BarSide` | `Kit.kt:341-348`: 64×64 circle clickable, centred icon 24 default. |
| `KitChip` | `Kit.kt:126-134`: min h40, r20, `Lavender` bg, h18/v8 padding, 16 Bold `CallText`; wraps and grows. |
| `KitSnack` | `Kit.kt:136-152` + `MainActivity.kt:583-587`: see §3.3/§3.4; auto-dismiss after 8000 ms (`MainActivity.kt:214`); enter fadeIn 160 + slideInVertically 200 from it/2, exit fadeOut 160. |
| `Busy` | `Kit.kt:109-124`: Canvas; ring stroke = 16% of size; full 360 track; 90° round-capped arc turning once per 0.9 s; orbit uses `slowFrame` 30 fps; static if reduced motion; default 16 dp. |
| `Spinner` | `Components.kt:78-88`: default 12 dp, stroke 1.5 dp, colour Muted, 270° arc, 900 ms linear. Used when loading docs/know. |
| `ShimmerText` | `Components.kt:102-114`: 1800 ms linear gradient sweep Muted→text→Muted over 120 dp; defined in kit; no call site found in main sources (grep). |
| `ActionSheet` | `Components.kt:116-135`: Material3 `ModalBottomSheet`, skipPartiallyExpanded, container `P.sheet`, content `P.text`, top radius 28, drag handle `P.hairline` 36×4; optional muted 15 SemiBold title h24; content bottom padding 12 + nav bar padding. |
| `SheetRow` | `Components.kt:137-144`: `KitRow` inside h20, `IconTile` lead (danger tint when danger), optional top hairline. |
| `ConfirmDialog` | `Components.kt:146-164`: `ActionSheet` with question, 60 dp pill (`P.call`/`OnCall`, danger uses `P.danger` + dark/light fg), 56 dp dismiss text 17 SemiBold; `onSecondary` optional. |
| `TextDialog` | `Components.kt:166-186`: single-line selected text field r18 bg `P.surface` pad 18×15, 18 sp, cursor `P.call`; confirm `SheetButton`. |
| `Avatar` | `Components.kt:206-214`: circle `P.raised`, first letter `titleSmall` P.text; empty → 24 dp Dash mark (size*.5) tinted `P.call`. |
| `SectionLabel` | `Components.kt:216-219`: `labelMedium` muted. |
| `KitLabel` | `Kit.kt:350-354`: start 4, top 22, bottom 2; 15 SemiBold muted. |
| `KitRow` | `Kit.kt:392-421`: optional top hairline (`start 60` with lead else 4); row radius 16, pad h4 v13; combined clickable; lead + 14 gap; title 18/24 SemiBold, one line; sub 15/20 muted, 2 lines, optional `Busy` 13; trailing slot; long-press supported. |
| `NotNow` | `Kit.kt:423-447`: `SwipeToDismissBox` end-to-start only; threshold 40% of row; background `P.surface` r16 vertical 8, end padding 20, 15 Bold label "Not now"; row snaps back when triggered; accessibility custom action. |
| `Chevron` | `Kit.kt:449-451`: 20 dp `ic_chevron`, start 8, `P.faint`. |
| `KitSwitch` | `Kit.kt:453-459`: Material3 Switch; on thumb `OnCall`, track `P.call`; off track `P.raised`, border `P.faint`, thumb `P.muted`; start padding 8. |
| `Pick` / `PickText` | `Kit.kt:461-473`: 44 dp r22, border 1.5 (`Ring` on, `hairline` off), bg `Lavender` on, pad h14; text 16 Bold/SemiBold `CallText`/`P.text`. |
| `Segmented` | `SettingsScreen.kt:483-496`: outer r50 bg `P.raised` pad 3; options r50 pad 12×6, on `Lavender`/`CallText` Bold, off transparent/`P.text` Medium; labelMedium. Used for theme + model. |
| `LevelBars` | `Kit.kt:475-477`, `ChatScreen.kt:613-628`: 4 bars, width 3 dp, 600 ms reverse infinite wobble, heights shaped `.55, 1, .8, .45` scaled by voice level. |
| `IconBtn` | `Components.kt:90-100`: circle, default 40 dp/22 icon, disabled alpha .35. |
| `Thumb` | `Components.kt:226-236`: LRU (24 MB) decoded scaled thumbnails, background `P.raised`, crop. |
| Setup `Step` | `SetupScreen.kt:625-650`: row padding 16/12/14/14; 24 dp status slot (done `ic_done_circle` 24 P.text else 22 circle border 1.5 P.faint with number labelSmall muted); title titleSmall/text or muted when upcoming, detail bodySmall muted/faint; optional progress bar call/raised r2; trailing actions spaced 6. |
| Setup `Action` | `SetupScreen.kt:652-663`: pill r50, pad 16×8; primary bg call/raised when disabled, OnCall/faint; secondary border 1.5 hairline; labelLarge. |
| Setup `Choice` | `SetupScreen.kt:500-513`: full-width min 64 r32, primary bg call, secondary border 1.5 hairline; title titleMedium Bold, detail bodySmall; OnCall (+.8) or text/muted. |
| Setup `Small` | `SetupScreen.kt:515-522`: TextButton h44; optional 18 icon, label bodyMedium muted. |
| Form `ProviderField` | `SetupScreen.kt:821-849`: r12, bg `P.bg`, 1 dp hairline, pad 14; bodyLarge placeholder muted; secret eye 28 box, 20 icon. |

---

## 5. Screen-by-screen layout and UI states

### 5.1 Home (`droid/Home.kt`)

Layout (`HomeScreen`, `Home.kt:61-157`):

- Top bar (in `MainActivity.kt:508-513`): home → `Where(ic_search, "Find a chat")` with
  right `IconBtn(ic_settings, 48/24)`; searching → `SearchRow`.
- Header row: `DashLine(words, size = DashSize.BIG, rig = rig)` (`Home.kt:119`). Dash rig
  greeting: starts `Feel.HAPPY`, after 1400 ms and if idle goes `Feel.IDLE`; `Feel.LISTENING`
  while listening, `Feel.READING` while composing (`Home.kt:73-78`).
- Words logic (`Home.kt:92-98`): listening → `chat_listening` ("I'm listening…");
  `needs` non-empty → plural `chat_needs_you` ("One thing needs you." / "%s things need you.");
  `preparing` → `chat_preparing` ("Getting your day ready…"); no tiles → `chat_hi_first`
  ("Hi! I'm Dash. What should I do?"); else `chat_hi` ("Hi! What should I do?")
  (`strings_chat.xml:175-177`).
- Empty first visit (`Home.kt:120-127`): `KitLabel("Try saying")`, then three starter rows:
  "What's on my calendar?" (`ic_s_calendar`), "Set a 10-minute timer" (`ic_s_alarm`),
  "Quiet my phone till morning" (`ic_s_dnd`); tap sends the full request
  (`Home.kt:54-59`, `strings_chat.xml:156-166`).
- List sections, in order: Needs you (with `NotNow` swipe wrapper, `Home.kt:128-133`);
  Coming up (up to 3 rows with `ic_s_alarm`, then a "N more" row → `ComingUpSheet`,
  `Home.kt:134-147`); Pinned (3-column tiles, `Home.kt:148-151, 167-186`); Recent
  (`Home.kt:152-155`).
- Rows use `KitRow` with `AppIcon` lead (app icon 42 dp r14, fallback `LetterTile`),
  title = chat name, sub = Dash's last words (or busy spinner), chevron not shown; tap
  opens, long-press opens chat menu (`Home.kt:159-163`).
- Pinned tile: r20 bg `P.surface`, pad 12/12/14/12, lead icon/busy 42 dp r14 bg `P.bg`,
  name 16/20 Bold, 2 lines, 3 per row spaced 10 (`Home.kt:167-186`).
- Search (`Home.kt:212-229`): `Where`-height row 60; 48 dp back button; surface pill h48
  r24 with 17 sp field and clear icon 40/18; matching list rows show `AppIcon` and match
  snippet (up to 2 lines, 15 sp muted, matched text bold `P.text`), starting at 60 dp
  (`Home.kt:111-116, 192-209`). No match: text 17 sp muted "Nothing about “%1$s” yet." plus
  `KitChip` "Ask me about “%1$s”" (which fills the composer and switches to typing)
  (`Home.kt:104-110`, `MainActivity.kt:526`, `strings_chat.xml:185-188`).
- The composer is always rendered below the body while not watching/searching
  (`MainActivity.kt:589-606`).

### 5.2 Chat "now" (`droid/TurnScreen.kt`)

Structure: top `Where` (back; title = request text while running and not a tap, else app name
— `TurnScreen.kt:337-340`; Stop while running or `ic_more` menu). Body states are derived at
`TurnScreen.kt:117-205`:

| State | Condition | UI |
|---|---|---|
| Headline | always | `Headline` renders `DashLine` with Dash rig, words, grey sub-line (`latestStep` or "Getting started" while working; else "N steps · time"), elapsed timer while working, tap on steps opens `StepsSheet`, tap on Dash speaks words (`TurnScreen.kt:354-406`). |
| Working with live steps | `live && steps.lines.isNotEmpty()`, no app | vertically scrollable `StepsList` padded 28/24/6 (`TurnScreen.kt:267-268, 491-514`). |
| App page | made page or prior app while working | `AppPage` fills with WebView page in `PageMode.SCREEN`; tapped button shows `NextStep(..., busy=true)` overlay bottom (`TurnScreen.kt:236-242, 317-324, 522-544`). |
| "Big screen" | live, no waiting/made, screen feed frame exists | `ScreenBody`: ringed live screen (4 dp `Ring`, fit) + tap toggles "Do it myself" chip for 6 s (`TurnScreen.kt:243-255, 458-481`). |
| Waiting page | agent's page with `--wait` | `WaitingPage` full page (`TurnScreen.kt:228-231, 571-580`). |
| Hands / "Do it myself" | answered, held screen, calls | screen body + optional truncated words (bodyLarge 17/24 muted, max 3 lines, pad start 98/end 24) + `NextStep("Do it myself")` (`TurnScreen.kt:256-262`). |
| Failed | status after last answer, not stopped | `FailedBody` (17/25 muted at start 98/end 24) + `NextStep`: `Open Setup` (if setup-fixable & helper not up) then quiet `Try again`; else solid `Try again` (`TurnScreen.kt:137-145, 263, 272-278, 546-551`). |
| Stopped | status == `STATUS_STOPPED` | quiet `Try again` (`TurnScreen.kt:278`). |
| Answer in words | no app/page and final answer is words (not a short spoken answer) | scrollable `WordsBody`: Markdown in 20/29 if < 320 chars else bodyLarge; tap/hold selection; optional "Back to the app" chip (`TurnScreen.kt:221-225, 557-567`). |
| Short answer | short answer with no agent mood words | Dash says it in the bubble (`TurnScreen.kt:149-151`, `ChatScreen.kt:221-240`). |
| Nothing yet | live with no steps/app | empty body (`TurnScreen.kt:269`). |

- Headline words fallback chain (`TurnScreen.kt:374-384`): listening → "I'm listening…";
  working → agent mood words or random first words from `FIRST_WORDS` (`Kit.kt:158-165`,
  strings `chat_first_on_it`, etc.); after work → failure sentence, agent words, short
  answer, waiting page title, "Your turn", "That didn't work", "Okay, I stopped.",
  "Here you go" (`strings_chat.xml:109, 121, 144, 146`).
- Under Dash (`TurnScreen.kt:217-220`): `ComingUpLine` (alarm icon 17, CallText 15
  SemiBold, r18 clickable, pad 10×6, " · N more") and `HeldLine` (screen icon 17 muted,
  minutes text 15 muted, " · " faint, Close 15 SemiBold CallText).
- Pull down from top opens History: threshold 80 dp, `HistoryHint` pill r20 bg `Lavender`
  when ready else `P.surface`, 18 icon, 15 Bold (`TurnScreen.kt:169-171, 208, 300-309`;
  `ChatScreen.kt:170-174`).
- `StepsSheet` (`TurnScreen.kt:483-489`): `ActionSheet` with title "Steps so far" or
  "N steps · time", scroll area max height 420 dp, horizontal 24. Rows: indicator 22 dp
  (current: lavender circle 22 with 8 call dot; note "···" muted; done: `ic_check` 20
  text); text start 14, bodyLarge 17/23 (note 16/23), current Bold, note muted, steps text,
  max 4 lines (`TurnScreen.kt:491-514`).
- History pull-up/pull-down and scroll behavior details are in `ui_navigation_chat.md`; this
  note covers visuals only.

### 5.3 Composer states (`droid/ChatScreen.kt:480-553`, `Kit.kt:302-348`)

1. **Rest:** `TalkBar` lavender pill: keyboard icon (left), 40 dp periwinkle mic disc +
   "Tap to talk" 20 Bold (centre), add icon (right). `typeOnly`: left hidden, centre is
   keyboard disc + "Tap to type".
2. **Listening:** `ListenBar` solid periwinkle pill: keyboard (left if typing allowed),
   `LevelBars` + "Tap when done" 20 Bold OnCall (centre), close (right).
3. **Typing/draft/attachments:** same outer padding; lavender pill r32 with
   `animateContentSize(spring(stiffness=700))`; optional attachment row (`LazyRow` at top,
   pad top 10, horizontal 14, spaced 8, removable ×20 dp black `P.ink` circle with 12 close
   icon `P.onInk` offset x4 y-4); row min h60: mic IconBtn 56 (CallText), preview placeholder
   18 muted / field 18/25 max 6 lines, right: send 48 dp call circle (if canSend) else
   add IconBtn 52 (CallText) (`ChatScreen.kt:497-552, 604-611`).
4. **Command list** (`ChatScreen.kt:560-601`): shown when text is `/...`; positioned over the
   chat just above the input (in main root, `matchParentSize` inside body; gradient scrim
   from bg alpha .55 to .9; card bottom-centre pad h16 v8, shadow 16, radius 24, bg
   `P.raised`, pad v6; rows pad h20 v10, command bodyLarge P.text and help bodyMedium muted
   max 1 line) — max 4 common commands with "/" alone, max 5 after letters.
5. **Voice-listening heard text** (`MainActivity.kt:576-579`): bottom gradient overlay over
   the body, padded top 28 bottom 6, big `YouBubble` (20/27 SemiBold).
6. **Snackbar** (`MainActivity.kt:583-587`): bottom centred 8 dp above bar, `KitSnack`.
7. **Benign notices:** e.g. missing speech opens `ConfirmDialog` with title/body from
   `chat_need_voice_*`, "Download it" → Setup, dismiss "Type instead" with secondary action
   (`MainActivity.kt:447-449`).

### 5.4 History (`droid/ChatScreen.kt:137-478`)

- Screen: `Where(ic_back, title "History · %s")`; vertical `LazyColumn` bottom pad 112;
  gaps: first 8, new turn 28, otherwise 12 (`ChatScreen.kt:176-186`).
- Timestamp labels: over first turn and any turn ≥ 1 h after previous; centred 13 SemiBold
  muted (`ChatScreen.kt:161-164, 242-256`).
- Turn header: `DashLine(..., size=SMALL, rig=small Dash, sub="N steps · time" or "What I
  did")`; tap steps expands `AnimatedVisibility` (fadeIn 200 + expandVertically; exit
  fadeOut 120 + shrinkVertically) showing 72 dp still (`ScreenWindow` 72 dp wide, 1 dp
  hairline, `screenCorner`) and `Timeline` (18 dp rail: 1 dp `hairline` vertical line,
  `faint` dot 6 dp for narration / 2.5 dp for steps; narration muted, steps faint, bodyMedium)
  (`ChatScreen.kt:262-282, 457-478`).
- User message: right aligned; attachments `FlowRow` above (inset 72/20, spaced 6) then
  `YouBubble`; a tap-sent message shows the `ic_tap` icon; long-press opens message sheet
  (`ChatScreen.kt:284-296, 401-410`).
- Attachments: screen thumb phone-shaped 64×136 / 26×56 r14/10 hairline; image square
  132/56 r18/14; other file chip 56 high, max 220, r14 surface hairline, 32 icon tile r8
  with `ic_doc` 18, name 13 bodySmall + uppercase extension labelSmall muted
  (`ChatScreen.kt:298-322`).
- Answer: if HTML → `PageStill` (168 dp tall, r20, 1.5 hairline, image fill-width top,
  bottom 48 gradient, tap opens full page) else Compose Markdown, long-press menu
  (`ChatScreen.kt:324-337, 359-376`).
- Page shown elsewhere: `PageLine` outlined r14 row with `ic_screen` 18 muted + title
  labelLarge, max 1 line (`ChatScreen.kt:378-389`).
- Wake line: `ic_s_alarm` 16 muted + text bodySmall muted max 2 lines, pad h20
  (`ChatScreen.kt:391-399`).
- Status row: see §5.6.
- Bottom: 96 dp gradient fade from `bg` 0 → 1 over the list; floating `KitChip` "Back to
  now" / "Let go for now" with shadow 10 r20, bottom 22 (`ChatScreen.kt:208-213`); pulled
  translation via spring High (`ChatScreen.kt:172-179`).
- History menu: chat menu (`MainActivity.kt:414-430`) `ActionSheet` rows: History (here
  only), Not now (list only), Rename, Pin/Unpin, Compact (if session exists and supported),
  Share, Delete (danger, `P.danger` title/tile) with hairlines between groups.
- Message long-press sheet: Copy (`ic_copy`), Select text (`ic_select`); select sheet shows
  plain text in scroll, bodyLarge, max 520 dp, pad 24/8 (`ChatScreen.kt:401-419`).

### 5.5 Settings / Account / Know / About / Licenses (`SettingsScreen.kt`, `DocScreen.kt`)

- `SubScreen`: column bg `P.bg`, `Where` with back + title, content (`SettingsScreen.kt:58-68`).
- List pattern: scrollable column, horizontal 20, bottom 16 + nav bar padding.
  `NavItem` = `KitRow` with `IconTile(icon)` + chevron; `ToggleItem` = same with
  `KitSwitch` (`SettingsScreen.kt:406-412`). Hairlines from `KitRow(line = true)` start at
  60 dp (4 without lead) (`Kit.kt:404`).
- **Settings main** (`SettingsScreen.kt:74-156`): optional update banner first
  (`Lavender` r20, pad 14×12, 42 dp r14 call tile with `ic_download`, title 18 Bold
  CallText, text 15 CallText); Account row with `Avatar` 42 + sub "plan · model";
  rows: Know, Speak replies (switch), Home page (switch), Screenshots (switch if
  assistant), Voice match, Theme row with `Segmented(Phone/Light/Dark)`, Language,
  Share, Setup; footer links 15 SemiBold: About (muted) left, Delete all (danger) right,
  top pad 18, padding 4×10, r10 clickable.
- **Account** (`SettingsScreen.kt:168-257`): identity `KitRow` with avatar; label; engine
  option cards: full-width r20, bg `Lavender` + 1.5 `Ring` border when picked, else bg `P.bg`
  + hairline; padding h16 v14; icon tile 42 r14 (bg bg@.7 picked else surface), 24 icon
  (CallText picked); name 18 Bold; optional "Default" badge (r50 bg `call`, labelSmall
  Bold, OnCall, pad h8 v2); sub 15 muted / CallText@.8; trailing picked = 26 dp call circle
  with 16 `ic_check` OnCall; unusable = chevron; usable unpicked = 26 dp circle border 2
  hairline (`SettingsScreen.kt:259-285`). Then model `Segmented` if >1 model, or
  `ModelItem` dropdown (r18 sheet, width 280, rows pad 16×10 with check); thinking levels
  `ThinkingChoices` in rows of 4 (pills r50, pad 12×6, Lavender/CallText on, otherwise
  raised/text, labelMedium) (`SettingsScreen.kt:211-251, 414-481`); bottom "Other ways to
  sign in" row with line + chevron.
- **Know / Instructions** (`DocScreen.kt:120-166`): intro card `P.surface` r20 pad 18×16
  with 17/24 text (6 lines) and muted hint; notes list rows with `ic_notes` tile + chevron;
  loading = centered `Busy(24)`; empty = 15 muted text; error = muted text. Editor
  (`DocScreen.kt:52-113`): `SubScreen` actions: optional delete icon; "Save" pill r50
  pad h16 v8, enabled → `P.call`/`OnCall`, disabled → `P.raised`/`P.faint`, labelLarge;
  body is scrollable; intro muted; field card `P.surface` r20 pad 16 ×16, bodyMedium; loading
  center `Spinner(24)`.
- **About** (`SettingsScreen.kt:336-348`): headline `headlineSmall` (24/32 Medium), Markdown
  body, licenses row, 32 dp bottom spacer.
- **Licenses** (`SettingsScreen.kt:354-376`): lazy list pad 20, bottom 32; titles
  `titleMedium` top 28/8; paragraphs `bodySmall` muted bottom 10.

### 5.6 Status / error / empty states

- **Chat status row** (`ChatScreen.kt:422-448`):
  - Stopped: `ic_stop_circle` 16 + text 15/21 `P.muted`, non-clickable.
  - Failure: `ic_error` 16 `P.danger` + text 15/21 danger, max 3 lines (tap toggles
    full/unbounded); if plain-language mapping exists, tap also reveals agent's original text
    in bodySmall muted below (indent 24, top 6).
  - Retry `Pill` = `Pick(false)` with 18 icon + `PickText`; `Open Setup` pill with
    `ic_setup`, `Try again` with `ic_retry`; optional rows pad top 10, spacing 8.
- **Setup error cards** (`SetupScreen.kt:179-188, 682-710`): full-width r16,
  1 dp `P.danger.copy(alpha=.5f)` border, pad 16; row with `ic_error` 18 danger + titleSmall
  danger; text bodySmall muted top 8; dismiss right-aligned text button. Warning card
  (`SetupScreen.kt:190-212`): r16 1 dp hairline pad 16, `ic_shield` 20 muted, bodySmall
  muted + optional switch row.
- **Setup maintenance loading** (`SetupScreen.kt:173-178`): busy text bodyMedium muted +
  `LinearProgressIndicator` call/raised, clipped r2, top 8, color `P.ink` (note the outer
  screen-level progress uses `P.ink` here while first-run progress uses `P.call`:
  `SetupScreen.kt:176` vs `389`).
- **Setup First run** (`SetupScreen.kt:266-478`):
  - Page column bg `P.bg`, status/nav/IME padding; top 24 dp row with `Dots`
    (active 18×6 pill ink, others 6×6 circle, done <= at is ink else raised);
    `DashLine(DashSize.BIG, words.headline, rig with per-page Feel)`; animated content for
    the words area (`fadeIn() togetherWith fadeOut()` default) with `code` (headlineMedium
    medium, 2 sp tracking), `line` (bodyLarge 17/25 muted max 5), optional 160 dp progress
    bar call/raised r2; content starts at 102 dp left (24 when provider form) and 24 right,
    top 14, spaced 12.
  - Bottom button area: min height `BUTTONS = (64*4 + 10*4 + 44).dp` = 356 dp, bottom pad 6;
    animated per page; column centered spaced 10: primary `Big` (`NextStep`, 60 dp) or
    `Choice` cards; quiet `Small` row h44 below. Hidden `Big` reserves 72 dp. Page-specific
    states: HELLO, CONNECT (root/ADB pairing), PICK (Pi/Free/ChatGPT/Claude),
    WAIT, CHATGPT code, CLAUDE, PI_PROVIDER (provider form), FIX, SCREEN, TROUBLE, READY
    (`SetupScreen.kt:323-333, 398-441`). `feel` per page: HAPPY, CURIOUS, WORKING,
    CONFUSED, CELEBRATE, NEEDS_YOU (`SetupScreen.kt:358-365`). Strings: "Hi, I'm Dash" /
    "I can use your apps for you." (`strings_setup.xml:490-491`), "All set!" / "Hold the
    power button to talk to me from any app." (`strings_setup.xml:512-513`).
- **Voice setup modal** (`MainActivity.kt:447-449`): `ConfirmDialog` with title
  `chat_need_voice_title`, body `%d MB, once…`, primary "Download it", dismiss
  "Type instead" with onSecondary → typing.
- **Home search empty** and **Home first visit** are in §5.1; **Know empty/loading/error**
  in §5.5; **ComingUpSheet empty** "Nothing now." (`ComingUp.kt:97`,
  `strings_chat.xml:357`).
- **Generic confirm/destructive sheets**: delete chat (`MainActivity.kt:409-412`), delete
  all (`SettingsScreen.kt:90-93`), remove Linux (`SetupScreen.kt:88-92`), discard edits
  (`DocScreen.kt:71-72`), forget note (`DocScreen.kt:73-79`), all danger and labeled with
  danger confirm button.
- **Snack states**: "Not now: X" with Undo (8 s); "Coming up cancelled"; "Couldn't attach
  files"; "Droid didn't catch that" uses Android Toast, not the kit snack
  (`MainActivity.kt:214, 293, 326-331, 380, 442`).

### 5.7 Assistant panel (`droid/Assistant.kt`)

- Translucent window over current app/lock screen. `Box` full-screen background
  `Color.Black.copy(alpha = scrim)`, scrim animates to **0.55** over 220 ms
  (`Assistant.kt:342, 365`); tap outside closes.
- When a screenshot of the app below is attached, a periwinkle frame draws around the screen:
  3 dp stroke `DashColors.Accent` (alpha = frame progress), corner radius 28 dp, inset
  18 dp, animated with `spring(dampingRatio=.9, stiffness=260)` (`Assistant.kt:343-345,
  367-373`).
- Bottom sheet column: full-width top corners 28 dp, bg `P.bg`, nav/IME padding, top 10,
  `animateContentSize(spring(StiffnessMediumLow))`; enters
  `slideInVertically(spring(StiffnessMediumLow)) { it } + fadeIn()`, exits tween 200
  slide/fade (`Assistant.kt:375-387`).
- Header 40 dp: 36×4 grabber `P.hairline` top-centre; right side Stop (while working) or
  "Open" text r20 clickable pad 14×10, 16 titleMedium muted (`Assistant.kt:391-400`).
- `DashLine` with per-request Feel; sub-line latest step; chips row (`ScreenChip`,
  `CameraChip` as `Pick`); big heard bubble; notice muted (right aligned if heard);
  waiting page `InlinePage(..., PageMode.FLOAT, maxHeight=420.dp)` in 20 dp horizontal;
  answer: Markdown (scroll max 340 dp) or `InlinePage` for HTML, 20 dp inset, top 16
  (`Assistant.kt:411-453, 496-523`).
- Bottom bar: `NextStep` "Unlock to send" when pending; else `ListenBar`, `TypedRequest`
  or `TalkBar` (`Assistant.kt:455-461`).
- `TypedRequest` (`Assistant.kt:472-494`): row pad 16/16/6/12, min height 64, radius 30,
  2 dp `P.call` border; mic button 56; placeholder/input 18/25 (placeholder muted); send
  48 circle: blank → `P.raised`/`P.faint`, non-blank → `P.call`/`OnCall`.

### 5.8 Full page, floating page, hidden look, screen stills

- **PageActivity** (`PageActivity.kt:89-128`): column bg `P.bg` with system bar + IME
  padding; header row 56 dp (back 48; title `titleMedium` 17/24 one line; optional "Your
  turn" `bodySmall` in `P.call`); page fills weight; `PageComposer` at bottom (lavender
  r32 h64, horizontal 16, top 6 bottom 12; text 18/placeholder 18 muted; send IconBtn 48
  with periwinkle circle at .4 alpha when blank; icon 22 OnCall) (`PageActivity.kt:140-156`).
- **FloatPage** (`FloatPage.kt:147-184`): overlay window bottom-gravity; root box padded
  8 sides/bottom; Dash mini 56 dp peeking over the top (card begins at 46 dp); card
  `P.sheet` r28 with shadow 16; header row pad 20/6/6: label `bodySmall` muted ("%s" title)
  + close IconBtn 40/20 muted; page in `PageMode.FLOAT`, `maxHeight = 62%` screen height;
  bottom 12 spacer.
- **LookPage** (`LookPage.kt:47-118`): hidden-display mock of the owner's screen:
  background `palette(dark).bg`; top 192 dp reserved, bottom 28 dp; placeholder bar
  "Dash and his words" 15 sp `p.faint` centred; if no page footer, a mock talk bar 60 dp
  radius 30 `p.call`, text "Tap to talk" 19 sp OnCall, margins 16, bottom 12 + 28;
  page in `PageMode.SCREEN` (`LookPage.kt:58-77, 155-158`).
- **ScreenWindow / stills** (`ScreenWindow.kt:49-97`): ScreenWindow uses same
  `screenCorner` and 1 dp hairline; stills are JPEG quality 80 under
  `files/stills/<chat>/<turn>.jpg` (`ScreenWindow.kt:79-97`).
- **Notifications**: small icon `res/drawable/ic_notify`; actions use icons `ic_send` etc.;
  styles `BigPictureStyle` for image, `BigTextStyle` for text; public version title "Droid"
  (`Notify.kt:162, 175-181, 187, 192`). Droid does not set a notification accent color in
  `Notify.kt` (no `setColor*` call found).

---

## 6. Icon set and drawable inventory

### 6.1 Counts and provenance (verified by reading drawable files)

`res/drawable/` contains **66 XML files**:

- **52** vectors with a `Material Symbols Rounded: <name>` comment (of which `ic_sparkle`
  uses viewport 24×24, the rest 960×960), 24×24 dp, Material Symbols coordinate system
  translated down by 960, white fill (tinted at use).
- **1** (`ic_memory.xml`) with comment `Material Symbols: bookmark` (viewport 960×960).
- **4** hand-drawn engine marks (24 dp, viewport 24×24): `ic_engine_claude`,
  `ic_engine_codex`, `ic_engine_opencode`, `ic_engine_pi`.
- **9** custom / brand / special:
  `ic_logo` (24 dp vp 24, Dash mark "one color, eyes cut out"),
  `ic_launcher_background`, `ic_launcher_foreground`, `ic_launcher_monochrome`,
  `ic_splash` (all 108 dp vp 108),
  `ic_notify` (24 dp vp 24, status icon: Dash peeking, monochrome),
  `ic_keyboard` (960 vp, "drawn like Material Symbols Rounded"),
  `ic_menu` (24 dp vp 24, "Two lines, the lower one shorter"),
  `ic_tap` (24 dp vp 24, finger tapping).

Line-by-line mapping (`res/drawable/<file>.xml`; every file has the comment on line 1/2):

- Material Symbols Rounded: `ic_add` (add), `ic_back` (arrow_back), `ic_bolt` (bolt),
  `ic_camera` (photo_camera), `ic_check` (check), `ic_chevron` (chevron_right),
  `ic_close` (close), `ic_copy` (content_copy), `ic_delete` (delete),
  `ic_delete_all` (delete_sweep), `ic_doc` (description), `ic_done_circle` (check_circle),
  `ic_down` (arrow_downward), `ic_download` (download), `ic_edit` (edit),
  `ic_error` (error), `ic_expand` (keyboard_arrow_down), `ic_eye` (visibility),
  `ic_file` (attach_file), `ic_haptics` (vibration), `ic_history` (history),
  `ic_info` (info), `ic_language` (language), `ic_mic` (mic), `ic_more` (more_vert),
  `ic_new_chat` (edit_square), `ic_notes` (edit_note), `ic_photos` (photo_library),
  `ic_pin` (keep), `ic_retry` (refresh), `ic_s_alarm` (alarm),
  `ic_s_calendar` (calendar_month), `ic_s_dnd` (do_not_disturb_on), `ic_s_mail` (mail),
  `ic_s_messages` (chat), `ic_s_music` (music_note), `ic_screen` (screenshot),
  `ic_search` (search), `ic_select` (select_all), `ic_send` (arrow_upward),
  `ic_settings` (settings), `ic_setup` (build), `ic_share` (share), `ic_shield` (shield),
  `ic_speaker` (volume_up), `ic_sparkle` (auto_awesome, vp 24), `ic_stop` (stop),
  `ic_stop_circle` (stop_circle), `ic_theme` (contrast), `ic_unpin` (keep_off),
  `ic_voice` (graphic_eq), `ic_voice_settings` (record_voice_over).
- Material Symbols: `ic_memory` (bookmark).
- Custom engine marks: `ic_engine_pi` (π stroke 2 round), `ic_engine_codex` ("terminal
  prompt"), `ic_engine_opencode` ("code brackets"), `ic_engine_claude` ("starburst").
- Brand/special: `ic_logo`, `ic_launcher_background`, `ic_launcher_foreground`,
  `ic_launcher_monochrome`, `ic_splash`, `ic_notify`, `ic_keyboard`, `ic_menu`, `ic_tap`.

Source: comments read from every `res/drawable/*.xml`; e.g. `res/drawable/ic_add.xml:1-5`
and `res/drawable/ic_engine_pi.xml:1-5`.

### 6.2 Icon set for agent pages

- `page/icons.woff2` (948 KB) is a Material Symbols variable icon font bundled under the
  family name `"Droid Icons"`; default `FILL 0, wght 500`, `.icon.fill` uses `FILL 1`
  (`page/droid.css:183-200`).
- Usage is ligature based: `<i class="icon">call</i>`; any Material Symbols name; icons in
  buttons 22 px; in `.item` / `.tile-icon` 40 px round tile with raised/`--bg` background,
  icon 22 px; `.hero > .icon` 52 px `--call` (`droid.css:183-200`).
- License file `page/icons-LICENSE.txt` is the Apache License 2.0 text (no separate
  attribution statement in the file; lines 1-202).
- `droid.js` `_lint()` validates icon names by comparing glyph overflow and checks
  accessibility/legibility thresholds: controls < 34 px tall flagged, text < 12 px flagged,
  overlapping/touching controls (< 4 px) flagged (`droid.js:108-149`). These lint limits are
  useful as the page design guardrails on Windows.

### 6.3 Launcher, splash and brand art

- Adaptive launcher icon (`res/mipmap-anydpi/ic_launcher.xml:1-5`): background
  `ic_launcher_background`, foreground `ic_launcher_foreground`, monochrome
  `ic_launcher_monochrome`.
- Background: 108×108 dp, linear gradient `#FF6A70EE` → `#FF474CC4` top-to-bottom
  (`res/drawable/ic_launcher_background.xml:1-13`).
- Foreground: 108×108 dp "Dash peeking up from the bottom edge"; gradient body
  `#FFCDD1FF` → `#FFB9BFFF`, radial white highlight, eyes `#16151B`, catchlights `#F2FFFFFF`,
  antenna `#E2E4FF`, tip `#F1E9FF` (`res/drawable/ic_launcher_foreground.xml:1-28`).
- Splash `ic_splash.xml`: 108 dp box (Android shows middle 72 dp), standing Dash: body
  `#BAC0FF`→`#A3ABFF`, antenna `#8A91EC`, tip `#D2C4FF`, eyes `#16151B`, catchlights
  `#F2FFFFFF` (`res/drawable/ic_splash.xml:1-28`; theme wiring
  `res/values-v31/themes.xml:7-8`).
- Small Dash mark `ic_logo.xml`: 24×24 dp, white silhouette, evenOdd eyes cut out
  (`res/drawable/ic_logo.xml:1-7`). Used as `Avatar` fallback and tinted `P.call`
  (`Components.kt:212`).
- Status bar icon `ic_notify.xml`: 24 dp monochrome Dash with eye sparkles
  (`Notify.kt:162`; drawable comment).

---

## 7. Dash character: colors, anatomy and motion (`droid/Dash.kt`)

This is the most distinctive visual asset and is **procedurally drawn in Compose Canvas**;
there are no character image assets in the repo. The comment says the Droid website's
`dash.js` uses the same rig and drawing (`Dash.kt:69-71`), but no `dash.js` exists in this
repository (verified by filename search). A Windows port must recreate the renderer from
`Dash.kt` (or port it) to be faithful.

Colors (`Dash.kt:89-102`):

| Constant | Hex | Role |
|---|---|---|
| `BodyTop` | `#BAC0FF` | body gradient top |
| `Body` | `#A3ABFF` | body gradient bottom |
| `Pale` | `#ECEEFF` | "you are driving his screen" |
| `Stalk` | `#8A91EC` | antenna stalk |
| `Tip` | `#D2C4FF` | antenna tip |
| `Ink` | `#16151B` | eyes |
| `Glow` | `#FFF0C8` | tip glow |
| `Blush` | `#FF8DB6` | cheeks |
| `Mark` | `#5A5FD6` | call rings on light background |
| `Accent` | `#A9B0FF` | frame/ring where it must read as a line (Watch ring, assistant frame, page `--ring`) |

Additional draw constants: `LIGHT_GLOW #7D83F2` (lights on a light background),
`DARK_LIT #C7CBFF` (lit edge/rings on dark), `SHADE #2A1E6E`, catchlight white alpha .95
(`Dash.kt:753-757, 1097`).

Geometry/units (`Dash.kt:81-86, 650-654, 761`):

- Unit `u = min(width, height / 1.38)`; body `.74u` wide; base `.08u` above box bottom.
- A frame is drawn in its rect plus `headRoomDp(nsDp, hook)` = `nsDp * (33 if hook else 16)
  + 2` dp above it; `headScaleDp(fwDp, scale) = clamp(fwDp*scale/122, .6, 1.6) / scale`.
- `screenCorner(w) = clamp(w*.1, 5*density, 28*density)`.
- `Dash` composable parameters: `edge: Dp = 3.dp`, `hook = true`; stage/lifecycle hooks
  `frame` (0 creature .. 1 frame of screen), `present` (0 gone), `squash`, `dirty spring
  values` (`Dash.kt:280-299, 656-671`).
- `DashScreen` draws live frame; scales edge from 3 dp to `edge`; `DashSlot` animates
  creature→frame layout via springs (`Dash.kt:677-691, 713-751`).
- `DashMini` (rows/buttons/float), `DashNotch` (80×44 dp head as sheet grabber, head width
  `14*n`, `n=ns*density`), `dashPortrait` (bitmap for notifications) (`Dash.kt:579-595,
  1108-1159`).

Expressions: `Feel` has 26 built-in entries `IDLE, HAPPY, EXCITED, LOVE, CURIOUS, READING,
LISTENING, THINKING, CONFUSED, SURPRISED, FOCUSED, WORKING, LOOKING, TYPING, SCROLLING,
WAITING, SEARCHING, STRAINING, NEEDS_YOU, DRIVING, SHY, OOPS, SLEEPY, ASLEEP, CELEBRATE,
CONTENT` (`Dash.kt:131-171`); face parameters: `open, smile, size, asym, lookX, lookY,
glances, scan, scanX, scanY, lean, tilt, stretch, sway, depth, antenna, curl, length, glow,
pulse, tick, blush, call, enter` (`Dash.kt:118-127`). Agent-generated pages can set custom
feelings via `droid.dash(feel|face, words)` (`page/droid.js:63`; `Dash.kt:180-193`,
`Feel.entries`). `Work.feel()` maps agent work types to expressions (`Dash.kt:197-208`).

Motion architecture (`Dash.kt:225-300, 350-568, 601-648`):

- All moving numbers are **exact damped springs** (analytic solve; no integration drift).
  Spring stiffness/damping pairs at `Dash.kt:278-299` (body frame 80/.95, presence 90/1,
  squash 260/.45, tilt/lean 70/.9, stretch 90/.8, depth 30/1, eyes look 520/1, open 260/1,
  smile 160/1, eyes 200/.8/.9, blush 30/1, antenna 55/.5/.55, length 120/.75, glow 60/1,
  pale 70/1, lit 50/1, drain 40/1, call 40/1).
- Gestures `Mv`: HOP 0.7 s, NOD 0.5 s, START 0.55 s, PEEK 0.7 s, WAVE 1.6 s, SQUISH 0.6 s
  (`Dash.kt:260-262`), each a `sin²` bump that starts/ends at rest (`Dash.kt:267-268,
  485-506`).
- `Enter.HOP` amplitude 6; `HOP2` 8 then 5 at 0.62 s; `START` (`Dash.kt:363-368`).
- Life layer: blink 0.2 s (close until p<.35, open after .45); next blink 2.4–6.0 s
  random (18% chance double blink 0.34 s); breath 0.24 Hz idle, 0.16 asleep, 0.38 excited;
  glances every 1.6–4.6 s (`Dash.kt:466-483`).
- Scanning patterns for work/read/sweep/scroll/caret/drift with periods 2.2/1.5/1.8/2.6 s
  (`Dash.kt:516-527`); call waves first 6 s, later 10 s, first 2 calls add a hop
  (`Dash.kt:559-563`).
- Frame pacing: quick changes every frame; slow life at **30 fps** (`slowFrame`,
  `SLOW_FRAME_NS = 1e9/30`) (`Dash.kt:350-354, 609-648`). `DroidTheme`/`Busy` use the same
  slow clock so slow elements share frames.
- **Reduced motion:** `rememberCalm()` returns true when Android's
  `ANIMATOR_DURATION_SCALE == 0` (`Dash.kt:601-606`). In calm mode gestures are disabled,
  springs are at least critically damped with no bounce, life layer is still, and a calm
  idle rig sleeps until a target changes (`Dash.kt:225-257, 344-348, 357-362, 466-482`).
  `DashTest.kt:18+` asserts reduced-motion easing; no test was run here.
- **Haptics:** a light `CONFIRM` haptic on state-changing taps (send, Stop, copy, etc.)
  via `rememberHaptic()` (`Theme.kt:172-177`, e.g. `MainActivity.kt:250, 516`).

---

## 8. Agent-authored pages: `droid.css` / `droid.js` design system

Pages (answers rendered from Markdown/HTML, or agent `droid show` apps) use the app's
palette and a single stylesheet injected before the document's own `<head>` content
(`PageView.kt:136-162`). Mode class is added to `<html>`: `inline`, `screen`, `full`,
`float` (`PageView.kt:115, 139`). `page/droid.css:1-8` states the design rules; pages can
override any rule.

### 8.1 CSS tokens and base rules (`page/droid.css`)

- Theme variables come from `themeVars` (§1.4): `--bg --surface --raised --sheet
  --hairline --text --muted --faint --ink --on-ink --code-bg --code-header --danger
  --success --call --on-call --pick --pick-text --ring` (`droid.css:4-8`,
  `PageView.kt:128-134`).
- Fonts: `@font-face "Droid Sans"` from `/_droid/font.ttf`, weight 100–1000, swap
  (`droid.css:10`); body 17/26, color `--text`, `overflow-wrap:anywhere` (`droid.css:16-20`).
- Padding by mode: `html.full body` 8px 20px 24px; `html.screen body` 2px 20px 24px;
  `html.float body` 4px 20px 20px; `html.inline body` 0 2px (`droid.css:21-28`).
  Inline pages are bled 2 dp each side in Compose and the CSS pads it back (`PageView.kt:543-551`).
- `color-scheme: light dark`; forced `.light`/`.dark` on html (`droid.css:12-14`).
- Background is transparent for inline pages; full/screen use `var(--bg)` (`droid.css:15, 21-24`).

### 8.2 CSS components and dimensions

| Element | Tokens (`droid.css` lines) |
|---|---|
| Text blocks | `p, ul, ol, pre, table, blockquote, figure, details, form, fieldset` margin 12px 0 (`31`); h1 26/32 -0.3, h2 21/28, h3–h6 18/26 600 (`34-38`); lists 22px left (`41-42`); `li+li` 6px (`42`); blockquote 14px left pad, 3px `--hairline` left border (`44`); hr 1px hairline (`45`). |
| Cards | `.card` bg `--surface`, radius 22, padding 16px 18px; `.card + .card` margin-top 10 (`57-59`); nested `.tiles`/`.item` backgrounds adjust (`91, 111, 155, 174, 199`). |
| Hero/big numbers | `.big` 44/50 700, -0.5px, tabular-nums (`62`); `.tiles .big` 32/38 (`93`); `.hero .big` 56/62 -1px (`97`); `.hero small` 16/22 (`98`). |
| Layout helpers | `.row` flex wrap gap 8; `.stack` column gap 10 (`63-64`). |
| Buttons | Base 17/22 600, padding 15.5px 22px, border 1.5 `--hairline`, radius 28, inline-flex gap 8, transition background/opacity .15s (`68-73`); active bg `--raised` (`74`); `.primary` bg/border `--call`, text `--on-call`, 700 (`82`); `.quiet` transparent border, muted, 500, pad 15.5 14 (`83`); `:disabled` opacity .38 (`146`); `.danger` color danger (`145`). |
| Tiles | 2-col grid gap 10, row min-height 104, padding 16 12, radius 22, bg `--surface` (`85-90`). |
| Items | `.item` flex gap 14 padding 12 0; `+` hairline top (`100-101`); small 14/20 (`104`); `.avatar` 40 circle `--raised` (`107-111`); `.value` 700 tabular (`106`). |
| Chips | flex wrap gap 8; pill padding 10 18, border 1.5 hairline, radius 22, 16/22 600 (`113-118`); picked bg `--pick`, border `--ring`, text `--pick-text`, 700 (`119`). |
| More row | flex between, pad 8 8 8 18, border 1.5 hairline, radius 22, muted (`121-123`). |
| Progress | height 8 radius 4 bg raised, fill `--call` (`124-126`). |
| Checkbox switch | 52×32 r16 track hairline, 24 knob top/left 4, bg ink when checked, knob translateX(20), .2s transitions (`127-131`). |
| Footer/next step | flex wrap gap 10 margin-top 18; buttons flex 1 1 0, min-width min(100%, 140px), min-height 60, radius 30, 19px, centered, balanced (`135-137`); in `html.screen`, a footer as last element is pinned fixed at bottom, padding 12 20 16, with 24px gradient fade (`138-144`). |
| Inputs | 17/24, padding 14 18, border 1.5 transparent, radius 18, bg `--surface`; in card `--raised`; focus border `--call` (`151-159`); placeholder muted (`160`); check/radio 24 accent `--ink`; range h36 accent `--call`; color 64 (`161-163`); label 14/20 muted margin top 14 (`164`). |
| Option rows | grid 1fr auto gap 14, min-height 66, padding 12 18, bg surface, border 2 transparent, radius 20, 17/24; checked bg `--pick` + border `--ring` (`166-178`). |
| Icons | §6.2. |
| Pictures | `img.photo` full width 16:10 cover radius 22; `img.thumb` 48×48 radius 12 (`202-205`). |
| Chat bubbles | `.bubbles` column gap 6; bubbles max-width 84%, pad 10 15, radius 20, line-height 23, start bg `--surface`; `.me` end bg `--pick`, color `--pick-text`; small 12 muted (`207-212`). |
| Inline editing | `[contenteditable]:focus` box-shadow 0 0 0 2px `--call` (`213-214`). |
| Busy/done button | `.droid-busy` opacity .75 + 16×16 spinner border 2 currentColor, 0.7s linear (`219-224`); done adds check glyph 20 (`223`); `html.droid-done` dims controls to .38 and disables pointer events (`149-150`). |
| Page arrival | `.droid-rise` only under `prefers-reduced-motion: no-preference`: 0.32s cubic-bezier(.2,.7,.2,1) backwards, 40 ms stagger via `--droid-i`, translateY(8px) → 0 + opacity 0 → 1 (`229-232`); JS marks first 6 top-level blocks (`droid.js:255-265`). |

### 8.3 Page behaviours that are visually significant

- Answer renderer uses `marked` with `gfm:true, breaks:true`; HTML segments are inserted
  as-is (`droid.js:181-184`). First six blocks rise in (`droid.js:255-265`).
- Buttons written adjacent are auto-wrapped into a `.row.droid-buttons` flex row by `tidy()`
  (`droid.js:233-254`).
- Pressed buttons get `.droid-busy`; run/open/show done check for 2.5 s (open waits for
  visibility change), send keeps busy until the next page version (`droid.js:27-56`).
- On-screen footer reservation: in `screen` mode, `body` gets bottom padding equal to
  footer height + 16 px so content never hides under the pinned footer (`droid.js:220-232`).
- Page height reports to host so inline/full/floating pages fit (`droid.js:213-219,
  266-272`); Compose animates inline page reveal with 180 ms fade (`PageView.kt:520-531`).
- Font served only if `/product/fonts/GoogleSansFlex-Regular.ttf` is readable; otherwise
  `/_droid/font.ttf` returns missing and CSS falls back (`PageView.kt:354, 408`).

---

## 9. Motion & animation inventory (Compose/Android)

| Element | Duration / curve | Source |
|---|---|---|
| Screen transitions (`AnimatedContent`) | Forward by enum ordinal; History↔Chat: slide vertically 300 ms (`±height/3`) + fadeIn 240 / fadeOut 180; all others: slide horizontally 260 ms (`±width/4`) + fadeIn 220 / fadeOut 160 | `MainActivity.kt:467-477` |
| Snackbar | enter fadeIn 160 + slideInVertically 200 from half height; exit fadeOut 160; auto-dismiss 8 s | `MainActivity.kt:214, 583-587` |
| `DashLine` sub-line | fadeIn 180 / fadeOut 120 with SizeTransform(clip=false) | `Kit.kt:227-230` |
| Speech bubble words | fadeIn 200 (delay 100) / fadeOut 100, SizeTransform spring stiffness 420 | `Kit.kt:250-252` |
| Composer pill reveal | `animateContentSize(spring(stiffness=700))` | `ChatScreen.kt:512` |
| History pull / Chat pull | `animateFloatAsState(spring(StiffnessHigh))`; 80 dp thresholds | `ChatScreen.kt:172-174`; `TurnScreen.kt:169-171` |
| "Going" button overlay | fade tween 220 in / 320 out | `TurnScreen.kt:316-324` |
| "Do it myself" offer | appears for 6 s, fadeIn 160 / fadeOut 200 | `TurnScreen.kt:166-168, 249-252` |
| Busy arc | 90° arc rotates 360° per 900 ms linear on 30 fps ticks; static when calm | `Kit.kt:109-124`; `Dash.kt:638-648` |
| `Spinner` | 270° arc, 900 ms linear | `Components.kt:78-88` |
| `ShimmerText` | 1800 ms linear sweep | `Components.kt:102-114` |
| Voice level bars | 600 ms reverse infinite wobble | `ChatScreen.kt:613-628` |
| `ActionSheet` | Material 3 `ModalBottomSheet` default motion | `Components.kt:116-135` |
| Setup FirstRun words/buttons | `AnimatedContent` default `fadeIn() togetherWith fadeOut()` | `SetupScreen.kt:375, 396` |
| Setup pairing/sign-in panels | `AnimatedVisibility` default expand/shrink + fade | `SetupScreen.kt:115, 152` |
| History turn steps | fadeIn 200 + expandVertically / fadeOut 120 + shrinkVertically | `ChatScreen.kt:274` |
| Inline page height reveal | `animateFloatAsState(tween(180))` alpha; page cache cover tween 220 | `PageView.kt:520-521, 600-601` |
| Assistant | scrim tween 220 to 0.55; frame spring(damping .9, stiffness 260); sheet slideIn spring(StiffnessMediumLow)+fadeIn, exit tween 200; animateContentSize spring(StiffnessMediumLow) | `Assistant.kt:342-345, 367-387` |
| Float page | no explicit animation in Compose; window added/removed (comment says "rising from the bottom edge like the assistant panel" — `FloatPage.kt:46-47`; the actual rise is not implemented in the Compose code read) | `FloatPage.kt:147-184` |
| Dash | springs/gestures/life per §7; uses 30 fps slow clock | `Dash.kt` |
| Page arrival / busy spin | CSS per §8.2, respects `prefers-reduced-motion` | `droid.css:219-232` |
| Haptics | `HapticFeedbackConstants.CONFIRM` on state-changing taps | `Theme.kt:172-177` |

Reduced-motion equivalents for the Windows port:
- Dash's calm mode is triggered by Android `Settings.Global.ANIMATOR_DURATION_SCALE == 0`
  (`Dash.kt:601-606`); assistant and Compose transitions otherwise do not consult that
  setting explicitly (except Dash's calm springs) — check when porting. `droid.css`
  explicitly disables rise animation under `prefers-reduced-motion: reduce` (`droid.css:229-232`).

---

## 10. Typography/colour usage map (implementation quick reference)

- **Periwinkle (`call` + `call@22/12%` Lavender + `Ring`) means "Dash is here / act on
  this":** talk bar, primary buttons, next step, selected choices, checkmarks, assistant
  frame, page `--call` and `--pick`. Solid periwinkle = next step; lavender = words/picked
  (`Kit.kt:81-88`, `droid.css:7-8`).
- **Switches and checks — source comment vs code:** the kit header says "Switches and
  checks are ink" (`Kit.kt:87`), while `KitSwitch`'s own comment says "periwinkle when on"
  and its code sets `checkedTrackColor = P.call`, `checkedThumbColor = OnCall`
  (`Kit.kt:453-459`). Checks use `ic_check` tinted `OnCall` on `P.call` (`SettingsScreen.kt:278-279`)
  or `P.call` in `Avatar`. Use the code values (periwinkle switch when on); the header
  comment and page CSS (`droid.css:130`, checkbox switch background `--ink`) describe the
  older ink convention. This is a genuine source inconsistency to resolve deliberately
  for Windows.
- **Muted/faint** are for secondary/tertiary copy, labels, disabled states, chevrons, step
  text. **Danger** only for errors/destructive; **success** only for completed pairing
  ticks.
- **Grey surfaces:** `surface` for user bubbles/cards/tiles, `raised` for selected/pressed
  chips and disabled buttons, `sheet` for sheets/menus, `hairline` for borders and step
  rails.
- **No pure black/white surfaces:** dark uses `#101010` bg and `#1E1E1E`/`#242424` sheets;
  light uses `#FFFFFF` bg and `#F2F2F2` surfaces.
- **Monospace** only for code: Compose `FontFamily.Monospace` 13/19 in code blocks, 14 sp
  inline (`Markdown.kt:174, 285`); pages "Droid Mono"→`ui-monospace` 13/19 pre, 14 inline
  (`droid.css:46-48`).

---

## 11. Reference screenshots, images and verification

### 11.1 Inventory (`docs/readme/`)

Listed with `rtk ls`, `file` and PIL:

| File | Size / format | What it is / source |
|---|---|---|
| `docs/readme/screens.png` | 1600×1080 PNG, 8-bit RGBA | Light-theme marketing composite: three phone frames on black canvas with headings "Just ask", "It uses your apps", "Answers you can use" (README `:45-46`) |
| `docs/readme/screens-dark.png` | 1600×1080 PNG, 8-bit RGBA | README dark-mode variant (`:45`); **pixel analysis shows only the heading band differs; phones are identical light UI** (see §11.2) |
| `docs/readme/demo.webp` | 900×900 animated WebP, 514 frames, RGBA | README demo (light) (`:52-53`); first frame white background; alt text describes a dentist form flow |
| `docs/readme/demo-dark.webp` | 900×900 animated WebP, 513 frames, RGBA | README demo dark variant (`:52`); sampled frame 0 has black corner `(0,0,0)` at (100,100), frame 50 interior `(12,16,21)` |
| `docs/readme/logo.png` | 503×152 PNG RGBA | wordmark (light); README `:3-4` |
| `docs/readme/logo-dark.png` | 503×152 PNG RGBA | wordmark (dark); pixel at center `(240,246,252)` vs light `(94,99,223)` |
| `docs/readme/download.png` | 570×104 PNG RGBA | download badge; README `:20` |
| `docs/readme/social-preview.png` | 1280×640 PNG RGB | social preview (not referenced in README) |

README references: `README.md:3-4` (logos), `:20` (download), `:45-46` (screens pair),
`:52-53` (demo pair). `docs/how-it-works.md` references none of these image files (grep
for `demo|screenshot|screens` only matched prose about screenshots in behavior text).

### 11.2 Pixel verification of `screens-dark.png`

Command run (read-only, Python/PIL):

```
python -c "
from PIL import Image, ImageChops
a=Image.open(r'<android-reference>/docs/readme/screens.png').convert('RGB')
b=Image.open(r'<android-reference>/docs/readme/screens-dark.png').convert('RGB')
d=ImageChops.difference(a,b)
bbox=d.getbbox()
print('screens diff bbox:', bbox)
import itertools
px=d.load(); w,h=d.size
n=0; samples=[]
for y in range(0,h,3):
    for x in range(0,w,3):
        if px[x,y]!=(0,0,0):
            n+=1
            if len(samples)<5: samples.append((x,y,px[x,y]))
print('sampled diff pixels:', n, samples)
for nme in ['logo.png','logo-dark.png']:
    im=Image.open(r'<android-reference>/docs/readme/'+nme).convert('RGB')
    print(nme, im.size, im.getpixel((0,0)), im.getpixel((im.size[0]//2, im.size[1]//2)))
for pt in [(300,700),(900,700),(1500,700),(100,150),(800,150),(200,700)]:
    print('dark',pt,b.getpixel(pt),'light',a.getpixel(pt))
"
```

Output (key lines):

- `screens diff bbox: (171, 0, 1582, 49)`
- `sampled diff pixels: 2186 [(189, 0, (229, 234, 239)), ...]`
- `logo.png (503, 152) (0, 0, 0) (94, 99, 223)`
- `logo-dark.png (503, 152) (0, 0, 0) (240, 246, 252)`
- `dark (300, 700) (255, 255, 255) light (300, 700) (255, 255, 255)`
- `dark (900, 700) (255, 255, 255) light (900, 700) (255, 255, 255)`
- `dark (1500, 700) (232, 232, 232) light (1500, 700) (232, 232, 232)`
- `dark (100, 150) (255, 255, 255) light (100, 150) (255, 255, 255)`
- `dark (800, 150) (255, 255, 255) light (800, 150) (255, 255, 255)`
- `dark (200, 700) (255, 255, 255) light (200, 700) (255, 255, 255)`

A separate first PIL run (listing dimensions and `(10,10),(250,300),(400,700)` samples)
made the same point: both files report `(1600, 1080)` and white `(255,255,255)` phone
backgrounds; the phone interior is not dark in `screens-dark.png`.

Interpretation: all differing pixels lie in the top 50-pixel heading strip; the three phone
screens are the **light** theme in both `screens.png` and `screens-dark.png`. Do not treat
`screens-dark.png` as a dark-theme reference. This is a gap, not a source-design statement:
`Theme.kt:67-87` defines a full dark palette and `Theme.kt:134-170` applies it.

### 11.3 What the marketing composite shows (observed by reading `docs/readme/screens.png`)

- **Left phone — Home (light):** top row search icon left, settings gear right; Dash
  creature + lavender speech bubble "Hi! What should I do?"; muted "Recent" label; four
  rows with app icons and titles ("Dinner for four", "Ready for a trip", "Order my usual",
  "Pick a weekend"); bottom lavender pill with keyboard, periwinkle mic disc, "Tap to
  talk", plus icon. Matches `Home.kt`/`TalkBar` structure; note the screenshot's list rows
  are marketing mockups with app icons, not a literal capture of every runtime state.
- **Middle phone — Chat working (light):** back arrow + title "Split the Tahoe trip" +
  grey "■ Stop" pill; Dash creature + bubble "One sec."; grey sub-line with spinner
  "Reading the Tahoe crew chat · 7s ›"; live phone screen framed with 4 dp periwinkle ring
  (`WhatsApp` inside); bottom lavender TalkBar. Matches §5.2/§7.
- **Right phone — Chat answer (light):** back arrow + title "Tahoe split" + more icon;
  Dash + bubble "Done! Only Sam owes you now."; "3 steps · 9s ›"; page with small "Sam owes
  you", huge "$206.62" (`.hero .big`), item rows with circular letter avatars and values,
  "Who paid what" label, item rows, gradient-faded lower rows, and a full-width periwinkle
  "Ask Sam to pay" button; bottom TalkBar. Matches CSS hero/item/footer patterns in
  `droid.css`.

### 11.4 Screens/assets that must be captured or compared during Windows UI work

Only Home, Chat working, and Chat answer exist as marketing visuals (light). Everything
else must be captured from a running Android build (or compared directly against source
constants) before Windows pixel sign-off:

1. **Theme matrix (must):** Home, Chat working, Chat answer, Settings, Setup first run,
   assistant panel, sheet/dialog in **Light** and **Dark** (and **System** resolution).
   Dark palette is only defined in source (`Theme.kt:67-87`), never pictured.
2. **Home:** first visit (Dash + starter list), needs-you list (with red/grey states and
   swipe "Not now"), Coming up list, pinned 3-column tiles, search with query/results/
   no-results "Ask me about" chip, listening state (`ListenBar` + big heard bubble if
   applicable), snackbar with Undo.
3. **Chat now:** working with live `StepsList`; working with Dash-framed live screen and
   "Do it myself" chip; waiting page; app page with "Going" overlay; answer-in-words short
   (20/29) and long; failed (with Open Setup + quiet Try again), stopped, held-screen line,
   coming-up line; StepsSheet; empty/loading states.
4. **Composer:** rest, typeOnly, listening, typing empty/non-empty, attachments (screen,
   image, file chip, big previews), command list (`/`), keyboard shortcut help none.
5. **History:** time labels, collapsed/expanded turn with still + timeline, user bubbles
   with each attachment type, PageStill (HTML answer) + gradient, PageLine, WakeLine,
   StatusRow error/retry/setup, message sheet, select-text sheet, "Back to now" chip.
6. **Settings family:** Settings main (update banner, switches, segmented theme), Account
   (all engine cards picked/unpicked/unusable/badge, model dropdown, thinking pills),
   Know/Instructions (loading, empty, error, editing, save state), Voice match (source not
   read in depth), About, Licenses, LanguageSheet.
7. **Setup:** maintenance screen (root/ADB variants, step states, progress bar, error
   cards, provider form, QR/code states) and First Run pages HELLO, CONNECT (root, ADB
   pairing steps, secure settings, manual port), PICK (4 choices), WAIT, CHATGPT,
   CLAUDE, PI_PROVIDER, FIX, SCREEN, TROUBLE, READY.
8. **Sheets/dialogs:** ActionSheet (with/without title), ConfirmDialog normal/danger,
   TextDialog, AttachSheet, chat menu, ComingUpSheet (empty + items), LanguageSheet,
   DropdownMenu, StepsSheet.
9. **Secondary surfaces:** Assistant panel (listening, working, waiting page, answer words,
   answer HTML, lock screen, keyboard mode, screen chip/camera chip, frame overlay),
   PageActivity full page (normal, waits "Your turn", footer pinned), FloatPage over app,
   LookPage hidden display, ScreenWindow still, `RingedScreen` at sizes.
10. **Reference assets to compare:** launcher/adaptive icon, splash (`ic_splash`), status
    icon `ic_notify`, Dash mark `ic_logo`, the three marketing screens, the demo animations
    for timing/feel of Dash and flows.
11. **Windows-specific comparison (no Android source exists):** window chrome/title bar
    mapping, min/max sizes, keyboard focus rings (not defined in Android Compose source),
    pointer hover states (not defined — Compose code has clickable ripples mostly absent;
    Material3 defaults apply), high DPI font rendering, and resizing since the Android
    layout has no desktop breakpoints.

---

## 12. Gaps, assumptions and Windows-port implications

- **No real dark screenshots** (see §11.2); dark colors are source-only.
- **No app font bundled.** `AppFont` relies on `/product/fonts/GoogleSansFlex-Regular.ttf`
  on the device (`Theme.kt:103-109`); pages' `/_droid/font.ttf` serves the same file
  (`PageView.kt:408`). The Windows port **excludes the Android device font Google Sans Flex** and
  must use Segoe UI/system fallback or another permitted, redistributable font; serve that
  selected font to pages at `/_droid/font.ttf` with its license/attribution. Text metrics may
  differ from the device font. The only font in the repo is `page/icons.woff2` (Material
  Symbols icon font, Apache-2.0 license text).
- **No `dash.js`** in repo despite the source comment; `Dash.kt` is the only rig/drawing
  implementation. A Windows port needs a faithful port of the Canvas renderer (or the
  upstream website rig, which is outside this repo and not verified here).
- **No icon source files** beyond vector drawables; Material Symbols icons are extracted
  paths. License file present is Apache-2.0 text only (`page/icons-LICENSE.txt`); confirm
  Material Symbols attribution/licensing for redistribution on Windows.
- **No desktop layout or window sizing rules.** All screens are phone-width with
  `fillMaxWidth` and fixed 20 dp gutters; some layouts (`SetupScreen` button space fixed at
  356 dp, `LookPage` fixed top 192 dp, assistant max 340/420 dp, `FloatPage` max 62% height)
  assume portrait phone dimensions. Windows port needs a layout decision (centered max-width
  column vs stretched).
- **Platform insets/IME/animation scale/notifications** are Android-specific
  (`statusBarsPadding`, `navigationBarsPadding`, `imePadding`, `enableEdgeToEdge`,
  `WindowCompat` bar icons, `Settings.Global.ANIMATOR_DURATION_SCALE`, Android haptics,
  notification small icon). Windows equivalents must be mapped; the source does not define
  them.
- **Interactive hover/focus/disabled visuals** are largely not custom-defined in Compose
  (relies on Material3/Compose defaults and clickable indication); only selected/picked,
  busy, disabled, error, and pressed states are explicit. Windows-specific pointer states
  need to be designed consistently with the kit.
- **Contrast ratios were not computed** in this audit (palette hexes are source of truth;
  e.g. light `muted #6B6B6B` on `#FFFFFF`, `faint #9E9E9E` on `#FFFFFF` would be worth
  checking when building a Windows accessibility checklist).
- **`screens.png`/`screens-dark.png` are marketing renders**, not instrumented UI dumps;
  use them for look/composition, not as pixel-accurate snapshots of runtime states.
- **Not read in depth / not verified:** `VoiceMatch` screen UI (not read; settings row
  shows states `settings_voice_match_unset/on/off`), notification layout styling beyond
  `Notify.kt` grep, `assets/about.md` content, non-English string layouts (only English
  `values/` strings were read), `SetupScreen` provider form beyond the lines read,
  `droid.js` every behavior beyond the design-relevant functions read. No command/test from
  an ask was executed (none named); all checks here were read-only file reads and the
  Python/PIL image inspection noted in §11.
- **What the Windows port must carry forward (design contract):** exact palette tokens in
  §1.1, derived tokens §1.2, typography rules §2, kit components §4, four-row screen
  structure §3.1, page CSS system §8, Dash colors/feel/geometry §7, motion/reduced-motion
  semantics §9, and icon set §6.
