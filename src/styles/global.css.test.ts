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
