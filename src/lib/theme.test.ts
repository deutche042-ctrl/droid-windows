import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, type AppearanceSettings } from "./settings";
import { applyAppearance } from "./theme";
import { configureMotion, getMotionRuntime, prefersReducedMotion } from "./motion";

const DATA_ATTRIBUTES = [
  "theme",
  "palette",
  "material",
  "density",
  "motionStyle",
  "motionIntensity",
  "alwaysShowFocus",
  "enableBlur",
  "enableTransparency",
  "enableGlow",
  "enableShadows",
  "enableRefraction",
  "enableHighlights",
  "customAccent",
];

afterEach(() => {
  for (const attribute of DATA_ATTRIBUTES) {
    delete document.documentElement.dataset[attribute];
  }
  document.documentElement.removeAttribute("style");
  configureMotion({
    followSystem: true,
    reducedMotion: false,
    speed: 1,
    intensity: "balanced",
    style: "gentle",
  });
});

describe("appearance application", () => {
  it("applies palette, material, motion, layout, typography and effect controls", () => {
    const appearance: AppearanceSettings = {
      ...DEFAULT_APPEARANCE,
      theme: "light",
      palette: "custom",
      customAccent: "#FF5500",
      material: "acrylic",
      animationStyle: "snappy",
      animationIntensity: "expressive",
      animationSpeed: 1.5,
      reducedMotion: true,
      followSystemMotion: false,
      density: "compact",
      sidebarWidth: 320,
      spacingScale: 1.2,
      typographyFamily: "mono",
      typographySize: 18,
      typographyWeight: 600,
      enableBlur: false,
      enableTransparency: false,
      enableGlow: false,
      enableShadows: false,
      enableRefraction: true,
      enableHighlights: false,
      alwaysShowFocus: true,
    };
    applyAppearance({ appearance });

    const root = document.documentElement;
    expect(root.dataset.theme).toBe("light");
    expect(root.dataset.palette).toBe("custom");
    expect(root.dataset.customAccent).toBe("#FF5500");
    expect(root.dataset.material).toBe("acrylic");
    expect(root.dataset.density).toBe("compact");
    expect(root.dataset.motionStyle).toBe("snappy");
    expect(root.dataset.motionIntensity).toBe("expressive");
    expect(root.dataset.alwaysShowFocus).toBe("true");
    expect(root.dataset.enableBlur).toBe("false");
    expect(root.dataset.enableTransparency).toBe("false");
    expect(root.dataset.enableGlow).toBe("false");
    expect(root.dataset.enableShadows).toBe("false");
    expect(root.dataset.enableRefraction).toBe("true");
    expect(root.dataset.enableHighlights).toBe("false");
    expect(root.style.getPropertyValue("--droid-sidebar-width")).toBe("320px");
    expect(root.style.getPropertyValue("--droid-font-ui")).toContain("Cascadia Mono");
    expect(root.style.getPropertyValue("--droid-font-weight-base")).toBe("600");
    expect(root.style.getPropertyValue("--droid-transparency")).toBe("1");
    expect(root.style.getPropertyValue("--droid-blur")).toBe("0px");
    expect(root.style.getPropertyValue("--droid-shadow-strength")).toBe("0");
    expect(root.style.getPropertyValue("--droid-glow-opacity")).toBe("0");
    expect(root.style.getPropertyValue("--droid-refraction-opacity")).toBe("1");
    expect(root.style.getPropertyValue("--droid-highlight-opacity")).toBe("0");
    expect(root.style.getPropertyValue("--droid-motion-easing")).toBe(
      "cubic-bezier(0.3, 0, 0, 1)",
    );
    expect(root.style.getPropertyValue("--droid-motion-distance")).toBe("14px");

    const runtime = getMotionRuntime();
    expect(runtime.speed).toBe(1.5);
    expect(runtime.style).toBe("snappy");
    expect(runtime.intensity).toBe("expressive");
    expect(runtime.followSystem).toBe(false);
    expect(runtime.reducedMotion).toBe(true);
    expect(prefersReducedMotion()).toBe(true);
  });

  it("drops the custom accent attribute for non-custom palettes and allows full motion", () => {
    applyAppearance({
      appearance: {
        ...DEFAULT_APPEARANCE,
        theme: "dark",
        palette: "oled",
        animationSpeed: 0.75,
        followSystemMotion: false,
        reducedMotion: false,
        enableBlur: true,
        enableTransparency: true,
      },
    });
    const root = document.documentElement;
    expect(root.dataset.palette).toBe("oled");
    expect(root.dataset.customAccent).toBeUndefined();
    expect(root.style.getPropertyValue("--droid-blur")).toBe("8px");
    expect(root.style.getPropertyValue("--droid-transparency")).toBe("0.86");
    expect(prefersReducedMotion()).toBe(false);
    expect(root.style.getPropertyValue("--droid-motion-duration")).toBe("240ms");
  });
});
