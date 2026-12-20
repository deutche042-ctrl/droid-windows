import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./lib/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/ipc")>();
  return {
    ...actual,
    getAppInfo: vi.fn(),
    checkHealth: vi.fn(),
    logFrontendEvent: vi.fn(),
  };
});

import App from "./App";
import { checkHealth, getAppInfo, logFrontendEvent } from "./lib/ipc";
import type { AppInfo, HealthStatus } from "./lib/ipc";

const getAppInfoMock = vi.mocked(getAppInfo);
const checkHealthMock = vi.mocked(checkHealth);
const logFrontendEventMock = vi.mocked(logFrontendEvent);

const APP_INFO: AppInfo = {
  name: "Droid",
  version: "0.1.0",
  platform: "windows",
  phase: "phase-1",
};

const HEALTH: HealthStatus = {
  status: "ok",
  application: "droid-windows",
  logDirectory: "C:\\Users\\test\\AppData\\Local\\Droid\\logs",
  logWritable: true,
};

describe("App shell", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    logFrontendEventMock.mockResolvedValue(undefined);
  });

  it("shows the accessible connecting state while host calls are pending", async () => {
    getAppInfoMock.mockReturnValue(new Promise<AppInfo>(() => {}));
    checkHealthMock.mockReturnValue(new Promise<HealthStatus>(() => {}));

    render(<App />);

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Droid" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Connecting to the Droid host...");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Host ready")).not.toBeInTheDocument();

    await waitFor(() => {
      expect(getAppInfoMock).toHaveBeenCalledTimes(1);
      expect(checkHealthMock).toHaveBeenCalledTimes(1);
    });
    expect(logFrontendEventMock).not.toHaveBeenCalled();
  });

  it("shows application info and 'Host ready' once the host answers", async () => {
    getAppInfoMock.mockResolvedValue(APP_INFO);
    checkHealthMock.mockResolvedValue(HEALTH);

    render(<App />);

    expect(await screen.findByRole("heading", { level: 2, name: "Host ready" })).toBeInTheDocument();

    const main = screen.getByRole("main");
    expect(within(main).getByText("Droid")).toBeInTheDocument();
    expect(within(main).getByText("0.1.0")).toBeInTheDocument();
    expect(within(main).getByText("windows")).toBeInTheDocument();
    expect(within(main).getByText("ok")).toBeInTheDocument();

    expect(within(main).getByText("Application").closest("div")).toHaveTextContent("Droid");
    expect(within(main).getByText("Version").closest("div")).toHaveTextContent("0.1.0");
    expect(within(main).getByText("Platform").closest("div")).toHaveTextContent("windows");

    expect(screen.getByRole("status")).toHaveTextContent("Host ready");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    expect(logFrontendEventMock).toHaveBeenCalledTimes(1);
    expect(logFrontendEventMock).toHaveBeenCalledWith("info", "ui.ready", expect.any(String));
    const loggedMessage = logFrontendEventMock.mock.calls[0]?.[2] ?? "";
    expect(loggedMessage.length).toBeGreaterThan(0);
    expect(loggedMessage).not.toContain("0.1.0");
    expect(loggedMessage).not.toContain("AppData");
  });

  it("shows a degraded host health status while still reporting the host as ready", async () => {
    getAppInfoMock.mockResolvedValue(APP_INFO);
    checkHealthMock.mockResolvedValue({ ...HEALTH, status: "degraded", logWritable: false });

    render(<App />);

    expect(await screen.findByRole("heading", { level: 2, name: "Host ready" })).toBeInTheDocument();
    expect(screen.getByText("degraded")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an accessible error state and recovers after Retry", async () => {
    let resolveSecondAttempt: (value: AppInfo) => void = () => {};
    const secondAttempt = new Promise<AppInfo>((resolve) => {
      resolveSecondAttempt = resolve;
    });
    getAppInfoMock.mockRejectedValueOnce(new Error("host unavailable")).mockReturnValueOnce(secondAttempt);
    checkHealthMock.mockResolvedValue(HEALTH);

    render(<App />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Unable to connect to the Droid host");
    expect(alert).toHaveTextContent("host unavailable");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByText("Host ready")).not.toBeInTheDocument();

    expect(logFrontendEventMock).toHaveBeenCalledWith("error", "ui.error", expect.any(String));

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(screen.getByRole("status")).toHaveTextContent("Connecting to the Droid host...");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await act(async () => {
      resolveSecondAttempt(APP_INFO);
    });

    expect(await screen.findByRole("heading", { level: 2, name: "Host ready" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(getAppInfoMock).toHaveBeenCalledTimes(2);
    expect(checkHealthMock).toHaveBeenCalledTimes(2);
    expect(logFrontendEventMock).toHaveBeenLastCalledWith("info", "ui.ready", expect.any(String));
  });

  it("treats a failed health check as a connection error", async () => {
    getAppInfoMock.mockResolvedValue(APP_INFO);
    checkHealthMock.mockRejectedValue(new Error("health endpoint unavailable"));

    render(<App />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("health endpoint unavailable");
    expect(screen.queryByText("Host ready")).not.toBeInTheDocument();
  });

  it("never renders raw error secrets from string or Error rejections", async () => {
    getAppInfoMock.mockRejectedValue(
      new Error("connect failed: Bearer top-secret-token api_key=sk-live-secret-9876543210"),
    );
    checkHealthMock.mockResolvedValue(HEALTH);

    const { container } = render(<App />);

    const alert = await screen.findByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(alert).toHaveTextContent("Unable to connect to the Droid host");

    const text = container.textContent ?? "";
    expect(text).not.toContain("top-secret-token");
    expect(text).not.toContain("sk-live-secret");
    expect(text).not.toContain("[object Object]");
    expect(text).toContain("[redacted]");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();

    const logged = logFrontendEventMock.mock.calls[0];
    expect(logged?.[0]).toBe("error");
    expect(logged?.[1]).toBe("ui.error");
    expect(logged?.[2]).not.toContain("top-secret-token");
    expect(logged?.[2]).not.toContain("sk-live-secret");
    expect(logged?.[2]).not.toContain("connect failed");
  });

  it("does not serialize object rejections into the DOM", async () => {
    getAppInfoMock.mockRejectedValue({
      code: 500,
      secret: "sk-object-secret-123456",
      message: "raw object detail",
    });
    checkHealthMock.mockResolvedValue(HEALTH);

    const { container } = render(<App />);

    expect(await screen.findByRole("alert")).toHaveTextContent("The Droid host returned an unexpected error.");

    const text = container.textContent ?? "";
    expect(text).not.toContain("sk-object-secret");
    expect(text).not.toContain("raw object detail");
    expect(text).not.toContain("[object Object]");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("ignores rejected and synchronous logging failures", async () => {
    getAppInfoMock.mockResolvedValue(APP_INFO);
    checkHealthMock.mockResolvedValue(HEALTH);
    logFrontendEventMock.mockRejectedValue(new Error("log directory unavailable"));

    const { unmount } = render(<App />);

    expect(await screen.findByRole("heading", { level: 2, name: "Host ready" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await waitFor(() => expect(logFrontendEventMock).toHaveBeenCalledTimes(1));
    unmount();

    logFrontendEventMock.mockReset();
    logFrontendEventMock.mockImplementation(() => {
      throw new Error("logging bridge unavailable");
    });

    render(<App />);

    expect(await screen.findByRole("heading", { level: 2, name: "Host ready" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
