/**
 * Canvas 2D port of Android `drawDash` / `drawEye` / `drawCall` / `antenna`
 * from `Dash.kt` at the pinned commit in `src/assets/mascot/android`.
 *
 * Coordinates and formulas match Compose's DrawScope one-for-one with
 * `density = 1` CSS px. Canvas paths are replayed from the same cubic/line
 * math (no `Path2D`, `roundRect`, `ellipse` or `ctx.filter`, so rendering is
 * identical in every Chromium/WebView2 build used by Tauri 2 and the jsdom
 * test context stays lightweight).
 */
import type { DashRig, DashTap } from "./rig";

const COLORS = {
  bodyTop: "#BAC0FF",
  body: "#A3ABFF",
  pale: "#ECEEFF",
  stalk: "#8A91EC",
  tip: "#D2C4FF",
  ink: "#16151B",
  glow: "#FFF0C8",
  blush: "#FF8DB6",
  mark: "#5A5FD6",
  accent: "#A9B0FF",
  lightGlow: "#7D83F2",
  darkLit: "#C7CBFF",
  shade: "#2A1E6E",
} as const;

const K = 0.5523;
const TAU = Math.PI * 2;

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function rgb(hex: string): Rgb {
  const value = parseInt(hex.slice(1), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

const COLOR_CACHE = new Map<string, Rgb>();
function components(hex: string): Rgb {
  let cached = COLOR_CACHE.get(hex);
  if (cached === undefined) {
    cached = rgb(hex);
    COLOR_CACHE.set(hex, cached);
  }
  return cached;
}

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = components(hex);
  return `rgba(${r},${g},${b},${Math.min(1, Math.max(0, alpha))})`;
}

function lerpHex(a: string, b: string, t: number): string {
  const ca = components(a);
  const cb = components(b);
  const f = Math.min(1, Math.max(0, t));
  const to = (x: number, y: number): string =>
    Math.round(x + (y - x) * f)
      .toString(16)
      .padStart(2, "0");
  return `#${to(ca.r, cb.r)}${to(ca.g, cb.g)}${to(ca.b, cb.b)}`.toUpperCase();
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DrawDashOptions {
  /** Drawn on a light background: lights are periwinkle instead of white. */
  onLight?: boolean;
  /** Show the antenna hook (default true). */
  hook?: boolean;
  hookAmt?: number;
  /** Rect of the screen when morphing to the frame body. */
  screen?: Rect;
  edge?: number;
  scale?: number;
  hairline?: string;
  shadow?: boolean;
}

const clamp = (value: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, value));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Android `screenCorner`: the corner radius of Droid's screen drawn `w` px wide. */
export function screenCorner(w: number, density = 1): number {
  return clamp(w * 0.1, 5 * density, 28 * density);
}

/** Android `headScaleDp`. */
export function headScaleDp(fwDp: number, scale = 1): number {
  return clamp((fwDp * scale) / 122, 0.6, 1.6) / scale;
}

/** Android `headRoomDp`. */
export function headRoomDp(nsDp: number, hook = true): number {
  return nsDp * (hook ? 33 : 16) + 2;
}

function circle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, TAU);
}

/** Android `DrawScope.soft`: a soft spot fading to nothing at its edge. */
function soft(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  hex: string,
  alpha: number,
): void {
  if (alpha < 0.005 || rx <= 0 || ry <= 0) {
    return;
  }
  const al = clamp(alpha, 0, 1);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  gradient.addColorStop(0, rgba(hex, al));
  gradient.addColorStop(0.55, rgba(hex, al * 0.55));
  gradient.addColorStop(1, rgba(hex, 0));
  circle(ctx, 0, 0, rx);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();
}

