"""Generate Droid Windows brand assets from the authoritative Android vectors.

The untouched Android reference files live in ``src/assets/mascot/android``
(see ``SOURCE.md`` and ``SHA256SUMS.txt`` beside them). Nothing in this script
hand-copies coordinates: paths, gradients, alphas and viewports are parsed from:

- ``.../res/drawable/ic_launcher_background.xml``
- ``.../res/drawable/ic_launcher_foreground.xml``
- ``.../res/drawable/ic_logo.xml``

Outputs:
- ``public/droid-icon.svg`` (launcher icon as SVG)
- ``public/droid-logo.svg`` (monochrome Dash mark, ``currentColor``)
- ``src-tauri/icons/droid-mascot-source.png`` (1024x1024 RGBA master)
- ``src-tauri/icons/{32x32.png,128x128.png,128x128@2x.png,icon.png,icon.ico}``
- ``public/droid-icon.png`` (1024x1024 copy of the master)

Usage (development time only):
    python scripts/generate-brand-icons.py
    python scripts/generate-brand-icons.py --check   # stdlib only

Generation renders ``public/droid-icon.svg`` at 1024x1024 in headless
Chromium/Edge, converts the screenshot to RGBA with Pillow, then runs the
official Tauri 2 CLI (version pinned below and in ``package-lock.json``) to
produce the icon set. ``--check`` validates the committed SVGs against the
Android XML sources and the committed PNG/ICO outputs (signatures, dimensions,
RGBA colour type, ICO directory entries and embedded payloads) using only the
standard library.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

ROOT = Path(__file__).resolve().parent.parent
ANDROID_DIR = (
    ROOT / "src" / "assets" / "mascot" / "android" / "app" / "src" / "main" / "res" / "drawable"
)
ICON_DIR = ROOT / "src-tauri" / "icons"
PUBLIC_DIR = ROOT / "public"

BACKGROUND_XML = ANDROID_DIR / "ic_launcher_background.xml"
FOREGROUND_XML = ANDROID_DIR / "ic_launcher_foreground.xml"
LOGO_XML = ANDROID_DIR / "ic_logo.xml"

SVG_ICON = PUBLIC_DIR / "droid-icon.svg"
SVG_LOGO = PUBLIC_DIR / "droid-logo.svg"


# --------------------------------------------------------------------------
# XML parsing
# --------------------------------------------------------------------------


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _attr(element: ET.Element, name: str, default: str | None = None) -> str | None:
    for key, value in element.attrib.items():
        if _local(key) == name:
            return value
    return default


def parse_dimension(value: str | None, default: float = 0.0) -> float:
    """Parse an Android vector dimension such as ``108dp``, ``24px`` or ``24``."""
    if value is None:
        return default
    text = value.strip().lower()
    if not text:
        return default
    for suffix in ("dip", "dp", "px", "sp"):
        if text.endswith(suffix):
            text = text[: -len(suffix)].strip()
            break
    return float(text)


def parse_color(value: str) -> tuple[int, int, int, int]:
    """Parse Android ``#RGB``, ``#ARGB``, ``#RRGGBB`` or ``#AARRGGBB``."""
    text = value.strip().lstrip("#")
    if len(text) == 3:
        text = "".join(ch * 2 for ch in text)
    if len(text) == 4:
        text = "".join(ch * 2 for ch in text)
    if len(text) == 6:
        text = "FF" + text
    if len(text) != 8:
        raise ValueError(f"Unsupported color: {value!r}")
    alpha = int(text[0:2], 16)
    red = int(text[2:4], 16)
    green = int(text[4:6], 16)
    blue = int(text[6:8], 16)
    return red, green, blue, alpha


def svg_hex(color: tuple[int, int, int, int]) -> str:
    red, green, blue, _alpha = color
    return f"#{red:02X}{green:02X}{blue:02X}"


@dataclass
class Gradient:
    kind: str
    attrs: dict[str, float]
    stops: list[tuple[float, tuple[int, int, int, int]]]


@dataclass
class VectorPath:
    path_data: str
    fill: tuple[int, int, int, int] | None = None
    fill_gradient: Gradient | None = None
    fill_type: str = "nonZero"
    stroke: tuple[int, int, int, int] | None = None
    stroke_width: float = 0.0
    stroke_line_cap: str = "butt"
    stroke_line_join: str = "miter"


