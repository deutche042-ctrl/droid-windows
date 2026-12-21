import { getCurrentWindow } from "@tauri-apps/api/window";
import type { AppSettings, AppearanceSettings } from "./settings";
import { configureMotion, getMotionRuntime, type MotionIntensity, type MotionStyle } from "./motion";

/**
 * Appearance application for Droid for Windows.
 *
 * Resolves light/dark from the user's preference or the OS preference, follows
 * OS theme changes in System mode, mirrors the result onto the native title
 * bar, and applies the remaining appearance controls as lightweight CSS
 * custom properties/data attributes. No visual effect requires a dependency or
 * a hidden animation loop.
 */

export type ResolvedTheme = "light" | "dark";
export type ThemePreference = "system" | "dark" | "light";

const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";
let preference: ThemePreference = "system";
let mediaQuery: MediaQueryList | null = null;

const FONT_FAMILIES: Record<AppearanceSettings["typographyFamily"], string> = {
  system: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
  segoe: '"Segoe UI", "Segoe UI Variable Text", system-ui, sans-serif',
  rounded: '"Segoe UI Variable Display", "Nunito", "Segoe UI", system-ui, sans-serif',
  mono: '"Cascadia Mono", "Cascadia Code", Consolas, ui-monospace, monospace',
};

const MOTION_EASINGS: Record<MotionStyle, string> = {
  gentle: "cubic-bezier(0.2, 0, 0, 1)",
  snappy: "cubic-bezier(0.3, 0, 0, 1)",
  playful: "cubic-bezier(0.34, 1.56, 0.64, 1)",
};

const INTENSITY_DISTANCE: Record<MotionIntensity, string> = {
  subtle: "4px",
  balanced: "8px",
  expressive: "14px",
};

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
  if (typeof document === "undefined") {
    return;
  }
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

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * Applies every persisted appearance control to the document root. Called
 * after loading settings and after a successful save so restore and save both
 * take effect immediately.
 */
export function applyAppearance(settings: Pick<AppSettings, "appearance"> | AppearanceSettings): void {
  const appearance = "appearance" in settings ? settings.appearance : settings;
  if (typeof document === "undefined") {
    return;
  }
  setThemePreference(appearance.theme);

  const root = document.documentElement;
  const speed = clamp(appearance.animationSpeed, 0.5, 2, 1);
  const intensity = appearance.animationIntensity;
  const style = appearance.animationStyle;
  const density = appearance.density;
  const spacing = clamp(appearance.spacingScale, 0.85, 1.25, 1);
  const fontSize = clamp(appearance.typographySize, 13, 20, 15);
  const fontWeight = Math.round(clamp(appearance.typographyWeight, 300, 700, 400) / 100) * 100;
  const sidebarWidth = Math.round(clamp(appearance.sidebarWidth, 220, 360, 264));

  root.dataset.palette = appearance.palette;
  root.dataset.material = appearance.material;
  root.dataset.density = density;
  root.dataset.motionStyle = style;
  root.dataset.motionIntensity = intensity;
  root.dataset.alwaysShowFocus = appearance.alwaysShowFocus ? "true" : "false";
  root.dataset.enableBlur = appearance.enableBlur ? "true" : "false";
  root.dataset.enableTransparency = appearance.enableTransparency ? "true" : "false";
  root.dataset.enableGlow = appearance.enableGlow ? "true" : "false";
  root.dataset.enableShadows = appearance.enableShadows ? "true" : "false";
  root.dataset.enableRefraction = appearance.enableRefraction ? "true" : "false";
  root.dataset.enableHighlights = appearance.enableHighlights ? "true" : "false";
  if (appearance.palette === "custom") {
    root.dataset.customAccent = appearance.customAccent;
  } else {
    delete root.dataset.customAccent;
  }

  const styleMap: Record<string, string> = {
    "--droid-sidebar-width": `${sidebarWidth}px`,
    "--droid-sidebar-width-wide": `${sidebarWidth}px`,
    "--droid-space-1": `${4 * spacing}px`,
    "--droid-space-2": `${8 * spacing}px`,
    "--droid-space-3": `${12 * spacing}px`,
    "--droid-space-4": `${16 * spacing}px`,
    "--droid-space-5": `${20 * spacing}px`,
    "--droid-space-6": `${24 * spacing}px`,
    "--droid-space-8": `${32 * spacing}px`,
    "--droid-gutter": `${20 * spacing}px`,
    "--droid-gutter-compact": `${16 * spacing}px`,
    "--droid-font-ui": FONT_FAMILIES[appearance.typographyFamily],
    "--droid-font-weight-base": String(fontWeight),
    "--droid-type-title-large": `${Math.round(fontSize * 1.33)}px/${Math.round(fontSize * 1.85)}px`,
    "--droid-type-title-medium": `${Math.round(fontSize * 1.13)}px/${Math.round(fontSize * 1.6)}px`,
    "--droid-type-body-medium": `${fontSize}px/${Math.round(fontSize * 1.4)}px`,
    "--droid-type-body-small": `${Math.max(11, Math.round(fontSize * 0.87))}px/${Math.round(fontSize * 1.2)}px`,
    "--droid-type-label-large": `${fontSize}px/${Math.round(fontSize * 1.33)}px`,
    "--droid-type-label-medium": `${Math.max(11, Math.round(fontSize * 0.87))}px/${Math.round(fontSize * 1.07)}px`,
    "--droid-motion-speed": String(speed),
    "--droid-motion-easing": MOTION_EASINGS[style],
    "--droid-motion-distance": INTENSITY_DISTANCE[intensity],
    "--droid-motion-duration": `${Math.max(60, Math.round(180 / speed))}ms`,
    "--droid-user-accent": appearance.customAccent,
    "--droid-transparency": appearance.enableTransparency ? "0.86" : "1",
    "--droid-blur": appearance.enableBlur ? (appearance.material === "acrylic" ? "14px" : "8px") : "0px",
    "--droid-shadow-strength": appearance.enableShadows ? "1" : "0",
    "--droid-glow-opacity": appearance.enableGlow ? "1" : "0",
    "--droid-refraction-opacity": appearance.enableRefraction ? "1" : "0",
    "--droid-highlight-opacity": appearance.enableHighlights ? "1" : "0",
  };
  for (const [token, value] of Object.entries(styleMap)) {
    root.style.setProperty(token, value);
  }

  const runtime = getMotionRuntime();
  if (
    runtime.followSystem !== appearance.followSystemMotion ||
    runtime.reducedMotion !== appearance.reducedMotion ||
    runtime.speed !== speed ||
    runtime.intensity !== intensity ||
    runtime.style !== style
  ) {
    configureMotion({
      followSystem: appearance.followSystemMotion,
      reducedMotion: appearance.reducedMotion,
      speed,
      intensity,
      style,
    });
  }
}