function fillPath(
  ctx: CanvasRenderingContext2D,
  fill: string | CanvasGradient,
  alpha = 1,
): void {
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function strokePath(
  ctx: CanvasRenderingContext2D,
  stroke: string,
  lineWidth: number,
  alpha = 1,
  cap: CanvasLineCap = "butt",
  join: CanvasLineJoin = "miter",
): void {
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = cap;
  ctx.lineJoin = join;
  ctx.stroke();
  ctx.restore();
}

/** Android `roundRect`: a clockwise rounded rectangle. */
function traceRoundRect(
  ctx: CanvasRenderingContext2D,
  l: number,
  t: number,
  r: number,
  b: number,
  rad: number,
): void {
  const rr = clamp(rad, 0, Math.max(0, Math.min(r - l, b - t) / 2));
  ctx.beginPath();
  ctx.moveTo(l + rr, t);
  ctx.lineTo(r - rr, t);
  ctx.bezierCurveTo(r - rr + rr * K, t, r, t + rr - rr * K, r, t + rr);
  ctx.lineTo(r, b - rr);
  ctx.bezierCurveTo(r, b - rr + rr * K, r - rr + rr * K, b, r - rr, b);
  ctx.lineTo(l + rr, b);
  ctx.bezierCurveTo(l + rr - rr * K, b, l, b - rr + rr * K, l, b - rr);
  ctx.lineTo(l, t + rr);
  ctx.bezierCurveTo(l, t + rr - rr * K, l + rr - rr * K, t, l + rr, t);
  ctx.closePath();
}

/**
 * Android `roundRectFromTop`: clockwise from `gap` right of a point `off`
 * from the top edge's middle, round to `gap` left of it.
 */
function traceRoundRectFromTop(
  ctx: CanvasRenderingContext2D,
  l: number,
  t: number,
  r: number,
  b: number,
  rad: number,
  gap: number,
  off: number,
): void {
  const rr = clamp(rad, 0, Math.max(0, Math.min(r - l, b - t) / 2));
  const mid = (l + r) / 2 + off;
  const gp = clamp(gap, 0, Math.max(0, (r - l) / 2 - rr));
  ctx.beginPath();
  ctx.moveTo(mid + gp, t);
  ctx.lineTo(r - rr, t);
  ctx.bezierCurveTo(r - rr + rr * K, t, r, t + rr - rr * K, r, t + rr);
  ctx.lineTo(r, b - rr);
  ctx.bezierCurveTo(r, b - rr + rr * K, r - rr + rr * K, b, r - rr, b);
  ctx.lineTo(l + rr, b);
  ctx.bezierCurveTo(l + rr - rr * K, b, l, b - rr + rr * K, l, b - rr);
  ctx.lineTo(l, t + rr);
  ctx.bezierCurveTo(l, t + rr - rr * K, l + rr - rr * K, t, l + rr, t);
  ctx.lineTo(mid - gp, t);
}

/** Android `headTo`: the head outline on an edge at `y0`. */
function traceHead(
  ctx: CanvasRenderingContext2D,
  hx: number,
  y0: number,
  hw: number,
  hh: number,
  fil: number,
): void {
  const l = hx - hw;
  const r = hx + hw;
  const top = y0 - hh;
  const f = fil;
  const rn = Math.max(0, Math.min(hw, hh - f)) * 0.96;
  ctx.lineTo(l - f, y0);
  ctx.bezierCurveTo(l - f + f * K, y0, l, y0 - f + f * K, l, y0 - f);
  ctx.lineTo(l, top + rn);
  ctx.bezierCurveTo(l, top + rn - rn * K, l + rn - rn * K, top, l + rn, top);
  ctx.lineTo(r - rn, top);
  ctx.bezierCurveTo(r - rn + rn * K, top, r, top + rn - rn * K, r, top + rn);
  ctx.lineTo(r, y0 - f);
  ctx.bezierCurveTo(r, y0 - f + f * K, r + f - f * K, y0, r + f, y0);
}

/** Android `antenna`: returns the tip position. */
function drawAntenna(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  stalkW: number,
  tipR: number,
  a0: number,
  curl: number,
  pale: number,
  glow: number,
  halo: number,
  onLight: boolean,
  shine: number,
): { x: number; y: number } {
  const n = 12;
  const xs = new Float64Array(n + 1);
  const ys = new Float64Array(n + 1);
  xs[0] = x;
  ys[0] = y;
  let px = x;
  let py = y;
  for (let i = 1; i <= n; i += 1) {
    const a = a0 + curl * 2 * ((i - 0.5) / n) ** 1.4;
    px += (Math.sin(a) * len) / n;
    py -= (Math.cos(a) * len) / n;
    xs[i] = px;
    ys[i] = py;
  }
  // through the midpoints with quadratic curves: smooth everywhere
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 1; i < n; i += 1) {
    const cx = xs[i] as number;
    const cy = ys[i] as number;
    const nx = xs[i + 1] as number;
    const ny = ys[i + 1] as number;
    ctx.quadraticCurveTo(cx, cy, (cx + nx) / 2, (cy + ny) / 2);
  }
  ctx.lineTo(px, py);
  const stalk = lerpHex(COLORS.stalk, "#C4C7E8", pale * 0.7);
  strokePath(ctx, stalk, stalkW, 1, "round", "round");

  const gl = clamp(glow, 0, 1.3);
  if (gl > 0.02) {
    soft(
      ctx,
      px,
      py,
      tipR * halo,
      tipR * halo,
      onLight ? COLORS.lightGlow : COLORS.glow,
      0.55 * Math.min(1, gl),
    );
  }
  const tip = lerpHex(
    lerpHex(COLORS.tip, "#FFF8E2", Math.min(1, gl * 0.7)),
    "#E4E5F4",
    pale,
  );
  circle(ctx, px, py, tipR);
  fillPath(ctx, tip);
  if (shine > 0.01 && tipR > 2) {
    circle(ctx, px - tipR * 0.3, py - tipR * 0.32, tipR * 0.3);
    fillPath(ctx, "#FFFFFF", 0.8 * shine);
  }
  return { x: px, y: py };
}

