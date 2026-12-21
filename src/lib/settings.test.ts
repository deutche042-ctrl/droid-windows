import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

import { invoke } from "@tauri-apps/api/core";
import {
  APPEARANCE_PRESETS,
  DEFAULT_APPEARANCE,
  DEFAULT_SETTINGS,
  SETTINGS_SCHEMA_VERSION,
  applyAppearancePreset,
  getCuaStatus,
  getSettings,
  normalizeSettings,
  respondApproval,
  resumeControl,
  saveSettings,
  takeControl,
  validateSettings,
  type AppSettings,
} from "./settings";

const invokeMock = vi.mocked(invoke);

const sampleSettings: AppSettings = {
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  appearance: {
    ...DEFAULT_APPEARANCE,
    theme: "dark",
    palette: "oled",
    animationSpeed: 1.5,
  },
  permissionMode: "full_access",
  workspaceRoots: ["C:\\Projects"],
  defaultThinkingLevel: "medium",
  includeAttachmentText: false,
};

describe("settings bridge", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("defaults to system theme, v2 schema and Ask permission mode", () => {
    expect(DEFAULT_SETTINGS).toEqual({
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
    });
  });

  it("migrates legacy v1 flat settings and clamps invalid appearance values", async () => {
    invokeMock.mockResolvedValueOnce({
      theme: "light",
      permissionMode: "full_access",
      workspaceRoots: ["C:\\Projects"],
      defaultThinkingLevel: "medium",
      includeAttachmentText: false,
    });
    const loaded = await getSettings();
    expect(loaded.schemaVersion).toBe(2);
    expect(loaded.appearance.theme).toBe("light");
    expect(loaded.permissionMode).toBe("full_access");
    expect(loaded.workspaceRoots).toEqual(["C:\\Projects"]);

    const normalized = normalizeSettings({
      schemaVersion: 1,
      appearance: { theme: "neon", sidebarWidth: 9999, animationSpeed: -5, customAccent: "nope" },
    });
    expect(normalized.appearance.theme).toBe("system");
    expect(normalized.appearance.sidebarWidth).toBe(360);
    expect(normalized.appearance.animationSpeed).toBe(0.5);
    expect(normalized.appearance.customAccent).toBe("#5A5FD6");
    expect(validateSettings(normalized)).toEqual([]);
  });

  it("applies appearance presets as editable starting values without locking controls", () => {
    const calm = APPEARANCE_PRESETS.find((preset) => preset.id === "calm");
    expect(calm).toBeDefined();
    const applied = applyAppearancePreset(
      { ...DEFAULT_APPEARANCE, theme: "light", customAccent: "#123456", typographySize: 18 },
      "calm",
    );
    expect(applied.material).toBe("solid");
    expect(applied.reducedMotion).toBe(true);
    expect(applied.followSystemMotion).toBe(false);
    expect(applied.enableBlur).toBe(false);
    // Values outside the preset stay untouched and can be edited afterwards.
    expect(applied.theme).toBe("light");
    expect(applied.customAccent).toBe("#123456");
    expect(applied.typographySize).toBe(18);
    const edited = { ...applied, material: "acrylic" as const, animationSpeed: 1.75 };
    expect(edited.material).toBe("acrylic");
    expect(edited.animationSpeed).toBe(1.75);
    expect(validateSettings({ ...DEFAULT_SETTINGS, appearance: edited })).toEqual([]);
  });

  it("loads and saves normalized settings through the host commands", async () => {
    invokeMock.mockResolvedValueOnce(sampleSettings);
    await expect(getSettings()).resolves.toEqual(sampleSettings);
    expect(invokeMock).toHaveBeenLastCalledWith("settings_get");

    invokeMock.mockResolvedValueOnce(sampleSettings);
    await expect(saveSettings(sampleSettings)).resolves.toEqual(sampleSettings);
    expect(invokeMock).toHaveBeenLastCalledWith("settings_save", { settings: sampleSettings });
  });

  it("rejects invalid settings before invoking the host", async () => {
    const invalid: AppSettings = {
      ...sampleSettings,
      appearance: { ...sampleSettings.appearance, sidebarWidth: 120 },
    };
    await expect(saveSettings(invalid)).rejects.toThrow(/Sidebar width/);
    expect(invokeMock).not.toHaveBeenCalled();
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
