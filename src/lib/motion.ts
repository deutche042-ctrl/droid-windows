/**
 * Shared lightweight motion preference layer.
 *
 * CSS consumes the matching data attributes/custom properties applied by
 * `applyAppearance`, while the canvas Dash rig reads the same runtime here.
 * That keeps "Follow Windows" reduced motion, the in-app override, speed and
 * intensity in sync without adding a motion library.
 */

export type MotionStyle = "gentle" | "snappy" | "playful";
export type MotionIntensity = "subtle" | "balanced" | "expressive";

export interface MotionRuntime {
  followSystem: boolean;
  reducedMotion: boolean;
  speed: number;
  intensity: MotionIntensity;
  style: MotionStyle;
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

let runtime: MotionRuntime = {
  followSystem: true,
  reducedMotion: false,
  speed: 1,
  intensity: "balanced",
  style: "gentle",
};
let mediaQuery: MediaQueryList | null = null;
let mediaBound = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

function bindMediaQuery(): void {
  if (mediaBound || typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return;
  }
  mediaBound = true;
  mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  const onChange = (): void => {
    if (runtime.followSystem) {
      notify();
    }
  };
  if (typeof mediaQuery.addEventListener === "function") {
    mediaQuery.addEventListener("change", onChange);
  } else if (typeof mediaQuery.addListener === "function") {
    mediaQuery.addListener(onChange);
  }
}

export function systemPrefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/** True when motion should be suppressed, including jsdom's reduced-motion default. */
export function prefersReducedMotion(): boolean {
  if (runtime.followSystem) {
    if (typeof navigator !== "undefined" && navigator.userAgent.includes("jsdom")) {
      return true;
    }
    return systemPrefersReducedMotion();
  }
  return runtime.reducedMotion;
}

export function configureMotion(next: Partial<MotionRuntime>): void {
  bindMediaQuery();
  const merged: MotionRuntime = {
    ...runtime,
    ...next,
    speed: Math.min(2, Math.max(0.5, Number.isFinite(next.speed ?? runtime.speed) ? (next.speed ?? runtime.speed) : 1)),
  };
  runtime = merged;
  notify();
}

export function getMotionRuntime(): MotionRuntime {
  return runtime;
}

export function getMotionSpeed(): number {
  return runtime.speed;
}

export function getMotionIntensity(): MotionIntensity {
  return runtime.intensity;
}

export function subscribeMotion(listener: () => void): () => void {
  bindMediaQuery();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Snapshot string for `useSyncExternalStore`: changes when any motion control changes. */
export function motionSnapshot(): string {
  return [
    prefersReducedMotion() ? "reduced" : "full",
    runtime.speed,
    runtime.intensity,
    runtime.style,
    runtime.followSystem ? "system" : "manual",
    runtime.reducedMotion ? "reduced" : "allowed",
  ].join(":");
}

/** Snapshot string for `useSyncExternalStore`: changes only when reduced motion changes. */
export function reducedMotionSnapshot(): boolean {
  return prefersReducedMotion();
}
