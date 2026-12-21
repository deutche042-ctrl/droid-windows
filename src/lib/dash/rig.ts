/**
 * TypeScript port of the Droid Android Dash spring/feeling rig (Dash.kt).
 * Geometry and state targets come from the original Compose implementation:
 * damped springs, blink/breath/glance life layer, gestures and scanner modes.
 */

export type DashFeelName =
  | "idle"
  | "happy"
  | "excited"
  | "love"
  | "curious"
  | "reading"
  | "listening"
  | "thinking"
  | "confused"
  | "surprised"
  | "focused"
  | "working"
  | "looking"
  | "typing"
  | "scrolling"
  | "waiting"
  | "searching"
  | "straining"
  | "needs_you"
  | "driving"
  | "shy"
  | "oops"
  | "sleepy"
  | "asleep"
  | "celebrate"
  | "content";

export type ScanMode = "none" | "work" | "read" | "sweep" | "scroll" | "caret" | "drift";
export type EnterKind = "none" | "hop" | "hop2" | "start";

/** Android `Work` actions that select a working feel (see `workFeel`). */
export type DashWork =
  | "think"
  | "look"
  | "open"
  | "type"
  | "scroll"
  | "wait"
  | "read"
  | "web"
  | "write"
  | "tap"
  | "back"
  | "run";

export type DashOutcome = "done" | "failed" | "stopped" | "asks";

export interface Feel {
  name: string;
  open: number;
  smile: number;
  size: number;
  asym: number;
  lookX: number;
  lookY: number;
  glances: boolean;
  scan: ScanMode;
  scanX: number;
  scanY: number;
  lean: number;
  tilt: number;
  stretch: number;
  sway: number;
  depth: number;
  antenna: number;
  curl: number;
  length: number;
  glow: number;
  /** Lit by the user's voice while listening. */
  pulse: boolean;
  tick: number;
  blush: number;
  call: boolean;
  enter: EnterKind;
}

function feel(name: string, partial: Partial<Feel> = {}): Feel {
  return {
    name,
    open: 1,
    smile: 0,
    size: 1,
    asym: 0,
    lookX: 0,
    lookY: 0,
    glances: true,
    scan: "none",
    scanX: 0,
    scanY: 0,
    lean: 0,
    tilt: 0,
    stretch: 1,
    sway: 0,
    depth: 1,
    antenna: 0.15,
    curl: 0.5,
    length: 1,
    glow: 0,
    pulse: false,
    tick: 0,
    blush: 0,
    call: false,
    enter: "none",
    ...partial,
  };
}

