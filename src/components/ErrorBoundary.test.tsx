import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("../lib/ipc", () => ({
  logFrontendEvent: vi.fn(() => Promise.resolve()),
}));

import { ErrorBoundary } from "./ErrorBoundary";
import { logFrontendEvent } from "../lib/ipc";

const logFrontendEventMock = vi.mocked(logFrontendEvent);

function ThrowingChild(): ReactNode {
  throw new Error("render failed with sk-secret-123456");
}

describe("ErrorBoundary", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    logFrontendEventMock.mockResolvedValue(undefined);
  });

  it("renders children when nothing throws", () => {
    render(
      <ErrorBoundary>
        <p>Shell content</p>
      </ErrorBoundary>,
    );

    expect(screen.getByText("Shell content")).toBeInTheDocument();
    expect(logFrontendEventMock).not.toHaveBeenCalled();
  });

  it("renders a safe fallback and logs a content-free ui.error event when a child throws", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(
        <ErrorBoundary>
          <ThrowingChild />
        </ErrorBoundary>,
      );
    } finally {
      consoleError.mockRestore();
    }

    expect(screen.getByRole("heading", { level: 1, name: "Droid" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(document.body.textContent).not.toContain("sk-secret-123456");
    expect(document.body.textContent).not.toContain("render failed");
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();

    expect(logFrontendEventMock).toHaveBeenCalledTimes(1);
    expect(logFrontendEventMock).toHaveBeenCalledWith("error", "ui.error", expect.any(String));
    expect(logFrontendEventMock.mock.calls[0]?.[2]).not.toContain("sk-secret-123456");
    expect(logFrontendEventMock.mock.calls[0]?.[2]).not.toContain("render failed");
  });

  it("keeps the fallback UI when logging the boundary error fails", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    logFrontendEventMock.mockRejectedValue(new Error("log unavailable"));
    try {
      render(
        <ErrorBoundary>
          <ThrowingChild />
        </ErrorBoundary>,
      );
    } finally {
      consoleError.mockRestore();
    }

    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
  });
});
