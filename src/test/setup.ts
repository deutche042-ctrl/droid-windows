import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom does not implement canvas rendering. Components such as Dash already
// treat a null 2D context as "nothing to draw"; returning null avoids noisy
// "Not implemented" console errors while still exercising the DOM behaviour.
Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
  configurable: true,
  writable: true,
  value: () => null,
});

afterEach(() => {
  cleanup();
});