export const FEELS: Record<DashFeelName, Feel> = {
  idle: feel("IDLE"),
  happy: feel("HAPPY", {
    open: 0.95,
    smile: 0.8,
    blush: 0.55,
    lookY: -0.12,
    stretch: 1.03,
    antenna: 0.05,
    curl: 0.35,
    glances: false,
    enter: "hop",
  }),
  excited: feel("EXCITED", {
    size: 1.12,
    smile: 0.25,
    lookY: -0.15,
    stretch: 1.05,
    antenna: 0,
    curl: 0.12,
    length: 1.1,
    glow: 0.35,
    glances: false,
    enter: "hop",
  }),
  love: feel("LOVE", {
    open: 0.9,
    smile: 0.85,
    blush: 1,
    glow: 0.5,
    stretch: 1.02,
    antenna: 0.05,
    curl: 0.3,
    glances: false,
  }),
  curious: feel("CURIOUS", {
    size: 1.06,
    asym: 0.09,
    lookX: 0.7,
    lookY: -0.12,
    tilt: 0.1,
    lean: 0.04,
    antenna: 0.7,
    curl: 0.45,
    stretch: 1.03,
    glances: false,
  }),
  reading: feel("READING", {
    open: 0.86,
    lookY: 0.8,
    lean: 0.04,
    tilt: 0.03,
    stretch: 0.98,
    antenna: 0.5,
    glances: false,
  }),
  listening: feel("LISTENING", {
    size: 1.06,
    lookY: -0.28,
    antenna: 0,
    curl: 0.12,
    glow: 0.4,
    pulse: true,
    stretch: 1.02,
    glances: false,
  }),
  thinking: feel("THINKING", {
    open: 0.92,
    lookX: -0.5,
    lookY: -0.7,
    tilt: -0.07,
    lean: -0.03,
    antenna: 0.1,
    curl: 1.1,
    glow: 0.18,
    scan: "drift",
    glances: false,
  }),
  confused: feel("CONFUSED", {
    asym: -0.12,
    smile: -0.1,
    lookX: 0.25,
    lookY: -0.4,
    tilt: -0.13,
    lean: -0.03,
    antenna: -0.25,
    curl: -1,
    glances: false,
  }),
  surprised: feel("SURPRISED", {
    size: 1.18,
    stretch: 1.07,
    antenna: 0,
    curl: 0,
    length: 1.1,
    glances: false,
    enter: "start",
  }),
  focused: feel("FOCUSED", {
    open: 0.64,
    lookX: 0.6,
    lookY: 0.5,
    tilt: 0.05,
    lean: 0.04,
    antenna: 0.9,
    curl: 0.4,
    stretch: 0.98,
    glances: false,
  }),
  working: feel("WORKING", {
    open: 0.9,
    antenna: 0.55,
    curl: 0.5,
    tick: 1.1,
    scan: "work",
    glances: false,
  }),
  looking: feel("LOOKING", {
    size: 1.06,
    lookY: -0.05,
    scan: "read",
    scanX: 0.7,
    scanY: 0.45,
    lean: 0.04,
    stretch: 1.02,
    antenna: 0.7,
    curl: 0.38,
    glances: false,
  }),
  typing: feel("TYPING", {
    open: 0.82,
    lookY: 0.72,
    scan: "caret",
    scanX: 0.45,
    antenna: 0.45,
    curl: 0.6,
    tick: 2.4,
    stretch: 0.97,
    lean: 0.03,
    glances: false,
  }),
  scrolling: feel("SCROLLING", {
    open: 0.95,
    lookX: 0.1,
    scan: "scroll",
    scanY: 0.5,
    antenna: 0.5,
    glances: false,
  }),
  waiting: feel("WAITING", {
    open: 0.6,
    lookY: 0.2,
    sway: 0.05,
    antenna: 0.85,
    curl: 0.75,
    tick: 0.45,
    stretch: 0.96,
    depth: 1.6,
    glances: false,
  }),
  searching: feel("SEARCHING", {
    size: 1.04,
    lookY: -0.18,
    scan: "sweep",
    scanX: 0.75,
    antenna: 0.25,
    curl: 0.95,
    stretch: 1.02,
    glances: false,
  }),
  straining: feel("STRAINING", {
    open: 0.2,
    smile: -0.25,
    stretch: 0.95,
    antenna: 0.15,
    curl: 0.6,
    glances: false,
  }),
  needs_you: feel("NEEDS_YOU", {
    size: 1.12,
    lookY: -0.25,
    stretch: 1.05,
    antenna: 0,
    curl: 0.06,
    length: 1.04,
    glow: 0.9,
    call: true,
    glances: false,
  }),
  driving: feel("DRIVING", {
    open: 0,
    smile: -0.5,
    antenna: 0.35,
    curl: 0.9,
    stretch: 0.98,
    glances: false,
  }),
  shy: feel("SHY", {
    open: 0.8,
    size: 0.94,
    lookX: -0.7,
    lookY: 0.6,
    tilt: -0.08,
    lean: -0.03,
    blush: 0.85,
    stretch: 0.97,
    antenna: 0.9,
    curl: 0.8,
    glances: false,
  }),
  oops: feel("OOPS", {
    size: 1.05,
    asym: 0.08,
    lookX: 0.7,
    lookY: -0.6,
    tilt: -0.08,
    lean: -0.03,
    stretch: 0.96,
    antenna: 0.95,
    curl: 0.75,
    glances: false,
  }),
  content: feel("CONTENT", {
    open: 0.92,
    smile: 0.7,
    blush: 0.3,
    lookY: -0.1,
    antenna: 0.1,
    curl: 0.4,
    stretch: 1.02,
    glances: false,
  }),
  sleepy: feel("SLEEPY", {
    open: 0.36,
    smile: -0.25,
    lookY: 0.35,
    sway: 0.04,
    depth: 1.8,
    stretch: 0.96,
    antenna: 0.95,
    curl: 0.85,
    glances: false,
  }),
  asleep: feel("ASLEEP", {
    open: 0,
    smile: -0.6,
    depth: 2.2,
    stretch: 0.94,
    antenna: 1.05,
    curl: 0.8,
    glances: false,
  }),
  celebrate: feel("CELEBRATE", {
    smile: 0.85,
    blush: 0.6,
    glow: 0.6,
    size: 1.04,
    stretch: 1.04,
    antenna: 0,
    curl: 0.15,
    glances: false,
    enter: "hop2",
  }),
};

/** Android `Feel.of`: case-insensitive name with `needs-you` or `needs_you`. */
export function feelByName(name: string): Feel | null {
  const normalized = name.trim().replace(/-/g, "_").toLowerCase();
  return (Object.prototype.hasOwnProperty.call(FEELS, normalized)
    ? FEELS[normalized as DashFeelName]
    : null) ?? null;
}

