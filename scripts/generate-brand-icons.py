"""Generate Droid Windows brand assets directly from the Android vector XMLs.

The Android reference drawables in ``brand/android`` are the single source of
truth. Nothing in this script hand-copies coordinates: paths, gradients,
alphas and viewports are parsed from:

- ``brand/android/ic_launcher_background.xml``
- ``brand/android/ic_launcher_foreground.xml``
- ``brand/android/ic_logo.xml``

Outputs:
- ``public/droid-icon.svg`` (launcher icon as SVG)
- ``public/droid-logo.svg`` (monochrome Dash mark, ``currentColor``)
- ``src-tauri/icons/{icon.png,32x32.png,128x128.png,icon.ico}``
- ``public/droid-icon.png``

Usage (development time only, requires Pillow for raster outputs):
    python scripts/generate-brand-icons.py
    python scripts/generate-brand-icons.py --check   # no Pillow needed

``--check`` validates both the committed SVGs against the Android XML sources
and the committed raster/ICO outputs (PNG signature and dimensions plus every
ICO directory entry and its embedded payload) with the standard library.
"""
from __future__ import annotations

import argparse
import math
import re
import sys
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

ROOT = Path(__file__).resolve().parent.parent
ANDROID_DIR = ROOT / "brand" / "android"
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
    ICON_DIR / "icon.png": 1024,
    PUBLIC_DIR / "droid-icon.png": 1024,
    ICON_DIR / "128x128.png": 128,
    ICON_DIR / "32x32.png": 32,
}
EXPECTED_ICO_SIZES = (16, 24, 32, 48, 64, 128, 256)


def _png_dimensions(data: bytes) -> tuple[int, int] | None:
    if len(data) < 24 or data[:8] != PNG_MAGIC or data[12:16] != b"IHDR":
        return None
    width = int.from_bytes(data[16:20], "big")
    height = int.from_bytes(data[20:24], "big")
    return width, height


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

    icon_png = raster_bytes.get(ICON_DIR / "icon.png")
    public_png = raster_bytes.get(PUBLIC_DIR / "droid-icon.png")
    if icon_png is not None and public_png is not None and icon_png != public_png:
        problems.append("public/droid-icon.png differs from src-tauri/icons/icon.png")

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
            entries: list[tuple[int, int, int, int]] = []
            for index in range(count):
                offset = 6 + index * 16
                if offset + 16 > len(data):
                    problems.append(f"{rel_ico}: truncated directory entry {index}")
                    break
                width = data[offset] or 256
                height = data[offset + 1] or 256
                size = int.from_bytes(data[offset + 8 : offset + 12], "little")
                payload_offset = int.from_bytes(data[offset + 12 : offset + 16], "little")
                entries.append((width, height, size, payload_offset))
            actual_sizes = sorted({width for width, _h, _s, _o in entries if width == _h})
            if tuple(actual_sizes) != EXPECTED_ICO_SIZES:
                problems.append(
                    f"{rel_ico}: expected sizes {list(EXPECTED_ICO_SIZES)}, got {actual_sizes}"
                )
            for width, height, size, payload_offset in entries:
                if width != height:
                    problems.append(f"{rel_ico}: non-square entry {width}x{height}")
                if size <= 0 or payload_offset + size > len(data):
                    problems.append(
                        f"{rel_ico}: entry {width}x{height} extends past the end of the file"
                    )
                    continue
                payload = data[payload_offset : payload_offset + size]
                if payload[:8] == PNG_MAGIC:
                    dims = _png_dimensions(payload)
                    if dims != (width, height):
                        problems.append(
                            f"{rel_ico}: PNG entry {width}x{height} reports {dims}"
                        )
                elif len(payload) >= 8 and int.from_bytes(payload[:4], "little") == 40:
                    # BITMAPINFOHEADER: biHeight includes the XOR and AND masks.
                    dib_width = int.from_bytes(payload[4:8], "little")
                    dib_height = abs(int.from_bytes(payload[8:12], "little")) // 2
                    if (dib_width, dib_height) != (width, height):
                        problems.append(
                            f"{rel_ico}: bitmap entry {width}x{height} reports {dib_width}x{dib_height}"
                        )
                else:
                    problems.append(f"{rel_ico}: entry {width}x{height} has an unknown payload")
    return problems


# --------------------------------------------------------------------------
# Path parsing and rasterization (Pillow)
# --------------------------------------------------------------------------

_TOKEN_RE = re.compile(r"[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?")


def _tokenize(path_data: str) -> list[str]:
    return _TOKEN_RE.findall(path_data.replace(",", " ").replace("\n", " "))