@dataclass
class AndroidVector:
    name: str
    width: float
    height: float
    viewport_width: float
    viewport_height: float
    paths: list[VectorPath] = field(default_factory=list)


def _parse_gradient(element: ET.Element) -> Gradient:
    attrs: dict[str, float] = {}
    for key in (
        "startX",
        "startY",
        "endX",
        "endY",
        "centerX",
        "centerY",
        "gradientRadius",
    ):
        raw = _attr(element, key)
        if raw is not None:
            attrs[key] = float(raw)
    stops: list[tuple[float, tuple[int, int, int, int]]] = []
    for child in element:
        if _local(child.tag) != "item":
            continue
        offset = float(_attr(child, "offset", "0") or "0")
        color = parse_color(_attr(child, "color", "#000000") or "#000000")
        stops.append((offset, color))
    return Gradient(kind=_attr(element, "type", "linear") or "linear", attrs=attrs, stops=stops)


def load_vector(path: Path) -> AndroidVector:
    tree = ET.parse(path)
    root = tree.getroot()
    if _local(root.tag) != "vector":
        raise ValueError(f"{path} is not an Android <vector> drawable")
    vector = AndroidVector(
        name=path.stem,
        width=parse_dimension(_attr(root, "width", "0") or "0"),
        height=parse_dimension(_attr(root, "height", "0") or "0"),
        viewport_width=parse_dimension(_attr(root, "viewportWidth", "0") or "0"),
        viewport_height=parse_dimension(_attr(root, "viewportHeight", "0") or "0"),
    )
    for child in root:
        if _local(child.tag) != "path":
            continue
        path_data = _attr(child, "pathData")
        if not path_data:
            continue
        item = VectorPath(
            path_data=path_data,
            fill_type=_attr(child, "fillType", "nonZero") or "nonZero",
            stroke_width=parse_dimension(_attr(child, "strokeWidth", "0")),
            stroke_line_cap=_attr(child, "strokeLineCap", "butt") or "butt",
            stroke_line_join=_attr(child, "strokeLineJoin", "miter") or "miter",
        )
        fill_raw = _attr(child, "fillColor")
        if fill_raw:
            item.fill = parse_color(fill_raw)
        stroke_raw = _attr(child, "strokeColor")
        if stroke_raw:
            item.stroke = parse_color(stroke_raw)
        for nested in child:
            if _local(nested.tag) != "attr":
                continue
            if _attr(nested, "name") != "android:fillColor":
                continue
            for gradient_element in nested:
                if _local(gradient_element.tag) == "gradient":
                    item.fill_gradient = _parse_gradient(gradient_element)
        vector.paths.append(item)
    return vector


# --------------------------------------------------------------------------
# SVG output (literal pathData)
# --------------------------------------------------------------------------


def _gradient_def(gradient: Gradient, gradient_id: str) -> str:
    stops = []
    for offset, color in gradient.stops:
        red, green, blue, alpha = color
        opacity = f' stop-opacity="{alpha / 255:.3f}"'.rstrip() if alpha != 255 else ""
        stops.append(f'      <stop offset="{offset:g}" stop-color="{svg_hex(color)}"{opacity}/>')
    if gradient.kind == "radial":
        a = gradient.attrs
        cx = a.get("centerX", a.get("startX", 0.0))
        cy = a.get("centerY", a.get("startY", 0.0))
        radius = a.get("gradientRadius", 1.0)
        header = (
            f'    <radialGradient id="{gradient_id}" cx="{cx:g}" cy="{cy:g}" '
            f'r="{radius:g}" gradientUnits="userSpaceOnUse">'
        )
    else:
        a = gradient.attrs
        header = (
            f'    <linearGradient id="{gradient_id}" x1="{a.get("startX", 0.0):g}" '
            f'y1="{a.get("startY", 0.0):g}" x2="{a.get("endX", 0.0):g}" '
            f'y2="{a.get("endY", 0.0):g}" gradientUnits="userSpaceOnUse">'
        )
    tag = "radialGradient" if gradient.kind == "radial" else "linearGradient"
    return "\n".join([header, *stops, f"    </{tag}>"])


