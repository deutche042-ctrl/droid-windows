"""Generate Windows Droid icons from the Android reference launcher vector geometry.

Run at development time (no runtime dependency): `python scripts/generate-brand-icons.py`.
Requires Pillow. The geometry/colors are taken from the read-only Android reference
res/drawable/ic_launcher_background.xml and ic_launcher_foreground.xml.
"""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICON_DIR = ROOT / "src-tauri" / "icons"
PUBLIC_DIR = ROOT / "public"


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def lerp_color(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return tuple(round(lerp(a, b, t)) for a, b in zip(c1, c2))


def gradient_field(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 255))
    px = img.load()
    top = (0x6A, 0x70, 0xEE)
    bottom = (0x47, 0x4C, 0xC4)
    for y in range(size):
        # Background gradient spans viewport y=18..90 of 108.
        t = max(0.0, min(1.0, ((y / size * 108) - 18) / (90 - 18)))
        color = lerp_color(top, bottom, t)
        for x in range(size):
            px[x, y] = (*color, 255)
    return img


def sample_quadratic(p0, p1, p2, steps=12):
    pts = []
    for i in range(1, steps + 1):
        t = i / steps
        x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t ** 2 * p2[0]
        y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t ** 2 * p2[1]
        pts.append((x, y))
    return pts


def sample_cubic(p0, p1, p2, p3, steps=24):
    pts = []
    for i in range(1, steps + 1):
        t = i / steps
        mt = 1 - t
        x = mt ** 3 * p0[0] + 3 * mt ** 2 * t * p1[0] + 3 * mt * t ** 2 * p2[0] + t ** 3 * p3[0]
        y = mt ** 3 * p0[1] + 3 * mt ** 2 * t * p1[1] + 3 * mt * t ** 2 * p2[1] + t ** 3 * p3[1]
        pts.append((x, y))
    return pts