def _arc_points(
    start: tuple[float, float],
    rx: float,
    ry: float,
    rotation: float,
    large_arc: bool,
    sweep: bool,
    end: tuple[float, float],
    steps: int = 24,
) -> list[tuple[float, float]]:
    x0, y0 = start
    x1, y1 = end
    if rx == 0 or ry == 0 or (x0 == x1 and y0 == y1):
        return [end]
    phi = math.radians(rotation)
    cos_phi, sin_phi = math.cos(phi), math.sin(phi)
    dx, dy = (x0 - x1) / 2.0, (y0 - y1) / 2.0
    x0p = cos_phi * dx + sin_phi * dy
    y0p = -sin_phi * dx + cos_phi * dy
    rx, ry = abs(rx), abs(ry)
    lam = (x0p * x0p) / (rx * rx) + (y0p * y0p) / (ry * ry)
    if lam > 1.0:
        scale = math.sqrt(lam)
        rx *= scale
        ry *= scale
    numerator = max(0.0, rx * rx * ry * ry - rx * rx * y0p * y0p - ry * ry * x0p * x0p)
    denominator = rx * rx * y0p * y0p + ry * ry * x0p * x0p
    factor = math.sqrt(numerator / denominator) if denominator != 0 else 0.0
    if large_arc == sweep:
        factor = -factor
    cxp = factor * (rx * y0p / ry)
    cyp = factor * (-ry * x0p / rx)
    cx = cos_phi * cxp - sin_phi * cyp + (x0 + x1) / 2.0
    cy = sin_phi * cxp + cos_phi * cyp + (y0 + y1) / 2.0

    def angle(ux: float, uy: float, vx: float, vy: float) -> float:
        dot = ux * vx + uy * vy
        length = math.hypot(ux, uy) * math.hypot(vx, vy)
        value = max(-1.0, min(1.0, dot / length)) if length else 1.0
        sign = -1.0 if ux * vy - uy * vx < 0 else 1.0
        return sign * math.acos(value)

    theta1 = angle(1.0, 0.0, (x0p - cxp) / rx, (y0p - cyp) / ry)
    delta = angle(
        (x0p - cxp) / rx,
        (y0p - cyp) / ry,
        (-x0p - cxp) / rx,
        (-y0p - cyp) / ry,
    )
    if not sweep and delta > 0:
        delta -= 2 * math.pi
    elif sweep and delta < 0:
        delta += 2 * math.pi
    points: list[tuple[float, float]] = []
    for index in range(1, steps + 1):
        theta = theta1 + delta * index / steps
        px = cx + rx * math.cos(theta) * cos_phi - ry * math.sin(theta) * sin_phi
        py = cy + rx * math.cos(theta) * sin_phi + ry * math.sin(theta) * cos_phi
        points.append((px, py))
    return points


