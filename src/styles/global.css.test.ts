/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/styles/global.css", "utf8");

describe("global stylesheet accessibility regressions", () => {
  it("allows the empty chat body to shrink and scroll independently", () => {
    const rule = /\.empty-chat,\s*\.empty-conversation\s*\{([^}]*)\}/s.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/min-height:\s*0/);
    expect(rule).toMatch(/overflow-y:\s*auto/);
    expect(rule).toMatch(/justify-content:\s*safe center/);
  });

  it("keeps enabled message actions at full opacity for readable contrast", () => {
    const rule = /\.message__actions\s*\{([^}]*)\}/s.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/opacity:\s*1/);
    expect(rule).not.toMatch(/opacity:\s*0\.[0-8]/);
  });

  it("keeps provider field hints readable with muted body-small typography", () => {
    const rule = /\.provider-field__hint\s*\{([^}]*)\}/s.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/color:\s*var\(--muted\)/);
    expect(rule).toMatch(/var\(--droid-type-body-small\)/);
    expect(rule).not.toMatch(/var\(--faint\)/);
    expect(rule).not.toMatch(/11px/);
  });

  it("anchors the message list programmatically without browser scroll anchoring", () => {
    const rule = /\.message-list\s*\{([^}]*)\}/s.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/overflow-y:\s*auto/);
    expect(rule).toMatch(/overflow-anchor:\s*none/);
  });

  it("keeps compact message rows from pulling upward with a negative margin", () => {
    const rule = /\.message--compact\s*\{([^}]*)\}/s.exec(css)?.[1] ?? "";
    expect(rule).not.toMatch(/margin-top:\s*-/);
  });

  it("restores a visible composer textarea outline in forced-colors mode", () => {
    const forced = css.slice(css.indexOf("@media (forced-colors: active)"));
    const rule = /\.composer__input:focus-visible\s*\{([^}]*)\}/s.exec(forced)?.[1] ?? "";
    expect(rule).toMatch(/outline:\s*2px solid Highlight/);
  });

  it("reduces every animation and transition when the user requests reduced motion", () => {
    const reduced = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/\*,\s*\*::before,\s*\*::after\s*\{([^}]*)\}/s);
    const universal = /\*,\s*\*::before,\s*\*::after\s*\{([^}]*)\}/s.exec(reduced)?.[1] ?? "";
    expect(universal).toMatch(/animation-duration:\s*0\.01ms\s*!important/);
    expect(universal).toMatch(/animation-iteration-count:\s*1\s*!important/);
    expect(universal).toMatch(/transition-duration:\s*0\.01ms\s*!important/);
    expect(universal).toMatch(/scroll-behavior:\s*auto\s*!important/);
  });

  it("keeps the interactive Dash canvas keyboard-visible", () => {
    const rule = /\.dash__canvas:focus-visible\s*\{([^}]*)\}/s.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/outline:\s*2px solid var\(--ring\)/);
  });
});

describe("appearance, settings and motion stylesheet contracts", () => {
  it("defines OLED, warm and custom palettes behind data attributes", () => {
    const oled =
      /:root\[data-theme="dark"\]\[data-palette="oled"\]\s*\{([^}]*)\}/s.exec(css)?.[1] ?? "";
    expect(oled).toMatch(/--bg:\s*#000000/);
    const warm =
      /:root\[data-theme="dark"\]\[data-palette="warm"\]\s*\{([^}]*)\}/s.exec(css)?.[1] ?? "";
    expect(warm).toMatch(/--bg:\s*#141210/);
    const custom = /:root\[data-palette="custom"\]\s*\{([^}]*)\}/s.exec(css)?.[1] ?? "";
    expect(custom).toMatch(/--call:\s*var\(--droid-user-accent/);
  });

  it("gates material blur behind data-enable-blur and supports minimal surfaces", () => {
    const blurRule =
      /:root\[data-enable-blur="true"\]\[data-material="glass"\]\s+\.settings-modal[\s\S]*?\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";
    expect(blurRule).toMatch(/backdrop-filter:\s*blur\(var\(--droid-blur/);
    const minimalRules = Array.from(
      css.matchAll(/:root\[data-material="minimal"\]\s*\{([^}]*)\}/gs),
      (match) => match[1] ?? "",
    );
    expect(minimalRules.some((rule) => /--droid-elevation-shadow:\s*none/.test(rule))).toBe(true);
    // The opaque modal scrim keeps its existing light blur; every material
    // blur rule must be opt-in via data-enable-blur.
    for (const match of css.matchAll(/([^{}]+)\{([^{}]*backdrop-filter[^{}]*)\}/g)) {
      const selector = match[1] ?? "";
      if (selector.includes(".modal-scrim") || selector.includes(".drag-overlay")) {
        continue;
      }
      expect(selector).toContain('data-enable-blur="true"');
    }
  });

  it("defines light entrance keyframes using only opacity and transform", () => {
    const keyframes = /@keyframes droid-enter\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    expect(keyframes).toMatch(/opacity:\s*0/);
    expect(keyframes).toMatch(/transform:\s*translateY\(var\(--droid-motion-distance/);
    expect(keyframes).toMatch(/opacity:\s*1/);
    expect(keyframes).toMatch(/transform:\s*translateY\(0\)/);
    expect(keyframes).not.toMatch(/height|width|top:|left:/);
    const messageRule = /\.message--enter,\s*\.composer--enter\s*\{([^}]*)\}/s.exec(css)?.[1] ?? "";
    expect(messageRule).toMatch(/animation:\s*droid-enter var\(--droid-motion-duration/);
  });

  it("styles the settings center layout and responsive navigation", () => {
    const modalRules = Array.from(
      css.matchAll(/\.settings-modal\s*\{([^}]*)\}/gs),
      (match) => match[1] ?? "",
    ).join("\n");
    expect(modalRules).toMatch(/width:\s*min\(100%,\s*920px\)/);
    const layout = Array.from(
      css.matchAll(/\.settings-modal__layout\s*\{([^}]*)\}/gs),
      (match) => match[1] ?? "",
    ).join("\n");
    expect(layout).toMatch(/grid-template-columns:\s*232px minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/@media \(max-width: 720px\)[\s\S]*?\.settings-modal__layout/);
    expect(css).toMatch(/@media \(max-width: 560px\)[\s\S]*?\.settings-actions/);
  });

  it("styles sidebar hierarchy, resize handle and compact hiding", () => {
    for (const selector of [
      ".sidebar__brand",
      ".sidebar__primary",
      ".sidebar__group",
      ".sidebar__heading",
      ".sidebar__footer",
      ".sidebar__resizer",
      ".sidebar__resizer:focus-visible",
    ]) {
      expect(css).toContain(selector);
    }
    const resizer = /\.sidebar__resizer\s*\{([^}]*)\}/s.exec(css)?.[1] ?? "";
    expect(resizer).toMatch(/cursor:\s*col-resize/);
    expect(resizer).toMatch(/touch-action:\s*none/);
    expect(css).toMatch(/@media \(max-width: 899px\)\s*\{\s*\.sidebar__resizer\s*\{[^}]*display:\s*none/);
  });

  it("keeps the universal reduced-motion block last so it overrides entrance motion", () => {
    const reducedIndex = css.lastIndexOf("@media (prefers-reduced-motion: reduce)");
    expect(reducedIndex).toBeGreaterThan(css.indexOf("@keyframes droid-enter"));
    expect(css.slice(reducedIndex)).toMatch(/animation-duration:\s*0\.01ms\s*!important/);
  });
});
