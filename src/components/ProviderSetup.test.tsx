import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRef, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/providers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/providers")>();
  return {
    ...actual,
    getRuntimeStatus: vi.fn(),
    getProvider: vi.fn(),
    saveProvider: vi.fn(),
    fetchProviderModels: vi.fn(),
    testProvider: vi.fn(),
  };
});

import { ProviderSetup } from "./ProviderSetup";
import {
  fetchProviderModels,
  getProvider,
  getRuntimeStatus,
  saveProvider,
  testProvider,
} from "../lib/providers";

const getRuntimeStatusMock = vi.mocked(getRuntimeStatus);
const getProviderMock = vi.mocked(getProvider);
const saveProviderMock = vi.mocked(saveProvider);
const fetchProviderModelsMock = vi.mocked(fetchProviderModels);
const testProviderMock = vi.mocked(testProvider);

const BASE_VIEW = {
  name: "Example",
  baseUrl: "https://api.example.com/v1",
  api: "openai-completions" as const,
  model: "model-a",
  contextWindow: 32000,
  maxTokens: 4096,
  reasoning: true,
  thinkingLevels: ["off", "low", "high"],
  thinkingLevel: "off",
  models: [],
  hasApiKey: false,
};

describe("ProviderSetup", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getRuntimeStatusMock.mockResolvedValue({
      state: "ready",
      message: "Pi runtime is ready.",
      nodeAvailable: true,
      piAvailable: true,
      adapterAvailable: true,
      providerConfigured: true,
      piVersion: "1.10.0",
    });
    getProviderMock.mockResolvedValue(BASE_VIEW);
    fetchProviderModelsMock.mockResolvedValue([
      { id: "model-a", contextWindow: 32000 },
      { id: "model-b", contextWindow: 64000 },
    ]);
    testProviderMock.mockResolvedValue('Connection succeeded and model "model-b" is listed.');
    saveProviderMock.mockResolvedValue({ ...BASE_VIEW, model: "model-b", hasApiKey: true });
  });

  it("loads runtime/provider state and keeps the API key out of persistence", async () => {
    render(<ProviderSetup open onClose={vi.fn()} />);
    expect(await screen.findByText(/Pi runtime: ready/)).toBeInTheDocument();
    expect(screen.getByLabelText("Provider name")).toHaveValue("Example");
    expect(screen.getByLabelText("API key")).toHaveAttribute("type", "password");
    expect(localStorage.length).toBe(0);
  });

  it("discovers models, tests configuration, saves the provider and clears the key input", async () => {
    const onClose = vi.fn();
    render(<ProviderSetup open onClose={onClose} />);
    await screen.findByText(/Pi runtime: ready/);

    fireEvent.change(screen.getByLabelText("Base URL"), { target: { value: "https://api.example.com/v1" } });
    fireEvent.change(screen.getByLabelText("API key"), { target: { value: "ephemeral-key" } });
    fireEvent.click(screen.getByRole("button", { name: /Fetch models/ }));
    expect(await screen.findByText("Found 2 models.")).toBeInTheDocument();
    expect(fetchProviderModelsMock).toHaveBeenCalledWith("https://api.example.com/v1", "ephemeral-key");

    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "model-b" } });
    fireEvent.click(screen.getByRole("button", { name: "Test configuration" }));
    expect(await screen.findByText(/Connection succeeded/)).toBeInTheDocument();
    expect(testProviderMock).toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: "https://api.example.com/v1", model: "model-b" }),
      "ephemeral-key",
    );

    fireEvent.click(screen.getByRole("button", { name: "Save provider" }));
    await waitFor(() => expect(saveProviderMock).toHaveBeenCalledTimes(1));
    expect(saveProviderMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Example", baseUrl: "https://api.example.com/v1", model: "model-b" }),
      "ephemeral-key",
    );
    await waitFor(() => expect(screen.getByLabelText("API key")).toHaveValue(""));
    expect(screen.getByText(/Provider saved/)).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
  });

  it("shows a sanitized configuration error", async () => {
    fetchProviderModelsMock.mockRejectedValue(new Error("Provider returned HTTP 401: invalid key"));
    render(<ProviderSetup open onClose={vi.fn()} />);
    await screen.findByText(/Pi runtime: ready/);
    fireEvent.click(screen.getByRole("button", { name: /Fetch models/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Provider returned HTTP 401");
  });

  it("applies edited limits and reasoning to the selected discovered model", async () => {
    render(<ProviderSetup open onClose={vi.fn()} />);
    await screen.findByText(/Pi runtime: ready/);
    fireEvent.click(screen.getByRole("button", { name: /Fetch models/ }));
    await screen.findByText("Found 2 models.");
    fireEvent.change(screen.getByLabelText("Discovered models"), { target: { value: "model-b" } });
    fireEvent.change(screen.getByLabelText("Context window"), { target: { value: "48000" } });
    fireEvent.change(screen.getByLabelText("Max output tokens"), { target: { value: "6000" } });
    fireEvent.click(screen.getByLabelText("Reasoning model"));

    fireEvent.click(screen.getByRole("button", { name: "Test configuration" }));
    await waitFor(() => expect(testProviderMock).toHaveBeenCalledTimes(1));
    const tested = testProviderMock.mock.calls[0][0];
    expect(tested.contextWindow).toBe(48000);
    expect(tested.maxTokens).toBe(6000);
    expect(tested.reasoning).toBe(false);
    expect(tested.models.find((model) => model.id === "model-b")).toMatchObject({
      contextWindow: 48000,
      maxTokens: 6000,
      reasoning: false,
    });

    fireEvent.click(screen.getByRole("button", { name: "Save provider" }));
    await waitFor(() => expect(saveProviderMock).toHaveBeenCalledTimes(1));
    const saved = saveProviderMock.mock.calls[0][0];
    expect(saved.models.find((model) => model.id === "model-b")).toMatchObject({
      contextWindow: 48000,
      maxTokens: 6000,
      reasoning: false,
    });
  });

  it("does not clear an API key edited while a save is in flight", async () => {
    let resolveSave: ((value: typeof BASE_VIEW) => void) | null = null;
    saveProviderMock.mockImplementation(
      () =>
        new Promise<typeof BASE_VIEW>((resolve) => {
          resolveSave = resolve;
        }),
    );
    render(<ProviderSetup open onClose={vi.fn()} />);
    await screen.findByText(/Pi runtime: ready/);
    const keyInput = screen.getByLabelText("API key");
    fireEvent.change(keyInput, { target: { value: "first-key" } });
    fireEvent.click(screen.getByRole("button", { name: "Save provider" }));
    await waitFor(() => expect(saveProviderMock).toHaveBeenCalledTimes(1));
    fireEvent.change(keyInput, { target: { value: "second-key" } });
    await act(async () => {
      resolveSave?.({ ...BASE_VIEW, hasApiKey: true });
      await Promise.resolve();
    });
    expect(keyInput).toHaveValue("second-key");
  });

  it("keeps vision off when metadata is missing and only enables it after opt-in", async () => {
    render(<ProviderSetup open onClose={vi.fn()} />);
    await screen.findByText(/Pi runtime: ready/);
    const vision = screen.getByLabelText("Image input supported");
    expect(vision).not.toBeChecked();

    fireEvent.click(vision);
    expect(vision).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Save provider" }));
    await waitFor(() => expect(saveProviderMock).toHaveBeenCalledTimes(1));
    const saved = saveProviderMock.mock.calls[0][0];
    expect(saved.models.find((model) => model.id === "model-a")).toMatchObject({ image: true });
  });

  it("follows explicit model vision metadata when switching discovered models", async () => {
    getProviderMock.mockResolvedValue({ ...BASE_VIEW, model: "", models: [] });
    fetchProviderModelsMock.mockResolvedValue([
      { id: "vision-model", contextWindow: 32000, image: true },
      { id: "text-model", contextWindow: 32000 },
    ]);
    render(<ProviderSetup open onClose={vi.fn()} />);
    await screen.findByText(/Pi runtime: ready/);
    fireEvent.click(screen.getByRole("button", { name: /Fetch models/ }));
    await screen.findByText("Found 2 models.");

    const vision = screen.getByLabelText("Image input supported");
    expect(screen.getByLabelText("Model")).toHaveValue("vision-model");
    expect(vision).toBeChecked();

    fireEvent.change(screen.getByLabelText("Discovered models"), { target: { value: "text-model" } });
    expect(screen.getByLabelText("Model")).toHaveValue("text-model");
    expect(vision).not.toBeChecked();
  });

  it("keeps thinking chips in sync with the advertised thinking levels", async () => {
    render(<ProviderSetup open onClose={vi.fn()} />);
    await screen.findByText(/Pi runtime: ready/);
    const group = screen.getByRole("group", { name: "Supported thinking levels" });
    expect(within(group).getByRole("button", { name: "off" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "low" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "high" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "medium" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(within(group).getByRole("button", { name: "high" }));
    fireEvent.click(within(group).getByRole("button", { name: "medium" }));
    expect(within(group).getByRole("button", { name: "high" })).toHaveAttribute("aria-pressed", "false");
    expect(within(group).getByRole("button", { name: "medium" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Test configuration" }));
    await waitFor(() => expect(testProviderMock).toHaveBeenCalledTimes(1));
    expect(testProviderMock.mock.calls[0][0].thinkingLevels).toEqual(["off", "low", "medium"]);
  });

  it("focuses the modal, traps Tab, marks the background inert and restores focus", async () => {
    function Harness() {
      const triggerRef = useRef<HTMLButtonElement>(null);
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button ref={triggerRef} type="button" onClick={() => setOpen(true)}>
            Open provider
          </button>
          <main data-testid="background">Background content</main>
          <ProviderSetup open={open} onClose={() => setOpen(false)} returnFocusRef={triggerRef} />
        </div>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open provider" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog");
    expect(screen.getByTestId("background")).toHaveAttribute("inert");
    expect(trigger).toHaveAttribute("inert");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Provider name")));
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    const closeButton = screen.getByRole("button", { name: "Close provider setup" });
    const saveButton = screen.getByRole("button", { name: "Save provider" });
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
