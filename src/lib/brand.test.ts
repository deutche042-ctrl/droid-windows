import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const readBytes = (path: string) => readFileSync(path);

const ANDROID_DRAWABLE = "src/assets/mascot/android/app/src/main/res/drawable";

function attrValues(source: string, attribute: string): string[] {
  const pattern = new RegExp(`${attribute}="([^"]+)"`, "g");
  return [...source.matchAll(pattern)].map((match) => match[1]);
}

describe("brand assets match the authoritative Android vector XMLs", () => {
  const backgroundXml = read(`${ANDROID_DRAWABLE}/ic_launcher_background.xml`);
  const foregroundXml = read(`${ANDROID_DRAWABLE}/ic_launcher_foreground.xml`);
  const logoXml = read(`${ANDROID_DRAWABLE}/ic_logo.xml`);

  it("keeps the verbatim Android originals from the pinned commit with matching hashes", () => {
    const sums = read("src/assets/mascot/SHA256SUMS.txt")
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/));
    expect(sums.length).toBeGreaterThanOrEqual(9);
    expect(sums.some(([, path]) => path === "app/src/main/java/com/adetkov/droid/Dash.kt")).toBe(true);
    for (const [hash, relative] of sums) {
      const bytes = readBytes(`src/assets/mascot/android/${relative}`);
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(hash);
    }
    expect(read("src/assets/mascot/SOURCE.md")).toContain(
      "345d42c63c0235076f3a9ce1a7a80200e0c750f2",
    );
  });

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

  it("uses the launcher PNG and ICO generated from the Android icon everywhere", () => {
    const master = readBytes("src-tauri/icons/droid-mascot-source.png");
    expect(master.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    // PNG IHDR: 1024x1024, 8-bit RGBA.
    expect(master.readUInt32BE(16)).toBe(1024);
    expect(master.readUInt32BE(20)).toBe(1024);
    expect(master[24]).toBe(8);
    expect(master[25]).toBe(6);
    expect(readBytes("public/droid-icon.png").equals(master)).toBe(true);
    expect(readBytes("src-tauri/icons/icon.png").equals(master)).toBe(true);

    const ico = readBytes("src-tauri/icons/icon.ico");
    expect(ico.subarray(0, 4)).toEqual(Buffer.from([0, 0, 1, 0]));
    const count = ico.readUInt16LE(4);
    const sizes: number[] = [];
    for (let index = 0; index < count; index += 1) {
      const offset = 6 + index * 16;
      const width = ico[offset] || 256;
      const height = ico[offset + 1] || 256;
      expect(width).toBe(height);
      expect(ico.readUInt16LE(offset + 6)).toBe(32);
      sizes.push(width);
    }
    expect(sizes.sort((a, b) => a - b)).toEqual([16, 24, 32, 48, 64, 256]);

    const tauri = read("src-tauri/tauri.conf.json");
    expect(tauri).toContain("icons/32x32.png");
    expect(tauri).toContain("icons/128x128.png");
    expect(tauri).toContain("icons/128x128@2x.png");
    expect(tauri).toContain("icons/icon.ico");
    expect(tauri).toContain('"installerIcon": "icons/icon.ico"');
    expect(tauri).toContain('"uninstallerIcon": "icons/icon.ico"');
  });
});