def _svg_path(item: VectorPath, gradient_id: str | None, tint: str | None) -> str:
    attrs = [f'd="{item.path_data}"']
    if item.fill_gradient is not None and gradient_id is not None:
        attrs.append(f'fill="url(#{gradient_id})"')
    elif item.fill is not None:
        if tint is not None:
            attrs.append(f'fill="{tint}"')
        else:
            red, green, blue, alpha = item.fill
            attrs.append(f'fill="{svg_hex(item.fill)}"')
            if alpha != 255:
                attrs.append(f'fill-opacity="{alpha / 255:.3f}"')
    else:
        attrs.append('fill="none"')
    if item.fill_type.lower() == "evenodd":
        attrs.append('fill-rule="evenodd"')
    if item.stroke is not None:
        red, green, blue, alpha = item.stroke
        attrs.append(f'stroke="{tint if tint is not None else svg_hex(item.stroke)}"')
        if alpha != 255 and tint is None:
            attrs.append(f'stroke-opacity="{alpha / 255:.3f}"')
        attrs.append(f'stroke-width="{item.stroke_width:g}"')
        if item.stroke_line_cap != "butt":
            attrs.append(f'stroke-linecap="{item.stroke_line_cap}"')
        if item.stroke_line_join != "miter":
            attrs.append(f'stroke-linejoin="{item.stroke_line_join}"')
    return "  <path " + " ".join(attrs) + "/>"


def vector_to_svg(vector: AndroidVector, monochrome: bool = False) -> str:
    defs: list[str] = []
    body: list[str] = []
    gradient_count = 0
    for item in vector.paths:
        gradient_id = None
        if item.fill_gradient is not None and not monochrome:
            gradient_id = f"grad{gradient_count}"
            gradient_count += 1
            defs.append(_gradient_def(item.fill_gradient, gradient_id))
        body.append(_svg_path(item, gradient_id, "currentColor" if monochrome else None))
    width = f"{vector.viewport_width:g}"
    height = f"{vector.viewport_height:g}"
    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{width}" height="{height}">'
    ]
    if defs:
        lines.append("  <defs>")
        lines.extend(defs)
        lines.append("  </defs>")
    lines.extend(body)
    lines.append("</svg>")
    return "\n".join(lines) + "\n"


def launcher_svg(background: AndroidVector, foreground: AndroidVector) -> str:
    defs: list[str] = []
    body: list[str] = []
    gradient_count = 0

    def emit(vector: AndroidVector) -> None:
        nonlocal gradient_count
        for item in vector.paths:
            gradient_id = None
            if item.fill_gradient is not None:
                gradient_id = f"grad{gradient_count}"
                gradient_count += 1
                defs.append(_gradient_def(item.fill_gradient, gradient_id))
            body.append(_svg_path(item, gradient_id, None))

    emit(background)
    emit(foreground)
    viewport = f"{background.viewport_width:g}"
    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {viewport} {viewport}" '
        f'width="{viewport}" height="{viewport}">'
    ]
    if defs:
        lines.append("  <defs>")
        lines.extend(defs)
        lines.append("  </defs>")
    lines.extend(body)
    lines.append("</svg>")
    return "\n".join(lines) + "\n"


# --------------------------------------------------------------------------
# SVG check (no Pillow; used by CI and --check)
# --------------------------------------------------------------------------


def _expected_paths(vector: VectorPath) -> list[str]:
    return [vector.path_data]