/** Android `drawCall`: signal rings going out left and right from the tip. */
function drawCall(
  ctx: CanvasRenderingContext2D,
  rig: DashRig,
  x: number,
  y: number,
  r: number,
  reach: number,
  width: number,
  color: string,
  amt: number,
): void {
  const r0 = r * 1.9 + width;
  const ring = (k: number, alpha: number): void => {
    if (alpha < 0.01) {
      return;
    }
    const rr = Math.max(0, r0 + reach * k);
    const a = clamp(alpha, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(x, y, rr, (-38 * Math.PI) / 180, (38 * Math.PI) / 180);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, rr, (142 * Math.PI) / 180, (218 * Math.PI) / 180);
    ctx.stroke();
    ctx.restore();
  };
  if (rig.calm) {
    ring(0.15, amt * 0.8);
    ring(0.55, amt * 0.45);
    return;
  }
  const boost = 1 + 0.4 * rig.callE;
  for (let i = 0; i <= 1; i += 1) {
    const k = (((rig.time / 1.8 + i * 0.5) % 1) + 1) % 1;
    ring(
      k,
      amt * smooth(0, 0.18, k) * (1 - k) * (1 - k) * boost,
    );
  }
}

/** Android `drawEye`: one filled outline, upper/lower half-ovals over the same width. */
function drawEye(
  ctx: CanvasRenderingContext2D,
  rig: DashRig,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  lx: number,
  ly: number,
  line: number,
  alpha: number,
): void {
  const o = clamp(rig.open.x * (1 - rig.blink), 0, 1);
  const sm = clamp(rig.smile.x, -1, 1);
  const h = line / 2;
  const ery = Math.max(0.3, ry - h);
  const tOpen = ery * (1 + 0.1 * Math.max(0, sm) + 0.45 * Math.min(0, sm));
  const bOpen = ery * (1 - 2.15 * Math.max(0, sm));
  const bow = ery * (sm >= 0 ? mix(-0.12, 0.5, sm) : mix(-0.12, -0.42, -sm));
  const T = mix(bow, tOpen, o) + h;
  const B = mix(-bow, bOpen, o) + h;
  const y = cy + ery * 0.18 * (1 - o) * (1 - Math.max(0, sm));
  ctx.beginPath();
  ctx.moveTo(cx - rx, y);
  ctx.bezierCurveTo(cx - rx, y - T * K, cx - rx * K, y - T, cx, y - T);
  ctx.bezierCurveTo(cx + rx * K, y - T, cx + rx, y - T * K, cx + rx, y);
  ctx.bezierCurveTo(cx + rx, y + B * K, cx + rx * K, y + B, cx, y + B);
  ctx.bezierCurveTo(cx - rx * K, y + B, cx - rx, y + B * K, cx - rx, y);
  ctx.closePath();
  fillPath(ctx, COLORS.ink, clamp(alpha, 0, 1));
  // a catchlight, in the open part only: it shrinks away as the eye closes or smiles
  const sp = smooth(0.5, 0.92, (T + B - 2 * h) / (2 * ery));
  if (sp > 0.01 && rx > 1.6) {
    circle(
      ctx,
      cx + rx * 0.3 - lx * rx * 0.06,
      y - T * 0.42 - ly * ry * 0.04,
      rx * 0.36 * sp,
    );
    fillPath(ctx, "#FFFFFF", clamp(alpha, 0, 1) * 0.95);
  }
}

