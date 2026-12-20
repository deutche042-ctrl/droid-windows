import { useEffect, useState } from "react";

export const COMPACT_BREAKPOINT = 900;

function readCompact(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return window.innerWidth < COMPACT_BREAKPOINT;
}

/** Tracks the DROID_DESIGN_SYSTEM.md §9.3 compact breakpoint (< 900 CSS px). */
export function useIsCompact(): boolean {
  const [compact, setCompact] = useState(readCompact);

  useEffect(() => {
    const handleResize = (): void => {
      setCompact(readCompact());
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return compact;
}