def check_committed_svg() -> list[str]:
    problems: list[str] = []
    background = load_vector(BACKGROUND_XML)
    foreground = load_vector(FOREGROUND_XML)
    logo = load_vector(LOGO_XML)

    if not SVG_ICON.exists():
        problems.append(f"missing {SVG_ICON}")
    else:
        svg = SVG_ICON.read_text(encoding="utf-8")
        for vector in (background, foreground):
            for item in vector.paths:
                if item.path_data not in svg:
                    problems.append(f"{SVG_ICON.name}: missing path from {vector.name}: {item.path_data[:48]}...")
        for vector in (background, foreground):
            for item in vector.paths:
                gradients = [item.fill_gradient] if item.fill_gradient is not None else []
                for gradient in gradients:
                    assert gradient is not None
                    for _offset, color in gradient.stops:
                        if svg_hex(color) not in svg.upper() and svg_hex(color) not in svg:
                            problems.append(f"{SVG_ICON.name}: missing stop color {svg_hex(color)}")
        for combined in (background, foreground):
            if f'viewBox="0 0 {combined.viewport_width:g} {combined.viewport_height:g}"' not in svg:
                problems.append(f"{SVG_ICON.name}: wrong viewBox for {combined.name}")

    if not SVG_LOGO.exists():
        problems.append(f"missing {SVG_LOGO}")
    else:
        svg = SVG_LOGO.read_text(encoding="utf-8")
        for item in logo.paths:
            if item.path_data not in svg:
                problems.append(f"{SVG_LOGO.name}: missing ic_logo path: {item.path_data[:48]}...")
        if 'fill="currentColor"' not in svg and 'stroke="currentColor"' not in svg:
            problems.append(f"{SVG_LOGO.name}: logo is not tintable with currentColor")
        if 'fill-rule="evenodd"' not in svg:
            problems.append(f"{SVG_LOGO.name}: eye cut-outs must use evenOdd fill")
        if f'viewBox="0 0 {logo.viewport_width:g} {logo.viewport_height:g}"' not in svg:
            problems.append(f"{SVG_LOGO.name}: wrong logo viewBox")
    return problems


# --------------------------------------------------------------------------
# Raster and ICO validation (no Pillow; used by --check)
# --------------------------------------------------------------------------

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
EXPECTED_PNG_SIZES = {
    ICON_DIR / "droid-mascot-source.png": 1024,
    ICON_DIR / "icon.png": 1024,
    PUBLIC_DIR / "droid-icon.png": 1024,
    ICON_DIR / "128x128@2x.png": 256,
    ICON_DIR / "128x128.png": 128,
    ICON_DIR / "32x32.png": 32,
}
EXPECTED_ICO_SIZES = (16, 24, 32, 48, 64, 256)
TAURI_CLI_VERSION = "2.13.1"


def _png_ihdr(data: bytes) -> tuple[int, int, int, int] | None:
    """Return (width, height, bit depth, colour type) from a PNG IHDR."""
    if len(data) < 26 or data[:8] != PNG_MAGIC or data[12:16] != b"IHDR":
        return None
    width = int.from_bytes(data[16:20], "big")
    height = int.from_bytes(data[20:24], "big")
    bit_depth = data[24]
    colour_type = data[25]
    return width, height, bit_depth, colour_type


def _png_dimensions(data: bytes) -> tuple[int, int] | None:
    ihdr = _png_ihdr(data)
    return None if ihdr is None else (ihdr[0], ihdr[1])


