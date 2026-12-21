import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Dash } from "./Dash";
import { configureMotion } from "../lib/motion";

function fakeContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: vi.fn() };
  const context = {
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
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
  };
  return context as unknown as CanvasRenderingContext2D;
}

const originalGetContext = HTMLCanvasElement.prototype.getContext;

describe("Dash", () => {
  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    configureMotion({
      followSystem: true,
      reducedMotion: false,
      speed: 1,
      intensity: "balanced",
      style: "gentle",
    });
  });

  it("renders an accessible labelled canvas and forwards pokes when interactive", () => {
    HTMLCanvasElement.prototype.getContext = (() =>
      fakeContext()) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    const onPoke = vi.fn();
    const { container } = render(<Dash size={80} interactive label="Dash the mascot" onPoke={onPoke} />);
    const canvas = screen.getByRole("img", { name: "Dash the mascot" });
    expect(canvas.tagName).toBe("CANVAS");
    expect(canvas).toHaveAttribute("width", "80");
    expect(canvas).toHaveAttribute("height", "80");
    expect(container.querySelectorAll("canvas")).toHaveLength(1);

    fireEvent.click(canvas);
    expect(onPoke).toHaveBeenCalledTimes(1);
    expect(canvas).toHaveAttribute("tabindex", "0");

    fireEvent.keyDown(canvas, { key: "Enter" });
    fireEvent.keyDown(canvas, { key: " " });
    expect(onPoke).toHaveBeenCalledTimes(3);
  });

  it("hides the canvas from assistive tech and ignores clicks when decorative", () => {
    const onPoke = vi.fn();
    const { container } = render(<Dash onPoke={onPoke} />);
    const canvas = container.querySelector("canvas");
    expect(canvas).not.toBeNull();
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(canvas).not.toHaveAttribute("role");
    if (canvas !== null) {
      expect(canvas).not.toHaveAttribute("tabindex");
      fireEvent.click(canvas);
      fireEvent.keyDown(canvas, { key: "Enter" });
    }
    expect(onPoke).not.toHaveBeenCalled();
  });

  it("stops scheduling animation frames when reduced motion is active", () => {
    const originalRaf = globalThis.requestAnimationFrame;
    const originalCancel = globalThis.cancelAnimationFrame;
    const originalUserAgent = navigator.userAgent;
    const raf = vi.fn(() => 1);
    const cancel = vi.fn();
    globalThis.requestAnimationFrame = raf as unknown as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = cancel as unknown as typeof globalThis.cancelAnimationFrame;
    // The component treats jsdom as calm by default; emulate a real Windows
    // browser so the active branch can be exercised.
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    });
    try {
      configureMotion({ followSystem: false, reducedMotion: true });
      const reducedView = render(<Dash size={48} label="Dash calm" />);
      expect(screen.getByRole("img", { name: "Dash calm" })).toBeInTheDocument();
      expect(raf).not.toHaveBeenCalled();
      reducedView.unmount();

      configureMotion({ followSystem: false, reducedMotion: false });
      const activeView = render(<Dash size={48} label="Dash active" />);
      expect(raf).toHaveBeenCalled();
      activeView.unmount();
      expect(cancel).toHaveBeenCalled();
    } finally {
      globalThis.requestAnimationFrame = originalRaf;
      globalThis.cancelAnimationFrame = originalCancel;
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value: originalUserAgent,
      });
    }
  });

  it("accepts feel updates without leaking timers or throwing", () => {
    const { rerender, unmount } = render(<Dash size={48} feel="idle" label="Dash" />);
    expect(screen.getByRole("img", { name: "Dash" })).toBeInTheDocument();
    rerender(<Dash size={48} feel="needs_you" label="Dash waiting" />);
    expect(screen.getByRole("img", { name: "Dash waiting" })).toBeInTheDocument();
    unmount();
  });

  it("keeps one frame loop across feel and label updates instead of restarting", () => {
    const originalRaf = globalThis.requestAnimationFrame;
    const originalCancel = globalThis.cancelAnimationFrame;
    const originalUserAgent = navigator.userAgent;
    const raf = vi.fn(() => 7);
    const cancel = vi.fn();
    globalThis.requestAnimationFrame = raf as unknown as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = cancel as unknown as typeof globalThis.cancelAnimationFrame;
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    });
    try {
      configureMotion({ followSystem: false, reducedMotion: false, speed: 1 });
      const { rerender, unmount } = render(<Dash size={48} feel="happy" label="Dash" />);
      expect(raf).toHaveBeenCalledTimes(1);
      const canvas = screen.getByRole("img", { name: "Dash" });
      rerender(<Dash size={48} feel="happy" label="Dash greeting" />);
      rerender(<Dash size={48} feel="idle" label="Dash idle" />);
      expect(screen.getByRole("img", { name: "Dash idle" })).toBe(canvas);
      expect(raf).toHaveBeenCalledTimes(1);
      expect(cancel).not.toHaveBeenCalled();
      unmount();
      expect(cancel).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.requestAnimationFrame = originalRaf;
      globalThis.cancelAnimationFrame = originalCancel;
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value: originalUserAgent,
      });
    }
  });
});