/** Android `Work.feel()`. */
export function workFeel(work: DashWork): DashFeelName {
  switch (work) {
    case "think":
      return "thinking";
    case "look":
    case "open":
      return "looking";
    case "type":
      return "typing";
    case "scroll":
      return "scrolling";
    case "wait":
      return "waiting";
    case "read":
      return "reading";
    case "web":
      return "searching";
    case "write":
      return "focused";
    case "tap":
    case "back":
    case "run":
      return "working";
  }
}

/**
 * Android `chatFeel`: what a chat's Dash shows at a glance.
 * Wait-for-user wins while working; a finished turn falls back to mood, then outcome.
 */
export function feelForChatState(state: {
  working?: boolean;
  work?: DashWork | null;
  outcome?: DashOutcome | null;
  mood?: DashFeelName | null;
  waiting?: boolean;
}): DashFeelName {
  if (state.working && state.waiting) {
    return "needs_you";
  }
  if (state.working) {
    return state.work != null ? workFeel(state.work) : "thinking";
  }
  if (state.outcome === "failed") {
    return "confused";
  }
  if (state.outcome === "stopped") {
    return "idle";
  }
  if (state.mood != null) {
    return state.mood;
  }
  if (state.outcome === "asks") {
    return "needs_you";
  }
  if (state.outcome === "done") {
    return "happy";
  }
  return "idle";
}

export function feelForAgentState(state: {
  running?: boolean;
  toolActive?: boolean;
  error?: boolean;
  stopped?: boolean;
  streaming?: boolean;
  waiting?: boolean;
  work?: DashWork | null;
  takeover?: boolean;
  completed?: boolean;
}): DashFeelName {
  if (state.error) {
    return "confused";
  }
  if (state.takeover) {
    return "driving";
  }
  if (state.waiting) {
    return "needs_you";
  }
  if (state.toolActive) {
    return state.work != null ? workFeel(state.work) : "working";
  }
  if (state.streaming) {
    return workFeel(state.work ?? "think");
  }
  if (state.running) {
    return state.work != null ? workFeel(state.work) : "working";
  }
  if (state.stopped) {
    return "idle";
  }
  if (state.completed) {
    return "happy";
  }
  return "idle";
}

export class Spring {
  x: number;
  v = 0;
  target: number;
  private readonly w: number;
  private readonly z: number;
  private readonly calm: boolean;
  private readonly stir?: () => void;

  constructor(value: number, stiffness: number, damping: number, calm: boolean, stir?: () => void) {
    this.x = value;
    this.target = value;
    this.w = Math.sqrt(stiffness);
    this.z = calm ? Math.max(damping, 1) : damping;
    this.calm = calm;
    this.stir = stir;
  }

  /** Android `t` setter: a new target wakes a calm rig that rests. */
  set(value: number): void {
    if (value !== this.target) {
      this.target = value;
      if (this.calm) {
        this.stir?.();
      }
    }
  }

  step(dt: number): void {
    if (dt <= 0) {
      return;
    }
    const x0 = this.x - this.target;
    const v0 = this.v;
    let nx: number;
    let nv: number;
    if (this.z < 0.999) {
      const wd = this.w * Math.sqrt(1 - this.z * this.z);
      const e = Math.exp(-this.z * this.w * dt);
      const c = Math.cos(wd * dt);
      const s = Math.sin(wd * dt);
      nx = e * (x0 * c + ((v0 + this.z * this.w * x0) / wd) * s);
      nv = e * (v0 * c - ((this.z * this.w * v0 + this.w * this.w * x0) / wd) * s);
    } else if (this.z > 1.001) {
      const q = this.w * Math.sqrt(this.z * this.z - 1);
      const r1 = -this.z * this.w + q;
      const r2 = -this.z * this.w - q;
      const c2 = (v0 - r1 * x0) / (r2 - r1);
      const c1 = x0 - c2;
      const e1 = Math.exp(r1 * dt);
      const e2 = Math.exp(r2 * dt);
      nx = c1 * e1 + c2 * e2;
      nv = r1 * c1 * e1 + r2 * c2 * e2;
    } else {
      const e = Math.exp(-this.w * dt);
      const b = v0 + this.w * x0;
      nx = (x0 + b * dt) * e;
      nv = (v0 - this.w * b * dt) * e;
    }
    this.x = this.target + nx;
    this.v = nv;
    if (this.calm && Math.abs(nx) < 2e-4 && Math.abs(nv) < 2e-3) {
      this.x = this.target;
      this.v = 0;
    }
  }

