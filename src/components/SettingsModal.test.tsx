import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRef, useState, type ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/settings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/settings")>();
  return {
    ...actual,
    getSettings: vi.fn(),
    saveSettings: vi.fn(),
    getCuaStatus: vi.fn(),
    takeControl: vi.fn(),
    resumeControl: vi.fn(),
  };
});

import { SettingsModal } from "./SettingsModal";
import {
  DEFAULT_SETTINGS,
  getCuaStatus,
  getSettings,
  resumeControl,
  saveSettings,
  takeControl,
  type AppSettings,
  type CuaStatus,
} from "../lib/settings";

const getSettingsMock = vi.mocked(getSettings);
const saveSettingsMock = vi.mocked(saveSettings);
const getCuaStatusMock = vi.mocked(getCuaStatus);
const takeControlMock = vi.mocked(takeControl);
const resumeControlMock = vi.mocked(resumeControl);

const BASE_SETTINGS: AppSettings = {
  ...DEFAULT_SETTINGS,
  workspaceRoots: [],
};

function renderModal(props: Partial<ComponentProps<typeof SettingsModal>> = {}) {
  return render(
    <SettingsModal
      open
      onClose={vi.fn()}
      onSaved={vi.fn()}
      onOpenProvider={vi.fn()}
      runtime={null}
      health={null}
      {...props}
    />,
  );
}

let suspended = false;

