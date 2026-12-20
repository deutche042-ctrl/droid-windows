/**
 * Small Dash character mark used in the sidebar, empty chat and assistant
 * rows. The gradient, eyes and pill proportions follow DROID_DESIGN_SYSTEM.md
 * §2.4 Dash colours; it is intentionally a static mark in Phase 2 (the full
 * animated Dash spring rig belongs to the later visual parity work).
 */
export function DashMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <span
      className={className === undefined ? "dash-mark" : `dash-mark ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="dash-mark__eyes" />
    </span>
  );
}
