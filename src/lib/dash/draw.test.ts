import { describe, expect, it, vi } from "vitest";
import { drawDash, headRoomDp, headScaleDp, screenCorner } from "./draw";
import { DashRig, FEELS } from "./rig";

function fakeContext() {
  const gradient = { addColorStop: vi.fn() };
  const context = {
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    bezierCurveTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    clip: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    transform: vi.fn(),
    setTransform: vi.fn(),
    createRadialGradient: vi.fn(() => gradient),
    createLinearGradient: vi.fn(() => gradient),
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
  };
  return { context, gradient };
}

describe("Android Dash.kt geometry helpers", () => {
  it("clamps screen corner radius, head scale and head room like Dash.kt", () => {
    expect(screenCorner(1)).toBe(5);
    expect(screenCorner(100)).toBe(10);
    expect(screenCorner(500)).toBe(28);

    expect(headScaleDp(122, 1)).toBe(1);
    expect(headScaleDp(50, 1)).toBe(0.6);
    expect(headScaleDp(244, 1)).toBe(1.6);
    expect(headScaleDp(244, 2)).toBeCloseTo(0.8, 5);

    expect(headRoomDp(10, true)).toBe(332);
    expect(headRoomDp(10, false)).toBe(162);
  });
});

describe("drawDash Canvas2D port", () => {
  it("draws the full creature with gradients, body stroke and eyes", () => {
    const { context, gradient } = fakeContext();
    const rig = new DashRig(FEELS.happy, false);
    rig.settle();
    drawDash(context as unknown as CanvasRenderingContext2D, rig, 132, 132);
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 132, 132);
    expect(context.createLinearGradient).toHaveBeenCalled();
    expect(context.createRadialGradient).toHaveBeenCalled();
    expect(gradient.addColorStop).toHaveBeenCalled();
    expect(context.fill).toHaveBeenCalled();
    // eyes + body outline strokes are drawn through paths, never unsupported APIs
    expect(context.arc).toHaveBeenCalled();
    expect(context.bezierCurveTo).toHaveBeenCalled();
  });

  it("draws the screen-frame morph with drain stroke and tap ripple", () => {
    const { context } = fakeContext();
    const rig = new DashRig(FEELS.working, false);
    rig.frame.snap(1);
    rig.present.snap(1);
    rig.drain.snap(0.4);
    rig.tap(0.4, 0.5);
    expect(() =>
      drawDash(
        context as unknown as CanvasRenderingContext2D,
        rig,
        120,
        80,
        { screen: { x: 10, y: 10, width: 100, height: 60 } },
      ),
    ).not.toThrow();
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 120, 80);
    expect(context.clip).toHaveBeenCalled();
    expect(context.stroke).toHaveBeenCalled();
  });

  it("draws calm and animated rigs, calls and taps without throwing", () => {
    for (const [feel, calm] of [
      [FEELS.idle, false],
      [FEELS.happy, true],
      [FEELS.needs_you, false],
      [FEELS.asleep, true],
    ] as const) {
      const { context } = fakeContext();
      const rig = new DashRig(feel, calm);
      rig.tap(0.5, 0.5);
      rig.step(1 / 30);
      expect(() =>
        drawDash(context as unknown as CanvasRenderingContext2D, rig, 64, 64),
      ).not.toThrow();
      expect(context.clearRect).toHaveBeenCalledWith(0, 0, 64, 64);
    }
  });
});