def path_to_subpaths(path_data: str, steps: int = 20) -> list[tuple[list[tuple[float, float]], bool]]:
    """Flatten Android pathData into subpath polygons and closed flags."""
    tokens = _tokenize(path_data)
    index = 0
    command = ""
    cx = cy = 0.0
    start_x = start_y = 0.0
    last_ctrl: tuple[float, float] | None = None
    last_cmd = ""
    subpaths: list[tuple[list[tuple[float, float]], bool]] = []
    current: list[tuple[float, float]] = []

    def num() -> float:
        nonlocal index
        value = float(tokens[index])
        index += 1
        return value

    def flush(closed: bool) -> None:
        nonlocal current
        if len(current) >= 2:
            subpaths.append((current, closed))
        current = []

    while index < len(tokens):
        token = tokens[index]
        if token.isalpha():
            command = token
            index += 1
        elif command == "":
            index += 1
            continue
        elif command in ("M", "m"):
            command = "L" if command == "M" else "l"
        elif command == "Z":
            index += 1
            continue
        elif command == "z":
            index += 1
            continue

        rel = command.islower()
        upper = command.upper()

        if upper == "M":
            x, y = num(), num()
            if rel:
                x, y = cx + x, cy + y
            flush(False)
            cx, cy = x, y
            start_x, start_y = x, y
            current = [(cx, cy)]
            last_ctrl = None
            last_cmd = "M"
            continue
        if upper == "Z":
            flush(True)
            current = [(start_x, start_y)]
            cx, cy = start_x, start_y
            last_ctrl = None
            last_cmd = "Z"
            continue
        if upper == "L":
            x, y = num(), num()
            if rel:
                x, y = cx + x, cy + y
            cx, cy = x, y
            current.append((cx, cy))
            last_ctrl = None
        elif upper == "H":
            x = num()
            cx = cx + x if rel else x
            current.append((cx, cy))
            last_ctrl = None
        elif upper == "V":
            y = num()
            cy = cy + y if rel else y
            current.append((cx, cy))
            last_ctrl = None
        elif upper == "C":
            x1, y1, x2, y2, x, y = (num() for _ in range(6))
            if rel:
                x1, y1, x2, y2, x, y = cx + x1, cy + y1, cx + x2, cy + y2, cx + x, cy + y
            for step in range(1, steps + 1):
                t = step / steps
                mt = 1 - t
                px = mt**3 * cx + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t**3 * x
                py = mt**3 * cy + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t**3 * y
                current.append((px, py))
            last_ctrl = (x2, y2)
            cx, cy = x, y
        elif upper == "S":
            x2, y2, x, y = (num() for _ in range(4))
            if rel:
                x2, y2, x, y = cx + x2, cy + y2, cx + x, cy + y
            if last_ctrl is not None and last_cmd in ("C", "S"):
                x1, y1 = 2 * cx - last_ctrl[0], 2 * cy - last_ctrl[1]
            else:
                x1, y1 = cx, cy
            for step in range(1, steps + 1):
                t = step / steps
                mt = 1 - t
                px = mt**3 * cx + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t**3 * x
                py = mt**3 * cy + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t**3 * y
                current.append((px, py))
            last_ctrl = (x2, y2)
            cx, cy = x, y
        elif upper == "Q":
            x1, y1, x, y = (num() for _ in range(4))
            if rel:
                x1, y1, x, y = cx + x1, cy + y1, cx + x, cy + y
            for step in range(1, steps + 1):
                t = step / steps
                mt = 1 - t
                px = mt * mt * cx + 2 * mt * t * x1 + t * t * x
                py = mt * mt * cy + 2 * mt * t * y1 + t * t * y
                current.append((px, py))
            last_ctrl = (x1, y1)
            cx, cy = x, y
        elif upper == "T":
            x, y = num(), num()
            if rel:
                x, y = cx + x, cy + y
            if last_ctrl is not None and last_cmd in ("Q", "T"):
                x1, y1 = 2 * cx - last_ctrl[0], 2 * cy - last_ctrl[1]
            else:
                x1, y1 = cx, cy
            for step in range(1, steps + 1):
                t = step / steps
                mt = 1 - t
                px = mt * mt * cx + 2 * mt * t * x1 + t * t * x
                py = mt * mt * cy + 2 * mt * t * y1 + t * t * y
                current.append((px, py))
            last_ctrl = (x1, y1)
            cx, cy = x, y
        elif upper == "A":
            rx, ry, rotation = num(), num(), num()
            large_arc = num() != 0.0
            sweep = num() != 0.0
            x, y = num(), num()
            if rel:
                x, y = cx + x, cy + y
            current.extend(_arc_points((cx, cy), rx, ry, rotation, large_arc, sweep, (x, y), steps))
            cx, cy = x, y
            last_ctrl = None
        else:
            index += 1
            continue
        last_cmd = upper
    flush(False)
    return subpaths


def _fill_mask(size: tuple[int, int], vector: AndroidVector, item: VectorPath) -> "Image.Image":
    from PIL import Image, ImageChops, ImageDraw

    width, height = size
    sx = width / vector.viewport_width
    sy = height / vector.viewport_height
    mask = Image.new("L", size, 0)
    for points, _closed in path_to_subpaths(item.path_data):
        scaled = [(x * sx, y * sy) for x, y in points]
        if len(scaled) < 3:
            continue
        layer = Image.new("L", size, 0)
        ImageDraw.Draw(layer).polygon(scaled, fill=255)
        if item.fill_type.lower() == "evenodd":
            mask = ImageChops.logical_xor(mask.convert("1"), layer.convert("1")).convert("L")
        else:
            mask = ImageChops.lighter(mask, layer)
    return mask