  snap(value: number): void {
    this.x = value;
    this.target = value;
    this.v = 0;
  }
}

type MoveKind = "hop" | "nod" | "start" | "peek" | "wave" | "squish";
const MOVE_DURATION: Record<MoveKind, number> = {
  hop: 0.7,
  nod: 0.5,
  start: 0.55,
  peek: 0.7,
  wave: 1.6,
  squish: 0.6,
};
interface Move {
  kind: MoveKind;
  t: number;
  amp: number;
}

/** Android `Tap`: a ripple where Droid tapped its screen. */
export interface DashTap {
  fx: number;
  fy: number;
  quiet: boolean;
  age: number;
}

export interface DashPoint {
  x: number;
  y: number;
}

export interface DashDoing {
  said?: boolean;
  work?: DashWork | null;
}

const TAU = Math.PI * 2;
const bump = (p: number): number =>
  p <= 0 || p >= 1 ? 0 : Math.sin(Math.PI * p) ** 2;
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (value: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, value));

const TAP_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [0.78, 0.16],
  [0.3, 0.42],
  [0.5, 0.6],
  [0.7, 0.86],
  [0.25, 0.24],
  [0.62, 0.36],
];

/**
 * TypeScript port of Android `DashRig` (Dash.kt at the pinned commit in
 * `src/assets/mascot/android`). Every spring, gesture, target and life-layer
 * rule matches the Kotlin source one-for-one; `step()` is driven by the
 * component's frame loop.
 */
export class DashRig {
  readonly calm: boolean;

  // body
  readonly frame: Spring;
  readonly present: Spring;
  readonly squash: Spring;
  readonly tilt: Spring;
  readonly lean: Spring;
  readonly stretch: Spring;
  readonly depth: Spring;
  // eyes
  readonly lookX: Spring;
  readonly lookY: Spring;
  readonly open: Spring;
  readonly smile: Spring;
  readonly eyes: Spring;
  readonly eyeL: Spring;
  readonly eyeR: Spring;
  readonly blush: Spring;
  // antenna
  readonly antenna: Spring;
  readonly curl: Spring;
  readonly length: Spring;
  readonly glow: Spring;
  // looks
  readonly pale: Spring;
  readonly lit: Spring;
  readonly drain: Spring;
  readonly call: Spring;
  private readonly all: Spring[];
  /** His height above the ground from gestures; read it, don't set it. */
  readonly hop: Spring;

  // what his gestures add this frame
  gSq = 0;
  gLn = 0;
  gSt = 0;
  gWave = 0;
  /** How far into a call (your turn) he is, 0..1..0: brighter rings, a flare of his tip. */
  callE = 0;
  private moves: Move[] = [];

  private feelState: Feel;
  private feelFor = 0;
  private poked = 0;
  private beatFeel: Feel = FEELS.idle;
  private beatFor = 0;
  private sayFor = 0;
  private levelFn: () => number = () => 0;
  private lookAtState: DashPoint | null = null;

  // life layer
  time = 0;
  blink = 0;
  private blinkT = -1;
  private nextBlink = 1.2 + Math.random() * 2.4;
  breath = Math.random() * TAU;
  private glance = 1 + Math.random() * 2;
  private gx = 0;
  private gy = 0;
  private callT = 1;
  private callHops = 0;
  private tapClock = 1;
  readonly taps: DashTap[] = [];
  /** While true and he is a frame, he taps around his screen by himself. */
  selfTaps = false;
  private shows: Feel;
  /** Bumped by `wake()`: lets a calm frame loop know something changed him. */
  stirred = 0;

  constructor(feel: Feel = FEELS.idle, calm = false) {
    this.calm = calm;
    this.feelState = feel;
    this.shows = feel;
    const s = (value: number, k: number, z: number): Spring =>
      new Spring(value, k, z, calm, () => this.wake());
    // body
    this.frame = s(0, 80, 0.95);
    this.present = s(1, 90, 1);
    this.squash = s(0, 260, 0.45);
    this.tilt = s(0, 70, 0.9);
    this.lean = s(0, 70, 0.9);
    this.stretch = s(1, 90, 0.8);
    this.depth = s(1, 30, 1);
    // eyes
    this.lookX = s(0, 520, 1);
    this.lookY = s(0, 520, 1);
    this.open = s(1, 260, 1);
    this.smile = s(0, 160, 1);
    this.eyes = s(1, 200, 0.8);
    this.eyeL = s(1, 200, 0.9);
    this.eyeR = s(1, 200, 0.9);
    this.blush = s(0, 30, 1);
    // antenna
    this.antenna = s(0.15, 55, 0.5);
    this.curl = s(0.5, 55, 0.55);
    this.length = s(1, 120, 0.75);
    this.glow = s(0, 60, 1);
    // looks
    this.pale = s(0, 70, 1);
    this.lit = s(0, 50, 1);
    this.drain = s(0, 40, 1);
    this.call = s(0, 40, 1);
    this.all = [
      this.frame,
      this.present,
      this.squash,
      this.tilt,
      this.lean,
      this.stretch,
      this.depth,
      this.lookX,
      this.lookY,
      this.open,
      this.smile,
      this.eyes,
      this.eyeL,
      this.eyeR,
      this.blush,
      this.antenna,
      this.curl,
      this.length,
      this.glow,
      this.pale,
      this.lit,
      this.drain,
      this.call,
    ];
    this.hop = new Spring(0, 1, 1, true);
    // Android `init { if (feel != Feel.IDLE) settle() }`: made in a feeling,
    // he is in it already, not on his way from idle.
    if (feel !== FEELS.idle) {
      this.settle();
    }
  }

