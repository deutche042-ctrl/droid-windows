# Droid for Windows — Design System

**Phase 0 planning document** · Date: 2026-12-20 · Workspace: `<workspace>`
**Android reference (read-only):** `<android-reference>` at `main` HEAD
`345d42c63c0235076f3a9ce1a7a80200e0c750f2` (`docs/audit/starting_state.md:9-10`).

This document is the visual and interaction design contract for the Droid Windows port. It
transcribes Droid's existing visual identity from the Android source (themes, Compose kit,
vector drawables and the agent-page stylesheet), then adds explicit desktop rules so the
Windows application is a responsive desktop application — not a phone-width shell in a
window. Nothing here is application code; no files were created except this document, and
no build, emulator, test or package-manager command was run.

---

## 0. Document control and reading guide

### 0.1 Path and citation conventions

- **Android source paths** are relative to the read-only reference root
  `<android-reference>/`. Example:
  `app/src/main/java/com/adetkov/droid/Theme.kt:67-87`.
- **Workspace paths** (`docs/audit/...`, `DROID_DESIGN_SYSTEM.md`) are relative to
  `<workspace>/`.
- Line numbers come from the Android source and from the design audit's verified citations
  (`docs/audit/design_assets.md`, referred to below as "the design audit"); the key token,
  component and resource lines were re-read in the reference checkout during this writing,
  and the remaining component references are taken from that audit.
- Every statement is tagged by origin where ambiguity is possible:
  - **Source fact** — present in Android source/resource files or a recorded read-only audit
    observation.
  - **Windows decision** — a rule proposed by this document for the Windows port; it does
    **not** exist in the Android source and needs confirmation at the phase gate.
  - **Open** — unresolved; listed in §11.

### 0.2 Method, limits and truthfulness

- Phase 0 is documentation-only. No Android build, runtime capture, emulator, unit test or
  Windows application was run (`docs/audit/design_assets.md:15-25`). Visual facts are "as
  written in source" unless they come from the reference images in `docs/readme/`
  (`docs/audit/design_assets.md:17-25`).
- The Android reference has no Windows UI, no desktop breakpoints and no bundled app font
  (`docs/audit/design_assets.md:24-25`). Those parts of this document are therefore
  explicitly marked **Windows decision**.
- Reference images in `docs/audit/design_assets.md` §11 were inspected earlier by reading
  the image files and a read-only Python/PIL sampling script; those recorded outputs are
  quoted as-is and are not re-verified here except where noted.
- The proposed Windows front-end stack is Tauri 2 + React + TypeScript + WebView2 with a
  Rust host, as validated in `docs/audit/windows_platform_ci.md:16-24, 161-172`. The
  design tokens below are therefore expressed as CSS custom properties and React
  component contracts; the stack choice itself belongs to `WINDOWS_ARCHITECTURE.md` and
  `PORTING_DECISIONS.md`.
- The design audit explicitly did not read the Voice match screen UI
  (`docs/audit/design_assets.md:1182-1183`) and does not cover the Watch ("Do it myself")
  screen; both are documented here from a direct source read
  (`VoiceMatchScreen.kt:62-251`; `WatchScreen.kt:97-158`) and have no runtime captures yet
  (§10.4, OD-15). No runtime capture was possible in Phase 0, contrast ratios were not
  computed, and no Android build, emulator or device check was run for this review.

### 0.3 What is preserved (design contract)

From the design audit's closing list (`docs/audit/design_assets.md:1189-1192`), the
Windows port must carry forward:

1. Exact light/dark palette tokens (§2.2) and derived semantic tokens (§2.3).
2. Typography rules: sizes, weights, line heights and the code/pages type systems (§3).
3. The shared component kit and its anatomy (§6).
4. The four-row screen grammar: `Where` → `DashLine` → body/page → talk bar
   (`app/src/main/java/com/adetkov/droid/Kit.kt:81-88`).
5. The agent-page CSS design system (`app/src/main/assets/page/droid.css:1-232`).
6. Dash: colors, 26 named `Feel` expressions, geometry and motion semantics (§5.4, §7).
7. Motion durations, curves and reduced-motion semantics (§7).
8. The icon set and brand assets (§5).

---

## 1. Visual identity

### 1.1 The design statement

> "Droid's colors: quiet neutrals, one strong ink for primary actions, and Dash's periwinkle
> where he calls you."
> — `app/src/main/java/com/adetkov/droid/Theme.kt:40`

The app is a custom 16-color `Palette` for light and dark, **not** a stock Material color
scheme; Material 3 supplies its `Typography` baseline and a few widgets
(`Theme.kt:40-95, 111-170`; the 16 colour fields are `bg, drawer, surface, raised, sheet,
hairline, text, muted, faint, ink, onInk, codeBg, codeHeader, danger, success, call` at
`Theme.kt:42-65`, listed in §2.2; the design audit's "15-color" count at
`docs/audit/design_assets.md:32-34` omits `drawer`).

The kit header states the grammar:

> "Every screen is four rows: where you are (`Where`), Dash and his words (`DashLine`), the
> page, and the bar (`TalkBar`). Dash's line is the only headline; the grey line under it
> is always his steps. There is one next step (`NextStep`), just above the bar. Periwinkle
> is Dash: solid for the next step and the ways to answer him, lavender for his words and
> what's picked, his ring around what he sees. Switches and checks are ink; everything else
> is grey on the background."
> — `app/src/main/java/com/adetkov/droid/Kit.kt:81-88`

### 1.2 Principles

1. **Quiet neutrals, one accent.** Greys and near-white/near-black carry all structure. The
   only chromatic accent is periwinkle ("call"), which always means "Dash is here / act on
   this" (`Kit.kt:86-87`, design audit `docs/audit/design_assets.md:982-987`).
2. **Dash is the voice and the headline.** Every screen anchors on Dash and his speech
   bubble; the words under him are *always* his steps, never generic subtitles
   (`Kit.kt:84-85, 200-203`).
3. **Flat by default, hairlines for structure.** Surfaces are flat; 1–2 px borders and
   hairline dividers separate things. Drop shadows are reserved for transient floating
   elements (snackbar, command card, floating chips, floating page card; design audit
   `docs/audit/design_assets.md:362-377`).
4. **One big next step.** Primary action is a full-width 60 px pill in solid periwinkle
   (`NextStep`, `Kit.kt:277-300`); quiet alternatives are outlined or text-only.
5. **Generous type and large controls.** Pages use a 17 px base with 56–60 px controls; app
   chrome uses 13–22 px type and 40–64 px controls
   (`docs/audit/design_assets.md:59-62, 168-260, 330-360`).
6. **Grey for everything else, colour for meaning.** Danger red is only for errors and
   destructive actions; success green is only for completed pairing ticks
   (`docs/audit/design_assets.md:996-998`).
7. **No pure black/white surfaces in dark.** Dark uses `#101010` background with
   `#1E1E1E`/`#242424` sheets/surfaces; light uses `#FFFFFF` with `#F2F2F2`
   (`Theme.kt:67-87`; `docs/audit/design_assets.md:1002-1003`).

### 1.3 Semantic colour rules (must be preserved)

| Meaning | Colour usage | Examples | Source |
|---|---|---|---|
| Dash is calling you / the next step / primary action | solid `call` with `onCall` text; `call` as the accent in active controls | `NextStep` solid, talk-bar mic disc, `Send`, `SheetButton`, assistant frame, page `.primary` and `--call` | `Kit.kt:86-87, 281-300, 307-339`; `Components.kt:146-164, 199-204`; `Assistant.kt:342-345, 367-373`; `droid.css:7-8, 82` |
| Dash's words / picked state / lavender surfaces | `Lavender` (call alpha-composited over `bg`) with `CallText`; picked borders use `Ring` | speech bubble, talk bar, typing pill, `KitChip`, picked option rows, update banner, "Default" badge uses solid `call` | `Kit.kt:90-100, 126-133, 242-259, 461-473`; `SettingsScreen.kt:97-108, 259-285`; `droid.css:113-119` |
| Dash's ring around what he sees | `Ring` = `#A9B0FF` (4 px border on live screen, 1.5 px border on picked controls) | `RingedScreen`, `Pick`, assistant frame, page `--ring` | `Kit.kt:99-100, 461-467`; `TurnScreen.kt:470-481`; `PageView.kt:128-133` |
| Structure and surfaces | `bg`, `surface`, `raised`, `sheet`, `hairline`, `drawer` | cards/tiles/user bubble use `surface`; selected rows/pressed chips/disabled buttons use `raised`; sheets/menus use `sheet`; borders/dividers use `hairline` | `Theme.kt:67-87, 140-150`; design audit `docs/audit/design_assets.md:999-1001` |
| Secondary / tertiary text | `muted`, `faint` | sub-lines, labels, placeholders, chevrons, disabled icons | `Theme.kt:54-55`; `Kit.kt:229, 353-354, 451`; `Components.kt:99, 130` |
| Primary ink controls | `ink` / `onInk` | Android theme `primary=ink`, send/voice/Done buttons, setup progress bar, checkbox switch in page CSS | `Theme.kt:56-58`; `droid.css:127-131`; design audit `docs/audit/design_assets.md:988-995` |
| Error / destructive | `danger` | error icons/text, destructive sheet titles and tiles, destructive confirm button, setup error card | `Components.kt:139-142, 157-158`; `ChatScreen.kt:422-448`; `SetupScreen.kt:179-188`; `droid.css:145` |
| Done ticks | `success` | Setup pairing completion only | design audit `docs/audit/design_assets.md:101, 997-998` |

**Source inconsistency to resolve deliberately.** `Kit.kt:87` says "Switches and checks are
ink", while `KitSwitch`'s code and comment say "periwinkle when on" and set
`checkedTrackColor = P.call`, `checkedThumbColor = OnCall` (`Kit.kt:453-459`); checks in
Settings use `OnCall` on `P.call` (`SettingsScreen.kt:278-279`). The page stylesheet still
uses `--ink` for the checkbox switch track (`droid.css:127-131`). This is a genuine source
inconsistency documented in the design audit (`docs/audit/design_assets.md:988-995`).

- **Windows decision (default, pending owner sign-off — OD-2 in §11):** follow the
  Compose kit code: switches use `call` track when on with `OnCall` thumb; picked/checked
  marks use `call`/`Ring`. Keep the page CSS `input[type=checkbox].switch` behaviour
  verbatim for agent pages in Phase 1–3 so pages match the Android renderer, and decide
  whether to align it in a later pass.

### 1.4 What Windows adds (and does not add)

- **Adds:** a desktop shell (sidebar, resizable window, title bar, keyboard/pointer/focus
  states, dialogs on wider layouts, high-DPI scaling) per §9 and §6.10.
- **Does not add:** new hues, gradients (other than the brand launcher/splash art, §2.5),
  decorative imagery, or a second accent colour. All new desktop surfaces must be built
  from existing tokens (§2).

---

## 2. Design tokens

### 2.1 Token naming for the Windows port (Windows decision)

The agent-page CSS already uses runtime-injected custom properties with short semantic
names (`--bg`, `--surface`, …, `--ring`; `app/src/main/java/com/adetkov/droid/PageView.kt:128-133`).
To keep agent pages a drop-in reuse of `droid.css` and to keep one vocabulary:

- **Colour tokens** keep the exact Android page names as the canonical CSS custom
  properties: `--bg`, `--surface`, `--raised`, `--sheet`, `--hairline`, `--text`,
  `--muted`, `--faint`, `--ink`, `--on-ink`, `--code-bg`, `--code-header`, `--danger`,
  `--success`, `--call`, `--on-call`, `--pick`, `--pick-text`, `--ring`, plus
  `--drawer` and `--droid-busy-track` (not injected into Android pages; see the design audit
  `docs/audit/design_assets.md:154-164`; `--droid-busy-track` matches the `--droid-snack-*`
  app-token prefix used in §2.3 and Appendix A).
- **Non-colour tokens** use a `--droid-` prefix: `--droid-space-*`, `--droid-radius-*`,
  `--droid-type-*`, `--droid-shadow-*`, `--droid-motion-*`, `--droid-font-*`,
  `--droid-measure-*`.
- Theme is selected by `data-theme="light|dark"` on the root element (or `html.light` /
  `html.dark` inside agent pages, matching `droid.css:12-14`). `System` resolves at runtime
  and on OS theme changes, mirroring `ThemeMode.SYSTEM` → `isSystemInDarkTheme()`
  (`Theme.kt:134-139`; `Prefs.kt:10`).
- Agent pages continue to receive the same `:root{…}` variable block and mode classes
  (`light`/`dark`, `inline`/`screen`/`full`/`float`) that Android injects in
  `PageView.kt:128-140`.

### 2.2 Core `Palette` — light and dark (exact values)

Literal values are in `app/src/main/java/com/adetkov/droid/Theme.kt:67-87`; the role
comments are from `Theme.kt:42-65`. `palette(dark)` exposes them outside Compose
(`Theme.kt:91-92`).

| Token | CSS variable | Role (source) | Light | Dark |
|---|---|---|---|---|
| `bg` | `--bg` | page background | `#FFFFFF` | `#101010` |
| `drawer` | `--drawer` | named drawer token; Android maps it to Material `surfaceContainerLow` (`Theme.kt:145`) | `#F7F7F7` | `#171717` |
| `surface` | `--surface` | "User bubbles, the composer, cards." (`Theme.kt:46`) | `#F2F2F2` | `#242424` |
| `raised` | `--raised` | "Selected rows, pressed chips, the scroll-to-bottom button." (`Theme.kt:48`) | `#E9E9E9` | `#2C2C2C` |
| `sheet` | `--sheet` | "Menus and sheets." (`Theme.kt:50`) | `#FFFFFF` | `#1E1E1E` |
| `hairline` | `--hairline` | dividers, outlines, borders | `#E3E3E3` | `#2E2E2E` |
| `text` | `--text` | primary text | `#0D0D0D` | `#ECECEC` |
| `muted` | `--muted` | secondary text / placeholder / labels | `#6B6B6B` | `#9A9A9A` |
| `faint` | `--faint` | tertiary text, disabled icons, chevrons | `#9E9E9E` | `#6A6A6A` |
| `ink` | `--ink` | primary buttons / checks / switches | `#0D0D0D` | `#F2F2F2` |
| `onInk` | `--on-ink` | text on `ink` | `#FFFFFF` | `#0D0D0D` |
| `codeBg` | `--code-bg` | code block background | `#F7F7F7` | `#181818` |
| `codeHeader` | `--code-header` | code/table header background, inline code | `#EDEDED` | `#222222` |
| `danger` | `--danger` | error / destructive | `#D93025` | `#F28B82` |
| `success` | `--success` | done ticks (Setup pairing) | `#1E8E3E` | `#81C995` |
| `call` | `--call` | "Dash's periwinkle: 'your turn', primary action" (`Theme.kt:63-64`) | `#5A5FD6` | `#B3B7FF` |

Window background before the frontend renders is `@color/bg`: `#FFFFFF`
(`app/src/main/res/values/colors.xml:1-4`) and `#101010`
(`app/src/main/res/values-night/colors.xml:1-3`); Android 12+ splash uses the same colour
and `@drawable/ic_splash` (`app/src/main/res/values-v31/themes.xml:1-10`).

### 2.3 Derived semantic tokens (exact definitions)

Defined in `app/src/main/java/com/adetkov/droid/Kit.kt:90-103` unless noted.