interface BodyGeometry {
  w: number;
  y0: number;
  rtx: number;
  rty: number;
  rbx: number;
  rby: number;
  hh: number;
  hw: number;
  fil: number;
  hx: number;
}

function traceBody(ctx: CanvasRenderingContext2D, g: BodyGeometry): void {
  const x0 = -g.w / 2;
  const x1 = g.w / 2;
  const { y0, rtx, rty, rbx, rby } = g;
  ctx.beginPath();
  ctx.moveTo(x0 + rtx, y0);
  if (g.hh > 0.3 && g.hw > 0.5) {
    traceHead(ctx, g.hx, y0, g.hw, g.hh, g.fil);
  }
  ctx.lineTo(x1 - rtx, y0);
  ctx.bezierCurveTo(
    x1 - rtx + rtx * K,
    y0,
    x1,
    y0 + rty - rty * K,
    x1,
    y0 + rty,
  );
  ctx.lineTo(x1, -rby);
  ctx.bezierCurveTo(x1, -rby + rby * K, x1 - rbx + rbx * K, 0, x1 - rbx, 0);
  ctx.lineTo(x0 + rbx, 0);
  ctx.bezierCurveTo(x0 + rbx - rbx * K, 0, x0, -rby + rby * K, x0, -rby);
  ctx.lineTo(x0, y0 + rty);
  ctx.bezierCurveTo(
    x0,
    y0 + rty - rty * K,
    x0 + rtx - rtx * K,
    y0,
    x0 + rtx,
    y0,
  );
  ctx.closePath();
}