  private wake(): void {
    this.stirred += 1;
  }

  setLevel(provider: () => number): void {
    this.levelFn = provider;
  }

  get feel(): Feel {
    return this.feelState;
  }

  get visibleFeel(): Feel {
    return this.effectiveFeel();
  }

  /** Where he should look, in -1..1 of his own space, instead of glancing. */
  get lookAt(): DashPoint | null {
    return this.lookAtState;
  }

  set lookAt(value: DashPoint | null) {
    const current = this.lookAtState;
    const same =
      current === value ||
      (current !== null &&
        value !== null &&
        current.x === value.x &&
        current.y === value.y);
    if (!same) {
      this.lookAtState = value;
      this.wake();
    }
  }

  private effectiveFeel(): Feel {
    if (this.poked > 0) {
      return FEELS.happy;
    }
    if (this.beatFor > 0) {
      return this.beatFeel;
    }
    return this.feelState;
  }

  setFeel(feel: Feel): void {
    if (this.feelState === feel) {
      return;
    }
    this.feelState = feel;
    this.feelFor = 0;
    this.wake();
    this.enter(feel);
    if (feel.call) {
      this.callT = 0.35 + Math.random() * 0.4;
      this.callHops = 0;
    }
  }

  setFeelByName(name: DashFeelName | string): void {
    const next = feelByName(name) ?? FEELS.idle;
    this.setFeel(next);
  }

  private enter(f: Feel): void {
    if (f.enter === "hop") {
      this.move("hop", 6);
    } else if (f.enter === "hop2") {
      this.move("hop", 8);
      this.move("hop", 5, 0.62);
    } else if (f.enter === "start") {
      this.move("start");
    }
  }

  private move(kind: MoveKind, amp = 1, delay = 0): void {
    if (this.calm) {
      return;
    }
    if (
      this.moves.some(
        (move) =>
          move.kind === kind &&
          move.t < MOVE_DURATION[kind] * 0.75 &&
          move.t > -delay - 0.01,
      )
    ) {
      return;
    }
    this.moves.push({ kind, t: -delay, amp });
  }

  /** A poke: a squish, a little hop and a moment of happy. */
  poke(): void {
    if (this.calm) {
      this.squash.v += 1.2;
    } else {
      this.move("squish");
      this.move("hop", 4, 0.3);
    }
    if (
      this.feelState !== FEELS.listening &&
      this.feelState !== FEELS.asleep &&
      this.feelState !== FEELS.driving
    ) {
      this.poked = 0.9;
    }
    this.wake();
  }

  /** A step done: a small nod. */
  nod(): void {
    this.move("nod");
  }

  /** He says something: a look up at you, his tip brightening, a little rise. */
  say(): void {
    this.move("peek");
    this.sayFor = 1.3;
    this.wake();
  }

  /** Android `beat`: show a feel for a short time, then return to the current one. */
  beat(feel: Feel, secs: number): void {
    this.beatFeel = feel;
    this.beatFor = secs;
    this.enter(feel);
    this.wake();
  }

  /** What a working agent just did: look up for speech, start for an app opening, else a nod. */
  react(doing: DashDoing): void {
    if (doing.said) {
      this.say();
    } else if (doing.work === "open") {
      this.beat(FEELS.surprised, 0.55);
    } else {
      this.nod();
    }
  }

  /** Droid tapped its screen at `fx`, `fy` (0..1 of the screen): a ripple there, and his eyes go to it. */
  tap(fx: number, fy: number): void {
    this.taps.push({ fx, fy, quiet: false, age: 0 });
    this.glow.v += 3;
    this.wake();
  }