| Token | CSS variable | Light | Dark | Definition / usage | Source |
|---|---|---|---|---|---|
| `Lavender` | `--pick` (pages) / `--droid-lavender` (app) | computed `#EBECFA`\* | computed `#343545`\* | `P.call.copy(alpha = .12f/.22f).compositeOver(P.bg)` — speech bubble, talk bar, typing pill, chips, picked rows, busy button | `Kit.kt:90-91`; `PageView.kt:132` |
| `CallText` | `--pick-text` (pages) / `--droid-call-text` | `#3F44B8` | `#C7CBFF` | text/icon on `Lavender` | `Kit.kt:93-94`; `PageView.kt:133` |
| `OnCall` | `--on-call` | `#FFFFFF` | `#0D0D0D` | text/icon on solid `call` | `Kit.kt:96-97`; `PageView.kt:132` |
| `Ring` | `--ring` | `#A9B0FF` | `#A9B0FF` | Dash's ring: live-screen border, picked border | `Kit.kt:99-100`; `PageView.kt:133` |
| `BusyTrack` | `--droid-busy-track` | `#D9DBFA` | `#4A4C6E` | track under the busy arc | `Kit.kt:102-103` |
| Snack background | `--droid-snack-bg` | `#26285C` | `#3A3C70` | the one deep-indigo floating confirmation | `Kit.kt:140-142` |
| Snack text | `--droid-snack-text` | `#FFFFFF` | `#FFFFFF` | `KitSnack` label | `Kit.kt:147-148` |
| Snack action | `--droid-snack-action` | `#C7CBFF` | `#C7CBFF` | `KitSnack` action label (Undo, etc.) | `Kit.kt:149-150` |
| Danger button foreground | — | `#FFFFFF` | `#0D0D0D` | text on `danger` in `ConfirmDialog` (light: white; dark: dark's red is light) | `Components.kt:157-158` |
| Text selection | — | `text` + `text.copy(alpha = .25f)` | same | `LocalTextSelectionColors` background | `Theme.kt:163-166` |
| Setup primary choice detail | — | `OnCall` at alpha `.8f` | same | secondary text in primary `Choice` | `SetupScreen.kt:510-512` |

\* **Computed approximation, not an Android literal.** `Kit.kt:91` computes Lavender at
runtime by compositing `call` at 12 % (light) / 22 % (dark) over `bg`. Byte-rounded sRGB
composites of those exact inputs are `#EBECFA` (light: 90·.12+255·.88 = 235.2, 95·.12+255·.88
= 235.8, 214·.12+255·.88 = 250.08) and `#343545` (dark: 179·.22+16·.78 = 51.86, 183·.22+16·.78
= 52.74, 255·.22+16·.78 = 68.58). These approximations are for documentation and static
mock-ups only; the Windows frontend should compute Lavender at runtime from `--call` and
`--bg` (or from the theme generator) so it can never drift from Android. Android pages
already receive the composited value as `--pick` (`PageView.kt:132`).

### 2.4 Dash character colours (`DashColors`)

Source: `app/src/main/java/com/adetkov/droid/Dash.kt:88-102` and `:754-757`.

| Constant | Hex | Role |
|---|---|---|
| `BodyTop` | `#BAC0FF` | body gradient top |
| `Body` | `#A3ABFF` | body gradient bottom |
| `Pale` | `#ECEEFF` | "you are driving his screen" (pale state) |
| `Stalk` | `#8A91EC` | antenna stalk |
| `Tip` | `#D2C4FF` | antenna tip |
| `Ink` | `#16151B` | eyes |
| `Glow` | `#FFF0C8` | tip glow (on dark) |
| `Blush` | `#FF8DB6` | cheeks |
| `Mark` | `#5A5FD6` | call/signal rings on a light background |
| `Accent` | `#A9B0FF` | frame/ring where it must read as a line (Watch ring, assistant frame, page `--ring`) |
| `LIGHT_GLOW` (private) | `#7D83F2` | his lights on a light background, where white would not show |
| `DARK_LIT` (private) | `#C7CBFF` | lit edge and rings on a dark background |
| `SHADE` (private) | `#2A1E6E` | shade tone |
| catchlight (private) | white at alpha `.95` | eye catchlight (`Dash.kt:1095-1097`) |

Dash is **procedurally drawn in a canvas**; there are no character bitmap assets
(`Dash.kt:68-86`; design audit `docs/audit/design_assets.md:802-808`). A Windows port must
recreate the renderer from `Dash.kt` to be faithful — see §5.4 and §7.2.

### 2.5 Brand / launcher / splash art colours

Source files under `app/src/main/res/drawable/`:

| Asset | Colours and values | Source |
|---|---|---|
| Launcher background | linear gradient top `#6A70EE` (`#FF6A70EE`) → bottom `#474CC4` (`#FF474CC4`), 108×108 dp | `ic_launcher_background.xml:5-11` |
| Launcher foreground | body gradient `#CDD1FF` → `#B9BFFF`; radial white highlight (`#6BFFFFFF` → `#1FFFFFFF` → `#00FFFFFF`); eyes `#16151B`; catchlights `#F2FFFFFF`; antenna stroke `#E2E4FF`; tip `#F1E9FF`; tip catchlight `#CCFFFFFF` | `ic_launcher_foreground.xml:5-27` |
| Splash (`ic_splash`) | body gradient `#BAC0FF` → `#A3ABFF`; antenna `#8A91EC`; tip `#D2C4FF`; eyes `#16151B`; catchlights `#F2FFFFFF`; radial white highlight; 108 dp box (Android shows the middle 72 dp) | `ic_splash.xml:1-28`; `res/values-v31/themes.xml:7-8` |
| Dash mark (`ic_logo`) | 24×24 dp, white `#FFFFFF` silhouette, eyes cut out via `evenOdd`; tinted at use | `ic_logo.xml:1-6` |
| Notification/status icon (`ic_notify`) | 24 dp monochrome Dash with eye sparkles | `ic_notify.xml`; `Notify.kt:162` |
| Adaptive icon wiring | background/foreground/monochrome layers | `app/src/main/res/mipmap-anydpi/ic_launcher.xml:1-6` |

### 2.6 Agent-page CSS variables

Generated from `palette(dark)` at page load (`PageView.kt:125-140`):

`--bg --surface --raised --sheet --hairline --text --muted --faint --ink --on-ink
--code-bg --code-header --danger --success --call --on-call --pick --pick-text --ring`

- `--on-call` is `#0D0D0D` dark / `#FFFFFF` light (`PageView.kt:132`).
- `--pick` is `call` at `.22` (dark) / `.12` (light) alpha composited over `bg`
  (`PageView.kt:132`).
- `--pick-text` is `#C7CBFF` dark / `#3F44B8` light (`PageView.kt:133`).
- `--ring` is `DashColors.Accent` = `#A9B0FF` (`PageView.kt:133`).
- `page/droid.css:1-8` documents the same roles and design rule.

**Windows decision:** inject the same `:root` block and the same mode classes into pages
so `droid.css` stays unmodified; also expose `--drawer` and `--droid-busy-track` for
app-side reuse (they are not part of the Android page variable set).

### 2.7 Material 3 role mapping (reference for default widgets)

`DroidTheme` maps the palette onto a Material 3 `ColorScheme` (`Theme.kt:140-150`). Any
third-party or browser-default control must be themed with the same mapping (token
names in parentheses):

| Material 3 role | Palette token |
|---|---|
| `primary` / `onPrimary` | `ink` / `onInk` |
| `background` / `onBackground` | `bg` / `text` |
| `surface` / `onSurface` | `bg` / `text` |
| `surfaceVariant` / `onSurfaceVariant` | `surface` / `muted` |
| `surfaceContainerLowest` | `bg` |
| `surfaceContainerLow` | `drawer` |
| `surfaceContainer` / `surfaceContainerHigh` | `sheet` |
| `surfaceContainerHighest` | `raised` |
| `secondaryContainer` / `onSecondaryContainer` | `raised` / `text` |
| `outline` / `outlineVariant` | `hairline` |
| `error` | `danger` |

`LocalContentColor` is forced to `P.text` so text outside a `Surface` is never black in the
dark theme (`Theme.kt:160-167`). Status/navigation bar icons follow light/dark
(`Theme.kt:151-159`); Android calls `enableEdgeToEdge()` (`MainActivity.kt:120`).

### 2.8 Usage rules (do / do not)

- Do use `surface` for user bubbles, cards, tiles, composer-off track, search field; `raised`
  for selected rows, pressed chips, disabled primary buttons, command list; `sheet` for
  sheets, dialogs and menus (including the model dropdown, `SettingsScreen.kt:425`),
  floating page card; `hairline` for 1 px borders, dividers, step rails, progress tracks
  (`docs/audit/design_assets.md:999-1001`).
- Do use periwinkle meaningfully; never as decoration. "Solid periwinkle = next step;
  lavender = words/picked" (`docs/audit/design_assets.md:984-987`).
- Do not introduce blue/purple tints outside the tokens; do not use pure black `#000000`
  or white `#FFFFFF` as dark-theme surfaces (only dark `bg` is `#101010`). Pure white also
  appears in source as light surfaces (`bg`, `sheet`; `Theme.kt:78-87`), light `onCall`
  (`Kit.kt:97`), snack text (`Kit.kt:148`), light danger-button text (`Components.kt:158`),
  white icon path fills tinted at use (the 52 Material Symbols Rounded drawables, e.g.
  `res/drawable/ic_add.xml:5`) and Dash highlights (`Dash.kt:870, 1097`); none is a
  dark-theme surface.
- Do not use syntax-highlight colours in Markdown code blocks: the Android Markdown
  renderer uses a single monospace text colour on `codeBg`/`codeHeader`
  (`Markdown.kt:274-295`); no syntax palette exists.
- Do not add a new elevation scheme: shadows only for floating/transient items (§4.4).

### 2.9 Contrast and accessibility status

Contrast ratios were **not computed** in the design audit
(`docs/audit/design_assets.md:1177-1179`); they must be computed in Phase 3 as part of the
Windows accessibility checklist. The design audit specifically flags light `muted #6B6B6B`
on `#FFFFFF` and `faint #9E9E9E` on `#FFFFFF` as pairs to check. Until measured:

- Treat `text`, `muted` and `danger` as the accessible text tiers for essential copy;
  `faint` is for tertiary/disabled/decorative text only (as in source, e.g. chevrons and
  disabled icons: `Kit.kt:451`, `Components.kt:99`).
- Never communicate state by colour alone: pair danger with `ic_error`, stopped with
  `ic_stop_circle`, selected with the `Ring` border plus `Lavender` fill and bold label
  (`ChatScreen.kt:422-448`; `Kit.kt:461-473`; `SettingsScreen.kt:259-285`).
- Focus visibility on Windows is an addition, not an Android behaviour (§6.10).

---

## 3. Typography

### 3.1 Font families

**Android source facts**

- **App font `AppFont`**: at startup the app tries to open
  `File("/product/fonts/GoogleSansFlex-Regular.ttf")` (the phone's own variable font on
  Pixels). If readable, it registers that single variable font at weights 400, 500, 600 and
  700 with `FontVariation.weight(w)`; otherwise it falls back to `FontFamily.Default`
  (`app/src/main/java/com/adetkov/droid/Theme.kt:99-109`).
- **Pages**: the same file, when readable, is served at `/_droid/font.ttf`
  (`PageView.kt:354, 408`) and declared as `@font-face { font-family: "Droid Sans"; …;
  font-weight: 100 1000; font-display: swap; }` (`app/src/main/assets/page/droid.css:10`).
  CSS stack: `"Droid Sans", "Google Sans", Roboto, system-ui, sans-serif`
  (`droid.css:16-17`); monospace: `"Droid Mono", ui-monospace, monospace`
  (`droid.css:46`).
- **No `.ttf`/`.otf` is shipped** in the reference repository; the only font file is
  `app/src/main/assets/page/icons.woff2` (Material Symbols icon font)
  (`docs/audit/design_assets.md:170-180, 1152-1156`).
- Japanese/Korean builds apply `LineBreak.Paragraph` with
  `wordBreak = LineBreak.WordBreak.Phrase` in addition to `AppFont` (`Theme.kt:113-114, 161`).

**Windows decision (font stack — OD-1 in §11)**

The device font `/product/fonts/GoogleSansFlex-Regular.ttf` is part of a device image, not
this repository, and is **excluded from the Windows app** (do not bundle or redistribute it).
Use Segoe UI/system fallback or another permitted, redistributable font for the app and
pages; text metrics may differ from the device font (`docs/audit/design_assets.md:1152-1156`;
`LICENSING_REPORT.md` L-11):

- App UI: `--droid-font-ui: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;`
  (or the selected permitted redistributable font declared first).
- App monospace and pages monospace:
  `--droid-font-mono: "Cascadia Mono", Consolas, ui-monospace, monospace;`
- Agent pages keep the Android stack order (`"Droid Sans", "Google Sans", Roboto, system-ui, sans-serif`,
  `droid.css:17`) with `"Segoe UI Variable Text", "Segoe UI"` inserted before `system-ui`
  on Windows; serve the selected app/page font to pages at `/_droid/font.ttf` with its
  license/attribution.
- Register weights 400, 500, 600 and 700 exactly as `Theme.kt:106-108` does, so Medium,
  SemiBold and Bold are real weights, not synthetic bold (the source comment at
  `Theme.kt:100-101` explains this), for any bundled font that supplies them.
- The app font must never be fetched from the network. Agent pages must not request external
  fonts either (self-contained page hosting).

### 3.2 App type scale (Compose Material 3 `Typography` with overrides)

`type()` starts from Material 3 `Typography()` and overrides the styles below; everything
else keeps Material 3 defaults with `AppFont` (`Theme.kt:111-132`):

| Style | Size | Line height | Weight | Letter spacing | Source |
|---|---|---|---|---|---|
| `headlineSmall` | 24 | 32 | Medium | default | `Theme.kt:118` |
| `titleLarge` | 20 | 28 | SemiBold | default | `Theme.kt:119` |
| `titleMedium` | 17 | 24 | SemiBold | default | `Theme.kt:120` |
| `titleSmall` | 15 | 20 | Medium | default | `Theme.kt:121` |
| `bodyLarge` | 16 | 24 | default (not overridden) | 0.1 | `Theme.kt:122` |
| `bodyMedium` | 15 | 21 | default (not overridden) | 0.1 | `Theme.kt:123` |
| `bodySmall` | 13 | 18 | default (not overridden) | 0.1 | `Theme.kt:124` |
| `labelLarge` | 15 | Material 3 default | Medium | default | `Theme.kt:125` |
| `labelMedium` | 13 | Material 3 default | Medium | default | `Theme.kt:126` |
| `labelSmall` | Material 3 default | Material 3 default | Material 3 default | default | `Theme.kt:127` |
| `displayLarge/Medium/Small`, `headlineLarge/Medium` | Material 3 defaults (not overridden) | — | — | — | `Theme.kt:116-117` |

All sizes are Android `sp` (scale-independent pixels, also scaled by the user's system
font scale). **Windows decision:** express each `sp` value as the same numeric value in CSS
`px` (1 sp ≡ 1 px at 100 % scale), matching how the existing page CSS maps Android dp/sp
directly to CSS px (`droid.css:16-18` uses 17px/26px for a 17sp-equivalent body). Expose
the scale as `--droid-type-*` tokens (e.g. `--droid-type-body-large: 16px/24px`) so app and
pages can be scaled together.

### 3.3 Component-level type usage

All sizes are sp as written in source; most components override the Material style inline
(design audit `docs/audit/design_assets.md:205-246`).

| Usage | Size / line height / weight | Source |
|---|---|---|
| `Where` screen title | 17 / titleMedium (SemiBold) | `Kit.kt:182-183` |
| `StopButton` label | 16 / Bold | `Kit.kt:195-196` |
| Dash speech (`DashSize` BIG / NORMAL / SMALL) | 22/28, 20/26, 17/22; all Bold | `Kit.kt:168-170, 253-255` |
| Dash grey sub-line | `bodyMedium` 15/21, `muted` | `Kit.kt:227-229` |
| `YouBubble` normal / big | 16/21 Medium; 20/27 SemiBold | `Kit.kt:271-272` |
| `NextStep` | 19 Bold; quiet 19 SemiBold | `Kit.kt:297-298` |
| Watch `Done` pill | 19 Bold (`titleMedium` copy) | `WatchScreen.kt:152` |
| Voice match sentence / transcript / delete row | 22/30 `bodyLarge`; `bodyMedium` 15/21; `bodyLarge` `danger` | `VoiceMatchScreen.kt:169-170, 198, 239-240` |
| `TalkBar` / `ListenBar` centre label | 20 Bold | `Kit.kt:317-318, 334-335` |
| `KitChip` label | 16 Bold | `Kit.kt:132` |
| `KitLabel` section heading | 15 SemiBold, `muted` | `Kit.kt:352-354` |
| `KitRow` title / sub | 18/24 SemiBold; 15/20 `muted` | `Kit.kt:410-415` |
| `LetterTile` letter | 17 Bold | `Kit.kt:387-388` |
| `PickText` | 16; Bold when picked / SemiBold off | `Kit.kt:472-473` |
| `NotNow` background label | 15 Bold | `Kit.kt:444` |
| `KitSnack` text / action | 16 white regular; 16 Bold `#C7CBFF` | `Kit.kt:147-150` |
| `SheetQuestion` title / body | 22 Bold; 16/23 `muted` | `Components.kt:190-194` |
| `SheetButton` | 18 Bold | `Components.kt:199-203` |
| `TextDialog` input | 18 | `Components.kt:176-180` |
| `ActionSheet` title | 15 SemiBold `muted` | `Components.kt:129-131` |
| `ConfirmDialog` dismiss | 17 SemiBold | `Components.kt:159-162` |
| Composer placeholder / input | 18; input 18/25 | `ChatScreen.kt:533, 542` |
| Search field text / placeholder | 17 | `Home.kt:222-224` |
| `StatusRow` | `bodyMedium` 15/21, `danger` or `muted` | `ChatScreen.kt:436-437` |
| History `TimeLabel` | 13 SemiBold `muted`, centred | `ChatScreen.kt:254-255` |
| Timeline step text | `bodyMedium` 15/21; narration `muted`, steps `faint` | `ChatScreen.kt:474` |
| Steps sheet text | 17/23 (note 16/23); current Bold; note `muted` | `TurnScreen.kt:507-510` |
| Failed body | 17/25 `muted` | `TurnScreen.kt:549-550` |
| Words answer (`< 320` chars) | `bodyLarge` overridden to 20/29 | `TurnScreen.kt:561-563` |
| Settings update card title / text | 18 Bold / 15 | `SettingsScreen.kt:105-106` |
| `AiOption` name / sub | 18 Bold / 15 | `SettingsScreen.kt:271-275` |
| `Segmented` / thinking pills | `labelMedium`; Bold on / Medium off | `SettingsScreen.kt:472-475, 492` |
| `DocScreen` editor | `bodyMedium` | `DocScreen.kt:106` |
| `KnowScreen` instructions preview | 17/24 | `DocScreen.kt:146-147` |
| Setup `Step` title / detail | `titleSmall` 15/20; `bodySmall` 13/18 | `SetupScreen.kt:644-645` |
| Setup `Choice` title / detail | `titleMedium` Bold / `bodySmall` | `SetupScreen.kt:510-511` |
| Setup `Action` pill | `labelLarge` (15 Medium) | `SetupScreen.kt:660` |
| Setup device code | `headlineMedium` + Medium + 2 sp tracking | `SetupScreen.kt:382-383` |
| `PageComposer` | 18 | `PageActivity.kt:148-150` |
| `TypedRequest` (assistant) | 18/25 | `Assistant.kt:477` |

### 3.4 Markdown and code typography (Compose answers)

- Body: `bodyLarge` (16/24) (`Markdown.kt:222, 244`).
- Headings: H1 `titleLarge` (20/28), H2 `titleMedium` with 18 sp, H3+ `titleMedium` 17/24
  (`Markdown.kt:245-252`).
- Inline code: `FontFamily.Monospace`, 14 sp, background `codeHeader` (`Markdown.kt:174`).
- Code block: radius 12, 1 dp `hairline` border, `codeBg` body, `codeHeader` header row
  with language label (`bodySmall` muted) and copy action (`Markdown.kt:274-295`); code
  text 13/19 monospace, horizontally scrollable (`Markdown.kt:285-289`).
- Tables: radius 12, `hairline` border, header `codeHeader`, cells single-line
  (`Markdown.kt:291-305`; design audit `docs/audit/design_assets.md:254-257`).

### 3.5 Agent-page CSS type scale (`page/droid.css`)

Base body: **17px / 26px / letter-spacing .1px** (`droid.css:16-20`).

| Element | Size / line height / weight | Source |
|---|---|---|
| `h1` | 26/32, 700, letter-spacing −.3px | `droid.css:34, 36` |
| `h2` | 21/28, 700 | `droid.css:34, 37` |
| `h3`–`h6` | 18/26, 600 | `droid.css:34, 38` |
| `h6` quiet heading | 13/18, 600, `muted`, tracking .3px, margin 22px 0 6px | `droid.css:217` |
| `strong` / `b` | 600 | `droid.css:39` |
| lists | padding-left 22px; `li + li` 6px; markers `muted` | `droid.css:41-43` |
| blockquote | 3px `hairline` left border, padding-left 14px, `muted` | `droid.css:44` |
| inline `code` | "Droid Mono" 14px, `--code-header`, radius 4, padding 1px 4px | `droid.css:46` |
| `pre` | padding 14px, `--code-bg`, 1px `hairline`, radius 12, `overflow-x:auto` | `droid.css:47` |
| `pre code` | 13/19 | `droid.css:48` |
| table cells | height 42px, padding 0 14px, 15/21; header `--code-header` 600 | `droid.css:49-52` |
| captions / `small` / `.small` | 13/18 `muted` | `droid.css:55` |
| `.big` | 44/50, 700, −.5px, tabular-nums | `droid.css:62` |
| `.hero .big` / `.hero small` | 56/62, −1px / 16/22 | `droid.css:97-98` |
| `.tiles .big` | 32/38 | `droid.css:93` |
| buttons | 17/22, 600 (700 when `.primary`) | `droid.css:68-73, 82` |
| inputs / labels | inputs 17/24; labels 14/20 `muted` | `droid.css:151-164` |
| `.chips` | 16/22, 600 (700 on) | `droid.css:115-119` |
| `.item small` | 14/20 | `droid.css:104` |
| `.bubbles` | line-height 23px; `.bubbles small` 12px `muted` | `droid.css:209-212` |
| footer buttons | 19px, min-height 60px | `droid.css:137` |

### 3.6 Line breaking, truncation and selection

- Compose truncates with `TextOverflow.Ellipsis` throughout: titles 1 line and sub-lines 2
  lines (`Kit.kt:410-415`), snack 2 lines (`Kit.kt:148`), speech bubble 4 lines
  (`Kit.kt:255`), big `YouBubble` 5 lines (`Kit.kt:271-272`), `Sub` 1 line (`Kit.kt:229`).
- Default English strings use the ellipsis character "…" (design audit
  `docs/audit/design_assets.md:270`).
- Japanese/Korean phrase line breaking (`Theme.kt:113-114, 161`).
- Pages use `overflow-wrap: anywhere` on body text (`droid.css:19`) and
  `overflow-wrap: break-word` on button labels so labels break between words, never inside
  one (`droid.css:80-81`).
- Compose text selection colours: `p.text` with `p.text.copy(alpha = .25f)` background
  (`Theme.kt:163-166`); pages keep the browser default selection (no override in
  `droid.css`). **Windows decision:** keep native text selection and `Ctrl+C` in answers,
  history, docs and pages; preserve the selection colour token in app-rendered text.

### 3.7 Desktop scaling rules (Windows decision)

- All app text uses CSS `px`/`rem` tokens tied to WebView2's logical CSS pixel and OS DPI
  scaling; never rasterise text.
- Support Windows display scaling 100 %–200 % without layout breakage; verify at 100 %,
  125 %, 150 % and 200 % (§10.4).
- Provide an app-level UI zoom (e.g. Ctrl+= / Ctrl+- / Ctrl+0) in addition to the Windows
  OS scale, applied to the whole window; the default is 100 %. This is an addition; Android
  relies on the system font scale (`sp`) and WebView text scaling
  (`-webkit-text-size-adjust: 100%`, `droid.css:19`).
- Do not cap text containers to phone widths (§9): text wraps at the content measure for
  its surface (chat 760 px, pages 920 px, settings 720 px, setup 520 px).

---

## 4. Spacing, sizing, radii and elevation

### 4.1 Spacing tokens and rhythm

Values below are Android dp as written in source (1 dp ≡ 1 CSS px at 100 % in the Windows
port). They are the spacing values actually used by the kit and screens; a token scale is
derived from them.

| Token (Windows) | Value | Where it comes from (examples) |
|---|---|---|
| `--droid-space-0.5` | 2 px | sub-line vertical padding 2; hairline offsets (`Kit.kt:224, 232`) |
| `--droid-space-1` | 4 px | `Where` title start pad 4; `KitLabel` start 4; `KitRow` padding h4 (`Kit.kt:182, 353, 407`) |
| `--droid-space-1.5` | 6 px | `Where` start pad 6; `DashLine` words column start 6; sub-line top 6; `NextStep` vertical 6; `TalkBar` top 6 bottom 12 (`Kit.kt:179, 221, 223, 286, 309`) |
| `--droid-space-2` | 8 px | `DashLine` sub-line gaps 7/8; `KitChip` vertical padding 8; `StopButton` text start 8; `Where` end pad 8; footer gaps 8 (`Kit.kt:132, 179, 195, 226`; `ChatScreen.kt:516, 611`) |
| `--droid-space-2.5` | 10 px | pinned grid gaps 10; attachment list top padding 10; setup button column spacing 10 (`Home.kt:169-180`; `ChatScreen.kt:515`; `SetupScreen.kt:398-441`) |
| `--droid-space-3` | 12 px | `NextStep` busy spinner end padding 12; talk-bar label start padding 12; composer outer bottom padding 12; sheet content bottom padding 12; command-list help start padding 12 (`Kit.kt:295, 317`; `ChatScreen.kt:508, 575`; `Components.kt:128`) |
| `--droid-space-3.5` | 14 px | `KitRow` lead-to-text gap 14; attachment row horizontal padding 14; `TextDialog` spacer 14; settings update-banner horizontal padding 14 (`Kit.kt:408`; `ChatScreen.kt:515`; `Components.kt:182`; `SettingsScreen.kt:99`) |
| `--droid-space-4` | 16 px | `DashLine` start padding 16 (SMALL); `TalkBar`/`ListenBar`/composer horizontal padding 16; `KitSnack` outer horizontal padding 16; setup `Step` start padding 16 (`Kit.kt:214, 309, 143`; `ChatScreen.kt:508`; `SetupScreen.kt:628`) |
| `--droid-space-4.5` | 18 px | `KitChip` horizontal padding 18; `KitSnack` start padding 18; Know instructions-card horizontal padding 18 (`Kit.kt:131, 145`; `DocScreen.kt:146`) |
| `--droid-space-5` | 20 px | **standard page gutter** on every screen (`Home.kt:99-101`; `SettingsScreen.kt:96`; `SetupScreen.kt:97`; `ChatScreen.kt:186, 201, 332`); `DashLine` end padding 20 (`Kit.kt:214`); `NextStep` horizontal padding 20 (`Kit.kt:286, 292`); sheet rows horizontal padding 20 (`Components.kt:140`); `YouBubble` end padding 20 (`Kit.kt:265`) |
| `--droid-space-6` | 24 px | `ActionSheet` title horizontal padding 24; sheet question horizontal padding 24; Home list bottom padding 24; agent page bottom padding 24 in full/screen modes (`Components.kt:129, 191`; `Home.kt:101`; `droid.css:21-24`) |
| `--droid-space-7` | 28 px | live steps list start padding 28 (end 24, top 6; `TurnScreen.kt:267-268`) |
| `--droid-space-8` | 32 px | Know loading box padding 32 (`DocScreen.kt:152-163`) |

**Layout skeleton rules (source facts):**

- Every screen is four rows (`Kit.kt:81-88`): `Where` top bar → `DashLine` → page/body →
  `TalkBar`/`ListenBar`/`Composer`.
- `Where`: `fillMaxWidth().statusBarsPadding().height(60.dp).padding(start = 6.dp, end = 8.dp)`,
  vertically centred; back `IconBtn` 48 dp with 24 dp icon; no-back spacer 14 dp; title
  starts +4 dp with 8 dp end padding (`Kit.kt:176-186`).
- Page gutters: Home list 20 dp (`Home.kt:99-101`); Settings, Setup and Chat use 20 dp
  horizontal padding (`SettingsScreen.kt:96, 178`; `SetupScreen.kt:97`; `ChatScreen.kt:186,
  201, 332`).
- `DashLine`: start 16 (SMALL) or 12, end 20, top 4; Dash box left; words column padded
  start 6; sub-line start 14 when a bubble exists (+4 otherwise) and top 6 when a bubble
  exists (`Kit.kt:214-225`).
- History/step content is indented to align under Dash's words: start 72 dp, end 20 dp;
  history list bottom padding 112 dp; home list bottom 24 dp (`ChatScreen.kt:179, 275, 290,
  369`; `Home.kt:101`).
- Sheets: horizontal gutters 20–24 dp (`Components.kt:129-130, 140`).
- **No desktop max-width, columns or breakpoints exist in Android**; layouts use
  `fillMaxWidth()` with fixed phone gutters, and `BoxWithConstraints` is used only to fit
  Dash's ringed screen in the chat (`TurnScreen.kt:461-464`) and in Watch
  (`WatchScreen.kt:136-144`; the imports in `ChatScreen.kt:24` and `SetupScreen.kt:16` are
  unused; design audit `docs/audit/design_assets.md:299-302, 1163-1167`). Windows rules
  are in §9.

### 4.2 Radii scale

There is no `Shapes` object; radii are literal `RoundedCornerShape(n.dp)` values (design
audit `docs/audit/design_assets.md:304-328`). Canonical tokens for Windows:

| Token | Radius | Used by (examples) | Source |
|---|---|---|---|
| `--droid-radius-2` | 2 | setup and voice-match progress bars | `SetupScreen.kt:176, 389, 646`; `VoiceMatchScreen.kt:210` |
| `--droid-radius-3` | 3 | speech-bubble tail; stop square | `Kit.kt:247, 194` |
| `--droid-radius-4` | 4 | page CSS inline code; page CSS `.progress` | `droid.css:46, 125` |
| `--droid-radius-6` | 6 | chat avatar thumbnail in camera chip | `Assistant.kt:513` |
| `--droid-radius-8` | 8 | file icon tile; code copy button | `ChatScreen.kt:314, 277` |
| `--droid-radius-10` | 10 | small screen attachment thumb; sub-line clickable region; about/delete-all links | `ChatScreen.kt:304, 223`; `SettingsScreen.kt:146, 150`; `Kit.kt:223` |
| `--droid-radius-12` | 12 | code blocks, Markdown tables, form fields, fetched-model rows, snack action | `Markdown.kt:274, 295`; `SetupScreen.kt:558, 789, 973`; `Kit.kt:149` |
| `--droid-radius-14` | 14 | icon tiles / avatars (`IconTile`, `AppIcon`, `LetterTile`), page link, big screen thumb, small image thumb, file chip | `Kit.kt:359, 377, 386`; `ChatScreen.kt:303, 308, 310, 382` |
| `--droid-radius-16` | 16 | `KitRow`, `NotNow` background, snack, setup error/warning cards | `Kit.kt:405, 442, 144-145`; `SetupScreen.kt:180, 190, 685, 701` |
| `--droid-radius-18` | 18 | text-dialog input, dropdown menu | `Components.kt:178`; `SettingsScreen.kt:425` |
| `--droid-radius-20` | 20 | pinned tiles, `KitChip`, page still, instruction card, AI option, stop button, speech bubble, history hint | `Home.kt:173`; `Kit.kt:130, 192, 248`; `ChatScreen.kt:366`; `DocScreen.kt:103`; `SettingsScreen.kt:263`; `TurnScreen.kt:303` |
| `--droid-radius-22` | 22 | status/pick pills (44 dp tall), `Pick`, page `.card`/`.more`/tiles, stop pill | `Kit.kt:192, 464`; `droid.css:57, 87, 116, 122` |
| `--droid-radius-24` | 24 | search field, `CommandList` card, round send button | `ChatScreen.kt:564`; `Home.kt:219`; `PageActivity.kt:153` |
| `--droid-radius-28` | 28 | bottom sheet top corners, confirm dismiss, assistant sheet top, float card, page CSS button/footer | `Components.kt:125, 159`; `Assistant.kt:383`; `FloatPage.kt:171`; `droid.css:70, 137` |
| `--droid-radius-30` | 30 | `NextStep` (60 dp pill), `SheetButton`, `LookPage` bar, `TypedRequest` | `Kit.kt:284`; `Components.kt:200`; `LookPage.kt:70`; `Assistant.kt:479` |
| `--droid-radius-32` | 32 | talk bar (64 dp pill), composer pill, setup `Choice` | `Kit.kt:309, 328`; `ChatScreen.kt:511`; `SetupScreen.kt:503` |
| `--droid-radius-pill` | 50 % / Circle | badges, `Segmented` pills, language row, setup `Action` pills, avatars, round buttons | `SettingsScreen.kt:272, 486`; `SetupScreen.kt:654`; `Components.kt:209`; `Kit.kt:344` |
| custom bubble | topStart 20, topEnd 20, bottomEnd 6, bottomStart 20 | `YouBubble` | `Kit.kt:266` |
| code block header/body | no separate header/body shapes: one outer `RoundedCornerShape(12.dp)` clips both, with the header row `codeHeader` inside | Markdown code block | `Markdown.kt:274-295` |

### 4.3 Heights, control sizes and hit targets

| Element | Dimension | Source |
|---|---|---|
| Top bar | 60 dp high | `Kit.kt:179` |
| Icon button default | 40 dp box, 22 dp icon; `Where` uses 48 dp / 24 dp | `Components.kt:93-94`; `Kit.kt:180` |
| `NextStep` | height 60 dp; outer padding h20 v6; inner horizontal 20; icon 20 | `Kit.kt:286-296` |
| Talk bar / Listen bar / Page composer | height 64 dp, radius 32, outer padding h16, top 6, bottom 12; side 64 dp square; centre icon disc 40 dp (icon 21); Listen close icon 22 | `Kit.kt:309-347`; `PageActivity.kt:145-154` |
| Composer (typing) | min row 60 dp; mic 56 dp / icon 22; send 48 dp / icon 22; add 52 dp / icon 24 | `ChatScreen.kt:529-549, 604-610` |
| `KitChip` | min height 40 dp, padding h18 v8 | `Kit.kt:130-131` |
| `Pick`, setup `Small` | 44 dp high | `Kit.kt:465`; `SetupScreen.kt:518` |
| `Segmented` / thinking pills | no fixed height; content-sized `labelMedium` (13 sp / 16 sp line) + 12 dp option vertical padding (6 top + 6 bottom) + 6 dp outer padding (3 top + 3 bottom) ≈ 34 dp | `SettingsScreen.kt:464-496`; `Theme.kt:126` |
| Setup `Action` pill | padding h16 v8 | `SetupScreen.kt:652-663` |
| `StopButton` | height 44 dp, radius 22, padding start 14 end 16; 11 dp square | `Kit.kt:192-194` |
| `KitRow` | padding h4 v13; leading tile 42 dp; gap 14 dp | `Kit.kt:405-408` |
| `IconTile` / `AppIcon` / `LetterTile` | 42 dp, radius 14, icon 21 dp | `Kit.kt:358-390` |
| `Avatar` | default 32 dp; 42 dp in Settings | `Components.kt:208`; `SettingsScreen.kt:122, 189` |
| `KitSnack` | min height 56 dp; padding start 18 end 6; text vertical 14; action padding h14 v12 | `Kit.kt:143-150` |
| `SheetButton` | height 60 dp, radius 30 | `Components.kt:200` |
| `ConfirmDialog` dismiss | height 56 dp, radius 28 | `Components.kt:159` |
| Bottom-sheet drag handle | 36×4 dp `hairline` | `Components.kt:126` |
| Assistant sheet | top radius 28, top padding 10, grabber 36×4 in a 40 dp row; chips row padding 20 top 14 | `Assistant.kt:381-420` |
| Float page card | top radius 28, shadow 16, top padding 46 for `DashMini` 56 dp, bottom/left/right 8, max height 62 % screen | `FloatPage.kt:167-181` |
| Full page header | height 56 dp, horizontal 4 | `PageActivity.kt:113-126` |
| Attachment previews | screen: 64×136 big / 26×56 small, radius 14/10, 1 dp hairline; image: 132 / 56 square, radius 18/14; file chip 56 high, max width 220, icon box 32 radius 8 | `ChatScreen.kt:301-321` |
| Page still (history) | height 168 dp, radius 20, 1.5 dp hairline, bottom 48 dp gradient; inset start 72 end 20 | `ChatScreen.kt:366-374` |
| Search field | 48 dp high, radius 24, leading 16, trailing 4 | `Home.kt:219-226` |
| Pinned tile | radius 20, padding 12/12/14/12; 3 columns, 10 dp gaps | `Home.kt:169-181` |
| `DashSize` box | BIG 78×86 dp; NORMAL 66×74 dp; SMALL 44×48 dp | `Kit.kt:168-170` |
| `DashMini` | 56 dp (only main-source call site is the FloatPage handle) | `FloatPage.kt:170`; `Dash.kt:1108-1112` |
| `DashNotch` | 80×44 dp head; defined, no call site found in main sources | `Dash.kt:1119-1159` |
| `LookPage` mock | TOP 28+60+104 = 192 dp, BOTTOM 28 dp, TALK 78 dp; bar 60 dp radius 30, left/right margins 16, bottom margin 40 (BOTTOM_DP 28 + 12) | `LookPage.kt:62-77, 155-158` |
| Watch bar ("Do it myself") | 64 dp pill r32 `Lavender`, outer padding h16 top 6 bottom 12; sides `BarSide` 64 dp (keyboard `ic_keyboard` / back `ic_back`, 24 dp `CallText`); centre Done pill 48 dp high r24 solid `call`/`OnCall`, 19 Bold | `WatchScreen.kt:145-156` |
| Voice match `Listening` mic | 64 dp circle (scales 1–1.28 with voice level while listening); `ic_mic` 26 dp; `Spinner` 22 dp / stroke 2 when working | `VoiceMatchScreen.kt:242-249` |

**Windows decision:** never shrink interactive hit targets below their Android sizes when
moving to pointer input: keep 40 px minimum for icon buttons, 44 px for pills/switches rows,
48 px for round buttons in bars, 56–64 px for primary/composer controls. Desktop pointer
users benefit from larger targets, not smaller ones.

### 4.4 Elevation, shadows and borders

Everything is flat by default (design audit `docs/audit/design_assets.md:362-377`).
Explicit Android `Modifier.shadow` usages:

| Component | Shadow | Shape | Ambient / spot | Source |
|---|---|---|---|---|
| `KitSnack` | 12 dp | radius 16 | black .12 / .20 | `Kit.kt:144` |
| History "Back to now" chip | 10 dp | radius 20 | black .10 / .14 | `ChatScreen.kt:212` |
| `CommandList` card | 16 dp | radius 24 | black .25 / .30 | `ChatScreen.kt:569` |
| "Do it myself" chip over screen | 8 dp | radius 20 | default | `TurnScreen.kt:251` |
| Float page card | 16 dp | radius 28 | default | `FloatPage.kt:171` |

Windows tokens: `--droid-shadow-8`, `--droid-shadow-10`, `--droid-shadow-12`,
`--droid-shadow-16` using the same blur/spread ratio and the recorded ambient/spot alpha
values; in CSS translate to
`box-shadow: 0 2px 12px rgba(0,0,0,.12), 0 6px 20px rgba(0,0,0,.20)`-style pairs (the exact
CSS equivalent is a Phase 3 calibration against Android; record the chosen pair in the
implementation). `ActionSheet` and `DropdownMenu` are Material 3 components with default
elevation and no explicit override (`docs/audit/design_assets.md:375-377`); on Windows the
dialog surface uses `--sheet` with a 16 px-class shadow (Windows decision, see §9.6).

Borders carry most separation:

| Border | Width | Where | Source |
|---|---|---|---|
| Hairline | 1 dp | dividers, cards, thumbnails, code blocks, tables | `Kit.kt:404`; `Markdown.kt:274, 295`; `ChatScreen.kt:303-304, 369` |
| Control outline | 1.5 dp | quiet `NextStep`, `Pick`, setup `Choice`/`Action` secondary, page buttons and chips | `Kit.kt:289, 466`; `SetupScreen.kt:506, 655`; `droid.css:70, 116, 122` |
| Focus/mode field | 2 dp | `TypedRequest` call border; picked page option rows | `Assistant.kt:479`; `droid.css:170` |
| Danger soft border | 1 dp at 50 % alpha | setup error card | `SetupScreen.kt:180` |
| Dash ring | 4 dp | live screen frame | `TurnScreen.kt:476`; design audit `docs/audit/design_assets.md:385-386` |
| Assistant frame | 3 dp | screenshot frame around the app below | `Assistant.kt:343-345, 367-373` |

### 4.5 Shape rules for screens, rings and media

- `screenCorner(wPx, density) = (wPx * 0.1f).coerceIn(5*density, 28*density)` — one corner
  rule for Dash's live frame and stills (`Dash.kt:760-761`; `TurnScreen.kt:473`;
  `ScreenWindow.kt:53`).