def render(size: int = 1024) -> Image.Image:
    scale = size / 108.0

    def P(x: float, y: float) -> tuple[float, float]:
        return (x * scale, y * scale)

    img = gradient_field(size)
    draw = ImageDraw.Draw(img, "RGBA")
    width = max(1, round(2.54 * scale))

    # Antenna stalk from the foreground vector's quadratic path chain.
    segments = [
        ((54.0, 47.62), (54.22, 46.28), (54.36, 45.61)),
        ((54.36, 45.61), (54.5, 44.94), (54.67, 44.29)),
        ((54.67, 44.29), (54.85, 43.63), (55.07, 42.99)),
        ((55.07, 42.99), (55.29, 42.34), (55.55, 41.72)),
        ((55.55, 41.72), (55.82, 41.09), (56.14, 40.49)),
        ((56.14, 40.49), (56.45, 39.89), (56.82, 39.32)),
        ((56.82, 39.32), (57.19, 38.74), (57.61, 38.21)),
        ((57.61, 38.21), (58.04, 37.68), (58.51, 37.19)),
        ((58.51, 37.19), (58.98, 36.7), (59.5, 36.26)),
        ((59.5, 36.26), (60.02, 35.82), (60.59, 35.44)),
        ((60.59, 35.44), (61.15, 35.06), (61.76, 34.75)),
        ((61.76, 34.75), (62.06, 34.59), (62.36, 34.43)),
    ]
    pts = [P(54.0, 47.62)]
    cursor = pts[0]
    for p0, p1, p2 in segments:
        pts.extend(P(x, y) for x, y in sample_quadratic(p0, p1, p2, 8))
        cursor = pts[-1]
    draw.line(pts, fill=(0xE2, 0xE4, 0xFF, 255), width=width, joint="curve")
    for p in (pts[0], pts[-1]):
        r = width / 2
        draw.ellipse((p[0] - r, p[1] - r, p[0] + r, p[1] + r), fill=(0xE2, 0xE4, 0xFF, 255))

    # Antenna tip ball and its small highlight.
    cx, cy = P(62.36, 34.43)
    r = 3.79 * scale
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(0xF1, 0xE9, 0xFF, 255))
    hx, hy = P(62.36, 33.22)
    hr = 1.14 * scale
    draw.ellipse((hx - hr, hy - hr, hx + hr, hy + hr), fill=(255, 255, 255, 204))

    # Mochi body outline from the vector path.
    body_pts = [P(54.0, 44.92)]
    body_pts += sample_cubic((54.0, 44.92), (68.91, 44.92), (81.0, 57.99), (81.0, 74.11))
    body_pts += sample_cubic((81.0, 74.11), (81.0, 77.42), (81.0, 77.42), (81.0, 77.42))[:0]
    body_pts += [P(81.0, 77.42)]
    body_pts += sample_cubic((81.0, 77.42), (81.0, 89.89), (70.12, 100.0), (56.7, 100.0))
    body_pts += [P(51.3, 100.0)]
    body_pts += sample_cubic((51.3, 100.0), (37.88, 100.0), (27.0, 89.89), (27.0, 77.42))
    body_pts += [P(27.0, 74.11)]
    body_pts += sample_cubic((27.0, 74.11), (27.0, 57.99), (39.09, 44.92), (54.0, 44.92))
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).polygon(body_pts, fill=255)
    body_grad = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bpx = body_grad.load()
    top = (0xCD, 0xD1, 0xFF)
    bottom = (0xB9, 0xBF, 0xFF)
    y_top = int(44.92 * scale)
    y_bottom = int(100.0 * scale)
    for y in range(max(0, y_top), min(size, y_bottom + 1)):
        t = (y - y_top) / max(1, y_bottom - y_top)
        c = lerp_color(top, bottom, t)
        for x in range(size):
            bpx[x, y] = (*c, 255)
    img.paste(body_grad, (0, 0), mask)

    # Soft radial highlight over the body near (44.28, 58.14).
    hx, hy = P(44.28, 58.14)
    radius = 33.48 * scale
    highlight = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    hp = highlight.load()
    for y in range(max(0, int(hy - radius)), min(size, int(hy + radius) + 1)):
        for x in range(max(0, int(hx - radius)), min(size, int(hx + radius) + 1)):
            d = math.hypot(x - hx, y - hy) / radius
            if d >= 1:
                continue
            if d <= 0.5:
                a = lerp(0x6B, 0x1F, d / 0.5)
            else:
                a = lerp(0x1F, 0x00, (d - 0.5) / 0.5)
            hp[x, y] = (255, 255, 255, int(a))
    highlight.putalpha(Image.composite(highlight.getchannel("A"), Image.new("L", (size, size), 0), mask))
    img = Image.alpha_composite(img, highlight)
    draw = ImageDraw.Draw(img, "RGBA")

    # Eyes on the periwinkle body.
    ink = (0x16, 0x15, 0x1B, 255)
    for cx_v in (43.9, 64.1):
        ex, ey = P(cx_v, 75.78)
        rx, ry = 5.21 * scale, 6.88 * scale
        draw.ellipse((ex - rx, ey - ry, ex + rx, ey + ry), fill=ink)
    highlight_white = (255, 255, 255, 242)
    for cx_v in (45.47, 65.67):
        ex, ey = P(cx_v, 72.93)
        rr = 1.88 * scale
        draw.ellipse((ex - rr, ey - rr, ex + rr, ey + rr), fill=highlight_white)

    return img


def main() -> None:
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    master = render(1024)
    master.save(ICON_DIR / "icon.png")
    master.save(PUBLIC_DIR / "droid-icon.png")
    master.resize((128, 128), Image.LANCZOS).save(ICON_DIR / "128x128.png")
    master.resize((32, 32), Image.LANCZOS).save(ICON_DIR / "32x32.png")
    master.resize((256, 256), Image.LANCZOS).save(
        ICON_DIR / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print("Generated Droid icons in", ICON_DIR)


if __name__ == "__main__":
    main()
