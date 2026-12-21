import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DashRig, FEELS, type DashFeelName } from "../lib/dash/rig";
import {
  getMotionRuntime,
  getMotionSpeed,
  motionSnapshot,
  subscribeMotion,
} from "../lib/motion";

interface DashProps {
  feel?: DashFeelName;
  size?: number;
  className?: string;
  active?: boolean;
  interactive?: boolean;
  label?: string;
  onPoke?: () => void;
  level?: () => number;
}

const COLORS = {
  bodyTop: "#BAC0FF",
  body: "#A3ABFF",
  stalk: "#8A91EC",
  tip: "#D2C4FF",
  glow: "#FFF0C8",
  ink: "#16151B",
  blush: "#FF8DB6",
  mark: "#5A5FD6",
  lit: "#C7CBFF",
  lightGlow: "#7D83F2",
  shade: "#2A1E6E",
};

interface EyeOptions {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  open: number;
  smile: number;
  lookX: number;
  lookY: number;
  line: number;
  alpha: number;
}

function drawEye(ctx: CanvasRenderingContext2D, eye: EyeOptions): void {
  const o = Math.min(1, Math.max(0, eye.open));
  const sm = Math.min(1, Math.max(-1, eye.smile));
  const h = eye.line / 2;
  const ery = Math.max(0.3, eye.ry - h);
  const tOpen = ery * (1 + 0.1 * Math.max(0, sm) + 0.45 * Math.min(0, sm));
  const bOpen = ery * (1 - 2.15 * Math.max(0, sm));
  const bow = ery * (sm >= 0 ? -0.12 + 0.62 * sm : -0.12 - 0.3 * -sm);
  const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  const T = mix(bow, tOpen, o) + h;
  const B = mix(-bow, bOpen, o) + h;
  const y = eye.cy + ery * 0.18 * (1 - o) * (1 - Math.max(0, sm));
  const r = eye.rx;
  const K = 0.5523;
  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0, eye.alpha));
  ctx.beginPath();
  ctx.moveTo(eye.cx - r, y);
  ctx.bezierCurveTo(eye.cx - r, y - T * K, eye.cx - r * K, y - T, eye.cx, y - T);
  ctx.bezierCurveTo(eye.cx + r * K, y - T, eye.cx + r, y - T * K, eye.cx + r, y);
  ctx.bezierCurveTo(eye.cx + r, y + B * K, eye.cx + r * K, y + B, eye.cx, y + B);
  ctx.bezierCurveTo(eye.cx - r * K, y + B, eye.cx - r, y + B * K, eye.cx - r, y);
  ctx.closePath();
  ctx.fillStyle = COLORS.ink;
  ctx.fill();
  const smooth = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const sp = smooth(0.5, 0.92, (T + B - 2 * h) / (2 * ery));
  if (sp > 0.01 && r > 1.2) {
    ctx.beginPath();
    ctx.fillStyle = `rgba(255,255,255,${0.95 * sp})`;
    ctx.arc(
      eye.cx + r * 0.3 - eye.lookX * r * 0.06,
      y - T * 0.42 - eye.lookY * eye.ry * 0.04,
      r * 0.36 * sp,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();
}

function drawDash(
  ctx: CanvasRenderingContext2D,
  rig: DashRig,
  width: number,
  height: number,
): void {
  ctx.clearRect(0, 0, width, height);
  const u = Math.min(width, height / 1.38);
  const w0 = u * 0.74;
  const h0 = w0 * 1.02;
  const ground = height - u * 0.08;
  const cx = width / 2;
  const small = Math.min(1, Math.max(0, (56 - w0) / 36));
  const breath = rig.calm ? 0 : Math.sin(rig.time * 2.2) * rig.depth.x;
  const stretch = Math.min(1.2, Math.max(0.82, rig.stretch.x + rig.gSt));
  const squash = Math.min(0.35, Math.max(-0.35, rig.squash.x + rig.gSq));
  const sx = ((1 + squash * 0.9) / Math.sqrt(stretch)) * (1 - 0.008 * breath);
  const sy = (1 - squash) * stretch * (1 + 0.012 * breath);
  const lift = Math.max(0, rig.hop) * (u / 100) * 0.95;

  // Ground shadow shrinks as he rises.
  const shadowScale = 1 - Math.min(0.45, lift / Math.max(1, 40 * (u / 100)));
  const shadow = ctx.createRadialGradient(cx, ground + 2, 0, cx, ground + 2, w0 * 0.45);
  shadow.addColorStop(0, `rgba(42,30,110,${0.17 * shadowScale})`);
  shadow.addColorStop(0.55, `rgba(42,30,110,${0.09 * shadowScale})`);
  shadow.addColorStop(1, "rgba(42,30,110,0)");
  ctx.save();
  ctx.translate(cx, ground + 2);
  ctx.scale(1, 0.18);
  ctx.beginPath();
  ctx.arc(0, 0, w0 * 0.45 * shadowScale, 0, Math.PI * 2);
  ctx.fillStyle = shadow;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, ground - lift);
  ctx.rotate((rig.tilt.x * 180) / Math.PI);
  ctx.transform(1, 0, -(rig.lean.x + rig.gLn), 1, 0, 0);
  ctx.scale(sx, sy);

  const y0 = -h0;
  const showCall = rig.call.x;
  const callAmount = Math.min(1, Math.max(0, showCall));

  // Antenna behind the body.
  const antennaLen = rig.length.x * (w0 * 0.27 * (1 + 0.2 * small)) * (1 + 0.12 * rig.callE);
  const stalkWidth = Math.max(w0 * 0.037 * (1 + 0.45 * small), 1.4);
  const tipRadius = w0 * 0.058 * (1 + 0.35 * small) * (1 + 0.15 * callAmount);
  const baseX = 0;
  const baseY = y0 + Math.max(1.5, w0 * 0.05);
  let px = baseX;
  let py = baseY;
  const points: Array<[number, number]> = [[px, py]];
  const segments = 12;
  for (let i = 1; i <= segments; i += 1) {
    const power = Math.pow((i - 0.5) / segments, 1.4);
    const angle = rig.antenna.x + rig.curl.x * 2 * power;
    px += Math.sin(angle) * (antennaLen / segments);
    py -= Math.cos(angle) * (antennaLen / segments);
    points.push([px, py]);
  }
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < segments; i += 1) {
    const [cx2, cy2] = points[i];
    const [nx, ny] = points[i + 1];
    ctx.quadraticCurveTo(cx2, cy2, (cx2 + nx) / 2, (cy2 + ny) / 2);
  }
  ctx.lineTo(px, py);
  ctx.strokeStyle = COLORS.stalk;
  ctx.lineWidth = stalkWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();

  const glow = Math.min(1.3, Math.max(0, rig.glow.x));
  if (glow > 0.02) {
    const halo = tipRadius * 2.6;
    const g = ctx.createRadialGradient(px, py, 0, px, py, halo);
    g.addColorStop(0, `rgba(255,240,200,${Math.min(1, 0.55 * Math.min(1, glow))})`);
    g.addColorStop(0.55, `rgba(255,240,200,${Math.min(1, 0.3 * Math.min(1, glow))})`);
    g.addColorStop(1, "rgba(255,240,200,0)");
    ctx.beginPath();
    ctx.fillStyle = g;
    ctx.arc(px, py, halo, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.fillStyle = COLORS.tip;
  ctx.arc(px, py, tipRadius, 0, Math.PI * 2);
  ctx.fill();
  if (small < 0.8) {
    ctx.beginPath();
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.arc(px - tipRadius * 0.3, py - tipRadius * 0.32, tipRadius * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Calling rings from the antenna tip.
  if (callAmount > 0.01) {
    const ringColor = COLORS.lit;
    const drawRing = (k: number, alpha: number): void => {
      if (alpha < 0.01) {
        return;
      }
      const radius = tipRadius * 1.9 + tipRadius * 4.2 + k * tipRadius * 4.2;
      ctx.save();
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = Math.max(stalkWidth * 0.9, 1.1);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(px, py, radius, (-38 * Math.PI) / 180, (38 * Math.PI) / 180);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, radius, (142 * Math.PI) / 180, (218 * Math.PI) / 180);
      ctx.stroke();
      ctx.restore();
    };
    if (rig.calm) {
      drawRing(0.15, callAmount * 0.8);
      drawRing(0.55, callAmount * 0.45);
    } else {
      const boost = 1 + 0.4 * rig.callE;
      for (let i = 0; i < 2; i += 1) {
        const k = ((rig.time / 1.8 + i * 0.5) % 1 + 1) % 1;
        const a = callAmount * Math.min(1, k / 0.18) * (1 - k) * (1 - k) * boost;
        drawRing(k, a);
      }
    }
  }

  // Mochi body.
  const x0 = -w0 / 2;
  const x1 = w0 / 2;
  const topR = w0 * 0.37;
  const bottomR = w0 * 0.29;
  const K = 0.5523;
  ctx.beginPath();
  ctx.moveTo(x0 + topR, y0);
  ctx.lineTo(x1 - topR, y0);
  ctx.bezierCurveTo(x1 - topR + topR * K, y0, x1, y0 + topR - topR * K, x1, y0 + topR);
  ctx.lineTo(x1, -bottomR);
  ctx.bezierCurveTo(x1, -bottomR + bottomR * K, x1 - bottomR + bottomR * K, 0, x1 - bottomR, 0);
  ctx.lineTo(x0 + bottomR, 0);
  ctx.bezierCurveTo(x0 + bottomR - bottomR * K, 0, x0, -bottomR + bottomR * K, x0, -bottomR);
  ctx.lineTo(x0, y0 + topR);
  ctx.bezierCurveTo(x0, y0 + topR - topR * K, x0 + topR - topR * K, y0, x0 + topR, y0);
  ctx.closePath();
  const bodyGradient = ctx.createLinearGradient(0, y0, 0, 0);
  bodyGradient.addColorStop(0, COLORS.bodyTop);
  bodyGradient.addColorStop(1, COLORS.body);
  ctx.fillStyle = bodyGradient;
  ctx.fill();
  const highlight = ctx.createRadialGradient(-w0 * 0.18, y0 + h0 * 0.28, 0, -w0 * 0.18, y0 + h0 * 0.28, w0 * 0.62);
  highlight.addColorStop(0, "rgba(255,255,255,0.42)");
  highlight.addColorStop(0.5, "rgba(255,255,255,0.12)");
  highlight.addColorStop(1, "rgba(255,255,255,0)");
  ctx.save();
  ctx.clip();
  ctx.fillStyle = highlight;
  ctx.fillRect(-w0 / 2, y0, w0, h0);
  ctx.restore();

  // Eyes.
  const lx = Math.min(1.2, Math.max(-1.2, rig.lookX.x));
  const ly = Math.min(1.2, Math.max(-1.2, rig.lookY.x));
  const rx = w0 * 0.076 * (1 + 0.45 * small) * rig.eyes.x;
  const ry = rx * 1.32;
  const sep = w0 * (0.175 + 0.02 * small);
  const ey = -h0 * 0.43;
  const ox = lx * w0 * 0.085;
  const oy = ly * h0 * 0.065;
  const sepTurn = sep * (1 - 0.1 * Math.abs(lx));
  const line = Math.max(1.1, rx * 0.42);
  const open = Math.min(1, Math.max(0, rig.open.x * (1 - rig.blink)));
  const smile = rig.smile.x;
  drawEye(ctx, {
    cx: -sepTurn + ox,
    cy: ey + oy,
    rx: rx * rig.eyeL.x * (1 - 0.14 * Math.max(0, -lx)),
    ry: ry * rig.eyeL.x,
    open,
    smile,
    lookX: lx,
    lookY: ly,
    line,
    alpha: 1,
  });
  drawEye(ctx, {
    cx: sepTurn + ox,
    cy: ey + oy,
    rx: rx * rig.eyeR.x * (1 - 0.14 * Math.max(0, lx)),
    ry: ry * rig.eyeR.x,
    open,
    smile,
    lookX: lx,
    lookY: ly,
    line,
    alpha: 1,
  });

  // Blush.
  const blush = Math.min(1, Math.max(0, rig.blush.x)) * (1 - Math.min(1, small / 0.9));
  if (blush > 0.01) {
    for (const side of [-1, 1]) {
      const bx = side * (sepTurn + rx * 1.3) + ox * 0.6;
      const by = ey + ry * 1.15 + oy * 0.4;
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, rx * 1.2);
      g.addColorStop(0, `rgba(255,141,182,${0.75 * blush})`);
      g.addColorStop(1, "rgba(255,141,182,0)");
      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(1, 0.55);
      ctx.beginPath();
      ctx.fillStyle = g;
      ctx.arc(0, 0, rx * 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

export function Dash({
  feel = "idle",
  size = 64,
  className,
  active = true,
  interactive = false,
  label,
  onPoke,
  level,
}: DashProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rigRef = useRef<DashRig | null>(null);
  const frameRef = useRef(0);
  const snapshot = useSyncExternalStore(subscribeMotion, motionSnapshot, motionSnapshot);
  const reduced = snapshot.startsWith("reduced:") || getMotionRuntime().reducedMotion === true;
  const calm = reduced || (typeof navigator !== "undefined" && navigator.userAgent.includes("jsdom"));
  const [intersecting, setIntersecting] = useState(true);
  const [documentVisible, setDocumentVisible] = useState(
    () => typeof document === "undefined" || !document.hidden,
  );
  const [restartNonce, setRestartNonce] = useState(0);

  if (rigRef.current === null) {
    rigRef.current = new DashRig(FEELS[feel], calm);
  }

  // Recreate the physics rig when reduced motion changes so CSS and canvas
  // always agree. The canvas itself stays mounted; only the rig is replaced.
  useEffect(() => {
    const rig = new DashRig(FEELS[feel], calm);
    rig.setLevel(level ?? (() => 0));
    rigRef.current = rig;
    // feel/level are applied by the synchronization effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calm]);

  useEffect(() => {
    const rig = rigRef.current;
    if (rig === null) {
      return;
    }
    rig.setFeelByName(feel);
    rig.setLevel(level ?? (() => 0));
    setRestartNonce((value) => value + 1);
  }, [feel, level, calm]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!active || canvas === null || typeof IntersectionObserver === "undefined") {
      setIntersecting(true);
      return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (entry !== undefined) {
        setIntersecting(entry.isIntersecting);
      }
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [active]);

  useEffect(() => {
    if (typeof document === "undefined") {
      return undefined;
    }
    const onVisibility = (): void => setDocumentVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    const rig = rigRef.current;
    if (canvas === null || rig === null) {
      return undefined;
    }
    const render = (): void => {
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      const target = Math.round(size * dpr);
      if (canvas.width !== target || canvas.height !== target) {
        canvas.width = target;
        canvas.height = target;
      }
      const context = canvas.getContext("2d");
      if (context === null) {
        return;
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawDash(context, rig, size, size);
    };
    const visible = active && intersecting && documentVisible;
    // Render the current frame immediately when becoming visible, resizing,
    // changing motion settings, or after a poke.
    render();
    if (!visible || calm || rig.calm) {
      return undefined;
    }
    const speed = getMotionSpeed();
    const intensityScale =
      getMotionRuntime().intensity === "subtle"
        ? 0.8
        : getMotionRuntime().intensity === "expressive"
          ? 1.2
          : 1;
    let handle = 0;
    const tick = (now: number): void => {
      if (cancelled) {
        return;
      }
      const dt = frameRef.current === 0 ? 16 : Math.min(64, now - frameRef.current);
      frameRef.current = now;
      rig.step((dt / 1000) * speed * intensityScale);
      render();
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      frameRef.current = 0;
      cancelAnimationFrame(handle);
    };
  }, [size, calm, active, intersecting, documentVisible, restartNonce]);

  const activate = (): void => {
    rigRef.current?.poke();
    setRestartNonce((value) => value + 1);
    onPoke?.();
  };

  return (
    <span
      className={className === undefined ? "dash" : `dash ${className}`}
      style={{ width: size, height: size }}
    >
      <canvas
        ref={canvasRef}
        width={size}
        height={size}
        role={label === undefined ? undefined : "img"}
        aria-label={label}
        aria-hidden={label === undefined ? "true" : undefined}
        className="dash__canvas"
        tabIndex={interactive ? 0 : undefined}
        onClick={interactive ? activate : undefined}
        onKeyDown={
          interactive
            ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  activate();
                }
              }
            : undefined
        }
      />
    </span>
  );
}