- `RingedScreen`: `RoundedCornerShape(screenCorner(width))`, background `P.surface`, image
  `ContentScale.Fit`, 4 dp `Ring` border (`TurnScreen.kt:470-481`).
- `ScreenWindow` (still): same `screenCorner`, 1 dp hairline, `ContentScale.Crop`
  top-centre (`ScreenWindow.kt:49-63`).
- Thumbnails are `ContentScale.Crop` with `P.raised` placeholder (`Components.kt:226-236`);
  page still uses `FillWidth` top-centre (`ChatScreen.kt:371-372`).
- Page CSS: `img.photo` 16:10 cover radius 22; `img.thumb` 48×48 radius 12
  (`droid.css:202-205`).

---

## 5. Iconography and asset inventory

### 5.1 Vector drawables (`app/src/main/res/drawable/`, 66 XML files)

All 66 files were listed with `find` and their headers read; vector files have a comment
identifying provenance (`ic_add.xml:1-5`, `ic_engine_pi.xml:1-5`; design audit
`docs/audit/design_assets.md:718-763`). Icons are tinted at use (`Icon(..., tint = …)`).

**Counts**

| Group | Count | Notes |
|---|---|---|
| Material Symbols Rounded | 52 | 24×24 dp; 51 use viewport 960×960 translated down by 960, `ic_sparkle` uses viewport 24×24; white fill, tinted at use |
| Material Symbols | 1 | `ic_memory` = `bookmark`, viewport 960×960 |
| Hand-drawn engine marks | 4 | 24 dp, viewport 24×24 |
| Custom / brand / special | 9 | Dash mark, 3 launcher layers, splash, status icon, keyboard, menu, tap |
| **Total** | **66** | |

**Material Symbols Rounded inventory (file → Material Symbols name)**

`ic_add` add · `ic_back` arrow_back · `ic_bolt` bolt · `ic_camera` photo_camera ·
`ic_check` check · `ic_chevron` chevron_right · `ic_close` close · `ic_copy` content_copy ·
`ic_delete` delete · `ic_delete_all` delete_sweep · `ic_doc` description ·
`ic_done_circle` check_circle · `ic_down` arrow_downward · `ic_download` download ·
`ic_edit` edit · `ic_error` error · `ic_expand` keyboard_arrow_down · `ic_eye` visibility ·
`ic_file` attach_file · `ic_haptics` vibration · `ic_history` history · `ic_info` info ·
`ic_language` language · `ic_mic` mic · `ic_more` more_vert · `ic_new_chat` edit_square ·
`ic_notes` edit_note · `ic_photos` photo_library · `ic_pin` keep · `ic_retry` refresh ·
`ic_s_alarm` alarm · `ic_s_calendar` calendar_month · `ic_s_dnd` do_not_disturb_on ·
`ic_s_mail` mail · `ic_s_messages` chat · `ic_s_music` music_note · `ic_screen` screenshot ·
`ic_search` search · `ic_select` select_all · `ic_send` arrow_upward · `ic_settings`
settings · `ic_setup` build · `ic_share` share · `ic_shield` shield · `ic_speaker`
volume_up · `ic_sparkle` auto_awesome (viewport 24) · `ic_stop` stop · `ic_stop_circle`
stop_circle · `ic_theme` contrast · `ic_unpin` keep_off · `ic_voice` graphic_eq ·
`ic_voice_settings` record_voice_over.

**Material Symbols (1):** `ic_memory` = bookmark.

**Engine marks (4, hand-drawn 24 dp):** `ic_engine_pi` (π stroke 2 round), `ic_engine_codex`
("terminal prompt"), `ic_engine_opencode` ("code brackets"), `ic_engine_claude`
("starburst") (design audit `docs/audit/design_assets.md:757-758`).

**Custom / brand / special (9):**

| File | Size / viewport | What it is | Source / comment |
|---|---|---|---|
| `ic_logo.xml` | 24 dp / 24 | Dash mark: one colour silhouette with eyes cut out (evenOdd), tinted at use | `ic_logo.xml:1-6`; `Components.kt:212` |
| `ic_launcher_background.xml` | 108 dp / 108 | periwinkle gradient field | `ic_launcher_background.xml:1-13` |
| `ic_launcher_foreground.xml` | 108 dp / 108 | Dash peeking up from the bottom edge | `ic_launcher_foreground.xml:1-28` |
| `ic_launcher_monochrome.xml` | 108 dp / 108 | themed-icon layer | `mipmap-anydpi/ic_launcher.xml:5` |
| `ic_splash.xml` | 108 dp / 108 | standing Dash splash (Android shows the middle 72 dp) | `ic_splash.xml:1-28` |
| `ic_notify.xml` | 24 dp / 24 | monochrome Dash status-bar icon | `Notify.kt:162`; drawable comment |
| `ic_keyboard.xml` | viewport 960 | keyboard, "drawn like Material Symbols Rounded" | drawable comment |
| `ic_menu.xml` | 24 dp / 24 | "Two lines, the lower one shorter" | drawable comment |
| `ic_tap.xml` | 24 dp / 24 | finger tapping | drawable comment |

**Unreferenced drawables (text search of main Kotlin + res for `R.drawable.<name>` /
`@drawable/<name>`):** `ic_bolt`, `ic_delete_all`, `ic_down`, `ic_haptics`, `ic_info`,
`ic_menu`, `ic_new_chat`, `ic_s_mail`, `ic_s_messages`, `ic_s_music`. They are present in
the reference and can be reused by the Windows port (e.g. `ic_menu` for the compact
sidebar toggle, `ic_new_chat` for a desktop "New chat" affordance and `ic_s_mail` /
`ic_s_messages` for desktop tool affordances), but no Android screen assigns them meaning;
any use is a Windows decision. The search excluded dynamic references; it is a text search
over sources, not a compiled reference graph.

### 5.2 Agent-page icon font

- `app/src/main/assets/page/icons.woff2` (948 KB) is a Material Symbols variable icon font
  bundled under the family name `"Droid Icons"`; default variation `"FILL" 0, "wght" 500`;
  `.icon.fill` sets `FILL 1` (`app/src/main/assets/page/droid.css:183-200`).
- Usage is ligature based: `<i class="icon">call</i>`; any Material Symbols name. Icons in
  buttons are 22 px; in `.item` / `.tile-icon` they sit in a 40 px round tile with
  `raised`/`--bg` background and 22 px icon; `.hero > .icon` is 52 px in `--call`
  (`droid.css:183-200`).
- License: `app/src/main/assets/page/icons-LICENSE.txt` (lines 1-202) is the Apache
  License 2.0 text with no separate attribution statement
  (`docs/audit/design_assets.md:767-778`). The licensing audit records Material Symbols
  font and vector drawables as Apache-2.0 per app notices
  (`docs/audit/licensing.md:19`), and upstream NOTICE texts were not fetched
  (`docs/audit/licensing.md:89`). Confirm attribution before redistribution
  (`docs/audit/design_assets.md:1160-1162`).
- `droid.js` `_lint()` (used by `droid look`) flags controls under 34 px tall, text under
  12 px, and overlapping/touching controls under 4 px (`app/src/main/assets/page/droid.js:108-149`;
  design audit `docs/audit/design_assets.md:770-778`). Keep these guardrails for pages on
  Windows.

### 5.3 Launcher, splash and brand art on Windows

- **Windows decision:** derive the app icon (`.ico`) and installer art from
  `ic_launcher_background` + `ic_launcher_foreground` (the adaptive icon composition),
  preserving the gradients and Dash colours in §2.5. Provide 16/24/32/48/64/128/256 px
  sizes. Do not redesign the mark. This asset does not exist in Phase 0 and must be created
  in the UI implementation phase.
- The wordmark files `docs/readme/logo.png` and `logo-dark.png` (503×152) are marketing
  art, not app UI; reuse only with licensing review (see §10).
- The splash (`ic_splash`) maps to the Windows app launch state: a `bg` window with Dash
  centred (standing Dash art) until the frontend renders. Android's 108 dp splash icon box
  corresponds to a 108 px asset shown at 72 px on Android 12+ (`ic_splash.xml:1`;
  `res/values-v31/themes.xml:7-8`); on Windows, size the splash art to a 96–120 px square
  centred on `bg`, and respect reduced motion (static image; no animation defined in
  Android).

