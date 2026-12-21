import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

import { invoke } from "@tauri-apps/api/core";
import {
  DEFAULT_SETTINGS,
  getCuaStatus,
  getSettings,
  respondApproval,
  resumeControl,
  saveSettings,
  takeControl,
  type AppSettings,
} from "./settings";

const invokeMock = vi.mocked(invoke);

const sampleSettings: AppSettings = {
  theme: "dark",
  permissionMode: "full_access",
  workspaceRoots: ["C:\\Projects"],
  defaultThinkingLevel: "medium",
  includeAttachmentText: false,
};

describe("settings bridge", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("defaults to system theme and Ask permission mode", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      theme: "system",
      permissionMode: "ask",
      workspaceRoots: [],
      defaultThinkingLevel: "off",
      includeAttachmentText: true,
    });
  });

  it("loads and saves settings through the host commands", async () => {
    invokeMock.mockResolvedValueOnce(sampleSettings);
    await expect(getSettings()).resolves.toEqual(sampleSettings);
    expect(invokeMock).toHaveBeenLastCalledWith("settings_get");

    invokeMock.mockResolvedValueOnce(sampleSettings);
    await expect(saveSettings(sampleSettings)).resolves.toEqual(sampleSettings);
    expect(invokeMock).toHaveBeenLastCalledWith("settings_save", { settings: sampleSettings });
  });

  it("responds to approvals and controls desktop takeover through the host", async () => {
    invokeMock.mockResolvedValueOnce(true);
    await expect(respondApproval("approval-1", true)).resolves.toBe(true);
    expect(invokeMock).toHaveBeenLastCalledWith("approval_respond", { id: "approval-1", approved: true });

    invokeMock.mockResolvedValueOnce({ suspended: true });
    await expect(takeControl()).resolves.toEqual({ suspended: true });
    expect(invokeMock).toHaveBeenLastCalledWith("cua_take_control");

    invokeMock.mockResolvedValueOnce({ suspended: false });
    await expect(resumeControl()).resolves.toEqual({ suspended: false });
    expect(invokeMock).toHaveBeenLastCalledWith("cua_resume");
  });

  it("reads CUA status and falls back to unavailable when the host is absent", async () => {
    invokeMock.mockResolvedValueOnce({ available: true, suspended: false, version: "0.1.0" });
    await expect(getCuaStatus()).resolves.toEqual({ available: true, suspended: false, version: "0.1.0" });
    expect(invokeMock).toHaveBeenLastCalledWith("cua_status");

    invokeMock.mockImplementationOnce(() => {
      throw new Error("no tauri bridge");
    });
    await expect(getCuaStatus()).resolves.toEqual({ available: false, suspended: false });
  });

  it("returns safe defaults when invoke throws synchronously before the bridge exists", async () => {
    invokeMock.mockImplementationOnce(() => {
      throw new Error("no tauri bridge");
    });
    await expect(getSettings()).resolves.toEqual(DEFAULT_SETTINGS);
  });

  it("preserves CUA diagnostics and control sequence numbers from the host", async () => {
    const status = {
      available: true,
      suspended: false,
      version: "0.1.0",
      sessionActive: true,
      sessionsStarted: 2,
      restarts: 1,
      calls: 9,
      timeouts: 1,
      controlSeq: 14,
      lease: {
        runId: "run-a",
        conversationId: "conv-a",
        actions: 3,
        leaseId: 12,
        createdAtMs: 1000,
        lastActivityAtMs: 4000,
        expiresAtMs: 94000,
        expiresInMs: 90000,
      },
      lastCall: { action: "click", ok: true, elapsedMs: 42 },
      lastError: {
        code: "timeout",
        stage: "response",
        action: "type_text",
        fatal: true,
        message: "Timed out waiting for the CUA driver after 90s.",
      },
    };
    invokeMock.mockResolvedValueOnce(status);
    await expect(getCuaStatus()).resolves.toEqual(status);

    invokeMock.mockResolvedValueOnce({ suspended: true, seq: 15 });
    await expect(takeControl()).resolves.toEqual({ suspended: true, seq: 15 });

    invokeMock.mockResolvedValueOnce({ suspended: false, seq: 16 });
    await expect(resumeControl()).resolves.toEqual({ suspended: false, seq: 16 });
  });
});
