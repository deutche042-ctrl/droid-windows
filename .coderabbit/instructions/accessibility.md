---
id: accessibility
paths:
  - "src/**/*.{ts,tsx,css,scss}"
  - "assets/**"
---

Review accessibility against `DROID_DESIGN_SYSTEM.md` and
`WINDOWS_ARCHITECTURE.md:490-495`.

- **Keyboard operation:** provide a complete Tab order, visible focus rings,
  focus trap and focus restoration in dialogs, Esc/scrim dismiss, Enter on the
  default action, and the documented shortcuts (`Enter` send, `Shift+Enter`
  newline, `Ctrl+K` or `/` focus composer). No action may require a pointer only.
  Replace Android swipe/long-press gestures with explicit buttons/menus (for
  example History button, "Not now" action, right-click context menus)
  (`WINDOWS_ARCHITECTURE.md:488,495`; `DROID_DESIGN_SYSTEM.md:1443-1461`).
- **Semantics:** use correct roles, states, and accessible names. Every
  icon-only button needs an accessible name (`DROID_DESIGN_SYSTEM.md:860`).
  Associate form labels and hints; use `aria-live` for streaming/status
  updates and `role="alert"` for errors; avoid duplicate or noisy
  announcements; move focus appropriately after navigation, dialogs, approvals,
  and completion.
- **Approval and danger dialogs:** focus must not default to a destructive or
  irreversible action; the dialog must state the exact target/action, delivery
  mode, and risk; timeout/expiry must be visibly and programmatically conveyed;
  denial/default must be safe. Approval and stop/Take Control controls must be
  reachable by keyboard and via tray/menu.
- **Contrast and color:** treat `text`, `muted`, and `danger` as accessible
  text tiers; use `faint` only for tertiary/disabled/decorative text. Never
  communicate state by color alone; pair state with icon/text. Contrast ratios
  were not computed in Phase 0 and are flagged for Phase 3 measurement—flag any
  new color pair or accessibility claim that lacks a measured contrast check
  (`DROID_DESIGN_SYSTEM.md:332-345`).
- **Windows accessibility modes:** support Windows high-contrast/forced-colors,
  respect `prefers-reduced-motion` (disable page arrival animations, cursor
  float/rotation/motion effects, and other nonessential animation), and keep
  content usable at 200 % reflow by switching to compact layout rules
  (`WINDOWS_ARCHITECTURE.md:495`; `DROID_DESIGN_SYSTEM.md:1024,1443-1461`;
  `docs/audit/cua_integration.md:103`).
- **Notifications and pages:** notification/toast content must be readable and
  not the only way to reach critical state; page webviews must not trap
  keyboard focus away from Droid's own controls; custom controls must be
  keyboard-focusable with roles/states.
- Flag removed labels, missing focus styles, inaccessible canvas/cursor-only
  interactions, timing-only cues, or visual-only status indicators as
  regressions.