### 5.4 Dash character: asset and expression inventory

- **Source:** `Dash.kt` is a procedural Compose `Canvas` renderer; there are no Dash image
  assets in the repository, and no `dash.js` file exists in the repository despite the
  source comment (`Dash.kt:68-71`; design audit `docs/audit/design_assets.md:802-808,
  1157-1159`). Windows must port the renderer from `Dash.kt` (Canvas 2D / WebGL) and keep
  the same colours, proportions, spring parameters and life layer (§7.2).
- **Geometry:** unit `u = min(width, height / 1.38)`; body `.74u` wide; base `.08u` above
  the box bottom; frame drawn in its rect plus `headRoomDp(nsDp, hook) = nsDp * (33 if hook
  else 16) + 2` dp above; `headScaleDp(fwDp, scale) = clamp(fwDp*scale/122, .6, 1.6) /
  scale`; `screenCorner` in §4.5 (`Dash.kt:81-86, 650-654, 760-761`; design audit
  `docs/audit/design_assets.md:829-842`).
- **Two bodies, one body:** a creature and the frame of Droid's screen with his eyes in a
  rounded head on its top edge; `DashRig.frame` animates 0 (creature) → 1 (frame). "When
  Dash is a frame, Droid's screen is open" (`Dash.kt:87-88, 280-299`).
- **Composable parameters:** `Dash(rig, size, edge = 3.dp, hook = true, …)`, `DashScreen`,
  `DashSlot` (creature ↔ frame spring layout), `DashMini` (rows/buttons/float),
  `DashNotch` (80×44 dp sheet grabber; no main-source call site), `dashPortrait` (bitmap
  for notifications) (`Dash.kt:579-595, 656-751, 1108-1159`).
- **26 named `Feel` expressions** (`Dash.kt:131-171`): `IDLE`, `HAPPY`, `EXCITED`, `LOVE`,
  `CURIOUS`, `READING`, `LISTENING`, `THINKING`, `CONFUSED`, `SURPRISED`, `FOCUSED`,
  `WORKING`, `LOOKING`, `TYPING`, `SCROLLING`, `WAITING`, `SEARCHING`, `STRAINING`,
  `NEEDS_YOU`, `DRIVING`, `SHY`, `OOPS`, `SLEEPY`, `ASLEEP`, `CELEBRATE`, `CONTENT`.
  Face parameters: `open, smile, size, asym, lookX, lookY, glances, scan, scanX, scanY,
  lean, tilt, stretch, sway, depth, antenna, curl, length, glow, pulse, tick, blush, call,
  enter` (`Dash.kt:118-127`). Agent pages can set a feeling with
  `droid.dash(feel|face, words)` (`droid.js:63`; `Dash.kt:180-193`).
- **Where feelings are chosen (source facts):**
  - Home: starts `Feel.HAPPY`, after 1400 ms and if idle goes `Feel.IDLE`; `LISTENING`
    while listening; `READING` while composing (`Home.kt:73-78`).
  - Setup first run: per-page `HAPPY`, `CURIOUS`, `WORKING`, `CONFUSED`, `CELEBRATE`,
    `NEEDS_YOU` (`SetupScreen.kt:358-365`).
  - Float page: `NEEDS_YOU` when awaiting the owner, else last mood or `IDLE`
    (`FloatPage.kt:166`).
  - Agent work: `Work.feel()` maps work types to expressions (`Dash.kt:197-208`).
  - Watch ("Do it myself"): starts `Feel.DRIVING` (`WatchScreen.kt:120-121`).
- **Where Dash is drawn (sizes):** `DashLine` at BIG/NORMAL/SMALL (`Kit.kt:168-170`),
  `DashMini` 56 dp in the float page (`FloatPage.kt:170`), notification portrait
  (`Dash.kt:579-595`), app icon/splash/logo (§2.5). `LookPage` does not draw Dash: it
  reserves a top strip with the text "Dash and his words" (15 sp, `faint`, centred;
  `LookPage.kt:64-66`) above the page for automation screenshots.

### 5.5 Other reference assets (`app/src/main/assets/`)

| Asset | Role | Notes |
|---|---|---|
| `page/droid.css` (17.4 KB) | agent-page design system | injected before the page's own content (`PageView.kt:136-162`) |
| `page/droid.js` (17.9 KB) | page runtime: `marked` rendering, button tidy, `_lint`, `droid` bridge | `droid.js:1-274`; design audit `docs/audit/design_assets.md:930-943` |
| `page/icons.woff2` (948 KB) | "Droid Icons" Material Symbols variable font | Apache-2.0 licence text in `page/icons-LICENSE.txt` |
| `page/marked.min.js` (39 KB) | Markdown parser `marked` v15.0.12, MIT | `docs/audit/licensing.md:18` |
| `about.md` | About screen content | read by About screen (`SettingsScreen.kt:335-348`) |
| `licenses/*.txt` | Licences screen paragraphs (0–6) | read by Licenses screen (`SettingsScreen.kt:354-376`) |

No other images or fonts exist in the app source (design audit
`docs/audit/design_assets.md:63-67`).

### 5.6 Windows icon rendering rules (Windows decision)

- Re-export the 66 drawables as SVG/React icon components with `fill="currentColor"` (or
  `stroke="currentColor"` for line-only icons) on the same 24×24 grid; preserve the 960
  viewport paths by scaling the `viewBox`.
- Font-based icons are allowed only for agent pages (`"Droid Icons"` from the bundled
  `icons.woff2`) and must load from local app resources, never a CDN.
- Keep icon sizes from source: 14 (inline error, spinner-adjacent), 16–18 (status, inline
  cues, chips), 20–22 (icon buttons, list rows, controls), 24 (main toolbar icons on 48 px
  buttons), 52 (page hero icon).
- Every icon-only button needs an accessible name. Android passes content descriptions
  (`IconBtn(res, desc, …)`, `Components.kt:90-100`) and tests use tags such as `back`,
  `title`, `dash`, `dash_says`, `dash_sub`, `busy`, `next`, `voice`, `type`, `attach`,
  `listening`, `done_listen`, `cancel_listen`, `snack`, `send`, `commands`, `home`
  (`Kit.kt:130-479`; `ChatScreen.kt:560-601`; `Home.kt:99-101`). Carry these semantics over
  as `aria-label`/`data-testid` equivalents so UI tests can target the same controls.
- Windows-specific affordances not in Android (sidebar, window controls, pointer hover)
  reuse existing icons: `ic_menu` for the compact sidebar toggle and `ic_new_chat` for a
  desktop "New chat" affordance, if adopted (both are present in `res/drawable/` but
  unreferenced in main source, §5.1).

---

## 6. Component anatomy

All components below are in `app/src/main/java/com/adetkov/droid/Kit.kt` unless another
file is named. "Row grammar" means the four-row screen skeleton in §4.1.

### 6.1 App scaffolding: the four rows

| Row | Component | Role | Source |
|---|---|---|---|
| 1 | `Where` | top bar: back/menu, title, one right action (Stop while working, else menu) | `Kit.kt:172-186` |
| 2 | `DashLine` | Dash + speech bubble + grey step sub-line | `Kit.kt:200-236` |
| 3 | screen body | Home list, chat "now", History, Settings sub-screen, Setup, page | `Home.kt:61-157`; `TurnScreen.kt:117-205`; `ChatScreen.kt:137-478`; `SettingsScreen.kt:58-68`; `SetupScreen.kt:266-478` |
| 4 | bar | `TalkBar` / `ListenBar` / typing `Composer`; `NextStep` sits just above it | `Kit.kt:302-348`; `ChatScreen.kt:480-553`; `Kit.kt:277-300` |

### 6.2 Top bars and navigation

| Component | Anatomy (source) | Source |
|---|---|---|
| `Where` | 60 dp row, `statusBarsPadding`, padding start 6 end 8; back `IconBtn` 48 dp / icon 24; no-back spacer 14; title `titleMedium` 17 sp, one line ellipsis, start +4 end 8; right slot | `Kit.kt:176-186` |
| `IconBtn` | round borderless button; default 40 dp box, 22 dp icon; disabled alpha `.35`; CircleShape | `Components.kt:90-100` |
| `StopButton` | pill h44 r22, end padding 8 (16 total from edge); bg `surface`, or `Lavender` when stopping; content: 11 dp rounded square (r3) in `text` when idle, or 14 dp `Busy` when stopping; label 16 Bold `text` or `CallText`; disabled while stopping | `Kit.kt:188-198` |
| Home top bar | `Where(ic_search, "Find a chat")` with right `IconBtn(ic_settings, size = 48.dp)` (48 dp box, default 22 dp icon); searching swaps to `SearchRow` at 60 dp height: back 48, surface pill 48 dp r24 with 17 sp field and clear icon 40/18 | `MainActivity.kt:508-513`; `Components.kt:92-94`; `Home.kt:212-229` |
| `SearchRow` | see above; trailing clear `IconBtn(ic_close, 40/18)` only when query non-empty | `Home.kt:219-226` |
| Settings/Know `SubScreen` | column `bg`, `Where` back + title, content | `SettingsScreen.kt:58-68` |
| Full page header (`PageActivity`) | 56 dp row, horizontal 4: back 48, title `titleMedium` 17/24 one line, optional "Your turn" `bodySmall` in `call` | `PageActivity.kt:113-118` |

### 6.3 Dash, speech and user messages

| Component | Anatomy | Source |
|---|---|---|
| `DashLine` | Row fillMaxWidth, padding start 12 (16 SMALL), end 20, top 4; Dash box left; words column start 6; optional `SpeechBubble`; optional sub-line row (start 14 with bubble else 4; top 6 with bubble else 0; clip r10; clickable if `onSub`; padding v2 h2): optional 14 dp `Busy` with end 7, animated sub text (`bodyMedium` 15/21 `muted`, one line ellipsis; fade 180/120 with SizeTransform), optional `subTail` (elapsed time), optional 16 dp `ic_chevron` `faint` with start 2 | `Kit.kt:204-236` |
| `SpeechBubble` | Box start padding 6; 16 dp tail rotated 45° at x −6, radius 3, sharing the bubble colour; bubble radius 20, `Lavender`; padding 13×9 (SMALL) / 16×12; words `titleLarge` copy size/line from `DashSize` (BIG 22/28, NORMAL 20/26, SMALL 17/22) Bold `text`, max 4 lines ellipsis; words fade in 200 ms (100 ms delay) / out 100 ms with SizeTransform spring stiffness 420 | `Kit.kt:238-259`; `Kit.kt:168-170` |
| `YouBubble` | Row fillMaxWidth, start 72 end 20 top 6, end-aligned; bubble `surface` with radii topStart 20, topEnd 20, bottomEnd 6, bottomStart 20; padding 14×9 normal / 16×12 big; optional 16 dp `ic_tap` `muted` (end 7) when tap-sent; text 16/21 Medium normal, 20/27 SemiBold big; big max 5 lines; optional long-press | `Kit.kt:261-275` |
| `Avatar` | circle `raised`, default 32 dp (42 in Settings); first letter `titleSmall` `text`; with no name → `ic_logo` at `size × .5` (16 dp at the default 32 dp; 21 dp in Settings at 42 dp) tinted `call` | `Components.kt:206-214`; `SettingsScreen.kt:122, 189` |
| `IconTile` | 42 dp, radius 14, `surface` bg, 21 dp icon, default tint `text` | `Kit.kt:356-362` |
| `AppIcon` | 42 dp radius 14 app icon if available (cached LRU 64), else `LetterTile`; in desktop Windows use the app's icon or the conversation's generated icon/letter fallback | `Kit.kt:364-381` |
| `LetterTile` | 42 dp radius 14, background param (default `surface`), first letter 17 Bold | `Kit.kt:383-390` |

### 6.4 Buttons and actions

| Component | Anatomy | Source |
|---|---|---|
| `NextStep` | full-width 60 dp pill r30, outer padding h20 v6; states: solid `call`/`OnCall` (Bold 19), quiet `border 1.5 hairline` + `text` (SemiBold), disabled `raised`/`faint`, busy `Lavender` + `CallText` + 20 dp `Busy` (end 12, spinner 20); optional 20 dp icon (end 8); label one line ellipsis; `NextStep` is the single primary action just above the bar | `Kit.kt:281-300` |
| `KitChip` | min height 40 dp, r20, `Lavender`, padding h18 v8, 16 Bold `CallText`; label wraps and grows | `Kit.kt:126-134` |
| `Pick` / `PickText` | 44 dp pill r22, 1.5 dp border (`Ring` when on, `hairline` off), `Lavender` bg when on, padding h14; text 16 Bold on / SemiBold off, `CallText` on / `text` off | `Kit.kt:461-473` |
| `Segmented` | outer pill r50 `raised` padding 3; options r50 padding 12×6; on `Lavender`/`CallText` Bold; off transparent/`text` Medium; `labelMedium` | `SettingsScreen.kt:483-496` |
| `KitSwitch` | Material 3 Switch with 8 dp start padding; on: thumb `OnCall`, track `call`; off: track `raised`, border `faint`, thumb `muted` | `Kit.kt:453-459` |
| Setup `Action` | pill r50 padding 16×8; primary `call` (`raised` when disabled) / `OnCall` (`faint`); secondary 1.5 hairline border / `text`; `labelLarge` | `SetupScreen.kt:652-663` |
| Setup `Small` | TextButton height 44; optional 18 dp icon end padding 8 `muted`; label `bodyMedium` `muted` | `SetupScreen.kt:515-522` |
| Setup `Choice` | full-width min height 64 r32; column centred, vertical padding 8; primary `call` background / `OnCall`, secondary 1.5 hairline border; title `titleMedium` Bold; detail `bodySmall` (`OnCall` .8 on primary; `muted` otherwise) | `SetupScreen.kt:500-513` |
| `SheetButton` | full-width 60 dp pill r30, horizontal 20; enabled bg param (`call` or `danger`) with fg; disabled `raised`/`faint`; 18 Bold | `Components.kt:199-204` |

### 6.5 Bars, composer and command list

| Component | Anatomy | Source |
|---|---|---|
| `TalkBar` | 64 dp pill r32, outer padding h16, top 6, bottom 12, `Lavender`; left `BarSide` 64 square keyboard (icon 24 `CallText`, label `chat_type_instead`) or 64 spacer; centre clickable row: 40 dp `call` circle with 21 dp mic (or keyboard when `typeOnly`) `OnCall`, label start 12, 20 Bold `CallText` — "Tap to talk" or "Tap to type"; right `BarSide` add (icon 24 `CallText`) or 64 spacer | `Kit.kt:307-323` |
| `ListenBar` | same pill in solid `call`; left `BarSide` keyboard (`OnCall`) if typing allowed; centre clickable: `LevelBars` + "Tap when done" 20 Bold `OnCall`; right `BarSide` close, icon 22 `OnCall` | `Kit.kt:325-339`; `ChatScreen.kt:613-628` |
| `BarSide` | 64×64 circle, clickable, icon default 24, content description set | `Kit.kt:341-348` |
| Watch screen (`WatchScreen`) | replaces chat "now" while the owner's hands are on Dash's screen: `bg` column, `DashLine(SMALL)` with `Feel.DRIVING` and words "Connecting…" / "Nothing on my screen yet." (after 1.5 s connected with no frame) / "It's yours. Tap Done when you're finished."; body `BoxWithConstraints` weight 1 padded 14/14/10/6 centring `RingedScreen` (`screenCorner`, `surface`, `Fit`, 4 dp `Ring`) at `min(maxWidth, maxHeight / ratio)`, forwarding touches to the hidden display; no composer | `WatchScreen.kt:97-158, 226-254`; `TurnScreen.kt:470-481`; `strings_chat.xml:243-247` |
| Watch bar ("Do it myself") | same 64 dp pill r32 and outer padding h16 top 6 bottom 12, `Lavender`; left `BarSide` keyboard (`ic_keyboard` 24 `CallText`; label "Hide the keyboard" while typing else "Type on my screen"); centre `Box` weight 1, 48 dp pill r24, solid `call`, 19 Bold `OnCall` "Done" (calls `onDone`); right `BarSide` back (`ic_back` 24 `CallText`, sends screen Back key); a hidden 1 dp keyboard sink receives the owner's typing | `WatchScreen.kt:145-156, 167-216`; `strings_chat.xml:249-255` |
| Typing `Composer` | outer padding h16 top 6 bottom 12; lavender pill r32 with `animateContentSize(spring(stiffness = 700))`; optional attachments `LazyRow` (top 10, horizontal padding 14, spacing 8), each with 20 dp remove badge (`P.ink` circle, 12 dp `ic_close` `OnInk`, offset x4 y−4); row min height 60, end padding 4: mic `IconBtn` 56 (22 icon, `CallText`) or 20 spacer when `typeOnly`; text field `bodyLarge` 18/25, max 6 lines, placeholder 18 `muted` one line; right: 48 dp `call` send circle (22 dp `ic_send` `OnCall`) when `canSend`, else `IconBtn` 52 (24 dp `ic_add`, `CallText`) | `ChatScreen.kt:497-553, 604-611` |
| Composer focus behaviour | focusing opens the keyboard/pill; leaving focus while empty closes back to `TalkBar`; hardware keyboard Enter sends, Shift+Enter inserts a newline | `ChatScreen.kt:504-507, 536-545` |
| `CommandList` | shown when text is `/…`; overlays chat just above the input: scrim gradient `bg` .55 → .9; card bottom-centre, padding h16 v8, shadow 16, radius 24, bg `raised`, padding v6; rows padding h20 v10, command `bodyLarge` `text`, help `bodyMedium` `muted` max 1 line; max 4 everyday commands with `/` alone, max 5 after letters | `ChatScreen.kt:560-601` |
| `PageComposer` | full-width lavender pill r32, height 64, padding start 22 end 8, outer h16 top 6 bottom 12; hint/input 18 sp; send `IconBtn` 48 clipped r24, `call` at .4 alpha when blank else 1, `OnCall` icon 22, disabled when blank | `PageActivity.kt:140-156` |
| `TypedRequest` (assistant) | row padding start 16 end 16 top 6 bottom 12, min height 64, r30, 2 dp `call` border; optional mic 56 (`CallText`); field 18/25; send 48 circle: blank `raised`/`faint`, non-blank `call`/`OnCall` | `Assistant.kt:472-494` |
| `LevelBars` | 4 bars, width 3 dp, 600 ms reverse infinite wobble, heights shaped `.55, 1, .8, .45` scaled by voice level | `Kit.kt:475-477`; `ChatScreen.kt:613-628` |
| Voice-listening overlay | bottom gradient over body; padded top 28 bottom 6; big `YouBubble` (20/27 SemiBold) for heard text | `MainActivity.kt:576-579` |
| `KitSnack` | full-width, horizontal 16 outer padding, min height 56, shadow 12 r16, radius 16, deep indigo bg, padding start 18 end 6; text 16 white max 2 lines; optional action padding h14 v12 16 Bold `#C7CBFF`, radius 12 clickable; auto-dismiss 8 s; enter fadeIn 160 + slideInVertically 200, exit fadeOut 160 | `Kit.kt:136-152`; `MainActivity.kt:214, 583-587` |

### 6.6 Lists, rows, tiles and in-page controls

