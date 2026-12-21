import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { drawDash } from "../lib/dash/draw";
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

function initialFeel(feel: DashFeelName) {
  // Android Home greets from IDLE and transitions into HAPPY so the enter
  // gesture (a hop) plays on a fresh mount. Every other feeling constructs
  // settled in that feeling, like `DashRig(feel = ...)` in Dash.kt.
  return feel === "happy" ? FEELS.idle : (FEELS[feel] ?? FEELS.idle);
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
  const levelRef = useRef<(() => number) | undefined>(level);
  levelRef.current = level;
  const snapshot = useSyncExternalStore(subscribeMotion, motionSnapshot, motionSnapshot);
  // `motionSnapshot` starts with "reduced" when Windows / the in-app override
  // asks for reduced motion; jsdom's default is handled by motion.ts too.
  const calm = snapshot.startsWith("reduced:");
  const [intersecting, setIntersecting] = useState(true);
  const [documentVisible, setDocumentVisible] = useState(
    () => typeof document === "undefined" || !document.hidden,
  );

  if (rigRef.current === null) {
    const rig = new DashRig(initialFeel(feel), calm);
    rig.setLevel(() => levelRef.current?.() ?? 0);
    rigRef.current = rig;
  }

  // Render the current rig into the canvas at device pixel density.
  const renderRef = useRef<() => void>(() => undefined);
  renderRef.current = () => {
    const canvas = canvasRef.current;
    const rig = rigRef.current;
    if (canvas === null || rig === null) {
      return;
    }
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

  // If reduced motion changes, swap the physics rig (keeping the current
  // feeling) without remounting the canvas. The frame loop then either starts
  // or stops from the loop effect below.
  useLayoutEffect(() => {
    const current = rigRef.current;
    if (current !== null && current.calm !== calm) {
      const next = new DashRig(current.feel, calm);
      next.setLevel(() => levelRef.current?.() ?? 0);
      if (current.feel !== FEELS.idle) {
        next.settle();
      }
      rigRef.current = next;
    }
  }, [calm]);

  // Apply prop changes to the same rig. `setFeel` is a no-op when the feeling
  // is unchanged, so re-renders never restart an animation.
  useLayoutEffect(() => {
    const rig = rigRef.current;
    if (rig === null) {
      return;
    }
    rig.setFeelByName(feel);
    if (rig.calm) {
      rig.settle();
    }
    renderRef.current();
  }, [feel, calm, size]);

  useLayoutEffect(() => {
    renderRef.current();
  }, []);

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

  const pausedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const rig = rigRef.current;
    if (rig === null) {
      return undefined;
    }
    const visible = active && intersecting && documentVisible;
    if (visible && pausedRef.current) {
      // Like Android `rememberDash`, jumping back into view resumes from
      // where he would be instead of replaying stale gestures.
      rig.settle();
      pausedRef.current = false;
    } else if (!visible) {
      pausedRef.current = true;
    }
    renderRef.current();
    if (!visible || calm) {
      return undefined;
    }

    let handle = 0;
    let lastStep = 0;
    let lastDraw = 0;
    const tick = (now: number): void => {
      if (cancelled) {
        return;
      }
      // Gestures, blinks, taps and fast turns draw every frame; slow breathing
      // and glances are capped around 30 fps to keep low-end PCs quiet.
      const quick = rig.isQuick();
      if (quick || lastDraw === 0 || now - lastDraw >= 30) {
        const elapsed = lastStep === 0 ? 16 : Math.min(50, now - lastStep);
        lastStep = now;
        lastDraw = now;
        const speed = getMotionSpeed();
        const intensity = getMotionRuntime().intensity;
        const scale = intensity === "subtle" ? 0.8 : intensity === "expressive" ? 1.2 : 1;
        rig.step((elapsed / 1000) * speed * scale);
        renderRef.current();
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(handle);
    };
  }, [calm, active, intersecting, documentVisible]);

  const activate = (): void => {
    const rig = rigRef.current;
    if (rig !== null) {
      rig.poke();
      if (rig.calm) {
        rig.settle();
      }
      renderRef.current();
    }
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