function samplePath(
  ctx: CanvasRenderingContext2D,
  draw: () => void,
  fraction: number,
): Array<{ x: number; y: number }> {
  // Replay the path into a small polyline recorder so the drain timer can draw
  // the first `fraction` of its length, like Android's PathMeasure.getSegment.
  const points: Array<{ x: number; y: number }> = [];
  let current = { x: 0, y: 0 };
  let start = { x: 0, y: 0 };
  const saved = ctx as unknown as Record<string, unknown>;
  const original = {
    beginPath: saved.beginPath,
    moveTo: saved.moveTo,
    lineTo: saved.lineTo,
    bezierCurveTo: saved.bezierCurveTo,
    closePath: saved.closePath,
  };
  const noop = (): void => undefined;
  saved.beginPath = noop;
  saved.moveTo = (x: number, y: number): void => {
    current = { x, y };
    start = { x, y };
    points.push({ ...current });
  };
  saved.lineTo = (x: number, y: number): void => {
    points.push({ x, y });
    current = { x, y };
  };
  const cubicSteps = 10;
  saved.bezierCurveTo = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x: number,
    y: number,
  ): void => {
    const sx = current.x;
    const sy = current.y;
    for (let i = 1; i <= cubicSteps; i += 1) {
      const t = i / cubicSteps;
      const mt = 1 - t;
      points.push({
        x:
          mt * mt * mt * sx +
          3 * mt * mt * t * x1 +
          3 * mt * t * t * x2 +
          t * t * t * x,
        y:
          mt * mt * mt * sy +
          3 * mt * mt * t * y1 +
          3 * mt * t * t * y2 +
          t * t * t * y,
      });
    }
    current = { x, y };
  };
  saved.closePath = (): void => {
    if (points.length > 0) {
      points.push({ ...start });
    }
  };
  try {
    draw();
  } finally {
    saved.beginPath = original.beginPath;
    saved.moveTo = original.moveTo;
    saved.lineTo = original.lineTo;
    saved.bezierCurveTo = original.bezierCurveTo;
    saved.closePath = original.closePath;
  }
  if (points.length < 2 || fraction <= 0) {
    return [];
  }
  const lengths: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1] as { x: number; y: number };
    const b = points[i] as { x: number; y: number };
    total += Math.hypot(b.x - a.x, b.y - a.y);
    lengths.push(total);
  }
  const target = total * clamp(fraction, 0, 1);
  const out: Array<{ x: number; y: number }> = [points[0] as { x: number; y: number }];
  for (let i = 1; i < points.length; i += 1) {
    const len = lengths[i] as number;
    const prevLen = lengths[i - 1] as number;
    const a = points[i - 1] as { x: number; y: number };
    const b = points[i] as { x: number; y: number };
    if (len <= target) {
      out.push(b);
      continue;
    }
    const span = len - prevLen;
    const t = span > 0 ? (target - prevLen) / span : 0;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    break;
  }
  return out;
}

/**
 * Draws `rig` into the canvas, matching Android `DrawScope.drawDash`.
 * As a creature he stands in the whole canvas; with `frame` at 1 his body is
 * the optional `screen` rect grown by `edge` with his head above it.
 */