| Component | Anatomy | Source |
|---|---|---|
| `KitLabel` | section heading: padding start 4 top 22 bottom 2; 15 SemiBold `muted` | `Kit.kt:350-354` |
| `SectionLabel` | `labelMedium` `muted` | `Components.kt:216-219` |
| `KitRow` | optional top hairline (start 60 with lead, else 4); row radius 16, padding h4 v13, combined clickable (click + long-press); lead + 14 gap; title 18/24 SemiBold, one line ellipsis; sub 15/20 `muted`, 2 lines, optional 13 dp `Busy` (end 6); trailing slot | `Kit.kt:392-421` |
| `NotNow` | swipe end-to-start only, threshold 40 % of row; background `surface` r16, vertical 8, end padding 20, "Not now" 15 Bold; row snaps back when triggered; accessibility custom action | `Kit.kt:423-447` |
| `Chevron` | 20 dp `ic_chevron`, start 8, `faint` | `Kit.kt:449-451` |
| Pinned tile | `Column` weight 1, r20 `surface`, padding start 12 end 12 top 14 bottom 12; lead `AppIcon` 42 (or 42 dp box with `Busy` 18 when working) with `bg` background; name 16/20 Bold, 2 lines; 3 per row, gap 10 | `Home.kt:167-186` |
| Search `KitRow` result | `KitRow` + optional snippet below, start 60 end 4 bottom 10, 15 `muted`, 2 lines; matched text bold `text` | `Home.kt:111-116` |
| `Busy` | Canvas ring; stroke = 16 % of size; full 360° track `BusyTrack`; 90° round-capped arc `call` rotating once per 0.9 s on the 30 fps slow clock; static when reduced motion; default 16 dp | `Kit.kt:109-124` |
| `Spinner` | Canvas 270° arc, stroke 1.5 dp, colour `muted`, 900 ms linear; default 12 dp | `Components.kt:78-88` |
| `ShimmerText` | 1800 ms linear gradient sweep `muted` → `text` → `muted` over 120 dp; defined, no main-source call site found | `Components.kt:102-114` |
| Settings `NavItem` / `ToggleItem` | `KitRow` with `IconTile(icon)` + `Chevron`; toggle variant has `KitSwitch` trailing | `SettingsScreen.kt:406-412` |
| Settings update banner | `Lavender` r20, padding h14 v12; 42 dp `call` tile r14 with `ic_download` 21 `OnCall`; title 18 Bold `CallText`, text 15 `CallText` | `SettingsScreen.kt:97-108` |
| Account engine card (`AiOption`) | full-width r20, padding h16 v14; picked `Lavender` + 1.5 `Ring` border, otherwise `bg` + hairline; 42 dp r14 tile (bg `bg` @ .7 picked else `surface`), 24 icon (`CallText` picked); name 18 Bold; optional "Default" badge r50 `call`, `labelSmall` Bold `OnCall`, padding h8 v2; sub 15 `muted` / `CallText` .8; trailing: picked 26 dp `call` circle with 16 `ic_check` `OnCall`; unusable chevron; usable unpicked 26 dp circle border 2 hairline | `SettingsScreen.kt:259-285` |
| Thinking levels | rows of 4 pills r50 padding 12×6, `Lavender`/`CallText` when on, else `raised`/`text`, `labelMedium` | `SettingsScreen.kt:464-481` |
| Know instructions card | `surface` r20, padding h18 v16; 17/24 text max 6 lines ellipsis; hint 15 `muted` top 10 | `DocScreen.kt:142-151` |
| Editor field | `surface` r20, padding 16, `bodyMedium` | `DocScreen.kt:97-110` |
| Voice match `Card` | `surface` r20, padding 20, column | `VoiceMatchScreen.kt:225-227` |
| Voice match `Listening` | instruction/result line `bodyMedium` (top 16, min height 22; `text` when a result is shown and not listening, else `muted`); centred 64 dp mic disc: `Lavender` idle / solid `call` while listening, scales `1 + voice.level × .28` (up to ~1.28), `ic_mic` 26 dp `CallText` / `OnCall`, disabled while working; while working shows `Spinner(size = 22.dp, color = text, stroke = 2.dp)` | `VoiceMatchScreen.kt:231-250` |
| Voice match rows | `NavItem` / `ToggleItem` / `Divider` from Settings; delete row: padding 16, 22 dp `ic_delete` `danger` + 16 start gap + `bodyLarge` `danger` label; busy: `bodyMedium` `muted` text + r2 `LinearProgressIndicator` `ink` on `raised` (top 8); error: clickable `bodyMedium` `danger` text; note: `bodyMedium` `text` | `VoiceMatchScreen.kt:138-141, 185-220` |
| Setup `Step` | row padding start 16 end 12 top 14 bottom 14; 24 dp status slot (done `ic_done_circle` 24 `text`; else 22 dp circle border 1.5 `faint` with number `labelSmall` `muted`); title `titleSmall` (`muted` upcoming); detail `bodySmall` (`faint` upcoming); optional progress bar `call`/`raised` r2; trailing actions spacing 6 | `SetupScreen.kt:625-650` |
| Setup dots | top 24 dp row: active 18×6 pill `ink`, others 6×6 circle; done (≤ current) `ink` else `raised` | `SetupScreen.kt:266-478` |
| `ProviderField` | r12, bg `bg`, 1 dp hairline, padding 14; `bodyLarge`; placeholder `muted`; secret eye 28 box / 20 icon | `SetupScreen.kt:821-849` |

### 6.7 Sheets, dialogs and menus

> **Windows adaptation:** on desktop widths these become centred modals; the rules are in
> §9.6. Anatomy below is the Android source.

| Component | Anatomy | Source |
|---|---|---|
| `ActionSheet` | Material 3 `ModalBottomSheet`, `skipPartiallyExpanded`; container `sheet`, content `text`; top radius 28; drag handle 36×4 `hairline`; optional title 15 SemiBold `muted`, horizontal 24, bottom 6, max 2 lines; content column fill width, navigation-bar padding, bottom padding 12 | `Components.kt:116-135` |
| `SheetRow` | `KitRow` inside horizontal 20; `IconTile` lead tinted `danger` when danger; optional top hairline | `Components.kt:137-144` |
| `ConfirmDialog` | `ActionSheet` with question: title 22 Bold (horizontal 24, top 4, bottom 6) and optional body 16/23 `muted` (bottom 20); 60 dp `SheetButton` (`call`/`OnCall`, or `danger` with light-white / dark-`#0D0D0D` text); dismiss 56 dp text 17 SemiBold; optional `onSecondary` | `Components.kt:146-164, 190-195` |
| `TextDialog` | `ActionSheet`: question; single-line selected `BasicTextField` r18 `surface` padding h18 v15, 18 sp, cursor `call`; spacer 14; `SheetButton` confirm (enabled only when non-blank) | `Components.kt:166-186` |
| Chat menu | `ActionSheet` with title = chat name; rows: History (only in the chat), Not now (list only when needing owner), Rename, Pin/Unpin, Compact (if session + engine supports `/compact`), Share, Delete (danger) with hairlines between groups | `MainActivity.kt:414-430` |
| Message long-press sheet | Copy (`ic_copy`), Select text (`ic_select`); select sheet shows plain text in scroll, `bodyLarge`, max 520 dp, padding 24/8 | `ChatScreen.kt:401-419` |
| `ComingUpSheet` | `ActionSheet` title "Coming up"; empty text `muted` horizontal 24 vertical 12; rows: when, what, chat name, Cancel | `ComingUp.kt:92-113` |
| Steps sheet (`StepsSheet`) | `ActionSheet` with title "Steps so far" / "N steps · time"; scroll max height 420 dp, horizontal 24; row indicator 22 dp (current: lavender circle 22 with 8 dp `call` dot; note "···" `muted`; done: `ic_check` 20 `text`); text start 14, 17/23 (note 16/23), current Bold, note `muted`, steps `text`, max 4 lines | `TurnScreen.kt:483-514` |

### 6.8 Attachments, page stills and media

| Component | Anatomy | Source |
|---|---|---|
| Attachment row in composer | `LazyRow` top 10, horizontal padding 14, spacing 8; removable badge 20 dp circle `ink` with 12 dp close `onInk`, offset x4 y−4 | `ChatScreen.kt:514-527` |
| Screen attachment thumb | 64×136 (big) / 26×56 (small), radius 14/10, 1 dp hairline, `Thumb` crop | `ChatScreen.kt:301-306` |
| Image attachment | square 132 / 56, radius 18 / 14 | `ChatScreen.kt:307-309` |
| File chip | row height 56, max width 220, r14 `surface`, 1 dp hairline, padding h12; 32 dp icon box r8 `raised` with 18 dp `ic_doc` `text`; name `bodySmall` 1 line; extension uppercase `labelSmall` `muted`; start padding 10 | `ChatScreen.kt:310-321` |
| Attachments in history | `FlowRow` inset start 72 end 20, spacing 6; same components; above `YouBubble` | `ChatScreen.kt:284-296` |
| `PageStill` | full width (inset 72/20), height 168, r20, 1.5 dp hairline, clickable; image `FillWidth` top-centre; bottom 48 dp gradient from `bg` transparent → `bg`; opens full page | `ChatScreen.kt:359-376` |
| `PageLine` | outlined r14 row, padding 12/16/10/10, `ic_screen` 18 `muted`, title `labelLarge` 1 line | `ChatScreen.kt:378-389` |
| `RingedScreen` | live frame in chat and Watch: `screenCorner` shape, `surface` background, image `Fit`, 4 dp `Ring` border | `TurnScreen.kt:470-481`; `WatchScreen.kt:140` |
| `ScreenWindow` | still: same `screenCorner`, 1 dp hairline, crop top-centre; stills are JPEG q80 at `files/stills/<chat>/<turn>.jpg` | `ScreenWindow.kt:49-97` |
| `HistoryHint` pill | pull-to-history hint: r20, `Lavender` when ready else `surface`, `ic_history` 18, 15 Bold (`CallText`/`muted`), top padding 6 | `TurnScreen.kt:300-309` |
| Coming-up / held lines under Dash | `ComingUpLine`: alarm icon 17, `CallText` 15 SemiBold, r18 clickable, padding 10×6, " · N more"; `HeldLine`: screen icon 17 `muted`, minutes 15 `muted`, " · " `faint`, Close 15 SemiBold `CallText` | `TurnScreen.kt:217-220` |

### 6.9 Agent-page components (`page/droid.css`)

Pages are rendered in a web view with `droid.css` injected before their own content
(`PageView.kt:136-162`). Key styling (design audit `docs/audit/design_assets.md:905-943`):

| Element | Styling | Source (`droid.css`) |
|---|---|---|
| Text blocks | margins 12 px 0; first/last child margins trimmed | `31-33` |
| `.card` | `--surface`, radius 22, padding 16 18; `.card + .card` margin-top 10 | `57-60` |
| `.big` / `.hero .big` / `.tiles .big` | 44/50 Bold tabular; hero 56/62 −1px; tiles 32/38 | `62, 93, 97` |
| `.row` / `.stack` | flex wrap gap 8 / column gap 10 | `63-64` |
| buttons | 17/22 600, padding 15.5px 22px, 1.5px `hairline`, r28, gap 8, transition background/opacity .15s; active `--raised`; `.primary` `--call`/`--on-call` 700; `.quiet` transparent, `muted`, 500, padding 15.5 14; disabled opacity .38; `.danger` color `--danger` | `68-83, 145-146` |
| `.tiles` | 2-column grid gap 10; items min-height 104, padding 16 12, r22, `--surface` (`.primary`: `--call`; in `.card` non-primary: `--raised`) | `85-93` |
| `.item` | flex gap 14, padding 12 0; hairline between items; small 14/20; `.value` 700 tabular | `99-106` |
| `.avatar` | 40 px circle `--raised`; in `.card` background `--bg` | `107-112` |
| `.chips` | wrap gap 8; pills padding 10 18, border 1.5 hairline, r22, 16/22 600; picked `--pick`/`--ring`/`--pick-text` 700 | `113-120` |
| `.more` | flex between, padding 8 8 8 18, 1.5 hairline, r22, `muted` | `121-123` |
| `.progress` | height 8, radius 4, track `--raised`, fill `--call` | `124-126` |
| `input[type=checkbox].switch` | 52×32 r16 track `--hairline`, 24 knob top/left 4 white with shadow, checked `--ink`, knob translateX(20), .2s transitions | `127-131` |
| `footer` | flex wrap gap 10, margin-top 18; buttons flex 1 1 0, min-width min(100%, 140px), min-height 60, r30, 19px, balanced; in `html.screen` a last-element footer pins fixed bottom with padding 12 20 16 and a 24 px top gradient fade | `133-144` |
| inputs | 17/24, padding 14 18, 1.5px transparent border, r18, `--surface` (in card `--raised`); focus border `--call`; placeholder `muted`; checkbox/radio 24 accent `--ink`; range h36 accent `--call`; color 64; label 14/20 `muted` | `151-165` |
| option rows | grid 1fr auto gap 14, min-height 66, padding 12 18, `--surface`, border 2 transparent, r20, 17/24; checked `--pick` + `--ring` | `166-178` |
| icons | §5.2 | `182-200` |
| pictures | `img.photo` 16:10 cover r22; `img.thumb` 48×48 r12 | `202-205` |
| chat bubbles | column gap 6; max-width 84 %, padding 10 15, r20, line-height 23; start `--surface`; `.me` end `--pick`/`--pick-text`; small 12 `muted` | `207-212` |
| editable focus | `box-shadow 0 0 0 2px var(--call)` | `213-214` |
| busy/done buttons | `.droid-busy` opacity .75 + 16×16 spinner border 2 currentColor, .7 s linear; done adds check glyph 20; `html.droid-done` dims controls to .38 and disables pointer events | `149-150, 219-224` |
| page arrival | `.droid-rise` only under `prefers-reduced-motion: no-preference`: .32 s cubic-bezier(.2,.7,.2,1) backwards, 40 ms stagger via `--droid-i`, translateY(8px) → 0 + opacity 0 → 1; JS marks the first 6 top-level blocks | `229-232`; `droid.js:255-265` |
| mode paddings | `html.full body` 8px 20px 24px; `html.screen body` 2px 20px 24px; `html.float body` 4px 20px 20px; `html.inline body` 0 2px; background transparent for inline, `--bg` for full/screen | `15, 21-28` |

Page behaviours that affect layout: Markdown rendered by `marked` with `gfm:true,
breaks:true` (`droid.js:181-184`); adjacent buttons auto-wrapped into `.row.droid-buttons`
(`droid.js:233-254`); `screen` footer reservation adds body bottom padding equal to footer
height + 16 px (`droid.js:220-232`); page height is reported to the host
(`droid.js:213-219, 266-272`); inline page reveal fades 180 ms (`PageView.kt:520-531`).

### 6.10 Keyboard, pointer, focus and context-menu rules (Windows decision)

Android has no custom hover or focus visuals; Compose relies on Material 3 defaults and
clickable indications, and the design audit marks these as undefined for Windows
(`docs/audit/design_assets.md:1173-1176`). Define them once and apply everywhere:

| State | Windows rule | Basis |
|---|---|---|
| Hover (rows, tiles, buttons) | background shifts one step up the surface ladder: `bg`/transparent → `surface`, `surface` → `raised`; text-only/quiet buttons get a `raised` pill background, no colour change; cursor `pointer` | derived from `surface`/`raised` roles (`Theme.kt:48`; `Kit.kt:465-467`) |
| Pressed/active | the existing Android active states: page buttons `--raised` (`droid.css:74`), chips/rows as in source; add a 1 px inset or opacity .9 if needed for clarity | `droid.css:74` |
| Focus-visible (keyboard) | 2 px solid `call` outline with 2 px offset, following the component radius; never removed. Inside agent pages, rely on `:focus-visible` with `outline: 2px solid var(--call); outline-offset: 2px` (pages with `outline: none` on inputs keep their `border-color: var(--call)` focus, `droid.css:159`; add an outline for keyboard users in the host CSS) | Windows decision; `call` token from `Theme.kt:63-64` |
| Selected/picked | unchanged from Android: `Lavender` + `Ring` border + bold label; never colour-only | `Kit.kt:461-473`; `SettingsScreen.kt:259-285` |
| Disabled | icon buttons alpha .35 (`Components.kt:99`); filled buttons `raised`/`faint` (`Kit.kt:290-294`; `SetupScreen.kt:656`); page controls opacity .38, `pointer-events:none` when done (`droid.css:146, 149-150`) | source |
| Keyboard activation | Enter/Space activate focused controls; Enter sends in the composer and submits the rename `TextDialog`; Shift+Enter inserts a newline in the composer; the Home search field wires no Enter/keyboard action (single-line only) | `ChatScreen.kt:539-545`; `Components.kt:176-181`; `Home.kt:222-224` |
| Escape / Back | Esc closes the topmost sheet/dialog; in compact sidebar, Esc closes the drawer; Back on a sub-screen goes to its parent (§4.2 of `docs/audit/ui_navigation_chat.md:31-33`) | Android `BackHandler` parent map `MainActivity.kt:452-463` |
| Long-press | right-click (context menu) or a trailing `…` button; same actions as the Android long-press (chat menu, message menu) | Android long-press call sites `Home.kt:113, 142, 163, 174`; `ChatScreen.kt:294, 334-335`; `Kit.kt:267, 400-407` |
| Swipe "Not now" | replace with an explicit "Not now" action (row context menu or trailing button) and keep the accessibility action; no swipe-only action on desktop | source `Kit.kt:423-447`; Windows decision |
| Pull gestures (History / back to now) | replace with explicit navigation: a History button (`ic_history`) in the chat `Where` right slot/menu and a "Back to now" button/chip; keep pull gestures as an optional touch/trackpad enhancement only | `TurnScreen.kt:169-171, 300-309`; `ChatScreen.kt:170-174, 208-213`; Windows decision |
| Tooltips | show the accessible label of icon-only buttons on hover after ~500 ms using the OS tooltip or a custom chip with `sheet` bg / `text` 13 px; never the only label | Windows decision |

---

## 7. Motion

### 7.1 Transition inventory (Compose/Android source facts)

Source: design audit `docs/audit/design_assets.md:947-972`; verified in the cited files.

| Element | Duration / curve | Source |
|---|---|---|
| Screen transitions (`AnimatedContent`) | Forward by screen enum ordinal. History ↔ Chat: slide vertically 300 ms (`±height/3`) + fadeIn 240 / fadeOut 180. All other screens: slide horizontally 260 ms (`±width/4`) + fadeIn 220 / fadeOut 160 | `MainActivity.kt:465-477` |
| Snackbar | enter fadeIn 160 + slideInVertically 200 from half height; exit fadeOut 160; auto-dismiss 8 s | `MainActivity.kt:214, 583-587` |
| `DashLine` sub-line | fadeIn 180 / fadeOut 120 with `SizeTransform(clip = false)` | `Kit.kt:227-230` |
| Speech-bubble words | fadeIn 200 (delay 100) / fadeOut 100, `SizeTransform` spring stiffness 420 | `Kit.kt:250-252` |
| Composer pill reveal | `animateContentSize(spring(stiffness = 700))` | `ChatScreen.kt:511-512` |
| History pull / Chat pull | `animateFloatAsState(spring(StiffnessHigh))`; 80 dp thresholds | `ChatScreen.kt:172-174`; `TurnScreen.kt:169-171` |
| "Going" button overlay | fade 220 in / 320 out | `TurnScreen.kt:316-324` |
| "Do it myself" offer | visible 6 s; fadeIn 160 / fadeOut 200 | `TurnScreen.kt:166-168, 249-252` |
| `Busy` arc | 90° arc rotates 360° per 900 ms linear on 30 fps ticks; static when calm | `Kit.kt:109-124`; `Dash.kt:638-648` |
| `Spinner` | 270° arc, 900 ms linear | `Components.kt:78-88` |
| `ShimmerText` | 1800 ms linear sweep (defined; no main-source call site found) | `Components.kt:102-114` |
| Voice level bars | 600 ms reverse infinite wobble | `ChatScreen.kt:613-628` |
| `ActionSheet` | Material 3 `ModalBottomSheet` default motion | `Components.kt:116-135` |
| Setup first-run words/buttons | `AnimatedContent` default `fadeIn() togetherWith fadeOut()` | `SetupScreen.kt:375, 396` |
| Setup pairing/sign-in panels | `AnimatedVisibility` default expand/shrink + fade | `SetupScreen.kt:115, 152` |
| History turn steps | fadeIn 200 + expandVertically / fadeOut 120 + shrinkVertically | `ChatScreen.kt:274` |
| Inline page height reveal | `animateFloatAsState(tween(180))` alpha; page cache cover tween 220 | `PageView.kt:520-521, 600-601` |
| Assistant | scrim tween 220 to 0.55; frame `spring(dampingRatio = .9, stiffness = 260)`; sheet `slideInVertically(spring(StiffnessMediumLow)) + fadeIn`, exit tween 200; `animateContentSize(spring(StiffnessMediumLow))` | `Assistant.kt:342-345, 367-387` |
| Float page | no explicit animation in Compose; window added/removed (comment says "rising from the bottom edge like the assistant panel", not implemented in code read) | `FloatPage.kt:46-47, 147-184` |
| Dashboard / `LookPage` | static mock; no animation | `LookPage.kt:58-77` |
| Page arrival / busy spin | CSS `.droid-rise` 0.32 s cubic-bezier(.2,.7,.2,1) backwards, 40 ms stagger; `.droid-busy` spinner 0.7 s linear; respects `prefers-reduced-motion` | `droid.css:219-232` |
| Haptics | `HapticFeedbackConstants.CONFIRM` on state-changing taps | `Theme.kt:172-177` |

### 7.2 Dash springs, gestures and life layer

Source: `Dash.kt:68-86, 225-300, 350-568, 601-648`.

- All moving numbers are **exact damped springs** (analytic solve, no integration drift).
  Stiffness/damping pairs: body/frame 80/.95, presence 90/1, squash 260/.45, tilt 70/.9,
  lean 70/.9, stretch 90/.8, depth 30/1, eyes look 520/1, open 260/1, smile 160/1, eyes
  200/.8 and .9, blush 30/1, antenna 55/.5/.55, length 120/.75, glow 60/1, pale 70/1, lit
  50/1, drain 40/1, call 40/1 (`Dash.kt:278-299`; design audit
  `docs/audit/design_assets.md:853-859`).
- Gestures `Mv`: HOP 0.7 s, NOD 0.5 s, START 0.55 s, PEEK 0.7 s, WAVE 1.6 s, SQUISH 0.6 s
  (`Dash.kt:260-262`); each is a `sin²` bump starting and ending at rest (`Dash.kt:267-268,
  485-506`). `Enter.HOP` amplitude 6; `HOP2` 8 then 5 at 0.62 s; `START`
  (`Dash.kt:363-368`).
- Life layer: blink 0.2 s (close until p<.35, open after .45); next blink 2.4–6.0 s random
  (18 % chance of a double blink 0.34 s); breath 0.24 Hz idle, 0.16 asleep, 0.38 excited;
  glances every 1.6–4.6 s (`Dash.kt:466-483`).
- Scanning patterns (`Dash.kt:516-527`): `WORK` holds a fixed look; `READ` cycles every
  2.2 s; `SCROLL` every 1.8 s; `CARET` every 2.6 s; `SWEEP` is a sine at 1.5 rad/s (period
  2π/1.5 ≈ 4.19 s); `DRIFT` is a slow sine at 0.9/1.3 rad/s (periods ≈ 6.98/4.83 s). Call
  waves run every 6 s while the call is younger than 30 s, then every 10 s; the first 2
  calls add a hop (`Dash.kt:559-563`).
- Frame pacing: quick changes every frame; slow life at **30 fps** (`slowFrame`,
  `SLOW_FRAME_NS = 1e9/30`) (`Dash.kt:350-354, 609-648`). `Busy` uses the same slow clock
  (`Kit.kt:111-114`); `DroidTheme` (`Theme.kt`) does not call `slowFrame`.
- **Reduced motion:** `rememberCalm()` is true when Android's `ANIMATOR_DURATION_SCALE == 0`
  (`Dash.kt:601-606`); in calm mode gestures are disabled, springs are at least critically
  damped with no bounce, the life layer is still, and a resting Dash sleeps until a target
  changes (`Dash.kt:225-257, 344-348, 357-362, 466-482`).