def check_committed_rasters() -> list[str]:
    problems: list[str] = []
    raster_bytes: dict[Path, bytes] = {}

    for path, expected_size in EXPECTED_PNG_SIZES.items():
        if not path.exists():
            problems.append(f"missing {path.relative_to(ROOT)}")
            continue
        data = path.read_bytes()
        raster_bytes[path] = data
        dims = _png_dimensions(data)
        if dims is None:
            problems.append(f"{path.relative_to(ROOT)}: not a valid PNG file")
            continue
        if dims != (expected_size, expected_size):
            problems.append(
                f"{path.relative_to(ROOT)}: expected {expected_size}x{expected_size}, got {dims[0]}x{dims[1]}"
            )
        ihdr = _png_ihdr(data)
        if ihdr is not None and (ihdr[2], ihdr[3]) != (8, 6):
            problems.append(
                f"{path.relative_to(ROOT)}: expected 8-bit RGBA PNG (bit depth 8, colour type 6), got depth {ihdr[2]}, type {ihdr[3]}"
            )

    master_png = raster_bytes.get(ICON_DIR / "droid-mascot-source.png")
    icon_png = raster_bytes.get(ICON_DIR / "icon.png")
    public_png = raster_bytes.get(PUBLIC_DIR / "droid-icon.png")
    if master_png is not None:
        if icon_png is not None and icon_png != master_png:
            problems.append("src-tauri/icons/icon.png differs from the RGBA master")
        if public_png is not None and public_png != master_png:
            problems.append("public/droid-icon.png differs from the RGBA master")

    ico_path = ICON_DIR / "icon.ico"
    rel_ico = ico_path.relative_to(ROOT)
    if not ico_path.exists():
        problems.append(f"missing {rel_ico}")
    else:
        data = ico_path.read_bytes()
        if len(data) < 6 or data[:4] != b"\x00\x00\x01\x00":
            problems.append(f"{rel_ico}: not a valid ICO header")
        else:
            count = int.from_bytes(data[4:6], "little")
            entries: list[tuple[int, int, int, int, int]] = []
            for index in range(count):
                offset = 6 + index * 16
                if offset + 16 > len(data):
                    problems.append(f"{rel_ico}: truncated directory entry {index}")
                    break
                width = data[offset] or 256
                height = data[offset + 1] or 256
                bpp = int.from_bytes(data[offset + 6 : offset + 8], "little")
                size = int.from_bytes(data[offset + 8 : offset + 12], "little")
                payload_offset = int.from_bytes(data[offset + 12 : offset + 16], "little")
                entries.append((width, height, bpp, size, payload_offset))
            actual_sizes = sorted({width for width, _h, _b, _s, _o in entries if width == _h})
            if tuple(actual_sizes) != EXPECTED_ICO_SIZES:
                problems.append(
                    f"{rel_ico}: expected sizes {list(EXPECTED_ICO_SIZES)}, got {actual_sizes}"
                )
            for width, height, bpp, size, payload_offset in entries:
                if width != height:
                    problems.append(f"{rel_ico}: non-square entry {width}x{height}")
                if bpp != 32:
                    problems.append(f"{rel_ico}: entry {width}x{height} is {bpp}-bit, expected 32-bit RGBA")
                if size <= 0 or payload_offset + size > len(data):
                    problems.append(
                        f"{rel_ico}: entry {width}x{height} extends past the end of the file"
                    )
                    continue
                payload = data[payload_offset : payload_offset + size]
                if payload[:8] == PNG_MAGIC:
                    ihdr = _png_ihdr(payload)
                    if ihdr is None or (ihdr[0], ihdr[1]) != (width, height):
                        problems.append(
                            f"{rel_ico}: PNG entry {width}x{height} reports {None if ihdr is None else ihdr[:2]}"
                        )
                    elif (ihdr[2], ihdr[3]) != (8, 6):
                        problems.append(
                            f"{rel_ico}: PNG entry {width}x{height} is not 8-bit RGBA"
                        )
                elif len(payload) >= 16 and int.from_bytes(payload[:4], "little") == 40:
                    # BITMAPINFOHEADER: biHeight includes the XOR and AND masks.
                    dib_width = int.from_bytes(payload[4:8], "little")
                    dib_height = abs(int.from_bytes(payload[8:12], "little")) // 2
                    dib_bpp = int.from_bytes(payload[14:16], "little")
                    if (dib_width, dib_height) != (width, height):
                        problems.append(
                            f"{rel_ico}: bitmap entry {width}x{height} reports {dib_width}x{dib_height}"
                        )
                    if dib_bpp != 32:
                        problems.append(f"{rel_ico}: bitmap entry {width}x{height} is {dib_bpp}-bit")
                else:
                    problems.append(f"{rel_ico}: entry {width}x{height} has an unknown payload")
    return problems


# --------------------------------------------------------------------------
# Generation (development only: headless Edge/Chromium + Pillow + Tauri CLI)
# --------------------------------------------------------------------------


def _find_browser() -> Path:
    override = os.environ.get("DROID_BROWSER")
    candidates = [Path(override)] if override else []
    if sys.platform == "win32":
        for base in (os.environ.get("PROGRAMFILES(X86)"), os.environ.get("PROGRAMFILES"), os.environ.get("LOCALAPPDATA")):
            if not base:
                continue
            for rel in (
                "Microsoft/Edge/Application/msedge.exe",
                "Google/Chrome/Application/chrome.exe",
            ):
                candidates.append(Path(base) / rel)
    else:
        for name in ("msedge", "chromium", "chromium-browser", "google-chrome"):
            found = shutil.which(name)
            if found:
                candidates.append(Path(found))
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    raise SystemExit("No Chromium/Edge browser found; set DROID_BROWSER to its executable path.")


