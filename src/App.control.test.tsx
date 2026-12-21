import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  listeners: new Map<string, (event: { payload: unknown }) => void>(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => mocks.invoke(...args),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (event: string, handler: (payload: { payload: unknown }) => void) => {
    mocks.listeners.set(event, handler);
    return () => {
      mocks.listeners.delete(event);
    };
  }),
}));

vi.mock("./lib/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/ipc")>();
  return {
    ...actual,
    getAppInfo: vi.fn(async () => ({
      name: "Droid",
      version: "0.1.0",
      platform: "windows",
      phase: "phase-1",
    })),
    checkHealth: vi.fn(async () => ({
      status: "ok",
      application: "droid-windows",
      logDirectory: "C:\\Users\\test\\AppData\\Local\\Droid\\logs",
      logWritable: true,
    })),
    logFrontendEvent: vi.fn(async () => undefined),
  };
});

vi.mock("./lib/providers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/providers")>();
  return {
    ...actual,
    getRuntimeStatus: vi.fn(async () => ({
      state: "ready",
      message: "Pi runtime is ready.",
      nodeAvailable: true,
      piAvailable: true,
      adapterAvailable: true,
      providerConfigured: true,
      piVersion: "1.10.0",
    })),
  };
});

import App from "./App";
import { createFakeChatService } from "./test/fakeChatService";

function emitControl(payload: Record<string, unknown>): void {
  const handler = mocks.listeners.get("control-state");
  expect(handler).toBeDefined();
  act(() => {
    handler?.({ payload });
  });
}

describe("App desktop-control state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listeners.clear();
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      configurable: true,
      value: {},
    });
    let controlSeq = 6;
    mocks.invoke.mockImplementation(async (command: string) => {
      switch (command) {
        case "settings_get":
          return {
            schemaVersion: 2,
            appearance: {
              theme: "system",
              palette: "periwinkle",
              customAccent: "#5A5FD6",
              material: "glass",
              animationStyle: "gentle",
              animationIntensity: "balanced",
              animationSpeed: 1,
              reducedMotion: false,
              followSystemMotion: true,
              density: "comfortable",
              sidebarWidth: 264,
              spacingScale: 1,
              openSidebarOnLaunch: true,
              typographyFamily: "system",
              typographySize: 15,
              typographyWeight: 400,
              enableBlur: true,
              enableTransparency: true,
              enableGlow: true,
              enableShadows: true,
              enableRefraction: false,
              enableHighlights: true,
              alwaysShowFocus: false,
            },
            permissionMode: "ask",
            workspaceRoots: [],
            defaultThinkingLevel: "off",
            includeAttachmentText: true,
          };
        case "cua_status":
          return { available: true, suspended: false };
        case "cua_take_control":
          controlSeq = 7;
          return { suspended: true, seq: controlSeq };
        case "cua_resume":
          controlSeq = 9;
          return { suspended: false, seq: controlSeq };
        default:
          return undefined;
      }
    });
  });

  afterEach(() => {
    delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it("shows task control, ignores stale events and suspends/resumes through the host", async () => {
    const { service } = createFakeChatService();
    render(<App service={service} />);
    await screen.findByRole("heading", { level: 1, name: "Droid" });
    await waitFor(() => expect(mocks.listeners.has("control-state")).toBe(true));

    emitControl({ active: true, runId: "run-a", conversationId: "conv-a", seq: 1 });
    const takeControl = await screen.findByRole("button", { name: "Take Control" });
    expect(document.querySelector(".app-layout")).toHaveClass("app-layout--control-active");

    // A late stop event for a different run must not clear the active glow.
    emitControl({ active: false, runId: "run-old", conversationId: "conv-old", seq: 2 });
    expect(screen.getByRole("button", { name: "Take Control" })).toBeInTheDocument();

    fireEvent.click(takeControl);
    expect(await screen.findByText("You have control")).toBeInTheDocument();
    expect(mocks.invoke).toHaveBeenCalledWith("cua_take_control");
    expect(screen.getByRole("button", { name: "Return control" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Take Control" })).not.toBeInTheDocument();
    expect(document.querySelector(".app-layout")).toHaveClass("app-layout--control-suspended");

    // Events older than the take-control sequence are ignored.
    emitControl({ active: true, runId: "run-late", conversationId: "conv-late", seq: 3 });
    expect(screen.getByText("You have control")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Take Control" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Return control" }));
    await waitFor(() => {
      expect(mocks.invoke).toHaveBeenCalledWith("cua_resume");
    });
    await waitFor(() => {
      expect(screen.queryByText("You have control")).not.toBeInTheDocument();
    });
    expect(document.querySelector(".app-layout")).not.toHaveClass("app-layout--control-suspended");
  });

  it("surfaces a Take Control IPC failure without faking suspension", async () => {
    const defaultInvoke = mocks.invoke.getMockImplementation();
    mocks.invoke.mockImplementation(async (command: string) => {
      if (command === "cua_take_control") {
        throw new Error("Desktop control is busy: run-a owns the lease.");
      }
      return defaultInvoke?.(command);
    });
    const { service } = createFakeChatService();
    render(<App service={service} />);
    await screen.findByRole("heading", { level: 1, name: "Droid" });
    await waitFor(() => expect(mocks.listeners.has("control-state")).toBe(true));
    emitControl({ active: true, runId: "run-a", conversationId: "conv-a", seq: 1 });
    fireEvent.click(await screen.findByRole("button", { name: "Take Control" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not take desktop control: Desktop control is busy: run-a owns the lease.",
    );
    expect(screen.getByRole("button", { name: "Take Control" })).toBeInTheDocument();
    expect(screen.queryByText("You have control")).not.toBeInTheDocument();
  });
});