### 7.3 Reduced-motion and desktop motion rules

**Source facts about the gap:** Only Dash's calm mode and the page CSS
`prefers-reduced-motion` consult reduced motion; other Compose transitions do not check
Android's animator scale (`docs/audit/design_assets.md:974-978`).

**Windows decision:**

- Resolve reduced motion from the Windows system setting ("Show animations in Windows" →
  accessibility/visual effects) and expose it as `prefers-reduced-motion: reduce` to the
  WebView and as a JS flag. Honor `prefers-reduced-motion` in app CSS as well as pages.
- When reduced motion is on:
  - Dash runs in calm mode exactly as `Dash.kt:225-257, 344-348, 357-362, 466-482`
    (no gestures, no life layer, critically damped or eased changes);
  - `Busy` and `Spinner` show a static arc (source: `Busy` checks calm at `Kit.kt:112-114`;
    extend the same rule to `Spinner`);
  - page `.droid-rise` is disabled by the media query (`droid.css:229-232`); keep it;
  - screen transitions become short fades (≤ 120 ms) or instant cuts; sheets/dialogs
    fade ≤ 120 ms without slide; snackbars appear/disappear without slide;
  - `LevelBars` do not wobble (show static bars at the current level);
  - no motion is required to understand state (all state changes also update text).
