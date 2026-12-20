import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

import { invoke } from "@tauri-apps/api/core";
import { checkHealth, formatIpcError, getAppInfo, logFrontendEvent } from "./ipc";
import type { AppInfo, HealthStatus } from "./ipc";

const invokeMock = vi.mocked(invoke);

const sampleAppInfo: AppInfo = {
  name: "Droid",
  version: "0.1.0",
  platform: "windows",
  phase: "phase-1",
};

const sampleHealth: HealthStatus = {
  status: "ok",
  application: "droid-windows",
  logDirectory: "C:\\Users\\test\\AppData\\Local\\Droid\\logs",
  logWritable: true,
};

describe("ipc command wrappers", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("getAppInfo invokes app_info with no arguments and returns host data", async () => {
    invokeMock.mockResolvedValueOnce(sampleAppInfo);

    await expect(getAppInfo()).resolves.toEqual(sampleAppInfo);

    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock.mock.calls[0]).toEqual(["app_info"]);
  });

  it("checkHealth invokes health_check with no arguments and returns host data", async () => {
    invokeMock.mockResolvedValueOnce(sampleHealth);

    await expect(checkHealth()).resolves.toEqual(sampleHealth);

    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock.mock.calls[0]).toEqual(["health_check"]);
  });

  it("logFrontendEvent invokes log_frontend_event with level, event and message", async () => {
    invokeMock.mockResolvedValueOnce(undefined);

    await expect(logFrontendEvent("warn", "ui.slow", "Host is slow")).resolves.toBeUndefined();

    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock.mock.calls[0]).toEqual([
      "log_frontend_event",
      { level: "warn", event: "ui.slow", message: "Host is slow" },
    ]);
  });

  it("uses the exact log_frontend_event argument object for every level", async () => {
    invokeMock.mockResolvedValue(undefined);

    for (const level of ["debug", "info", "warn", "error"] as const) {
      await logFrontendEvent(level, "ui.event", `message for ${level}`);
    }

    expect(invokeMock).toHaveBeenCalledTimes(4);
    expect(invokeMock.mock.calls[3]).toEqual([
      "log_frontend_event",
      { level: "error", event: "ui.event", message: "message for error" },
    ]);
  });

  it("propagates host rejections from invoke", async () => {
    invokeMock.mockRejectedValueOnce(new Error("host offline"));

    await expect(getAppInfo()).rejects.toThrow("host offline");
    expect(invokeMock.mock.calls[0]).toEqual(["app_info"]);
  });
});

describe("formatIpcError", () => {
  const GENERIC = "The Droid host returned an unexpected error.";

  it("returns a short single-line message for plain string errors", () => {
    expect(formatIpcError("  host is starting  ")).toBe("host is starting");
    expect(formatIpcError("line one\nline two\tline three")).toBe("line one line two line three");
  });

  it("uses only the message of an Error", () => {
    expect(formatIpcError(new Error("permission denied"))).toBe("permission denied");
  });

  it("returns a generic message for objects and other values without serializing them", () => {
    const objectError = { message: "sk-object-secret-123456", token: "super-secret", detail: "raw dump" };
    const formatted = formatIpcError(objectError);
    expect(formatted).toBe(GENERIC);
    expect(formatted).not.toContain("sk-object-secret");
    expect(formatted).not.toContain("super-secret");
    expect(formatted).not.toContain("[object Object]");
    expect(formatIpcError(null)).toBe(GENERIC);
    expect(formatIpcError(undefined)).toBe(GENERIC);
    expect(formatIpcError(42)).toBe(GENERIC);
    expect(formatIpcError(["secret"])).toBe(GENERIC);
  });

  it("returns the generic message for empty or whitespace-only errors", () => {
    expect(formatIpcError("")).toBe(GENERIC);
    expect(formatIpcError("   \n\t ")).toBe(GENERIC);
    expect(formatIpcError(new Error(""))).toBe(GENERIC);
  });

  it("redacts bearer tokens", () => {
    const formatted = formatIpcError("Host rejected request: Bearer abc.def.ghi-123");
    expect(formatted).toBe("Host rejected request: Bearer [redacted]");
    expect(formatted).not.toContain("abc.def.ghi-123");
  });

  it("redacts provider-style API keys", () => {
    const formatted = formatIpcError("Upstream failed with sk-live-secret-9876543210");
    expect(formatted).not.toContain("sk-live-secret");
    expect(formatted).toContain("[redacted]");
  });

  it("redacts basic authorization credentials", () => {
    const formatted = formatIpcError("Authorization: Basic dXNlcjpwYXNz");
    expect(formatted).toBe("Authorization: Basic [redacted]");
    expect(formatted).not.toContain("dXNlcjpwYXNz");
  });

  it("redacts GitHub, AWS and JWT tokens", () => {
    for (const token of [
      "ghp_12345678abcdef",
      "github_pat_11AAAAAA_bbbbbb",
      "AKIAIOSFODNN7EXAMPLE",
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.signature123",
    ]) {
      const formatted = formatIpcError(`upstream rejected ${token}`);
      expect(formatted).not.toContain(token);
      expect(formatted).toContain("[redacted]");
    }
  });

  it("redacts key/value secret assignments", () => {
    expect(formatIpcError("request failed api_key=super-secret-value")).toBe("request failed api_key=[redacted]");
  });

  it("redacts underscore-prefixed and compound key assignments", () => {
    expect(formatIpcError("DROID_PROVIDER_API_KEY=plainsecretvalue")).toBe("DROID_PROVIDER_API_KEY=[redacted]");
    expect(formatIpcError("client_secret=plainsecretvalue")).toBe("client_secret=[redacted]");
    expect(formatIpcError("OPENAI_API_KEY=plainsecretvalue")).toBe("OPENAI_API_KEY=[redacted]");
  });

  it("redacts secrets inside JSON-like strings", () => {
    const formatted = formatIpcError('{"token":"sk-live-12345678","ok":false}');
    expect(formatted).not.toContain("sk-live-12345678");
    expect(formatted).not.toContain("sk-live");
    expect(formatted).toContain("[redacted]");
  });

  it("redacts secrets inside quoted JSON keys without relying on token prefixes", () => {
    expect(formatIpcError('{"token":"plainsecretvalue","ok":false}')).toBe('{"token":"[redacted]","ok":false}');
    expect(formatIpcError('"api_key": "plainsecretvalue"')).toBe('"api_key": "[redacted]"');
    expect(formatIpcError("{'client_secret': 'plainsecretvalue'}")).toBe("{'client_secret': '[redacted]'}");
  });

  it("redacts credentials embedded in URLs", () => {
    const formatted = formatIpcError("cannot reach https://alice:hunter2@example.invalid/api");
    expect(formatted).not.toContain("alice:hunter2");
    expect(formatted).not.toContain("hunter2");
    expect(formatted).toContain("[redacted]@example.invalid");
  });

  it("falls back to the generic message when nothing safe remains", () => {
    expect(formatIpcError("sk-only-secret-123456")).toBe(GENERIC);
  });

  it("caps long messages at 160 characters", () => {
    const formatted = formatIpcError("x".repeat(500));
    expect(formatted.length).toBeLessThanOrEqual(160);
    expect(formatted.endsWith("\u2026")).toBe(true);
  });
});