export function drawDash(
  ctx: CanvasRenderingContext2D,
  rig: DashRig,
  width: number,
  height: number,
  options: DrawDashOptions = {},
): void {
  ctx.clearRect(0, 0, width, height);
  const dp = 1;
  const onLight = options.onLight === true;
  const hook = options.hook !== false;
  const hookAmt = options.hookAmt ?? (hook ? 1 : 0);
  const edge = options.edge ?? 3 * dp;
  const scale = options.scale ?? 1;
  const shadow = options.shadow !== false;
  const hairline = options.hairline ?? rgba(COLORS.shade, 0x33 / 255);

  const m = clamp(rig.frame.x, 0, 1);
  const present = clamp(rig.present.x, 0, 1);
  // the creature, fitted to his box
  const box: Rect = { x: 0, y: 0, width, height };
  const u = Math.min(box.width, box.height / 1.38);
  const w0 = u * 0.74;
  const h0 = w0 * 1.02;
  const groundC = box.y + box.height - u * 0.08;
  // features grow relative to him when he's small, as an icon's do
  const small = clamp((56 * dp - w0) / (36 * dp), 0, 1);
  // the frame: the screen grown by the edge
  const sr: Rect = options.screen ?? { x: 0, y: 0, width, height };
  const fw = sr.width + 2 * edge;
  const fh = sr.height + 2 * edge;
  const w = mix(w0, fw, m);
  const h = mix(h0, fh, m);
  const ground = mix(groundC, sr.y + sr.height + edge, m);
  const cx = mix(box.x + box.width / 2, sr.x + sr.width / 2, m);
  const ns = headScaleDp(fw / dp, scale) * dp;
  // the morph, in order: his eyes rise to the top as his head grows out of
  // it, then the screen opens inside him
  const em = smooth(0.06, 0.7, m);
  const nm = smooth(0.2, 0.78, m) * present;
  const sa = smooth(0.45, 0.95, m);
  // his pose, as a creature (about his base); a frame holds still and its
  // head does the moving
  const k = 1 - m;
  const kl = 1 - smooth(0, 0.45, m);
  const breath = rig.calm ? 0 : Math.sin(rig.breath) * rig.depth.x;
  const st = clamp(rig.stretch.x + rig.gSt, 0.82, 1.2);
  const sq = clamp(rig.squash.x + rig.gSq, -0.35, 0.35);
  const sx = 1 + ((1 + sq * 0.9) / Math.sqrt(st) * (1 - 0.008 * breath) - 1) * k;
  const sy = 1 + ((1 - sq) * st * (1 + 0.012 * breath) - 1) * k;
  const sizeK = clamp(u / (100 * dp), 0.35, 1);
  const lift = Math.max(0, rig.hop.x) * dp * sizeK * k;
  const tilt = rig.tilt.x * k;
  const shear = (rig.lean.x + rig.gLn) * kl;
  const screenR = screenCorner(sr.width * scale, dp) / scale;
  const frameR = screenR + edge;
  const rtx = mix(w0 / 2, frameR, m);
  const rty = mix(h0 * 0.53, frameR, m);
  const rbx = mix(w0 * 0.45, frameR, m);
  const rby = mix(h0 * 0.41, frameR, m);
  // his head, as a frame
  const hs = w / 2 - rtx;
  let hw = 14 * ns * nm * (1 + 0.3 * (rig.eyes.x - 1));
  let hh =
    ns *
      nm *
      clamp(11 * (1 + (st - 1) * 1.6), 8, 13) +
    nm * em * (Math.max(0, rig.hop.x) * 0.45 * ns + breath * 0.35 * ns);
  let fil = Math.min(3.6 * ns * nm, hh * 0.4);
  const fit = clamp((hs - dp) / Math.max(1e-3, hw + fil), 0, 1);
  hw *= fit;
  hh *= fit;
  fil *= fit;
  const room = Math.max(0, hs - dp - hw - fil);
  const hx = clamp(rig.lean.x * hw * 3 * em, -room, room);
  // a creature that leaves shrinks away; a frame that lets go fades instead
  const gone = mix(present, 1, smooth(0, 0.5, m));
  if (gone < 0.01) {
    return;
  }
  const pale = clamp(rig.pale.x, 0, 1);

  // a soft shadow on the ground, smaller as he rises
  if (shadow && k > 0.01) {
    const sk = 1 - clamp(lift / (40 * dp * sizeK), 0, 0.45);
    soft(
      ctx,
      cx,
      ground + 0.5 * dp,
      w0 * 0.42 * sk * gone,
      Math.max(1.2 * dp, w0 * 0.06) * sk * gone,
      COLORS.shade,
      0.17 * k * gone * sk,
    );
  }

  ctx.save();
  ctx.translate(cx, ground - lift);
  ctx.rotate(tilt);
  ctx.transform(1, 0, -shear, 1, 0, 0);
  ctx.scale(sx * gone, sy * gone);

  const y0 = -h;
  // the antenna, behind the body
  const showHook = mix(1, hookAmt, em) * mix(1, present, m);
  const len = rig.length.x * mix(w0 * 0.27 * (1 + 0.2 * small), 8 * ns, em) * showHook;
  const body: BodyGeometry = { w, y0, rtx, rty, rbx, rby, hh, hw, fil, hx };
  if (len > 0.5 * dp) {
    const bx = hx * em;
    const by = mix(
      y0 + Math.max(1.5 * dp, w0 * 0.05),
      y0 - hh + Math.min(1.5 * dp, hh * 0.3),
      em,
    );
    const stalkW = mix(
      Math.max(w0 * 0.037 * (1 + 0.45 * small), 1.3 * dp),
      1.9 * ns,
      em,
    );
    const tipR =
      mix(w0 * 0.058 * (1 + 0.35 * small), 2.7 * ns, em) *
      Math.min(1, showHook * 1.5) *
      (1 + 0.15 * clamp(rig.call.x, 0, 1));
    const tip = drawAntenna(
      ctx,
      bx,
      by,
      len,
      stalkW,
      tipR,
      rig.antenna.x,
      rig.curl.x,
      pale,
      rig.glow.x,
      mix(2.6, 2.4, em),
      onLight,
      small < 0.8 ? 1 - small : 0,
    );
    const cl =
      clamp(rig.call.x, 0, 1) *
      showHook *
      mix(1 - smooth(0.3, 0.7, small), 1, em);
    if (cl > 0.01) {
      drawCall(
        ctx,
        rig,
        tip.x,
        tip.y,
        tipR,
        mix(tipR * 4.2, 6 * ns, em),
        Math.max(stalkW * 0.9, 1.1 * dp),
        onLight ? COLORS.mark : COLORS.darkLit,
        cl,
      );
    }
  }

  // the body: one outline, mochi to frame
  const bodyA = mix(1, 0, (1 - present) * m); // a frame letting go fades
  const lit = clamp(rig.lit.x, 0, 1);
  if (lit > 0.01) {
    // your turn: a soft glow round him (under the body), pulsing with each call
    const pulse = rig.calm
      ? 1
      : (0.75 + 0.25 * Math.sin(rig.time * 2.2)) * (1 + 0.5 * rig.callE);
    const lc = onLight ? COLORS.lightGlow : COLORS.darkLit;
    const gw = mix(Math.max(w0 * 0.07, 1.6 * dp), 4.5 * dp, m);
    traceBody(ctx, body);
    strokePath(ctx, lc, gw * 2 * lit, Math.min(1, 0.1 * lit * pulse), "butt", "round");
    traceBody(ctx, body);
    strokePath(ctx, lc, gw * lit, Math.min(1, 0.2 * lit * pulse), "butt", "round");
  }
  const top = lerpHex(COLORS.bodyTop, COLORS.pale, pale);
  const bot = lerpHex(COLORS.body, COLORS.pale, pale);
  traceBody(ctx, body);
  const bodyGradient = ctx.createLinearGradient(0, y0 - hh, 0, 0);
  bodyGradient.addColorStop(0, top);
  bodyGradient.addColorStop(1, bot);
  fillPath(ctx, bodyGradient, bodyA);
  // a soft light from above, on the creature
  const hl = (1 - smooth(0.05, 0.5, m)) * (1 - pale * 0.6);
  if (hl > 0.01) {
    traceBody(ctx, body);
    const highlight = ctx.createRadialGradient(
      -w * 0.18,
      -h * 0.76,
      0,
      -w * 0.18,
      -h * 0.76,
      w * 0.62,
    );
    highlight.addColorStop(0, rgba("#FFFFFF", 0.42 * hl));
    highlight.addColorStop(0.5, rgba("#FFFFFF", 0.12 * hl));
    highlight.addColorStop(1, rgba("#FFFFFF", 0));
    fillPath(ctx, highlight, bodyA);
  }
  if (lit > 0.01 && hh > dp) {
    traceBody(ctx, body);
    const inner = ctx.createRadialGradient(
      hx,
      y0 - hh * 0.4,
      0,
      hx,
      y0 - hh * 0.4,
      Math.max(dp, hw * 2.2),
    );
    inner.addColorStop(0, rgba("#FFFFFF", 0.5 * lit * smooth(dp, 4 * dp, hh)));
    inner.addColorStop(1, rgba("#FFFFFF", 0));
    fillPath(ctx, inner);
  }

  // the screen inside the frame
  if (sa > 0.01) {
    const l = -w / 2 + edge;
    const t = y0 + edge;
    const r = w / 2 - edge;
    const b = -edge;
    traceRoundRect(ctx, l, t, r, b, screenR);
    fillPath(ctx, "#F4F5FA", sa);
    // taps ripple on the screen
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(l, t);
    ctx.lineTo(r, t);
    ctx.lineTo(r, b);
    ctx.lineTo(l, b);
    ctx.closePath();
    ctx.clip();
    for (const tp of rig.taps as DashTap[]) {
      const q = tp.age / 0.9;
      if (q > 1) {
        continue;
      }
      const tx = l + tp.fx * (r - l);
      const ty = t + tp.fy * (b - t);
      const a = (1 - q) * Math.min(1, tp.age / 0.08);
      const rr = (5 + q * 16) * ns;
      circle(ctx, tx, ty, rr);
      fillPath(ctx, COLORS.accent, a * 0.3);
      circle(ctx, tx, ty, rr);
      strokePath(ctx, COLORS.mark, 1.6 * dp, a * 0.8);
    }
    ctx.restore();
    // a held screen's time, running out along his edge
    const d = clamp(rig.drain.x, 0, 1);
    if (d > 0.005) {
      const drainL = -w / 2 + edge / 2;
      const drainT = y0 + edge / 2;
      const drainR = w / 2 - edge / 2;
      const drainB = -edge / 2;
      const drainRad = screenR + edge / 2;
      const gap = hw + fil;
      const points = samplePath(
        ctx,
        () => {
          traceRoundRectFromTop(
            ctx,
            drainL,
            drainT,
            drainR,
            drainB,
            drainRad,
            gap,
            hx,
          );
        },
        d,
      );
      if (points.length > 1) {
        ctx.save();
        ctx.globalAlpha = clamp(sa * bodyA, 0, 1);
        ctx.strokeStyle = "#E4E6F6";
        ctx.lineWidth = edge * 0.95;
        ctx.lineCap = "butt";
        ctx.beginPath();
        const first = points[0] as { x: number; y: number };
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < points.length; i += 1) {
          const p = points[i] as { x: number; y: number };
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    // letting go leaves the still's own border
    if (present < 1) {
      const hw2 = 0.5 * dp;
      traceRoundRect(ctx, l + hw2, t + hw2, r - hw2, b - hw2, screenR - hw2);
      strokePath(ctx, hairline, 2 * hw2, (1 - present) * sa);
    }
  }

  // eyes: low on his face as a creature, in his head as a frame
  const eyeVis = mix(1, present, m);
  if (eyeVis > 0.02) {
    const lx = clamp(rig.lookX.x, -1.2, 1.2);
    const ly = clamp(rig.lookY.x, -1.2, 1.2);
    const rx =
      mix(w0 * 0.076 * (1 + 0.45 * small), 3.5 * ns * fit, em) *
      rig.eyes.x *
      mix(1, 0.6 + 0.4 * present, m);
    const ry = rx * 1.32;
    const sep = mix(w0 * (0.175 + 0.02 * small), hw * 0.46, em);
    const ey = mix(-h0 * 0.43, y0 - hh * 0.5, em);
    const ex = hx * em;
    const ox = lx * mix(w0 * 0.085, hw * 0.16, em);
    const oy = ly * mix(h0 * 0.065, hh * 0.1, em);
    const sepT = sep * (1 - 0.1 * Math.abs(lx));
    const tiltE = rig.tilt.x * rx * 1.4 * em;
    const line = Math.max(1.1 * dp, rx * 0.42);
    drawEye(
      ctx,
      rig,
      ex - sepT + ox,
      ey + oy - tiltE,
      rx * rig.eyeL.x * (1 - 0.14 * Math.max(0, -lx)),
      ry * rig.eyeL.x,
      lx,
      ly,
      line,
      eyeVis,
    );
    drawEye(
      ctx,
      rig,
      ex + sepT + ox,
      ey + oy + tiltE,
      rx * rig.eyeR.x * (1 - 0.14 * Math.max(0, lx)),
      ry * rig.eyeR.x,
      lx,
      ly,
      line,
      eyeVis,
    );
    const bl =
      clamp(rig.blush.x, 0, 1) * (1 - em) * (1 - smooth(0.5, 0.9, small));
    if (bl > 0.01) {
      for (const side of [-1, 1]) {
        soft(
          ctx,
          ex + side * (sepT + rx * 1.3) + ox * 0.6,
          ey + ry * 1.15 + oy * 0.4,
          rx * 1.2,
          rx * 0.66,
          COLORS.blush,
          0.75 * bl,
        );
      }
    }
  }
  ctx.restore();
}