- Motion tokens (derived from the source durations above):
  `--droid-motion-fast: 120ms`, `--droid-motion-short: 160ms`, `--droid-motion-medium: 220ms`,
  `--droid-motion-slide: 260ms`, `--droid-motion-screen: 300ms`, `--droid-motion-rise: 320ms`,
  `--droid-motion-snack: 200ms`, `--droid-motion-busy: 900ms`,
  `--droid-motion-shimmer: 1800ms`, `--droid-motion-bars: 600ms`,
  `--droid-motion-page-spin: 700ms`. Springs are parameterised by the stiffness/damping
  pairs above; CSS transitions use the source curves where defined (only the page rise
  curve is explicitly defined: `cubic-bezier(.2,.7,.2,1)`, `droid.css:230`; other UI fades
  are linear/eased tweens with no named curve in source — do not invent a curve and call it
  Android's).
- Haptics: Android fires `CONFIRM` on state-changing taps (`Theme.kt:172-177`); Windows
  desktop has no haptic equivalent in the UI layer. Provide immediate visual state change
  and, where appropriate, an accessible status announcement instead. Do not play sounds
  for haptics.

---

## 8. Empty, loading, error and busy states

### 8.1 State rules

- **Loading:** use `Busy` (periwinkle arc on lavender track) for work, buttons and in-page
  loading; use `Spinner` (muted 270° arc) for small inline loading such as doc loading
  (`Kit.kt:105-124`; `Components.kt:78-88`; design audit `docs/audit/design_assets.md:412-414`).
  Never show a blank screen while loading if a layout anchor (Dash, top bar) exists.
- **Empty:** quiet `muted` message (15–17 sp) and, where the owner can act, one `KitChip`
  or `NextStep` in periwinkle. Keep Dash's words as the headline.
- **Error:** `ic_error` + `danger` text, plain-language mapping when available, a retry pill
  and/or `Open Setup`; long errors expand on tap. Setup uses the bordered error card.
- **Disabled/busy buttons:** `NextStep` busy = `Lavender`/`CallText` + `Busy`; disabled =
  `raised`/`faint` (`Kit.kt:281-300`). No infinite spinner without an accompanying text
  label when it is the only content.
- **Reduced motion:** loading indicators become static arcs (§7.3) but the loading text
  stays.

### 8.2 Surface-by-surface inventory

| Surface / state | Condition | UI (visual) | Source |
|---|---|---|---|
| Home — first visit | no chats/tiles | `DashLine` BIG with `chat_hi_first` ("Hi! I'm Dash. What should I do?"); `KitLabel("Try saying")`; three starter `KitRow`s: "What's on my calendar?" (`ic_s_calendar`), "Set a 10-minute timer" (`ic_s_alarm`), "Quiet my phone till morning" (`ic_s_dnd`); tapping sends the full request | `Home.kt:120-127, 54-59`; `strings_chat.xml:156-166, 175-177` |
| Home — greeting / activity words | listening / needs you / preparing / has chats | text logic in `Home.kt:92-98`: "I'm listening…", "One thing needs you." / "%s things need you.", "Getting your day ready…", "Hi! What should I do?" | `Home.kt:92-98`; `strings_chat.xml:175-177` |
| Home — search empty | query with no matches | `bodyLarge` 17 `muted`, start padding 4, bottom 14: `chat_nothing_about` ("Nothing about “%1$s” yet."); `KitChip` "Ask me about “%1$s”" (fills the composer and switches to typing) | `Home.kt:104-110`; `MainActivity.kt:526`; `strings_chat.xml:185-188` |
| Home — search with matches | non-empty matches | `KitRow` + optional snippet (15 `muted`, 2 lines, matched text bold `text`) | `Home.kt:111-116` |
| Coming up sheet — empty | no pending items | `muted` text "Nothing now." horizontal 24 vertical 12 | `ComingUp.kt:97`; `strings_chat.xml:357` |
| Chat "now" — working with live steps | `live && steps non-empty`, no app | vertically scrollable `StepsList` padded 28/24/6 | `TurnScreen.kt:267-268, 491-514` |
| Chat "now" — working with live screen | live, waiting/made absent, screen frame exists | `RingedScreen` 4 dp `Ring`; tap toggles the "Do it myself" chip for 6 s | `TurnScreen.kt:243-255, 458-481, 166-168` |
| Chat "now" — `hands` (screen waits on the owner) | not live; screen held with an app and frame, no waiting/made/failed, and the agent's last outcome asks (`calls`) | optional answer-in-words text (`bodyLarge` 17/24 `muted`, start 98 end 24 bottom 10, max 3 lines) when the answer is not Dash's short answer; `ScreenBody` (ringed live screen) filling the body; `NextStep(chat_do_it_myself, onTakeOver, tag = "do_it_myself")` "Do it myself" above the bar; taking it sets `handoff` and opens Watch | `TurnScreen.kt:161-163, 256-262`; `MainActivity.kt:540` |
| Chat "now" — Watch ("Do it myself", owner's hands) | `watching` true, from the `hands` NextStep or the 6 s "Do it myself" chip while Dash works | `WatchScreen`: `DashLine(SMALL)` with `Feel.DRIVING` and "Connecting…" / "Nothing on my screen yet." (after 1.5 s connected with no frame) / "It's yours. Tap Done when you're finished."; ringed live screen in the body (touches forwarded to the hidden display); its own bar: keyboard side, solid `call` 48 dp Done pill, Back side; no composer; Back closes; Done closes, or after a hand-over sends "I'm done on your screen." as the owner's message | `WatchScreen.kt:97-158`; `MainActivity.kt:552-574, 589-591`; `strings_chat.xml:243-255, 261` |
| Chat "now" — waiting page | agent page with `--wait` | full page `WaitingPage` (`PageMode.SCREEN`) | `TurnScreen.kt:228-231, 569-580` |
| Chat "now" — app page | agent made page or prior app | `AppPage` fills with WebView page (`PageMode.SCREEN`); tapped button shows busy `NextStep` overlay at bottom | `TurnScreen.kt:236-242, 316-324, 522-544` |
| Chat "now" — nothing yet | live with no steps/app | empty body (Dash line + bar only) | `TurnScreen.kt:269` |
| Chat "now" — failed | status after last answer, not stopped | `FailedBody` 17/25 `muted` (start 98/end 24) + `NextStep`: `Open Setup` (if setup-fixable and helper not up) then quiet `Try again`; otherwise solid `Try again` | `TurnScreen.kt:137-145, 263, 272-278, 546-551` |
| Chat "now" — stopped | `STATUS_STOPPED` | quiet `Try again`; Dash words fallback "Okay, I stopped." | `TurnScreen.kt:278, 374-384`; `strings_chat.xml:121` |
| Chat "now" — words answer | no app/page and final answer is words | `WordsBody` Markdown 20/29 if < 320 chars else `bodyLarge`; optional "Back to the app" chip | `TurnScreen.kt:221-225, 557-567` |
| Chat "now" — short answer | short answer, no agent mood words | Dash says it in the speech bubble | `TurnScreen.kt:149-151`; `ChatScreen.kt:221-240` |
| Chat "now" — StepsSheet opened | tapping the grey sub-line / steps | Modal `ActionSheet` listing steps with done/current/note indicators; see §6.7 | `TurnScreen.kt:483-514` |
| Chat history — status row stopped | `text == STATUS_STOPPED` | `ic_stop_circle` 16 + 15/21 `muted` text, non-clickable | `ChatScreen.kt:422-448` |
| Chat history — status row failure | error status | `ic_error` 16 `danger` + 15/21 `danger` text, max 3 lines (tap expands); plain-language mapping with the original agent text revealed below in `bodySmall` `muted` (indent 24, top 6) when available; retry pill (`Pick` with 18 icon + `PickText`) or `Open Setup` + `Try again` pills (top 10, spacing 8) | `ChatScreen.kt:422-448` |
| Know — loading | notes not yet loaded | centred `Busy(24)` with 32 padding | `DocScreen.kt:152-163` |
| Know — empty | no notes | 15 `muted` text "Nothing yet. I keep notes myself as I work, and they show up here." (start 4, top 8) | `DocScreen.kt:152-163`; `strings_settings.xml:219-221`; `docs/audit/memory_pages_voice_notifications.md:137-143` |
| Know — error | read failed | `muted` error text, padding vertical 16 | `DocScreen.kt:152-163`; `strings_settings.xml:221` |
| Instructions / note editor — loading | `saved == null` | centred `Spinner(24)` | `DocScreen.kt:62-67, 105-110` |
| Instructions / note editor — error | read error | error text | `DocScreen.kt:62-67`; `docs/audit/memory_pages_voice_notifications.md:156-160` |
| Instructions / note editor — save state | dirty vs saved | Save pill enabled when dirty: `call`/`OnCall`; disabled `raised`/`faint`; labelLarge, r50, padding h16 v8; delete icon when allowed; discarding dirty changes opens a danger confirm | `DocScreen.kt:52-113`; `SettingsScreen.kt:58-68`; design audit `docs/audit/design_assets.md:602-608` |
| Setup maintenance — busy | `s.busy != null` | `bodyMedium` `muted` text + `LinearProgressIndicator` colour `ink`, track `raised`, clipped r2, top 8 | `SetupScreen.kt:173-178` |
| Setup maintenance — error | `s.error != null` | full-width r16 card, 1 dp `danger` @ .5 alpha border, padding 16; row: `ic_error` 18 `danger` + titleSmall `danger`; error text `bodySmall` `muted` top 8; dismiss text button right-aligned `text` | `SetupScreen.kt:179-188` |
| Setup maintenance — warning card | root/ADB hint | r16 1 dp hairline, padding 16; `ic_shield` 20 `muted`; `bodySmall` `muted`; optional divider + switch row (`protectDev`) | `SetupScreen.kt:190-212` |
| Setup first run — per-page | 11 pages | `Dots` progress; `DashLine(BIG, words.headline)` with per-page `Feel`; content at 102 left (24 provider form) and 24 right, top 14, spacing 12; bottom button area min height 340 dp reserved; primary `Big` 60 dp or `Choice` cards; quiet `Small` row 44; hidden `Big` reserves 72 dp | `SetupScreen.kt:266-478, 358-365, 398-441, 481, 500-522, 625-663`; design audit `docs/audit/design_assets.md:632-648` |
| Setup — maintenance loading progress | step progress | bar clipped r2, colour `call`, track `raised`, top 8 | `SetupScreen.kt:625-650` (compare `:176` uses `ink` for screen-level progress) |
| Voice missing | speech not downloaded | `ConfirmDialog` title/body `chat_need_voice_*`, primary "Download it" → Setup, dismiss "Type instead" with secondary action | `MainActivity.kt:447-449`; design audit `docs/audit/design_assets.md:649-651` |
| Voice match — speech not downloaded | `!setup.voice` | single `NavItem` `ic_voice_settings` ("Speech models" → Setup), tag `vm_speech` | `VoiceMatchScreen.kt:152-154`; `strings_settings.xml:142-143` |
| Voice match — model not downloaded | `!setup.voiceMatch` | row padding 16: `ic_voice` 22 `text`, title `bodyLarge` ("Voice match model"), detail `bodySmall` `muted` (model size), trailing text button "Download" (`text`, disabled while busy), tag `vm_download` | `VoiceMatchScreen.kt:155-166`; `strings_settings.xml:144-148` |
| Voice match — no voiceprint | `print == null` | single `NavItem` `ic_mic` ("Set up your voice", sentence count), tag `vm_enroll` | `VoiceMatchScreen.kt:185-188`; `strings_settings.xml:167` |
| Voice match — enrolled (`IDLE`) | `print != null` | rows: switch `ic_shield` on/off ("On the lock screen", `vm_enabled`), `ic_mic` "Try it" (`vm_try`), `ic_retry` "Set up again" (`vm_reenroll`), `ic_delete` "Delete voiceprint" (`vm_forget`, `danger`) with hairlines; if enabled and misses ≥ `MAX_MISSES`, muted paused plural; note `bodyMedium` `text`; busy `muted` text + r2 progress; clickable `danger` error; "What it checks" `SectionLabel` + `muted` plural | `VoiceMatchScreen.kt:189-220`; `strings_settings.xml:168-184` |
| Voice match — `ENROLL` | `mode == ENROLL` | `Card` r20 `surface`: `labelMedium` `muted` "Read this aloud · %1$d of %2$d"; sentence 22/30 `bodyLarge` (top 12); `Listening` with live transcript; "Cancel" text button `muted` end-aligned; making the voiceprint shows the working `Spinner` in the mic | `VoiceMatchScreen.kt:167-173, 225-250`; `strings_settings.xml:150-153` |
| Voice match — `TRY` | `mode == TRY` | `Card`: `labelMedium` `muted` "Say anything"; `Listening` shows a result in `text` ("Matches your voice · %1$s", "Doesn't match · %1$s, needs %2$s", "Too short to tell. Say a whole sentence."); "Done" text button `muted` end-aligned, tag `vm_done` | `VoiceMatchScreen.kt:174-184, 231-250`; `strings_settings.xml:154-161` |
| Voice match — delete confirm | `confirmForget` | danger `ConfirmDialog` ("Delete your voiceprint?", body "Voice match turns off, and requests from the lock screen need your fingerprint again.", confirm "Delete"); confirming calls `match.forget()` and clears the note | `VoiceMatchScreen.kt:138-141`; `strings_settings.xml:175-178` |
| Assistant — waiting page | page waiting on owner | `InlinePage(PageMode.FLOAT, maxHeight = 420.dp)` in 20 dp inset | `Assistant.kt:428-436` |
| Assistant — unlock to send | pending request on lock screen | `NextStep("Unlock to send")` | `Assistant.kt:455-461` |
| Snackbar / toast confirmations | transient | kit snack: "Not now: %1$s" with Undo (8 s); "Cancelled" (coming up cancelled); "Couldn't attach some files (100 MB max)" (some shared files not attached). "Didn't catch that" (voice heard nothing) uses an Android Toast, not the kit snack | `MainActivity.kt:214, 293, 326-331, 380, 442, 583-587`; `strings_chat.xml:5, 7, 257, 361`; design audit `docs/audit/design_assets.md:659-661` |
| Agent page — done state | answered or earlier turn | `html.droid-done` dims controls to .38 and disables pointer events; busy button shows check glyph | `droid.css:149-150, 219-224` |

**Voice match provenance and shared chrome:** the design audit did not read the Voice
match screen UI (`docs/audit/design_assets.md:1182-1183`); the Voice match rows above come
from a direct source read (`VoiceMatchScreen.kt:62-251`) and have no runtime capture yet.
Above every state is the `bodyMedium` `muted` intro line (padding 4/4/4/8,
`VoiceMatchScreen.kt:148-149`) on the standard `SubScreen` (`VoiceMatchScreen.kt:143-147`).
The Watch rows come from `WatchScreen.kt:97-158` and the host wiring in
`MainActivity.kt:552-574, 589-591`.

**Windows decision:** replace Android Toasts with either `KitSnack`-style snackbars or
native Windows notifications (whichever the notification architecture chooses), styled
with the snack palette; keep 8 s auto-dismiss for snackbars with Undo actions and honour
reduced motion.

---

## 9. Adaptive / responsive desktop layout rules

> This section is entirely **Windows decision** unless a line cites Android source. It
> exists because Android has no desktop layout: all screens are phone-width with
> `fillMaxWidth()` and fixed 20 dp gutters, and several surfaces hard-code portrait
> dimensions (`docs/audit/design_assets.md:299-302, 1163-1167`).

### 9.1 What cannot be copied verbatim

| Android behaviour | Why it does not work on a desktop window |
|---|---|
| Phone-width columns with 20 dp gutters (`Home.kt:99-101`; `SettingsScreen.kt:96`) | At 1200–2560 px the lines become unreadably long and controls stretch across the window |
| Fixed setup button block `BUTTONS = (64*4 + 10*4 + 44).dp` = 340 dp (`SetupScreen.kt:481`, button area `SetupScreen.kt:398-441`; design audit `docs/audit/design_assets.md:640-641`) | Consumes a large fraction of short windows; must become a flexible sticky footer |
| `LookPage` fixed top 192 dp/bottom 28 dp (`LookPage.kt:155-158`) | Hidden-display screenshot tool, not a user surface; do not port as a window layout |
| Assistant max heights 340 / 420 dp (`Assistant.kt:428-452`) | Fixed pixel heights assume a portrait phone; use proportions of the window with min/max clamps |
| Float page max height 62 % of screen (`FloatPage.kt:170-171`) | Percentage is fine; redefine against the app window's work area |
| Modal bottom sheets for every menu/dialog (`Components.kt:116-135`) | On a desktop, bottom sheets at the window edge are awkward with a mouse; become centred modals on medium+ widths |
| Swipe-to-dismiss / pull gestures (`Kit.kt:423-447`; `TurnScreen.kt:169-171`; `ChatScreen.kt:170-174`) | No touch screen on most Windows desktops; provide explicit buttons/menus (§6.10) |
| `statusBarsPadding` / `navigationBarsPadding` / `imePadding` | Replace with the Windows window chrome and WebView layout; no OS bars inside the client area |
| `enableEdgeToEdge()` (`MainActivity.kt:120`) | Windows uses a title bar/caption (§9.4) |

### 9.2 Window model and minimum sizes

- **Single main window** holds the app (sidebar + main area + optional pane). Secondary
  windows are limited to the floating page and the assistant panel (see §9.6); they follow
  the same tokens and breakpoints.
- **Recommended window defaults (Windows decision):**
  - Default size on first run: `1200 × 820` logical px (fit within the work area; if the
    screen is smaller, clamp to work area minus 40 px and centre).
  - Minimum size: `640 × 560` logical px. At 640 px width the compact layout is active
    (§9.3) with no horizontal scrolling; below 560 px height the main body scrolls and the
    composer stays pinned.
  - The window is resizable and maximisable; support Windows Snap (half-screen on 1920 =
    960 px, third-screen on 1920 = 640 px) — the minimum matches the third-screen width so
    the app remains usable in every Snap zone. This is a design assumption based on common
    display widths; validate on real Windows 10/11 machines in Phase 3.
- **Grid and measure tokens (Windows decision):**

  | Token | Value | Applies to |
  |---|---|---|
  | `--droid-gutter` | 20 px (16 px in compact) | page/list padding inside main surfaces (20 px matches Android) |
  | `--droid-measure-chat` | 760 px | chat now/history column content (Where, DashLine, list, composer) |
  | `--droid-measure-home` | 960 px | Home list and pinned grid |
  | `--droid-measure-settings` | 720 px | Settings, Account, Voice match, About, Licenses |
  | `--droid-measure-know` | 960 px (list + detail together) | Know / Instructions |
  | `--droid-measure-setup` | 520 px | Setup wizard and maintenance content column |
  | `--droid-measure-page` | 920 px | Agent page hosts in `full`/`screen` mode |
  | `--droid-sidebar-width` | 264 px (medium) / 288 px (expanded) / 300 px (wide) | left sidebar |
  | `--droid-pane-gap` | 24 px | gap between main column and right context pane |
  | `--droid-pane-right` | min 420 px, ideal 480–640 px | right context pane (live page/screen); at 1200 px Expanded with a 288 px sidebar the pane gets 912 − 440 − 24 = 448 px |

### 9.3 Breakpoints

Breakpoints are measured on the **client area width** of the window (excluding the native
title bar), in CSS px. They are exposed as media queries / `ResizeObserver` tokens:

| Name | Width | Sidebar | Main content | Right context pane | Settings/Know |
|---|---|---|---|---|---|
| **Compact** | **Below 900 px (including below 640 px, e.g. 320 CSS px at 200 % zoom)** | Hidden; opens as a left overlay drawer (300 px, `drawer` background, black 40 % scrim) via `Where` left `ic_menu` button; closes on selection, Esc, or scrim click | Fluid, gutter 16 px (below 360 px usable width, 12 px); content centered, max measure per surface | Never; pages render inline in the chat column as on Android | Single column: list → detail replaces list (push/pop), like Android; all controls remain reachable without horizontal scroll at 200 % zoom |
| **Medium** | 900–1199 px | Persistent 264 px, `drawer` background, 1 px `hairline` right border | Fluid, gutter 20 px, max measure per surface, centered in remaining area | Inline (no split) | Settings single 720 column; Know list → detail push/pop |
| **Expanded** | 1200–1599 px | Persistent 288 px | Chat content max 760 px centered; Home 960; Settings 720 | Optional split for chat "now" when a live page/screen exists: chat column (min 440 px) + page pane (min 420 px, flex; gap 24), so the split fits the 912 px main area at 1200 px (440 + 24 + 420 = 884 px ≤ 912 px; no horizontal scroll). Toggle "Focus" hides the pane; state persists per chat | Know becomes two-pane: note list 320 px + editor flex (min 420 px) |
| **Wide** | ≥ 1600 px | Persistent 300 px | Same measures centered with generous outer margins | Split on by default for live pages (chat 560 px + page flex, max page 920); assistant can dock right 420 px (§9.6) | Two-pane as expanded |

**Rules that apply at every breakpoint:**

1. **No horizontal page scroll** for app UI; only code blocks, tables and `pre` inside
   agent pages scroll horizontally (`droid.css:47, 49`). Long chat titles truncate with
   ellipsis (as `Kit.kt:182-183`).
2. **The four-row grammar stays in the main column** at every width: `Where` →
   `DashLine` → body → bar. A split layout puts the *page/app surface* in the right pane
   but keeps `Where`, `DashLine` and the composer in the chat column. The right pane
   carries its own slim header (page title + close/focus button) styled with `sheet`/`bg`
   and `hairline`.
3. **Content is centered, not stretched**, when the main column is wider than its
   measure: `margin-inline: auto`; `Where`'s title/actions align to the column edges, while
   the bar and body share the same max width so the bar never spans a 2000 px window.
   Background (`bg`) spans the full window.
4. **The composer/bar is anchored to the bottom of the main column** (not the window
   edge) with the Android padding (h16, top 6, bottom 12) plus a 16 px bottom safe margin
   from the window edge; the body scrolls underneath a `bg`-to-transparent fade where the
   Android design has one (history 96 dp fade, `ChatScreen.kt:208-210`).
5. **The pinned action** (`NextStep`, setup footer) sits above the bar/footer within the
   same measure, never full-window width.
6. **Sidebar scrolls independently** from the main area; each has its own scrollbar.

### 9.4 Shell regions

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Native Windows title bar (app name "Droid"; caption buttons at right)   │
├───────────────┬──────────────────────────────────┬───────────────────────┤
│ Sidebar       │ Main column                      │ Right context pane    │
│ (drawer bg)   │ (bg)                             │ (optional, sheet/bg)  │
│               │ ┌ Where ───────────────────────┐ │ ┌ page header ──────┐ │
│ Home          │ │ DashLine                     │ │ │ agent page /      │ │
│ chats list    │ │ body (max measure, centered) │ │ │ live screen /     │ │
│ (Needs you,   │ │ ...                          │ │ │ steps             │ │
│ Coming up,    │ │ NextStep (above bar)         │ │ │                   │ │
│ Pinned,       │ │ Composer / TalkBar           │ │ └───────────────────┘ │
│ Recent)       │ └──────────────────────────────┘ │                       │
│ Settings ⚙    │                                  │                       │
└───────────────┴──────────────────────────────────┴───────────────────────┘
```

- **Title bar:** use the native Windows title bar for v1 (simplest, accessible, respects
  Windows themes and Snap); set the window background to `bg` and the title-bar theme to
  match light/dark (`ThemeMode` resolved, `Theme.kt:134-139`). Do not draw Android status
  bar or navigation bar. If a custom title bar is adopted later, use a 32 px caption height
  and 46 px caption-button hit areas as the Windows convention (not verified against
  Microsoft guidance in Phase 0 — validate in Phase 3), colour `bg`, with a 1 px `hairline`
  bottom border.
- **Sidebar (Windows decision):** new desktop surface; built from existing tokens.
  - Background `drawer` (`#F7F7F7` light / `#171717` dark; `Theme.kt:45, 69, 80`), 1 px
    `hairline` right border, width per breakpoint (§9.3).
  - Top: app mark `ic_logo` 24 px tinted `call` + wordmark text `titleMedium` 17 SemiBold
    (the Android app has no sidebar; this is the desktop navigation home for the same
    screens: Home, History, Settings, Account, Know, Setup, About, Licenses).
  - Search entry: reuse `SearchRow` styling (48 px pill, r24, `surface`; `ic_search`
    leading) that focuses the existing Home search state (`Home.kt:212-229`).
  - Chat list: reuse `KitRow` (`Kit.kt:398-421`) and the Home sections in order — Needs
    you, Coming up, Pinned, Recent (`Home.kt:128-155`); selection uses `raised` background
    (Windows equivalent of Android's pressed/selected row token, `Theme.kt:48`); `NotNow`
    becomes an explicit menu action (`Kit.kt:423-447`; §6.10). Pinned tiles stay as the
    Home body's 3-column (responsive) grid rather than in the sidebar.
  - Bottom: "Settings" row (`ic_settings`) and version text in `faint`.
  - Compact: the sidebar is an overlay drawer above a scrim (`rgba(0,0,0,.40)`,
    Windows decision) opened from a `ic_menu` button placed at the `Where` left slot on
    top-level screens; it does not push the main column.
- **Right context pane (Windows decision):** optional at expanded/wide; shows the live
  agent page or live screen for the current turn (`PageMode.SCREEN` / `RingedScreen`,
  `TurnScreen.kt:236-255, 522-544`), or `StepsSheet` content when the owner clicks the
  sub-line, or the History view when opened from the chat. Background `bg` or `sheet`,
  1 px `hairline` left border; header 48 px with page title `titleMedium` and a close icon
  (`IconBtn` 40/20); the page body uses `--droid-measure-page` max width. When the pane is
  open in a split view, the chat's inline app area is replaced by a summary chip ("Working
  in the pane", `KitChip`) so the page is not duplicated. If the app's window is resized
  below 1200 px, the pane collapses and the page returns inline without losing page state.
  The isolated page WebView (created by Rust in its own WebView2 environment, separate from
  the UI WebView) is never moved in the React DOM or recreated: the host repositions/resizes
  the existing WebView across the breakpoint (bounds/visibility), preserving its state.
- **Full-window surfaces:** `PageActivity` becomes a full-window surface (in-app route)
  with the 56 px header and `PageComposer`, content capped at `--droid-measure-page`
  centered; `FloatPage` becomes a secondary window or in-app floating card (§9.6).

### 9.5 Screen-by-screen responsive layouts

| Screen | Compact (below 900, including below 640) | Medium (900–1199) | Expanded / Wide (≥1200) |
|---|---|---|---|
| **Home** | Single column, sidebar in drawer; pinned grid 3 columns (`Home.kt:169-181`), starter rows full width, gutter 16 | Sidebar persistent; content max 960 px centered; pinned grid 4 columns (`repeat(auto-fill, minmax(180px, 1fr))`, max 4) | Content max 960; pinned grid up to 5 columns (min tile width 180 px, gap 10 px); lists keep 960 measure |
| **Chat "now"** | Four rows; live page inline as `FillPage` (`TurnScreen.kt:522-544`); StepsSheet modal; pull gestures replaced by History button | Same; content max 760 centered | Chat column min 440 / max 760; live page or steps open in the right pane (≥ 1200) with a "Focus" toggle; Dash line remains above the chat column |
| **Take Control / Live Workspace** | Windows replaces Android Watch with input-free **Take Control** and a **read-only Live Workspace**: same four-row shell without the composer; `DashLine(SMALL)` and read-only target frames/status; a prominent Take Control control (agent CUA calls blocked/cancelled; Droid injects no input while the user drives); no Android keyboard/Done/Back bar; Back/Esc returns to chat | Same, centered at 760 measure; read-only frames letterboxed to fit | Same, centered at 760 measure; Live Workspace may dock in the right context pane; no horizontal scroll |
| **History** | Full column view with `Where` back; turn cards width fluid; attachments `FlowRow` | Content max 760 centered; bottom-pinned "Back to now" becomes a top/edge `KitChip` button (no floating overlay needed with a dedicated History route) | Same 760 measure in main column; opens in the right pane when a chat is visible in a split view (optional) |
| **Settings family** | Single 720 column; sub-screens push; bottom 16 + safe area | Single 720 column centered | Same 720 column; optional right pane not used; Settings stays a focused form (Android is a single list, `SettingsScreen.kt:74-156`) |
| **Account** | Engine cards stack full width (`SettingsScreen.kt:259-285`); thinking pills wrap | Max 720 centered; engine cards same full-width rows; thinking pills rows of 4 | Max 720 centered; same components; do not turn engine cards into a 2×2 grid unless tested (identity keeps full-width rows) |
| **Know** | List → detail push/pop (`DocScreen.kt:123-139`) | Same push/pop | Two-pane: list 320 px + editor flex (min 420 px), both within 960 measure |
| **Setup first run** | Content column max 520 px centered; `Dots` + Dash headline; fixed 340 dp button block becomes a **sticky footer** within the column when it fits: primary 60 px, up to four `Choice` cards stacked (Pi, Free, ChatGPT, Claude; `SetupScreen.kt:416-419`), quiet row 44 px, spacing 10, padding 16 bottom; body scrolls behind. At short viewport heights (e.g. 200% zoom), the footer itself scrolls or its choice cards move into the scrolling body so every control stays reachable | Same, 520 centered; footer pinned within main column when it fits, otherwise scrolls/moves into body at short heights | Same; footer max-width 520 centered; no wider variant (wizard content reads best at phone width); same short-height fallback |
| **Setup maintenance** | 520 column; step rows (`SetupScreen.kt:625-650`) keep trailing actions wrapped below at narrow width (min 640 window) | 520 centered | 520 centered; error/warning cards full column width |
| **About / Licenses** | 720 column; about headline `headlineSmall` (24/32) | 720 centered | 720 centered |
| **Assistant panel** | Bottom sheet over the app area: full width, top corners radius 28, max height 75 % of window, scrim black at .55 (`Assistant.kt:342-345, 375-387`) | Floating sheet anchored bottom-centre 16 px above the window edge: max width 560 px, max height 70 %, radius 28 on all corners, `bg`, shadow 16, scrim black .55 | At wide (≥ 1600) may dock as a right-side panel 420 px wide, full height minus 16 px margins, radius 28, `bg`, shadow 16, no scrim; otherwise the same floating sheet. Keep the 36×4 grabber and 40 px header (`Assistant.kt:391-400`) |
| **Full page** | Full window route; header 56; page capped at 920; `PageComposer` max 920 | Same | Same; on wide screens the page is centered at 920 with `bg` around |
| **Float page** | In-app bottom card over the main area: width `calc(100% - 16px)` (Android 8 px side margins, `FloatPage.kt:167-171`), max height 62 % of window, top radius 28, `sheet`, shadow 16, `DashMini` 56 peeking above the card (`FloatPage.kt:167-184`) | Secondary window recommended (always-on-top optional, Windows decision) default 480×560 logical px, min 360×320, max height 62 % of the work area, same card styling with 8 px margins; or in-app card if secondary window is disabled | Secondary window default 560×640, max height 62 % of work area; same styling; never exceed `--droid-measure-page` (920 px) content width |
| **LookPage** | Not a user-facing surface (hidden display for `droid look`); on Windows it is an automation/screenshot target only if the feature is ported, with the same mock layout (`LookPage.kt:58-77`) | — | — |

### 9.6 Sheets, dialogs, menus and assistant on desktop (Windows decision)

- **Below 900 px:** keep Android's bottom-sheet presentation: anchored to the bottom of
  the main area/window, top radius 28, `sheet` background, 36×4 `hairline` grabber, shadow
  16, width `min(100%, 560px)` centred, max height 80 % of the window; scrim black 40 %.
- **At 900 px and above:** present the same components (`ActionSheet`, `ConfirmDialog`,
  `TextDialog`, `ComingUpSheet`, `StepsSheet`, chat menu, message sheet, language sheet)
  as **centred modal dialogs**:
  - max width 440 px for `ConfirmDialog`, `TextDialog`, `ComingUpSheet`, chat menu, message
    sheet, language sheet; 520 px for `StepsSheet`;
  - radius 28, background `sheet`, shadow 16, no drag handle (omit the 36×4 grabber),
    title row styled as `ActionSheet` title (15 SemiBold `muted`, horizontal 24); content
    scrolls inside with max height 80 % of the window; same inner paddings (20 px rows,
    bottom 12);
  - `ConfirmDialog` keeps the 60 px pill confirm (`SheetButton`) and 56 px dismiss text;
    `TextDialog` keeps the selected r18 field and 60 px confirm (`Components.kt:146-186`);
  - scrim `rgba(0,0,0,.40)` covering the main area; Esc and scrim click dismiss (same as
    Android `onDismissRequest`), Enter activates the focused default button;
  - focus is trapped inside the dialog while open and returned to the trigger on close
    (Windows accessibility rule).
- **Popover menus** (dropdowns such as the model picker, `SettingsScreen.kt:414-447`):
  render as a 280 px wide r18 `sheet` menu beneath the trigger with shadow 16 (Android
  uses a dropdown sheet r18 width 280, rows padding 16×10 with check; design audit
  `docs/audit/design_assets.md:596-601`).
- **Command list:** stays a card above the composer, capped at the composer's measure
  (760 px in chat), as on Android (`ChatScreen.kt:560-601`).

### 9.7 Composer and keyboard model on desktop (Windows decision)

- Physical keyboard is the primary input; the composer still supports all three Android
  states (rest `TalkBar`, listening `ListenBar`, typing `Composer`; `ChatScreen.kt:480-553`).
- **Default on desktop:** open the chat at the typing `Composer` state if voice is
  unavailable or disabled, otherwise keep `TalkBar` with the centre label "Tap to talk"
  replaced by "Click to talk" (or keep the exact Android string for identity; the copy
  decision is OD-3 in §11). The keyboard shortcut `Ctrl+K` / typing `/` focuses the
  composer (Windows addition; `/` opens `CommandList`, `ChatScreen.kt:560-601`).
- `Enter` sends and `Shift+Enter` inserts a newline, exactly as the Android hardware
  keyboard handler does (`ChatScreen.kt:539-545`).
- **Voice:** push-to-talk button (click to start/stop) remains; no hold-to-talk requirement
  for mouse/touchpad. Listening stops on `ListenBar` click (`Kit.kt:327-339`).
- **IMEs/IME inset:** WebView2 handles text input natively; no `imePadding` needed; keep
  the composer above the window bottom with a 16 px margin.
- **Attachments:** attach button opens the Android action sheet's items (camera, photos,
  files, `ChatScreen.kt:632-642`) as a menu; Windows file pickers replace SAF; drag-and-drop
  onto the composer attaches files (Windows addition; use the same attachment previews
  and chip, §6.8).
- **Context:** if the page shown in the split pane is the chat's own app, sending still
  reads the page's `_state()` (`docs/audit/ui_navigation_chat.md:57-60`).

### 9.8 Density, DPI, scaling, persistence

- **DPI:** WebView2 is DPI-aware; all CSS values are logical px. Verify at 100 %, 125 %,
  150 %, 175 % and 200 % at 1920×1080 and 2560×1440. Vector icons and Dash remain crisp;
  raster thumbnails use `Thumb`-equivalent decoding at the display size
  (`Components.kt:226-236`).
- **Minimum readable size:** do not shrink type below source values to fit more content;
  scroll instead. Zoom (Ctrl+=/−) scales everything uniformly.
- **Persist per window:** size, position, maximised state, sidebar width (if resizable —
  default fixed per breakpoint), split-pane preference, selected chat, scroll positions
  and theme (`ThemeMode.SYSTEM|LIGHT|DARK`, `Prefs.kt:10, 109, 164-170`). Android already
  preserves per-screen state while another is on top via `rememberSaveableStateHolder`
  (`MainActivity.kt:464-466`); mirror that across desktop navigation.
- **Multi-monitor:** restore to the monitor where the window was; clamp if disconnected
  (Windows normal behaviour; Tauri window-state plugin is a Phase 2 implementation
  choice, not verified here).
- **Window title:** "Droid" or the current chat/app name — Android window title is not a
  design token; use `Droid` + current screen/chat name (Windows decision).

### 9.9 Accessibility and input rules (Windows decision)

- Every interactive element is reachable by Tab in visual order; `Where`'s left button is
  first; the sidebar follows; the composer is reachable by shortcut (§9.7).
- Roles: list rows are buttons/links; switches are native switches; `Segmented` uses a
  radio-group role; `Pick` uses toggle-button/pressed state; selected tab/option exposes
  `aria-selected`/`aria-pressed`.
- Announce dynamic content: `DashLine` words and sub-line (`aria-live="polite"` for the
  sub-line/steps, polite for new answers), errors as `role="alert"`, busy indicators with
  `aria-busy`. Android sets content descriptions and semantics on the same elements
  (`Kit.kt:218, 344`; `Kit.kt:440`).
- Respect Windows high-contrast/forced-colors: keep focus outlines and borders visible by
  using `SystemColor`/`Highlight` fallbacks for the focus ring and text when
  `forced-colors: active` (addition; tokens remain the default).
- Zoom/reflow at 200 % should not lose functionality (WCAG reflow): the layout switches to
  the compact rules when the effective CSS viewport crosses the 900 px breakpoint.
- The three pointer/gesture substitutions from §6.10 apply everywhere: explicit History
  button, explicit "Not now" action, right-click context menus.

### 9.10 Permission, workspace, and desktop-control surfaces (Windows decision)

These new surfaces use the existing Droid tokens/components (rows, dialogs, chips, `call`/`danger`, `sheet`/`bg`, `hairline`) and are not a new visual language:

- **Permission & Approval settings:** global mode selector (Full Access / Ask) with a clear description of the difference; **Add Workspace Folder** picker/list with read-only or read/write and scope; **Allowed Applications** list with add-from-picker/running-window, per-app allowed actions, and scope; active temporary task grants with expiry/remove; effective-state indicator visible in chat/status.
- **Approval dialog:** always shows action, target application/file/destination, why the agent needs it, expected consequences/risks, and expiry; allow once / deny / cancel task; never mimics a Windows UAC prompt; focus-safe, keyboard accessible, descriptive for screen readers.
- **Foreground approval:** distinct high-contrast treatment, audible notification before focus change, explicit warning that focus/real cursor/keyboard may change briefly and restoration is best effort; same descriptive elements.
- **Desktop-control status:** shows the active lease owner, waiting queue, target app/window, background vs foreground mode, and runtime state without revealing driver paths/pipes to the agent. **Take Control** is input-free and stops agent scheduling; **Live Workspace** is read-only; **Emergency Stop** is prominent in the window/tray and may have an optional user-enabled keyboard shortcut. The four-edge indicator reflects idle / background-working / awaiting-approval / foreground-active / Take Control / stopped without claiming confirmed effects or security authority.
- **Memory compatibility surfaces:** the existing "What I know about you" screen keeps its source strings/empty/loading/error states; a Pi-compatible memory adapter feeds the same single store (no second notes UI/database).

---

## 10. Reference screenshots, assets and capture guidance

### 10.1 Reference asset inventory (`docs/readme/` in the Android reference)

Read from the reference via `ls`, `file` and PIL in the design audit
(`docs/audit/design_assets.md:1012-1028`):

| Reference path (under `<android-reference>/`) | Dimensions / format | What it is | Reference README (`phoneagent/README.md`) |
|---|---|---|---|
| `docs/readme/screens.png` | 1600×1080 PNG, 8-bit RGBA | Light-theme marketing composite: three phone frames on a black canvas with headings "Just ask", "It uses your apps", "Answers you can use" | `phoneagent/README.md:45-46` |
| `docs/readme/screens-dark.png` | 1600×1080 PNG, 8-bit RGBA | README dark-mode variant; **only the heading band differs; all three phone screens are the light theme** (§10.2) | `phoneagent/README.md:45` |
| `docs/readme/demo.webp` | 900×900 animated WebP, 514 frames, RGBA | Light demo animation (dentist new-patient form flow; alt text describes it) | `phoneagent/README.md:52-53` |
| `docs/readme/demo-dark.webp` | 900×900 animated WebP, 513 frames, RGBA | Dark demo variant (sampled frame 0 corner `(0,0,0)` at (100,100); frame 50 interior `(12,16,21)`); the sampled value differs from dark `bg` `#101010`, so it is not analysed as a verified theme reference (§10.2) | `phoneagent/README.md:52` |
| `docs/readme/logo.png` | 503×152 PNG RGBA | Wordmark (light); centre pixel `(94,99,223)` | `phoneagent/README.md:3-4` |
| `docs/readme/logo-dark.png` | 503×152 PNG RGBA | Wordmark (dark); centre pixel `(240,246,252)` | `phoneagent/README.md:3-4` |
| `docs/readme/download.png` | 570×104 PNG RGBA | Download badge | `phoneagent/README.md:20` |
| `docs/readme/social-preview.png` | 1280×640 PNG RGB | Social preview; not referenced in README | — |

Android design assets, for completeness:

- `app/src/main/res/drawable/` — 66 XML vectors (§5.1).
- `app/src/main/assets/page/{droid.css,droid.js,icons.woff2,icons-LICENSE.txt,marked.min.js}`.
- `app/src/main/assets/about.md`, `app/src/main/assets/licenses/*.txt`.

### 10.2 Critical caveat: no verified dark-theme UI screenshot exists

Pixel verification recorded in the design audit (`docs/audit/design_assets.md:1031-1080`):

- `screens.png` vs `screens-dark.png` diff bounding box: `(171, 0, 1582, 49)` — every
  differing pixel lies in the top 50 px heading strip; sampled differing pixels: 2186.
- Sample pairs: dark `(300,700) = (255,255,255)` = light; dark `(900,700) = (255,255,255)` =
  light; dark `(1500,700) = (232,232,232)` = light; several heading/background samples
  identical.
- `logo.png` vs `logo-dark.png` differ as expected: centre `(94,99,223)` vs
  `(240,246,252)`.

**Consequence:** `screens-dark.png` is **not** a dark-theme UI reference. The dark demo
animation (`docs/readme/demo-dark.webp`, §10.1) does contain dark pixels (recorded frame 50
interior `(12,16,21)`), but that sampled value differs from dark `bg` `#101010`
(`Theme.kt:69`) and the animation has not been analysed as a theme reference; treat it as
marketing art, not a verified dark-theme UI reference. Dark-theme token values are defined
in source (`Theme.kt:67-87, 134-170`). Everything beyond Home, Chat working and Chat answer
— and any dark-theme UI — must be captured from a running Android build or compared
directly with source constants before Windows pixel sign-off
(`docs/audit/design_assets.md:1101-1105`).

### 10.3 What the three marketing phone screens show

Observed from `docs/readme/screens.png` in the design audit
(`docs/audit/design_assets.md:1082-1099`):

- **Left phone — Home (light):** search icon top-left, gear top-right; Dash + lavender
  bubble "Hi! What should I do?"; muted "Recent" label; four rows with app icons and
  titles ("Dinner for four", "Ready for a trip", "Order my usual", "Pick a weekend"); bottom
  lavender pill with keyboard, periwinkle mic disc, "Tap to talk", plus icon. Note: the
  rows are marketing mock-ups, not a literal capture of every runtime state.
- **Middle phone — Chat working (light):** back arrow, title "Split the Tahoe trip", grey
  "■ Stop" pill; Dash + bubble "One sec."; grey sub-line with spinner "Reading the Tahoe
  crew chat · 7s ›"; live phone screen framed with a 4 dp periwinkle ring (WhatsApp
  inside); bottom lavender TalkBar.
- **Right phone — Chat answer (light):** back arrow, title "Tahoe split", more icon; Dash +
  bubble "Done! Only Sam owes you now."; "3 steps · 9s ›"; page with small "Sam owes you",
  large "$206.62" (`.hero .big`), item rows with circular letter avatars and values, "Who
  paid what" label, item rows, gradient-faded lower rows, full-width periwinkle "Ask Sam to
  pay" button; bottom TalkBar.

### 10.4 Capture matrix required before Windows pixel sign-off

Source: design audit `docs/audit/design_assets.md:1101-1145`, expanded for the desktop
layout in §9. Capture from a running Android build (synthetic data) and from the Windows
build; compare side by side at the same logical sizes.

1. **Theme × surface matrix (must, light and dark, plus System resolution):** Home, Chat
   working, Chat answer, Settings, Setup first run, assistant panel, a sheet and a dialog.
2. **Home:** first visit (Dash + starter list); Needs-you list (including swipe "Not now"
   / desktop menu equivalent); Coming up list; pinned grid (3 columns on Android, 3–5 on
   Windows); search with query/results; search no-results with the "Ask me about" chip;
   listening state (`ListenBar` + big heard bubble); snackbar with Undo.
3. **Chat "now":** working with live `StepsList`; working with Dash-framed live screen and
   "Do it myself" chip; waiting page; app page with "Going" overlay; `hands` state (held
   screen waiting on the owner, "Do it myself" NextStep); **Android reference-only:** Watch
   screen ("Do it myself": connecting / nothing-yet / yours words, framed live screen,
   keyboard/Done/Back bar); **Windows captures:** input-free **Take Control** state (stop
   control visible, no keyboard/Done/Back bar) and **read-only Live Workspace** (target
   identity, delivery mode, state/effect/refusal indicators); answer-in-words short (20/29)
   and long; failed (Open Setup + quiet Try again); stopped; held-screen line; coming-up
   line; StepsSheet; nothing-yet state.
4. **Composer:** rest, typeOnly, listening, typing empty/non-empty, attachments (screen,
   image, file chip, big previews), command list (`/`), hardware-keyboard Enter/Shift+Enter
   behaviour (Windows).
5. **History:** time labels; collapsed and expanded turn with still + timeline; user
   bubbles with each attachment type; PageStill (HTML answer) + gradient; PageLine;
   WakeLine; StatusRow error/retry/setup; message sheet; select-text sheet; "Back to now".
6. **Settings family:** Settings main (update banner, switches, segmented theme); Account
   (engine cards picked/unpicked/unusable/badge, model dropdown, thinking pills);
   Know/Instructions (loading, empty, error, editing, save state); Voice match (speech not
   downloaded, model not downloaded, no voiceprint, enrolled rows with enabled/disabled
   states, ENROLL reading-aloud card, TRY listening/result, paused misses, note, busy
   progress, error, delete confirm); About; Licenses; LanguageSheet.
7. **Setup:** **Android reference-only captures:** maintenance screen root/ADB variants,
   Wireless-debugging pairing steps, secure settings, manual port; **Windows captures:**
   first-run pages HELLO, CONNECT (Windows provider/runtime setup, no root/ADB),
   PICK, WAIT, PI_PROVIDER, FIX, READY, plus step states/progress bar/error cards/provider
   form/maintenance verification (no root/ADB/Linux screens).
8. **Sheets/dialogs:** ActionSheet (with/without title), ConfirmDialog normal/danger,
   TextDialog, AttachSheet, chat menu, ComingUpSheet (empty + items), LanguageSheet,
   DropdownMenu, StepsSheet — on Windows also at compact (bottom sheet) and medium+
   (centred modal) presentations.
9. **Secondary surfaces:** Assistant panel (listening, working, waiting page, answer words,
   answer HTML, keyboard mode, screen chip/camera chip, frame overlay); full page (normal,
   "Your turn", footer pinned); FloatPage over an app; ScreenWindow still; `RingedScreen`
   at several widths.
10. **Brand assets:** launcher/adaptive icon, splash (`ic_splash`), status icon
    `ic_notify`, Dash mark `ic_logo`, the three marketing screens, the demo animations for
    timing/feel of Dash and flows.
11. **Windows-specific captures (no Android equivalent):** window chrome/title bar,
    min/default/max sizes, sidebar expanded/collapsed, compact drawer, split pane,
    keyboard focus ring, pointer hover, high-DPI rendering at 100/125/150/200 %, resizing
    across every breakpoint, long-text wrapping, empty/long chat titles, Windows file
    picker and drag-and-drop states.
12. **Desktop width set for every primary layout:** capture each of Compact (e.g. 768×720),
    Medium (1024×768), Expanded (1280×860), Wide (1920×1080), in light and dark, plus
    150 % DPI for at least Home, Chat, Settings and Full page.

### 10.5 Capture procedure and storage/privacy rules

1. **Phase 0 cannot capture them.** No build was run, no emulator/device was used, and the
   Android reference is read-only (`docs/audit/design_assets.md:15-23`; §0.2). Captures are
   a Phase 3 acceptance artefact.
2. **Android reference captures:** run the reference build on an Android 12+ device or
   emulator (the app is Android 12+ / API 31 only, `docs/audit/starting_state.md:14-16`)
   with synthetic data only; capture the surface at the phone's native density; record
   device width in dp and theme; never use real chats, API keys, personal screenshots or
   private data (the new repository is public and must never contain personal data).
3. **Windows captures:** capture from the Windows build at logical sizes listed in §10.4.
   Tauri's official WebDriver CI recipe (`tauri-driver` + `msedgedriver-tool`) is feasible
   on hosted `windows-2025` runners for automated app-level WebView tests
   (`docs/audit/windows_platform_ci.md:23, 168`), but real CUA/GUI automation and
   interactive desktop checks need an interactive console or RDP session
   (`docs/audit/windows_platform_ci.md:23`). Use automated captures where they work, and
   manual captures at 100/125/150/200 % DPI on a real Windows 10/11 machine for the
   visual sign-off. Screenshot tooling choices are not verified in Phase 0.
4. **Where to store:** keep reference captures out of the public repo until licensing and
   privacy are confirmed (the reference art is part of a GPL-3.0 app, `docs/audit/licensing.md:12`;
   marketing images may contain mock-up content). If captures are committed later, use
   synthetic data only and a dedicated folder such as `docs/design/captures/` (proposed
   path; not created in Phase 0), with a naming convention like
   `<surface>_<theme>_<width>x<height>_<dpi>.png` (e.g.
   `chat-working_dark_1280x860_100.png`). Record for each: source commit SHA, device/OS,
   logical width, DPI, theme, and data set used.
5. **Comparison method:** for each surface, verify colours by sampling the rendered
   screenshot against the token hex values in §2 (allowing for antialiasing at edges),
   verify component geometry against §4 and §6, and verify the absence of horizontal
   scrolling and clipped controls at every breakpoint. Treat the marketing composite as a
   look/composition reference, not a pixel-perfect runtime snapshot
   (`docs/audit/design_assets.md:1180-1181`).

### 10.6 Visual verification checklist

- [ ] Exact palette values in both themes match §2.2/§2.3; no pure black/white dark
      surfaces.
- [ ] Lavender computed from `call` over `bg`, not hard-coded approximations.
- [ ] Periwinkle only where Dash/next step/picked; danger only for errors/destructive;
      success only for completed pairing.
- [ ] Type sizes/weights/line-heights match §3 for each component in the capture surface.
- [ ] Radii and control heights match §4.2/§4.3 (40/44/48/56/60/64 px controls preserved).
- [ ] Elevation appears only on snack, command card, floating chips, float page and
      desktop dialogs (§4.4, §9.6).
- [ ] Dash colours, proportions and expressions match `Dash.kt`; reduced motion behaves as
      §7.3.
- [ ] Empty/loading/error states match §8.
- [ ] Responsive checks at 640, 900, 1200 and 1600 px breakpoints; no horizontal scroll;
      content centred at measures; sidebar/drawer, split pane, dialogs and composer behave
      as §9.
- [ ] Keyboard focus visible on every interactive control; hover, context menus and
      gesture replacements work (§6.10, §9.9).
- [ ] Agent pages match `droid.css` at inline/screen/full/float modes, including footer
      pinning, `.tiles` grid, `.hero`, `.item` and icon font (`droid.css:1-232`).
- [ ] Contrast ratios computed in Phase 3 for the tokens flagged in §2.9 and any failures
      documented or resolved with owner approval.

---

## 11. Open decisions, gaps and assumptions

| ID | Issue | Evidence | Proposed default in this document | Needs |
|---|---|---|---|---|
| OD-1 | **No app font is bundled.** Android reads the device font `/product/fonts/GoogleSansFlex-Regular.ttf` or falls back; pages serve the same file at `/_droid/font.ttf` | `Theme.kt:99-109`; `PageView.kt:354, 408`; design audit `docs/audit/design_assets.md:1152-1156` | Use CSS font stack with Segoe UI Variable/Segoe UI fallback (or another permitted, redistributable font with license/attribution); never bundle Google Sans Flex; serve selected font at `/_droid/font.ttf` | Owner / design decision before pixel sign-off; no Google Sans Flex packaging |
| OD-2 | **Switch/check colour inconsistency:** kit code uses periwinkle when on (`Kit.kt:453-459`); kit header and page CSS say ink (`Kit.kt:87`; `droid.css:127-131`) | design audit `docs/audit/design_assets.md:988-995` | Follow Compose kit code for app; keep page CSS verbatim for agent pages | Owner sign-off |
| OD-3 | **Desktop default input mode and copy:** Android's bar says "Tap to talk" / "Tap to type" (`strings_chat.xml`, `Kit.kt:317-318`) | `ChatScreen.kt:500-503`; `Kit.kt:307-323` | Keep the exact Android strings for identity initially; offer keyboard focus shortcut for typing; revisit copy ("Click to talk") if usability testing requires | Product decision |
| OD-4 | **No verified dark-theme UI screenshots and no runtime screenshots for most surfaces** (`screens-dark.png` is light; `demo-dark.webp` sampled only, §10.2) | design audit `docs/audit/design_assets.md:1101-1105`; §10.1-10.2 | Capture matrix in §10.4 before pixel sign-off | Phase 3 capture pass |
| OD-5 | **No `dash.js` in repository**; Dash must be ported from `Dash.kt` Canvas code | `Dash.kt:68-71`, design audit `docs/audit/design_assets.md:1157-1159` | Port the Canvas renderer faithfully; no substitute character | Implementation spike in Phase 3 |
| OD-6 | **No desktop layout in Android**; fixed phone dimensions in Setup (340 dp), LookPage (192 dp), Assistant (340/420 dp), FloatPage (62 % height) | design audit `docs/audit/design_assets.md:1163-1167` | Adopt §9 rules (min 640×560, breakpoints 900/1200/1600, measures, centred dialogs, sidebar) | Owner review; validate on Windows 10/11 |
| OD-7 | **Hover/focus/disabled pointer visuals undefined in Android** | design audit `docs/audit/design_assets.md:1173-1176` | Adopt §6.10/§9.9 rules (focus ring `call` 2 px, hover one surface step, explicit gesture replacements) | Phase 3 design review |
| OD-8 | **Contrast ratios not computed** | design audit `docs/audit/design_assets.md:1177-1179` | Compute in Phase 3; treat `faint` as non-essential text until then | Accessibility check |
| OD-9 | **Icon/font licensing:** Material Symbols Apache-2.0 per app notices; upstream NOTICE not fetched; `icons-LICENSE.txt` is only the Apache text | design audit `docs/audit/design_assets.md:1160-1162`; `docs/audit/licensing.md:19, 89` | Ship attribution/NOTICE with the Windows build; verify before redistribution | Licensing report / legal |
| OD-10 | **Sidebar design is new** (chat list outside Home; new-chat / history entries; `drawer` token used for a desktop sidebar) | `Theme.kt:45, 69, 80`; Android has no sidebar (`MainActivity.kt:175`, `Home.kt`) | Use §9.4 sidebar built from existing tokens and rows; keep Home tiles as the Home body | Owner sign-off; usability testing |
| OD-11 | **Title bar: native vs custom** | Android has no title bar; `Theme.kt:151-159` handles system bar icons | Native Windows title bar for v1 | Phase 2 architecture choice |
| OD-12 | **Voice/assistant on Windows** has no Android lock screen or power-button assist invocation | `Assistant.kt:99-189`; `docs/audit/memory_pages_voice_notifications.md:82-90, 1136-1176` | Present the assistant as a floating/docked panel with the same styling and `TalkBar`/`TypedRequest` states; no lock-screen rules | Product/architecture decision |
| OD-13 | **LookPage (hidden display) is not a user surface on Windows** | `LookPage.kt:22-159` | Do not port as a window layout; keep only if `droid look` is ported as an automation/screenshot surface | Scope decision |
| OD-14 | **Unreferenced drawables** (`ic_bolt`, `ic_delete_all`, `ic_down`, `ic_haptics`, `ic_info`, `ic_menu`, `ic_new_chat`, `ic_s_mail`, `ic_s_messages`, `ic_s_music`) | text search of main source/res (§5.1) | Import all 66 into the Windows icon set; only use the listed desktop affordances where assigned | Confirmation during implementation |
| OD-15 | **Voice match and Watch screens were not covered by the design audit** (Voice match UI "not read"; Watch absent) | `docs/audit/design_assets.md:1182-1183`; `VoiceMatchScreen.kt:62-251`; `WatchScreen.kt:97-158` | Documented here from source (§6.5, §6.6, §8.2) with no runtime capture yet; no Windows-only redesign implied | Phase 3 capture pass; verify against source |

---

## Appendix A. Reference CSS custom-property block (documentation only)

Documentation mock-up of the token set for the Windows frontend (no application code is
created in Phase 0; values come from §2). This mirrors the Android runtime
`themeVars` block (`PageView.kt:128-133`).

```css
/* Light theme (Theme.kt:78-87; Kit.kt:90-103; Kit.kt:140-150) */
[data-theme="light"] {
  --bg: #FFFFFF;            --drawer: #F7F7F7;
  --surface: #F2F2F2;       --raised: #E9E9E9;
  --sheet: #FFFFFF;         --hairline: #E3E3E3;
  --text: #0D0D0D;          --muted: #6B6B6B;       --faint: #9E9E9E;
  --ink: #0D0D0D;           --on-ink: #FFFFFF;
  --code-bg: #F7F7F7;       --code-header: #EDEDED;
  --danger: #D93025;        --success: #1E8E3E;
  --call: #5A5FD6;          --on-call: #FFFFFF;
  /* compute at runtime; computed approximation is #EBECFA (see §2.3) */
  --pick: color-mix(in srgb, var(--call) 12%, var(--bg));
  --pick-text: #3F44B8;
  --ring: #A9B0FF;
  --droid-busy-track: #D9DBFA;
  --droid-snack-bg: #26285C; --droid-snack-text: #FFFFFF; --droid-snack-action: #C7CBFF;
}

/* Dark theme (Theme.kt:67-76) */
[data-theme="dark"] {
  --bg: #101010;            --drawer: #171717;
  --surface: #242424;       --raised: #2C2C2C;
  --sheet: #1E1E1E;         --hairline: #2E2E2E;
  --text: #ECECEC;          --muted: #9A9A9A;       --faint: #6A6A6A;
  --ink: #F2F2F2;           --on-ink: #0D0D0D;
  --code-bg: #181818;       --code-header: #222222;
  --danger: #F28B82;        --success: #81C995;
  --call: #B3B7FF;          --on-call: #0D0D0D;
  /* compute at runtime; computed approximation is #343545 (see §2.3) */
  --pick: color-mix(in srgb, var(--call) 22%, var(--bg));
  --pick-text: #C7CBFF;
  --ring: #A9B0FF;
  --droid-busy-track: #4A4C6E;
  --droid-snack-bg: #3A3C70; --droid-snack-text: #FFFFFF; --droid-snack-action: #C7CBFF;
}
```

Notes:

- `color-mix()` reproduces the sRGB alpha-composite of `Kit.kt:91` in modern Chromium
  (WebView2); verify the rendered value in Phase 2 and, if needed, compute the composite
  in the theme generator as Android does (`PageView.kt:132`). The approximations in §2.3
  remain the documented expected values.
- Agent pages do not use `[data-theme]`; they receive `:root{…}` plus `html.dark` /
  `html.light` and a mode class, exactly like `PageView.kt:136-140`, so `droid.css` works
  unchanged.

## Appendix B. Component-to-source index

| Component / topic | Primary source |
|---|---|
| Palette, theme wiring, Material scheme, type overrides, haptics, clipboard | `app/src/main/java/com/adetkov/droid/Theme.kt:40-185` |
| Derived colours, `Busy`, `KitChip`, `KitSnack`, `DashSize`, `Where`, `StopButton`, `DashLine`, `SpeechBubble`, `YouBubble`, `NextStep`, `TalkBar`, `ListenBar`, `BarSide`, `KitLabel`, `IconTile`, `AppIcon`, `LetterTile`, `KitRow`, `NotNow`, `Chevron`, `KitSwitch`, `Pick`, `LevelBars` | `app/src/main/java/com/adetkov/droid/Kit.kt:81-478` |
| `Spinner`, `IconBtn`, `ShimmerText`, `ActionSheet`, `SheetRow`, `ConfirmDialog`, `TextDialog`, `SheetButton`, `Avatar`, `SectionLabel`, `Thumb` | `app/src/main/java/com/adetkov/droid/Components.kt:78-244` |
| Dash renderer, colours, `Feel`, springs, gestures, calm mode, `screenCorner` | `app/src/main/java/com/adetkov/droid/Dash.kt:68-1159` |
| Home layout and states | `app/src/main/java/com/adetkov/droid/Home.kt:54-229` |
| Chat "now" states | `app/src/main/java/com/adetkov/droid/TurnScreen.kt:117-580` |
| History and composer | `app/src/main/java/com/adetkov/droid/ChatScreen.kt:137-628` |
| Settings, Account, About, Licenses | `app/src/main/java/com/adetkov/droid/SettingsScreen.kt:58-496` |
| Know/Instructions editor | `app/src/main/java/com/adetkov/droid/DocScreen.kt:47-166` |
| Setup wizard and maintenance | `app/src/main/java/com/adetkov/droid/SetupScreen.kt:73-973` |
| Assistant panel | `app/src/main/java/com/adetkov/droid/Assistant.kt:99-523` |
| Full page and composer | `app/src/main/java/com/adetkov/droid/PageActivity.kt:45-156` |
| Floating page | `app/src/main/java/com/adetkov/droid/FloatPage.kt:46-184` |
| Hidden-display look mock | `app/src/main/java/com/adetkov/droid/LookPage.kt:22-159` |
| Screen stills and screen corner | `app/src/main/java/com/adetkov/droid/ScreenWindow.kt:46-97` |
| Watch ("Do it myself") screen and bar | `app/src/main/java/com/adetkov/droid/WatchScreen.kt:97-158` |
| Voice match settings | `app/src/main/java/com/adetkov/droid/VoiceMatchScreen.kt:62-251` |
| Page document assembly and theme variables | `app/src/main/java/com/adetkov/droid/PageView.kt:115-162, 354, 408` |
| Markdown typography | `app/src/main/java/com/adetkov/droid/Markdown.kt:174, 222, 244-305` |
| Agent page stylesheet and runtime | `app/src/main/assets/page/droid.css:1-232`; `app/src/main/assets/page/droid.js:1-274` |
| Android resources | `app/src/main/res/values/colors.xml`; `res/values-night/colors.xml`; `res/values/themes.xml`; `res/values-v31/themes.xml`; `res/mipmap-anydpi/ic_launcher.xml`; `res/drawable/*.xml` |
| Reference images | `docs/readme/{screens,screens-dark,logo,logo-dark,download,social-preview}.png`; `docs/readme/{demo,demo-dark}.webp` |
| Visual audit | `docs/audit/design_assets.md:1-1192` |
| Window/stack context | `docs/audit/windows_platform_ci.md:14-24, 161-179` |
| Licensing context | `docs/audit/licensing.md:10-30, 19, 51-54, 63, 89` |
| Memory / pages / voice / notifications context | `docs/audit/memory_pages_voice_notifications.md:33-102, 125-166, 695-764` |
