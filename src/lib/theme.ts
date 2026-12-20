import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * System theme resolution (DROID_DESIGN_SYSTEM.md §2.1; WINDOWS_ARCHITECTURE.md
 * §12.1). Resolves light/dark from the OS preference at runtime, follows OS
 * theme changes, and mirrors the result onto the native window title bar.
 */

export type ResolvedTheme = "light" | "dark";

const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

function syncNativeWindowTheme(theme: ResolvedTheme): void {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
    return;
  }
  try {
    getCurrentWindow()
      .setTheme(theme)
      .catch(() => {
        // The CSS theme still applies when the native title bar cannot update.
      });
  } catch {
    // Ignore synchronous native theme failures; the document theme still applies.
  }
}

export function applyTheme(theme: ResolvedTheme): void {
  document.documentElement.dataset.theme = theme;
  syncNativeWindowTheme(theme);
}

export function initTheme(): void {
  if (typeof window === "undefined") {
    return;
  }
  if (typeof window.matchMedia !== "function") {
    applyTheme("dark");
    return;
  }

  const mediaQuery = window.matchMedia(DARK_SCHEME_QUERY);
  const resolve = (matches: boolean): ResolvedTheme => (matches ? "dark" : "light");
  applyTheme(resolve(mediaQuery.matches));

  const onChange = (event: MediaQueryListEvent): void => {
    applyTheme(resolve(event.matches));
  };

  if (typeof mediaQuery.addEventListener === "function") {
    mediaQuery.addEventListener("change", onChange);
  } else if (typeof mediaQuery.addListener === "function") {
    mediaQuery.addListener(onChange);
  }
}
