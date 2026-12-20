import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
});
