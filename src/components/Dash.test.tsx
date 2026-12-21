import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Dash } from "./Dash";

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

  it("accepts feel updates without leaking timers or throwing", () => {
    const { rerender, unmount } = render(<Dash size={48} feel="idle" label="Dash" />);
    expect(screen.getByRole("img", { name: "Dash" })).toBeInTheDocument();
    rerender(<Dash size={48} feel="needs_you" label="Dash waiting" />);
    expect(screen.getByRole("img", { name: "Dash waiting" })).toBeInTheDocument();
    unmount();
  });
});
