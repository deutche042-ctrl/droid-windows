import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * System theme resolution (DROID_DESIGN_SYSTEM.md §2.1; WINDOWS_ARCHITECTURE.md
 * §12.1). Resolves light/dark from the user's preference or the OS preference,
 * follows OS theme changes in System mode, and mirrors the result onto the
 * native window title bar.
 */

export type ResolvedTheme = "light" | "dark";
export type ThemePreference = "system" | "dark" | "light";

const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";
let preference: ThemePreference = "system";
let mediaQuery: MediaQueryList | null = null;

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

function resolvePreference(): ResolvedTheme {
  if (preference === "dark") {
    return "dark";
  }
  if (preference === "light") {
    return "light";
  }
  if (mediaQuery === null) {
    return "dark";
  }
  return mediaQuery.matches ? "dark" : "light";
}

export function setThemePreference(next: ThemePreference): void {
  preference = next;
  if (typeof window === "undefined") {
    return;
  }
  if (typeof window.matchMedia === "function" && mediaQuery === null) {
    mediaQuery = window.matchMedia(DARK_SCHEME_QUERY);
    const onChange = (): void => {
      if (preference === "system") {
        applyTheme(resolvePreference());
      }
    };
    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", onChange);
    } else if (typeof mediaQuery.addListener === "function") {
      mediaQuery.addListener(onChange);
    }
  }
  applyTheme(resolvePreference());
}

export function initTheme(): void {
  if (typeof window === "undefined") {
    return;
  }
  if (typeof window.matchMedia !== "function") {
    applyTheme("dark");
    return;
  }
  setThemePreference("system");
}