describe("SettingsModal", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    suspended = false;
    getSettingsMock.mockResolvedValue({ ...BASE_SETTINGS });
    saveSettingsMock.mockImplementation(async (settings: AppSettings) => settings);
    getCuaStatusMock.mockImplementation(async (): Promise<CuaStatus> => ({
      available: true,
      suspended,
      version: "cua-driver 0.1.0",
    }));
    takeControlMock.mockImplementation(async () => {
      suspended = true;
      return { suspended: true };
    });
    resumeControlMock.mockImplementation(async () => {
      suspended = false;
      return { suspended: false };
    });
  });

  it("loads Ask as the default permission mode and saves Full Access only when chosen", async () => {
    const onSaved = vi.fn();
    renderModal({ onSaved });
    await screen.findByRole("radio", { name: "System" });
    expect(within(screen.getByRole("radiogroup", { name: "Theme" })).getByRole("radio", { name: "System" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    fireEvent.click(screen.getByRole("button", { name: /Agent permissions/ }));
    const permissions = screen.getByRole("radiogroup", { name: "Permission mode" });
    expect(within(permissions).getByRole("radio", { name: "Ask" })).toHaveAttribute("aria-checked", "true");
    expect(within(permissions).getByRole("radio", { name: "Full Access" })).toHaveAttribute(
      "aria-checked",
      "false",
    );

    fireEvent.click(within(permissions).getByRole("radio", { name: "Full Access" }));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(saveSettingsMock).toHaveBeenCalledTimes(1));
    expect(saveSettingsMock.mock.calls[0]?.[0]).toMatchObject({
      schemaVersion: 2,
      appearance: { theme: "dark" },
      permissionMode: "full_access",
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("status")).toHaveTextContent("Settings saved.");
  });

  it("applies editable appearance presets, tracks unsaved changes and resets defaults", async () => {
    renderModal();
    await screen.findByRole("radio", { name: "System" });
    expect(screen.getByText("Schema v2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Balanced/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const calmPreset = screen.getByRole("button", { name: /Calm/ });
    fireEvent.click(calmPreset);
    expect(calmPreset).toHaveAttribute("aria-pressed", "true");
    const reduceMotion = screen.getByRole("checkbox", { name: /Reduce motion in Droid/ });
    expect(reduceMotion).toBeChecked();
    expect(reduceMotion).not.toBeDisabled();
    const material = screen.getByLabelText("Material");
    expect(material).toHaveValue("solid");

    // A preset is only a starting point: editing any control is allowed.
    fireEvent.change(material, { target: { value: "acrylic" } });
    expect(material).toHaveValue("acrylic");
    expect(calmPreset).toHaveAttribute("aria-pressed", "false");
    expect(await screen.findByText("Unsaved changes")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset defaults" }));
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Material")).toHaveValue("glass");
    expect(screen.getByRole("checkbox", { name: /Reduce motion in Droid/ })).not.toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: /OLED/ }));
    fireEvent.click(screen.getByRole("button", { name: /Accessibility/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Always show keyboard focus rings/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(saveSettingsMock).toHaveBeenCalledTimes(1));
    expect(saveSettingsMock.mock.calls[0]?.[0]).toMatchObject({
      schemaVersion: 2,
      appearance: {
        palette: "oled",
        material: "solid",
        enableShadows: false,
        alwaysShowFocus: true,
      },
    });
  });

  it("adds and removes authorized workspace folders", async () => {
    renderModal();
    await screen.findByRole("radio", { name: "System" });
    fireEvent.click(screen.getByRole("button", { name: /Agent permissions/ }));
    const rootInput = screen.getByLabelText("Workspace folder path");
    fireEvent.change(rootInput, { target: { value: "C:\\Projects\\Demo" } });
    fireEvent.click(screen.getByRole("button", { name: "Add folder" }));
    fireEvent.change(rootInput, { target: { value: "C:\\Projects\\Demo" } });
    fireEvent.click(screen.getByRole("button", { name: "Add folder" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Remove workspace C:\\Projects\\Demo" }));
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();

    fireEvent.change(rootInput, { target: { value: "C:\\Projects\\Demo" } });
    fireEvent.click(screen.getByRole("button", { name: "Add folder" }));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(saveSettingsMock).toHaveBeenCalledTimes(1));
    expect(saveSettingsMock.mock.calls[0]?.[0]?.workspaceRoots).toEqual(["C:\\Projects\\Demo"]);
  });

  it("takes and returns desktop control through the CUA host commands", async () => {
    renderModal();
    await screen.findByRole("radio", { name: "System" });
    fireEvent.click(screen.getByRole("button", { name: /Desktop control/ }));
    expect(await screen.findByText("CUA driver detected")).toBeInTheDocument();
    expect(screen.getByText("cua-driver 0.1.0")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Take Control" }));
    await waitFor(() => expect(takeControlMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Take Control active/)).toBeInTheDocument();
    const resume = await screen.findByRole("button", { name: "Return control" });
    expect(screen.getByText(/Take Control is active/)).toBeInTheDocument();

    fireEvent.click(resume);
    await waitFor(() => expect(resumeControlMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Control returned to Droid.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Take Control" })).toBeInTheDocument();
  });

  it("shows CUA diagnostics and preserves the previous state when Take Control fails", async () => {
    getCuaStatusMock.mockResolvedValue({
      available: false,
      suspended: false,
      sessionActive: false,
      calls: 4,
      timeouts: 1,
      restarts: 2,
      lease: null,
      lastCall: { action: "click", ok: false, elapsedMs: 91 },
      lastError: {
        code: "driver_unavailable",
        stage: "validate",
        action: "click",
        fatal: false,
        message: "CUA error [driver_unavailable] during validate (action=click): CUA driver is not available.",
      },
    });
    takeControlMock.mockRejectedValueOnce(new Error("Desktop control is busy: run-a owns the lease."));
    renderModal();
    await screen.findByRole("radio", { name: "System" });
    fireEvent.click(screen.getByRole("button", { name: /Desktop control/ }));
    expect(await screen.findByText("CUA driver not detected")).toBeInTheDocument();
    expect(screen.getByText(/Persistent driver session active|No active driver session/)).toBeInTheDocument();
    expect(screen.getByText(/4 actions recorded/)).toBeInTheDocument();
    expect(screen.getByText(/1 timed out/)).toBeInTheDocument();
    expect(screen.getByText(/2 restarts/)).toBeInTheDocument();
    expect(screen.getByText(/Last action: click failed in 91 ms/)).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Last desktop-control error: CUA error \[driver_unavailable\]/);

    fireEvent.click(screen.getByRole("button", { name: "Take Control" }));
    await waitFor(() => expect(takeControlMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Desktop control is busy: run-a owns the lease\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Take Control" })).toBeInTheDocument();
    expect(screen.queryByText(/Take Control active/)).not.toBeInTheDocument();
  });

  it("surfaces a read-only log directory in Runtime diagnostics", async () => {
    renderModal({
      health: {
        status: "degraded",
        application: "droid-windows",
        logDirectory: "C:\\ReadOnly\\Droid\\logs",
        logWritable: false,
      },
    });
    await screen.findByRole("radio", { name: "System" });
    fireEvent.click(screen.getByRole("button", { name: /Runtime & diagnostics/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Logs cannot be written to C:\\ReadOnly\\Droid\\logs. Check folder permissions, then restart Droid.",
    );
  });

  it("falls back to safe defaults and shows an alert when settings fail to load", async () => {
    getSettingsMock.mockRejectedValueOnce(new Error("Settings storage unavailable"));
    renderModal();
    expect(await screen.findByRole("alert")).toHaveTextContent("Settings storage unavailable");
    fireEvent.click(screen.getByRole("button", { name: /Agent permissions/ }));
    const permissions = screen.getByRole("radiogroup", { name: "Permission mode" });
    expect(within(permissions).getByRole("radio", { name: "Ask" })).toHaveAttribute("aria-checked", "true");
  });

  it("opens provider setup and reports close through the callbacks", async () => {
    const onClose = vi.fn();
    const onOpenProvider = vi.fn();
    renderModal({ onClose, onOpenProvider });
    await screen.findByRole("radio", { name: "System" });
    fireEvent.click(screen.getByRole("button", { name: /Providers & models/ }));
    fireEvent.click(screen.getByRole("button", { name: "Open Provider setup" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenProvider).toHaveBeenCalledTimes(1);
  });

  it("focuses the dialog, traps Tab, marks the background inert and restores focus on Escape", async () => {
    function Harness() {
      const triggerRef = useRef<HTMLButtonElement>(null);
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button ref={triggerRef} type="button" onClick={() => setOpen(true)}>
            Open settings
          </button>
          <main data-testid="background">Background content</main>
          <SettingsModal
            open={open}
            onClose={() => setOpen(false)}
            onSaved={vi.fn()}
            onOpenProvider={vi.fn()}
            runtime={null}
            health={null}
            returnFocusRef={triggerRef}
          />
        </div>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open settings" });
    trigger.focus();
    await act(async () => {
      fireEvent.click(trigger);
    });
    const dialog = await screen.findByRole("dialog");
    expect(screen.getByTestId("background")).toHaveAttribute("inert");
    expect(trigger).toHaveAttribute("inert");

    const saveButton = await screen.findByRole("button", { name: "Save settings" });
    const closeButton = screen.getByRole("button", { name: "Close settings" });
    await waitFor(() => expect(document.activeElement).toBe(closeButton));
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    saveButton.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(closeButton);
    closeButton.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(saveButton);

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByTestId("background")).not.toHaveAttribute("inert");
    expect(trigger).not.toHaveAttribute("inert");
    expect(document.activeElement).toBe(trigger);
  });
});