  /** Jumps to where he'd be by now (no gestures): for a rig that wasn't stepped while it couldn't be seen. */
  settle(): void {
    this.beatFor = 0;
    this.sayFor = 0;
    this.moves = [];
    this.gSq = 0;
    this.gLn = 0;
    this.gSt = 0;
    this.gWave = 0;
    this.callE = 0;
    this.hop.x = 0;
    this.targets(this.poked > 0 ? FEELS.happy : this.feelState, 0);
    for (const spring of this.all) {
      spring.snap(spring.target);
    }
    this.wake();
  }

  /**
   * Takes up exactly where `other` is, so a hand-over can't be seen.
   * `feelToo`: its feeling and targets as well; without, only where he is and
   * how he's moving, then his own targets take him on.
   */
  follow(other: DashRig, feelToo: boolean): void {
    for (let i = 0; i < this.all.length; i += 1) {
      const a = this.all[i];
      const b = other.all[i];
      if (a === undefined || b === undefined) {
        continue;
      }
      a.x = b.x;
      a.v = b.v;
      if (feelToo) {
        a.target = b.target;
      }
    }
    this.hop.x = other.hop.x;
    this.hop.v = other.hop.v;
    this.time = other.time;
    this.blink = other.blink;
    this.blinkT = other.blinkT;
    this.nextBlink = other.nextBlink;
    this.breath = other.breath;
    this.glance = other.glance;
    this.gx = other.gx;
    this.gy = other.gy;
    this.callE = other.callE;
    this.gSq = other.gSq;
    this.gLn = other.gLn;
    this.gSt = other.gSt;
    this.gWave = other.gWave;
    this.moves = other.moves.map((move) => ({ ...move }));
    this.taps.length = 0;
    for (const tap of other.taps) {
      this.taps.push({ ...tap });
    }
    if (feelToo) {
      this.feelState = other.feelState;
      this.feelFor = other.feelFor;
      this.poked = other.poked;
      this.beatFeel = other.beatFeel;
      this.beatFor = other.beatFor;
      this.sayFor = other.sayFor;
      this.callT = other.callT;
      this.callHops = other.callHops;
    }
    this.wake();
  }

  /** Nothing about him will move until something changes him (calm at rest). */
  isResting(): boolean {
    return (
      this.calm &&
      this.poked <= 0 &&
      this.beatFor <= 0 &&
      this.sayFor <= 0 &&
      !this.shows.pulse &&
      !this.selfTaps
    );
  }

  /** Moving fast (gesture, tap, blink, quick turn): drawn every frame. Slower life at 30 fps. */
  isQuick(): boolean {
    if (
      this.moves.length > 0 ||
      this.taps.length > 0 ||
      this.blinkT >= 0 ||
      this.poked > 0
    ) {
      return true;
    }
    return this.all.some((spring) => Math.abs(spring.v) > 2);
  }

  /** Advance by `rawDt` seconds. Returns whether a redraw is needed. */
  step(rawDt: number): boolean {
    if (!(rawDt > 0)) {
      return false;
    }
    const dt = Math.min(0.05, rawDt);
    const before = this.calm ? this.all.map((spring) => spring.x) : null;
    this.time += dt;
    this.feelFor += dt;
    if (this.poked > 0) {
      this.poked -= dt;
    }
    if (this.beatFor > 0) {
      this.beatFor -= dt;
    }
    if (this.sayFor > 0) {
      this.sayFor -= dt;
    }
    const f = this.effectiveFeel();
    this.shows = f;
    this.life(dt);
    for (const move of this.moves) {
      move.t += dt;
    }
    this.moves = this.moves.filter(
      (move) => move.t < MOVE_DURATION[move.kind],
    );
    const lift0 = this.hop.x;
    const lift = this.gestures();
    this.targets(f, dt);
    if (!this.calm) {
      // follow-through: his antenna lags behind his body, and dips as he rises
      this.antenna.v -= (this.tilt.v * 1.4 + this.lean.v * 2.2) * dt * 6;
      this.curl.v += (lift - lift0) * 0.05;
    }
    for (const spring of this.all) {
      spring.step(dt);
    }
    this.hop.v = dt > 0 ? (lift - lift0) / dt : 0;
    this.hop.x = lift;
    for (const tap of this.taps) {
      tap.age += dt;
    }
    for (let i = this.taps.length - 1; i >= 0; i -= 1) {
      const tap = this.taps[i];
      if (tap !== undefined && tap.age > 3) {
        this.taps.splice(i, 1);
      }
    }
    if (!this.calm) {
      return true;
    }
    if (this.taps.length > 0) {
      return true;
    }
    if (before !== null) {
      for (let i = 0; i < this.all.length; i += 1) {
        if (this.all[i]?.x !== before[i]) {
          return true;
        }
      }
    }
    return false;
  }

