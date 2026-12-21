import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

function attrValues(source: string, attribute: string): string[] {
  const pattern = new RegExp(`${attribute}="([^"]+)"`, "g");
  return [...source.matchAll(pattern)].map((match) => match[1]);
}

describe("brand assets match the authoritative Android vector XMLs", () => {
  const backgroundXml = read("brand/android/ic_launcher_background.xml");
  const foregroundXml = read("brand/android/ic_launcher_foreground.xml");
  const logoXml = read("brand/android/ic_logo.xml");

  it("keeps every launcher pathData literal in public/droid-icon.svg", () => {
    const svg = read("public/droid-icon.svg");
    const paths = [...attrValues(backgroundXml, "pathData"), ...attrValues(foregroundXml, "pathData")];
    expect(paths.length).toBe(1 + 8);
    for (const path of paths) {
      expect(svg).toContain(path);
    }
    expect(svg).toContain('viewBox="0 0 108 108"');
  });

  it("keeps every Android gradient stop color and alpha in the launcher SVG", () => {
    const svg = read("public/droid-icon.svg");
    for (const color of ["#6A70EE", "#474CC4", "#CDD1FF", "#B9BFFF", "#FFFFFF", "#E2E4FF", "#F1E9FF", "#16151B"]) {
      expect(svg.toUpperCase()).toContain(color);
    }
    expect(svg).toContain('fill-opacity="0.800"');
    expect(svg).toContain('stop-opacity="0.420"');
    expect(svg).toContain('stop-opacity="0.122"');
    expect(svg).toContain('fill-opacity="0.949"');
    expect(svg).toContain('stroke-width="2.54"');
    expect(svg).toContain('stroke-linecap="round"');
  });

  it("keeps every ic_logo pathData literal and tintable in public/droid-logo.svg", () => {
    const svg = read("public/droid-logo.svg");
    const paths = attrValues(logoXml, "pathData");
    expect(paths.length).toBe(3);
    for (const path of paths) {
      expect(svg).toContain(path);
    }
    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).toContain('fill="currentColor"');
    expect(svg).toContain('fill-rule="evenodd"');
  });

  it("keeps the DashMark component on the literal ic_logo paths", () => {
    const component = read("src/components/DashMark.tsx");
    for (const path of attrValues(logoXml, "pathData")) {
      expect(component).toContain(path);
    }
    expect(component).toContain('viewBox="0 0 24 24"');
    expect(component).toContain("fillRule=\"evenodd\"");
  });
});
