/**
 * Droid's mark: Dash as one color with his eyes cut out, using the exact
 * geometry from the Android reference `res/drawable/ic_logo.xml`.
 */
export function DashMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <span
      className={className === undefined ? "dash-mark" : `dash-mark ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" focusable="false">
        <path
          d="M12,6.99 Q12.07,6.56 12.12,6.34 Q12.16,6.12 12.22,5.9 Q12.28,5.69 12.35,5.48 Q12.42,5.27 12.51,5.06 Q12.6,4.86 12.7,4.66 Q12.8,4.46 12.92,4.28 Q13.05,4.09 13.18,3.91 Q13.32,3.74 13.48,3.58 Q13.63,3.42 13.8,3.28 Q13.97,3.13 14.16,3.01 Q14.34,2.88 14.54,2.78 L14.74,2.68"
          stroke="currentColor"
          strokeWidth="1.57"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M13.06,2.68 a1.68,1.68 0 1,0 3.36,0 a1.68,1.68 0 1,0 -3.36,0 Z"
          fill="currentColor"
        />
        <path
          d="M12,6.17C16.56,6.17 20.25,10.16 20.25,15.09L20.25,16.1C20.25,19.91 16.93,23 12.82,23L11.18,23C7.07,23 3.75,19.91 3.75,16.1L3.75,15.09C3.75,10.16 7.44,6.17 12,6.17 Z M6.96,15.76 a1.82,2.4 0 1,0 3.64,0 a1.82,2.4 0 1,0 -3.64,0 Z M13.4,15.76 a1.82,2.4 0 1,0 3.64,0 a1.82,2.4 0 1,0 -3.64,0 Z"
          fill="currentColor"
          fillRule="evenodd"
        />
      </svg>
    </span>
  );
}