  private life(dt: number): void {
    // blinks: quick to close, a little slower to open; now and then two
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const p = this.blinkT / 0.2;
      this.blink = p < 0.35 ? smooth(0, 0.35, p) : 1 - smooth(0.45, 1, p);
      if (p >= 1) {
        this.blinkT = -1;
        this.blink = 0;
      }
    } else if (!this.calm) {
      this.nextBlink -= dt;
      if (this.nextBlink <= 0) {
        this.blinkT = 0;
        this.nextBlink =
          Math.random() < 0.18 ? 0.34 : 2.4 + Math.random() * 3.6;
      }
    }
    const sleepRate =
      this.feelState === FEELS.asleep
        ? 0.16
        : this.feelState === FEELS.excited
          ? 0.38
          : 0.24;
    this.breath += dt * TAU * sleepRate;
    this.glance -= dt;
    if (this.glance <= 0) {
      this.glance = 1.6 + Math.random() * 3;
      if (Math.random() < 0.35) {
        this.gx = 0;
        this.gy = 0;
      } else {
        this.gx = (Math.random() * 2 - 1) * 0.6;
        this.gy = (Math.random() * 2 - 1) * 0.32;
      }
    }
  }

  private gestures(): number {
    let lift = 0;
    let sq = 0;
    let ln = 0;
    let st = 0;
    let wave = 0;
    let ce = 0;
    for (const g of this.moves) {
      const duration = MOVE_DURATION[g.kind];
      const p = g.t / duration;
      if (p <= 0) {
        continue;
      }
      if (g.kind === "hop") {
        // a crouch, up and over, a soft landing
        const q = clamp((p - 0.2) / 0.62, 0, 1);
        lift += g.amp * bump(q);
        sq +=
          0.07 * bump(p / 0.3) -
          0.05 * bump((p - 0.16) / 0.3) +
          0.06 * bump((p - 0.72) / 0.28);
      } else if (g.kind === "nod") {
        sq += 0.045 * bump(p);
        ln += 0.025 * bump(p);
      } else if (g.kind === "start") {
        st += 0.07 * bump(p / 0.6);
        lift += 2.5 * bump(p / 0.7);
      } else if (g.kind === "peek") {
        lift += 3 * bump(p);
        st += 0.02 * bump(p);
      } else if (g.kind === "wave") {
        const e = bump(p);
        wave += e * Math.sin(TAU * 1.3 * g.t);
        ce = Math.max(ce, e);
      } else if (g.kind === "squish") {
        sq +=
          0.1 * bump(p / 0.34) -
          0.04 * bump((p - 0.26) / 0.36) +
          0.012 * bump((p - 0.58) / 0.42);
      }
    }
    this.gSq = sq;
    this.gLn = ln;
    this.gSt = st;
    this.gWave = wave;
    this.callE = ce;
    return lift;
  }

  private targets(f: Feel, dt: number): void {
    const t = this.feelFor;
    const T = this.time;
    this.open.set(f.open);
    this.smile.set(f.smile);
    this.eyes.set(f.size + 0.05 * this.callE);
    this.eyeL.set(1 - f.asym);
    this.eyeR.set(1 + f.asym);
    this.blush.set(f.blush);
    this.depth.set(f.depth);

    // where he looks
    let lx = f.lookX;
    let ly = f.lookY;
    if (f.glances && !this.calm) {
      lx += this.gx;
      ly += this.gy;
    }
    if (!this.calm) {
      if (f.scan === "work") {
        lx = this.gx * 1.1;
        ly = 0.35 + this.gy * 0.8;
      } else if (f.scan === "read") {
        const c = Math.trunc(t / 2.2);
        const q = (t % 2.2) / 2.2;
        lx +=
          f.scanX *
          (q < 0.78
            ? mix(-1, 1, smooth(0, 0.78, q))
            : mix(1, -1, smooth(0.78, 1, q)));
        ly += f.scanY * ((c % 3) - 1) * 0.5;
      } else if (f.scan === "sweep") {
        lx += f.scanX * Math.sin(t * 1.5);
      } else if (f.scan === "scroll") {
        const q = (t % 1.8) / 1.8;
        ly +=
          f.scanY *
          (q < 0.72
            ? mix(-1, 1, smooth(0, 0.72, q))
            : mix(1, -1, smooth(0.72, 1, q)));
      } else if (f.scan === "caret") {
        const q = (t % 2.6) / 2.6;
        lx +=
          f.scanX *
          (q < 0.8 ? mix(-1, 1, q / 0.8) : mix(1, -1, smooth(0.8, 1, q)));
      } else if (f.scan === "drift") {
        lx += 0.12 * Math.sin(t * 0.9);
        ly += 0.08 * Math.sin(t * 1.3 + 1);
      }
    } else if (f.scan === "work") {
      ly = 0.35;
    }
    if (this.sayFor > 0) {
      lx = 0;
      ly = -0.4;
    }
    const lastTap = this.taps[this.taps.length - 1];
    const tap = lastTap !== undefined && lastTap.age < 1.6 ? lastTap : null;
    if (tap !== null) {
      lx = (tap.fx - 0.5) * 1.6;
      ly = (tap.fy - 0.35) * 1.2;
    }
    if (
      this.lookAtState !== null &&
      (f.glances || f === FEELS.idle || f === FEELS.curious)
    ) {
      lx = this.lookAtState.x;
      ly = this.lookAtState.y;
    }
    this.lookX.set(lx);
    this.lookY.set(ly);

    // his body: the pose, a little of his look, a slow rock
    let ln = f.lean;
    let tl = f.tilt;
    let st = f.stretch;
    if (!this.calm) {
      ln += this.lookX.x * 0.03;
      tl += this.lookX.x * 0.02;
      if (f.sway > 0) {
        tl += f.sway * Math.sin(t * 1.3);
      }
      if (f.scan === "sweep") {
        ln += 0.05 * Math.sin(t * 1.5);
      }
      if (f.call) {
        st += 0.015 * Math.sin(T * 2.2);
      }
    }
    if (f.pulse) {
      st += 0.05 * clamp(this.levelFn(), 0, 1);
    }
    if (tap !== null && !tap.quiet) {
      ln = (tap.fx - 0.5) * 0.3; // his head goes to where he taps
    }
    if (this.sayFor > 0) {
      ln *= 0.3;
      st = Math.max(st, 1.04);
    }
    this.lean.set(ln);
    this.tilt.set(tl);
    this.stretch.set(st);

    // his antenna: a slow drift of its own, and a call's wave
    let an = f.antenna;
    let cu = f.curl;
    if (!this.calm) {
      an +=
        0.05 * Math.sin(T * 1.05) +
        0.03 * Math.sin(T * 0.61 + 2) +
        0.6 * this.gWave;
      cu -= 0.3 * this.gWave;
    }
    this.antenna.set(an);
    this.curl.set(cu);
    this.length.set(f.length + 0.12 * this.callE);

    // his tip's light
    let gl = f.glow;
    if (f.pulse) {
      const lv = clamp(this.levelFn(), 0, 1);
      gl =
        0.3 +
        0.7 *
          (this.calm ? lv : Math.max(lv, 0.18 + 0.12 * Math.sin(T * 2.4)));
    } else if (f.tick > 0) {
      gl = this.calm
        ? 0.3
        : 0.12 + 0.4 * (0.5 + 0.5 * Math.sin(TAU * f.tick * T)) ** 2;
    } else if (f.call && !this.calm) {
      gl = f.glow * (0.85 + 0.15 * Math.sin(T * 2.2));
    }
    gl += 0.4 * this.callE;
    if (this.sayFor > 0) {
      gl = Math.max(gl, 0.85 * smooth(0, 0.4, this.sayFor));
    }
    this.glow.set(gl);
    this.lit.set(f.call ? 1 : 0);
    this.call.set(f.call ? 1 : 0);

    // calling you: now and then a wave of his antenna (the first two with a
    // little hop), less often after a while
    if (f.call && !this.calm) {
      this.callT -= dt;
      if (this.callT <= 0) {
        this.callT = t < 30 ? 6 : 10;
        this.move("wave");
        if (this.callHops < 2) {
          this.callHops += 1;
          this.move("hop", 4, 0.15);
        }
      }
    }
    if (this.selfTaps && this.frame.x > 0.85 && this.feelState === FEELS.working) {
      this.tapClock -= dt;
      if (this.tapClock <= 0) {
        const spot = TAP_SPOTS[Math.floor(Math.random() * TAP_SPOTS.length)];
        if (spot !== undefined) {
          this.tap(spot[0], spot[1]);
        }
        this.tapClock = 0.9 + Math.random() * 0.8;
      }
    }
  }
}

/** Where a point is, for `DashRig.lookAt`: target relative to from, normalised to -1..1 with reach. */
export function lookToward(
  from: DashPoint,
  target: DashPoint,
  reach: number,
): DashPoint {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const d = Math.max(1, Math.hypot(dx, dy));
  const k = Math.min(1, d / reach);
  return { x: (dx / d) * k, y: (dy / d) * k * 0.8 };
}

export { smooth, mix, bump };