def _paint_fill(image: "Image.Image", vector: AndroidVector, item: VectorPath) -> None:
    from PIL import Image, ImageDraw

    width, height = image.size
    sx = width / vector.viewport_width
    sy = height / vector.viewport_height
    mask = _fill_mask((width, height), vector, item)
    if item.fill_gradient is None:
        if item.fill is None:
            return
        layer = Image.new("RGBA", (width, height), item.fill)
        alpha = layer.getchannel("A")
        alpha = Image.composite(alpha, Image.new("L", (width, height), 0), mask)
        layer.putalpha(alpha)
        image.alpha_composite(layer)
        return
    gradient = item.fill_gradient
    grad = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    pixels = grad.load()
    stops = gradient.stops
    if gradient.kind == "radial":
        cx = gradient.attrs.get("centerX", 0.0) * sx
        cy = gradient.attrs.get("centerY", 0.0) * sy
        radius = max(1e-6, gradient.attrs.get("gradientRadius", 1.0) * max(sx, sy))
    else:
        x1 = gradient.attrs.get("startX", 0.0) * sx
        y1 = gradient.attrs.get("startY", 0.0) * sy
        x2 = gradient.attrs.get("endX", 0.0) * sx
        y2 = gradient.attrs.get("endY", 0.0) * sy
        dx, dy = x2 - x1, y2 - y1
        denom = dx * dx + dy * dy or 1.0

    def sample(t: float) -> tuple[int, int, int, int]:
        t = max(0.0, min(1.0, t))
        if t <= stops[0][0]:
            return stops[0][1]
        for idx in range(1, len(stops)):
            lo, hi = stops[idx - 1], stops[idx]
            if t <= hi[0]:
                span = (hi[0] - lo[0]) or 1.0
                f = (t - lo[0]) / span
                return tuple(
                    round(lo[1][channel] + (hi[1][channel] - lo[1][channel]) * f)
                    for channel in range(4)
                )
        return stops[-1][1]

    bbox = mask.getbbox()
    if bbox is None:
        return
    left, top, right, bottom = bbox
    for y in range(top, bottom):
        for x in range(left, right):
            if mask.getpixel((x, y)) == 0:
                continue
            if gradient.kind == "radial":
                t = math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius
            else:
                t = ((x + 0.5 - x1) * dx + (y + 0.5 - y1) * dy) / denom
            pixels[x, y] = sample(t)
    alpha = grad.getchannel("A")
    grad.putalpha(Image.composite(alpha, Image.new("L", (width, height), 0), mask))
    image.alpha_composite(grad)


def _paint_stroke(image: "Image.Image", vector: AndroidVector, item: VectorPath) -> None:
    from PIL import Image, ImageDraw

    if item.stroke is None or item.stroke_width <= 0:
        return
    width, height = image.size
    sx = width / vector.viewport_width
    sy = height / vector.viewport_height
    stroke_px = max(1, round(item.stroke_width * (sx + sy) / 2.0))
    layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    radius = stroke_px / 2.0
    for points, closed in path_to_subpaths(item.path_data):
        scaled = [(x * sx, y * sy) for x, y in points]
        if closed:
            scaled = scaled + [scaled[0]]
        if len(scaled) < 2:
            continue
        draw.line(scaled, fill=item.stroke, width=stroke_px, joint="curve")
        if item.stroke_line_cap == "round" or item.stroke_line_join == "round":
            for px, py in scaled:
                draw.ellipse((px - radius, py - radius, px + radius, py + radius), fill=item.stroke)
    image.alpha_composite(layer)


def render_vector(vector: AndroidVector, size: int, canvas: "Image.Image | None" = None):
    from PIL import Image

    image = canvas if canvas is not None else Image.new("RGBA", (size, size), (0, 0, 0, 0))
    for item in vector.paths:
        _paint_fill(image, vector, item)
    for item in vector.paths:
        _paint_stroke(image, vector, item)
    return image


def render_launcher(size: int = 1024):
    from PIL import Image

    background = load_vector(BACKGROUND_XML)
    foreground = load_vector(FOREGROUND_XML)
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    render_vector(background, size, image)
    render_vector(foreground, size, image)
    return image


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="validate committed SVGs and raster/ICO outputs against the Android XML sources",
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

    from PIL import Image  # imported lazily so --check works without Pillow

    background = load_vector(BACKGROUND_XML)
    foreground = load_vector(FOREGROUND_XML)
    logo = load_vector(LOGO_XML)

    ICON_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    SVG_ICON.write_text(launcher_svg(background, foreground), encoding="utf-8", newline="\n")
    SVG_LOGO.write_text(vector_to_svg(logo, monochrome=True), encoding="utf-8", newline="\n")

    master = render_launcher(1024)
    master.save(ICON_DIR / "icon.png")
    master.save(PUBLIC_DIR / "droid-icon.png")
    master.resize((128, 128), Image.LANCZOS).save(ICON_DIR / "128x128.png")
    master.resize((32, 32), Image.LANCZOS).save(ICON_DIR / "32x32.png")
    master.resize((256, 256), Image.LANCZOS).save(
        ICON_DIR / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print("Generated Droid brand assets from", ANDROID_DIR)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