def render_master(svg_text: str) -> None:
    from PIL import Image

    browser = _find_browser()
    html = f"""<!doctype html><html><head><meta charset="utf-8"><style>
html,body{{margin:0;padding:0;width:1024px;height:1024px;background:transparent;overflow:hidden}}
svg{{display:block;width:1024px;height:1024px}}
</style></head><body>{svg_text}</body></html>"""
    with tempfile.TemporaryDirectory(prefix="droid-icon-") as tmp:
        tmp_path = Path(tmp)
        page = tmp_path / "render.html"
        shot = tmp_path / "render.png"
        profile = tmp_path / "profile"
        page.write_text(html, encoding="utf-8")
        subprocess.run(
            [
                str(browser),
                "--headless=new",
                "--disable-gpu",
                "--hide-scrollbars",
                "--force-device-scale-factor=1",
                "--window-size=1024,1024",
                "--default-background-color=00000000",
                f"--user-data-dir={profile}",
                f"--screenshot={shot}",
                page.as_uri(),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        image = Image.open(shot).convert("RGBA")
    if image.size != (1024, 1024):
        raise SystemExit(f"Rendered icon has unexpected size {image.size}; expected 1024x1024.")
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    image.save(ICON_DIR / "droid-mascot-source.png", format="PNG", optimize=True)
    image.save(ICON_DIR / "icon.png", format="PNG", optimize=True)
    image.save(PUBLIC_DIR / "droid-icon.png", format="PNG", optimize=True)


def generate_with_tauri_cli() -> None:
    npx = shutil.which("npx.cmd" if sys.platform == "win32" else "npx") or "npx"
    subprocess.run(
        [
            npx,
            "--yes",
            f"@tauri-apps/cli@{TAURI_CLI_VERSION}",
            "icon",
            str(ICON_DIR / "droid-mascot-source.png"),
            "--output",
            str(ICON_DIR),
        ],
        check=True,
    )
    # Keep only the Windows/Tauri icon set referenced by tauri.conf.json and
    # brand checks; remove the other platform outputs the CLI also writes.
    for extra in ("android", "ios"):
        target = ICON_DIR / extra
        if target.exists():
            shutil.rmtree(target)
    for pattern in ("icon.icns", "64x64.png", "StoreLogo.png", "Square*.png"):
        for target in ICON_DIR.glob(pattern):
            target.unlink()
    # The CLI resizes icon.png to 512 px; keep the canonical RGBA master there
    # and in public/ so both public and installer-facing PNGs match 1:1.
    master = ICON_DIR / "droid-mascot-source.png"
    shutil.copyfile(master, ICON_DIR / "icon.png")
    shutil.copyfile(master, PUBLIC_DIR / "droid-icon.png")


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="validate committed SVGs and PNG/ICO outputs against the Android XML sources",
    )
    args = parser.parse_args(list(argv) if argv is not None else None)

    if args.check:
        problems = check_committed_svg() + check_committed_rasters()
        if problems:
            for problem in problems:
                print(f"ERROR: {problem}", file=sys.stderr)
            return 1
        print("Brand assets match the Android vector XML sources and raster/ICO outputs are valid.")
        return 0

    background = load_vector(BACKGROUND_XML)
    foreground = load_vector(FOREGROUND_XML)
    logo = load_vector(LOGO_XML)

    ICON_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    icon_svg = launcher_svg(background, foreground)
    SVG_ICON.write_text(icon_svg, encoding="utf-8", newline="\n")
    SVG_LOGO.write_text(vector_to_svg(logo, monochrome=True), encoding="utf-8", newline="\n")

    render_master(icon_svg)
    generate_with_tauri_cli()
    problems = check_committed_svg() + check_committed_rasters()
    if problems:
        for problem in problems:
            print(f"ERROR: {problem}", file=sys.stderr)
        return 1
    print("Generated Droid brand assets from", ANDROID_DIR)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
