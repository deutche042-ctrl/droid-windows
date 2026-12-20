---
id: ui-consistency
paths:
  - "src/**/*.{ts,tsx,css,scss}"
  - "assets/**"
---

Review UI changes against `DROID_DESIGN_SYSTEM.md` and
`WINDOWS_ARCHITECTURE.md` section 12. This is a responsive Windows desktop app,
not a phone-width shell in a window.

- **Droid identity:** reuse the documented design tokens/CSS variables, color
  roles, radii, spacing, and typography rather than adding ad hoc hard-coded
  values. Support both light and dark themes, and keep existing surface/elevation
  rules (shadows only for floating/transient items). Do not add syntax-highlight
  colors to Markdown code blocks (Android has no syntax palette)
  (`DROID_DESIGN_SYSTEM.md:57-80,325-345`).
- **Fonts and icons:** do not bundle or copy the device-specific Google Sans Flex
  font; use the documented fallback stacks. Use existing Material Symbols
  icons or project drawables; do not introduce unlicensed assets or vendor logos.
  Keep the independent-project trademark disclaimer (`DROID_DESIGN_SYSTEM.md:349-384`;
  `docs/audit/licensing.md:185-189,260`).
- **Desktop layout rules:** respect the breakpoints compact below 900 (including
  below 640 CSS px, e.g. 320 CSS px at 200% zoom), medium 900–1199, expanded
  1200–1599, wide ≥1600, and the 640×560 minimum window. Keep the four-row
  main-column grammar (`Where` → `DashLine` → body → composer), centered max
  measures, no horizontal app scroll except code/tables/`pre`, composer anchored
  at the bottom, compact sidebar drawer overlay, and dialogs as bottom sheets
  below 900 px / centered modals at ≥900 px with focus trap, Esc/scrim dismiss,
  and Enter activating the default. Windows replaces Android Watch with
  input-free Take Control and read-only Live Workspace; include the permission
  settings/approval/status surfaces from `DROID_DESIGN_SYSTEM.md` §9.10
  (`WINDOWS_ARCHITECTURE.md` §12; `DROID_DESIGN_SYSTEM.md` §9.3, §9.5, §9.10).
- **Preserve state:** collapsing or expanding the right pane must not reset
  page or chat state; resizing must not reset React state. Persist window size,
  position, maximized state, selected chat, scroll positions, split-pane
  preference, theme, and sidebar state; restore to the monitor where the window
  was and clamp when that monitor is disconnected
  (`WINDOWS_ARCHITECTURE.md:482,493`; `DROID_DESIGN_SYSTEM.md:1432-1441`).
- **DPI:** all CSS values are logical pixels; verify 100 %, 125 %, 150 %, 175 %,
  and 200 % scaling without shrinking type below source values (scroll instead);
  vector icons and thumbnails stay crisp and thumbnails decode at display size
  (`WINDOWS_ARCHITECTURE.md:492`).
- **Windows adaptation:** replace Android-only affordances (swipe, long-press,
  IME padding, hidden display) with explicit pointer/keyboard controls and
  Windows-native paths/terminology. Do not ship Android shell commands or prompt
  text in the UI (`WINDOWS_ARCHITECTURE.md:446,488,495`).
- **State truthfulness:** show loading, empty, running, stopped, interrupted,
  waiting-for-approval, foreground-active, and error states distinctly; never
  present an unconfirmed action as success; pair state with icon/text and not
  color alone (`DROID_DESIGN_SYSTEM.md:342-344`; `WINDOWS_ARCHITECTURE.md:409,415`).
- Keep shared components and copy consistent with existing screens; flag
  duplicated one-off styles, missing dark/light coverage, or responsive
  regressions at the documented breakpoints.
