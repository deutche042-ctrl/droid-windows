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
    getProvider: vi.fn(async () => ({
      name: "Example",
      baseUrl: "https://api.example.com/v1",
      api: "openai-completions",
      model: "model-a",
      contextWindow: 32000,
      maxTokens: 4096,
      reasoning: true,
      thinkingLevels: ["off", "low", "high"],
      thinkingLevel: "off",
      models: [],
      hasApiKey: false,
    })),
    saveProvider: vi.fn(),
    fetchProviderModels: vi.fn(async () => []),
    testProvider: vi.fn(),
  };
});

import App from "./App";
import { createPreviewChatService } from "./lib/chat/fixtureService";
import type { ChatMessage, Conversation } from "./lib/chat/types";
import { checkHealth, getAppInfo, logFrontendEvent } from "./lib/ipc";
import type { AppInfo, HealthStatus } from "./lib/ipc";
import { createFakeChatService, SAMPLE_CONVERSATION, SECOND_CONVERSATION } from "./test/fakeChatService";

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

function mockReadyHost(): void {
  getAppInfoMock.mockResolvedValue(APP_INFO);
  checkHealthMock.mockResolvedValue(HEALTH);
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void } {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function mockClipboard(): ReturnType<typeof vi.fn> {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  return writeText;
}

async function selectConversation(title: string): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${title}`) }));
}

describe("Droid desktop interface", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 1200 });
    logFrontendEventMock.mockResolvedValue(undefined);
    mockReadyHost();
  });

  it("preserves the accessible host connecting state", async () => {
    getAppInfoMock.mockReturnValue(new Promise<AppInfo>(() => {}));
    checkHealthMock.mockReturnValue(new Promise<HealthStatus>(() => {}));
    const { service } = createFakeChatService();

    render(<App service={service} />);

    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Droid" })).toBeInTheDocument();
    expect(screen.getAllByRole("status").some((node) => /Connecting to the Droid host/.test(node.textContent ?? ""))).toBe(true);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await waitFor(() => expect(getAppInfoMock).toHaveBeenCalledTimes(1));
    expect(logFrontendEventMock).not.toHaveBeenCalled();
  });

  it("shows the real Droid shell once the host answers and logs ready", async () => {
    const { service } = createFakeChatService();
    render(<App service={service} />);

    expect(await screen.findByText(/Host ok · v0\.1\.0/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Hi, I'm Droid." })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "New chat" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("textbox", { name: "Message Droid" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await waitFor(() => expect(logFrontendEventMock).toHaveBeenCalledWith("info", "ui.ready", expect.any(String)));
  });

  it("shows a truthful host error state and recovers with Retry", async () => {
    getAppInfoMock.mockRejectedValueOnce(new Error("host unavailable")).mockResolvedValue(APP_INFO);
    checkHealthMock.mockResolvedValue(HEALTH);
    const { service } = createFakeChatService();
    render(<App service={service} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to connect to the Droid host");
    expect(screen.getByRole("alert")).toHaveTextContent("host unavailable");
    expect(logFrontendEventMock).toHaveBeenCalledWith("error", "ui.error", expect.any(String));

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/Host ok · v0\.1\.0/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(getAppInfoMock).toHaveBeenCalledTimes(2);
  });

  it("loads and renders a selected conversation with messages", async () => {
    const { service } = createFakeChatService([SAMPLE_CONVERSATION, SECOND_CONVERSATION]);
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });

    await selectConversation("Alpha planning");

    expect(await screen.findByRole("heading", { level: 1, name: "Alpha planning" })).toBeInTheDocument();
    const assistant = await screen.findByRole("article", { name: "Droid message" });
    expect(within(assistant).getByText("Droid", { selector: "strong" })).toBeInTheDocument();
    expect(within(assistant).getByRole("button", { name: "Copy code" })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "You message" })).toHaveTextContent("Show me **markdown**.");
  });

  it("shows a loading state while a conversation is pending", async () => {
    const { service } = createFakeChatService([SAMPLE_CONVERSATION]);
    const pending = deferred<Conversation>();
    service.getConversation = vi.fn().mockReturnValue(pending.promise);
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });

    await selectConversation("Alpha planning");

    expect(screen.getByText("Loading conversation…")).toBeInTheDocument();
    await act(async () => {
      pending.resolve(SAMPLE_CONVERSATION);
    });
    expect(await screen.findByRole("article", { name: "Droid message" })).toBeInTheDocument();
  });

  it("ignores stale responses during rapid conversation switching", async () => {
    const { service } = createFakeChatService([SAMPLE_CONVERSATION, SECOND_CONVERSATION]);
    const alpha = deferred<Conversation>();
    const beta = deferred<Conversation>();
    service.getConversation = vi.fn((id: string) => (id === "conv-alpha" ? alpha.promise : beta.promise));
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });

    await selectConversation("Alpha planning");
    await selectConversation("Beta notes");
    await act(async () => {
      beta.resolve(SECOND_CONVERSATION);
      alpha.resolve(SAMPLE_CONVERSATION);
    });

    expect(await screen.findByRole("heading", { level: 1, name: "Beta notes" })).toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByText("Beta message")).toBeInTheDocument();
    expect(screen.queryByText("Show me **markdown**.")).not.toBeInTheDocument();
  });

  it("shows a conversation list error and retries", async () => {
    const { service } = createFakeChatService([SAMPLE_CONVERSATION]);
    const originalList = service.listConversations.bind(service);
    let calls = 0;
    service.listConversations = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error("conversation store unavailable");
      }
      return originalList();
    });
    render(<App service={service} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("conversation store unavailable");
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));

    expect(await screen.findByRole("button", { name: /^Alpha planning/ })).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it("creates a new conversation from the sidebar", async () => {
    const { service, state } = createFakeChatService();
    render(<App service={service} />);
    await screen.findByText(/Host ok · v0\.1\.0/);

    fireEvent.click(screen.getByText("New chat").closest("button") ?? screen.getByText("New chat"));

    await waitFor(() => expect(state.createCalls).toBe(1));
    expect(await screen.findByRole("heading", { level: 2, name: "Start a conversation" })).toBeInTheDocument();
  });

  it("opens and closes the sidebar on desktop and in the compact drawer", async () => {
    const { service } = createFakeChatService();
    const { unmount } = render(<App service={service} />);
    await screen.findByText(/Host ok · v0\.1\.0/);

    const sidebar = screen.getByRole("complementary", { name: "Conversations" });
    expect(sidebar).toHaveClass("sidebar--open");
    fireEvent.click(screen.getByRole("button", { name: "Close sidebar" }));
    expect(screen.getByRole("button", { name: "Open sidebar" })).toHaveAttribute("aria-expanded", "false");
    expect(sidebar).not.toHaveClass("sidebar--open");
    fireEvent.click(screen.getByRole("button", { name: "Open sidebar" }));
    expect(sidebar).toHaveClass("sidebar--open");
    unmount();

    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 800 });
    render(<App service={service} />);
    await screen.findByText(/Host ok · v0\.1\.0/);
    const compactSidebar = document.getElementById("conversation-sidebar");
    expect(compactSidebar).not.toBeNull();
    expect(compactSidebar).toHaveAttribute("aria-hidden", "true");
    fireEvent.click(screen.getByRole("button", { name: "Open sidebar" }));
    expect(compactSidebar).not.toHaveAttribute("aria-hidden");
    expect(screen.getByRole("button", { name: "Close sidebar" })).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(compactSidebar).toHaveAttribute("aria-hidden", "true");
  });

  it("sends with Enter, not Shift+Enter, and prevents repeated sends", async () => {
    const pending = deferred<void>();
    const { service, state } = createFakeChatService([SAMPLE_CONVERSATION], async (input, handlers) => {
      handlers.onMessage({
        id: "assistant-reply",
        conversationId: input.conversationId,
        role: "assistant",
        text: "**Reply** from Droid",
        createdAt: "2026-12-20T09:10:00.000Z",
        status: "streaming",
      });
      await pending.promise;
      handlers.onMessage({
        id: "assistant-reply",
        conversationId: input.conversationId,
        role: "assistant",
        text: "**Reply** from Droid",
        createdAt: "2026-12-20T09:10:00.000Z",
        status: "complete",
      });
      handlers.onDone();
    });
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");

    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "Hello there" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });
    expect(state.sendCalls).toHaveLength(0);

    fireEvent.keyDown(textarea, { key: "Enter" });
    await waitFor(() => expect(state.sendCalls).toHaveLength(1));
    expect(state.sendCalls[0]?.text).toBe("Hello there");
    expect(
      screen.getAllByRole("article", { name: "You message" }).some((article) => article.textContent?.includes("Hello there")),
    ).toBe(true);
    expect(await screen.findByText("Droid is responding…")).toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: "Duplicate" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(state.sendCalls).toHaveLength(1);

    await act(async () => {
      pending.resolve();
    });
    expect(await screen.findByText("Reply", { selector: "strong" })).toBeInTheDocument();
  });

  it("supports message copy and code block copy", async () => {
    const writeText = mockClipboard();
    const { service } = createFakeChatService([SAMPLE_CONVERSATION]);
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");
    const assistant = await screen.findByRole("article", { name: "Droid message" });

    fireEvent.click(within(assistant).getByRole("button", { name: "Copy message" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(SAMPLE_CONVERSATION.messages[1]?.text));

    fireEvent.click(within(assistant).getByRole("button", { name: "Copy code" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("const answer = 42;"));
    expect(await within(assistant).findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("shows stop control while streaming and marks the response stopped", async () => {
    const pending = deferred<void>();
    const { service, state } = createFakeChatService([SAMPLE_CONVERSATION], async (input, handlers) => {
      handlers.onMessage({
        id: "assistant-stream",
        conversationId: input.conversationId,
        role: "assistant",
        text: "Partial",
        createdAt: "2026-12-20T09:10:00.000Z",
        status: "streaming",
      });
      await pending.promise;
    });
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");

    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "Stream please" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(await screen.findByRole("button", { name: "Stop generating" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop generating" }));

    await waitFor(() => expect(state.cancelCalls).toContain("conv-alpha"));
    expect(await screen.findByText("Stopped")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Send message" })).toBeInTheDocument();
  });

  it("shows a send error and retries the failed message", async () => {
    let attempts = 0;
    const { service, state } = createFakeChatService([SAMPLE_CONVERSATION], async (input, handlers) => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error("runtime unavailable");
      }
      handlers.onMessage({
        id: "retry-reply",
        conversationId: input.conversationId,
        role: "assistant",
        text: "Recovered reply",
        createdAt: "2026-12-20T09:20:00.000Z",
        status: "complete",
      });
      handlers.onDone();
    });
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");

    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "Please retry" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect((await screen.findAllByText(/runtime unavailable/)).length).toBeGreaterThan(0);
    expect(state.sendCalls).toHaveLength(1);
    const retryButtons = screen.getAllByRole("button", { name: /Retry/ });
    fireEvent.click(retryButtons[retryButtons.length - 1] ?? retryButtons[0]!);

    await waitFor(() => expect(state.sendCalls).toHaveLength(2));
    expect(await within(screen.getByRole("main")).findByText("Recovered reply")).toBeInTheDocument();
  });

  it("adds, removes and submits file attachments from the composer", async () => {
    const { service, state } = createFakeChatService([SAMPLE_CONVERSATION]);
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");

    const fileInput = screen.getByLabelText("Choose files to attach");
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [file] } });
    expect(await screen.findByText("notes.txt")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove notes.txt" }));
    await waitFor(() => expect(screen.queryByText("notes.txt")).not.toBeInTheDocument());

    fireEvent.change(fileInput, { target: { files: [new File(["img"], "shot.png", { type: "image/png" })] } });
    fireEvent.change(screen.getByRole("textbox", { name: "Message Droid" }), { target: { value: "See attached" } });
    expect(await screen.findByText("shot.png")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => expect(state.sendCalls).toHaveLength(1));
    expect(state.sendCalls[0]?.attachments).toEqual([
      expect.objectContaining({ name: "shot.png", kind: "image" }),
    ]);
    expect(await within(screen.getByRole("main")).findByText("Fixture reply.")).toBeInTheDocument();
  });

  it("preserves the composer draft and attachments when conversation creation fails", async () => {
    const { service, state } = createFakeChatService();
    service.createConversation = vi.fn().mockRejectedValue(new Error("conversation creation unavailable"));
    render(<App service={service} />);
    await screen.findByText(/Host ok · v0\.1\.0/);

    fireEvent.change(screen.getByLabelText("Choose files to attach"), {
      target: { files: [new File(["draft data"], "notes.txt", { type: "text/plain" })] },
    });
    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "Keep this draft" } });
    expect(await screen.findByText("notes.txt")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect((await screen.findAllByText(/conversation creation unavailable/)).length).toBeGreaterThan(0);
    expect(textarea).toHaveValue("Keep this draft");
    expect(screen.getByText("notes.txt")).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "You message" })).not.toBeInTheDocument();
    expect(state.sendCalls).toHaveLength(0);
  });

  it("cancels the active run conversation after switching chats", async () => {
    const pending = deferred<void>();
    const alphaStream: ChatMessage = {
      id: "alpha-stream-1",
      conversationId: "conv-alpha",
      role: "assistant",
      text: "Partial A",
      createdAt: "2026-12-20T09:10:00.000Z",
      status: "streaming",
    };
    const { service, conversations, state } = createFakeChatService(
      [SAMPLE_CONVERSATION, SECOND_CONVERSATION],
      async (input, handlers) => {
        if (input.conversationId === "conv-alpha") {
          handlers.onMessage(alphaStream);
          const stored = conversations.get("conv-alpha");
          if (stored !== undefined) {
            stored.messages.push({ ...alphaStream });
          }
          await pending.promise;
          handlers.onMessage({ ...alphaStream, status: "complete", text: "Completed A" });
          handlers.onDone();
          return;
        }
        handlers.onMessage({
          id: "beta-reply",
          conversationId: input.conversationId,
          role: "assistant",
          text: "Beta reply",
          createdAt: "2026-12-20T09:11:00.000Z",
          status: "complete",
        });
        handlers.onDone();
      },
    );
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");

    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "Run in A" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(await screen.findByText("Droid is responding…")).toBeInTheDocument();

    await selectConversation("Beta notes");
    expect(await screen.findByRole("heading", { level: 1, name: "Beta notes" })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Stop generating" }));

    await waitFor(() => expect(state.cancelCalls).toContain("conv-alpha"));
    expect(state.cancelCalls).not.toContain("conv-beta");
    expect(screen.queryByText("Stopped")).not.toBeInTheDocument();

    await act(async () => {
      pending.resolve();
    });
    await selectConversation("Alpha planning");

    expect(await screen.findByText("Stopped")).toBeInTheDocument();
    expect(screen.queryByText("Completed A")).not.toBeInTheDocument();
  });

  it("moves focus into the compact drawer, traps Tab and restores focus on close", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 800 });
    const { service } = createFakeChatService();
    render(<App service={service} />);
    await screen.findByText(/Host ok · v0\.1\.0/);

    const opener = screen.getByRole("button", { name: "Open sidebar" });
    opener.focus();
    fireEvent.click(opener);
    const sidebar = document.getElementById("conversation-sidebar");
    expect(sidebar).not.toBeNull();
    expect(sidebar?.contains(document.activeElement)).toBe(true);

    const focusables = Array.from(
      sidebar?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      ) ?? [],
    );
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    expect(first).toBeDefined();
    expect(last).toBeDefined();
    if (last !== undefined) {
      last.focus();
      fireEvent.keyDown(last, { key: "Tab" });
      expect(document.activeElement).toBe(first);
    }

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("opens provider setup from the compact sidebar and restores focus to its trigger", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 800 });
    const { service } = createFakeChatService();
    render(<App service={service} />);
    await screen.findByText(/Host ok · v0\.1\.0/);
    fireEvent.click(screen.getByRole("button", { name: "Open sidebar" }));
    const providerButton = screen.getByRole("button", { name: "Provider setup" });
    providerButton.focus();
    fireEvent.click(providerButton);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    const sidebar = document.getElementById("conversation-sidebar");
    expect(sidebar).toHaveAttribute("inert");
    fireEvent.click(screen.getByRole("button", { name: "Close provider setup" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sidebar).not.toHaveAttribute("inert");
    await waitFor(() => expect(providerButton).toHaveFocus());
  });

  it("follows growing assistant content only while the user is at the bottom", async () => {
    const pending = deferred<void>();
    let emit: ((message: ChatMessage) => void) | null = null;
    const { service } = createFakeChatService([SAMPLE_CONVERSATION], async (input, handlers) => {
      handlers.onAccepted?.();
      emit = (message) => handlers.onMessage(message);
      void input;
      await pending.promise;
      handlers.onDone();
    });
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");
    await screen.findByRole("article", { name: "Droid message" });

    const list = document.querySelector(".message-list");
    expect(list).toBeInstanceOf(HTMLElement);
    if (!(list instanceof HTMLElement)) {
      return;
    }
    let height = 200;
    Object.defineProperty(list, "scrollHeight", { configurable: true, get: () => height });
    Object.defineProperty(list, "clientHeight", { configurable: true, value: 100 });
    Object.defineProperty(list, "scrollTop", { configurable: true, writable: true, value: 100 });
    fireEvent.scroll(list);

    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "Grow the reply" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    await waitFor(() => expect(emit).not.toBeNull());

    height = 400;
    await act(async () => {
      emit?.({
        id: "growing-reply",
        conversationId: "conv-alpha",
        role: "assistant",
        text: "First chunk",
        createdAt: "2026-12-20T09:30:00.000Z",
        status: "streaming",
      });
    });
    expect(list.scrollTop).toBe(300);

    list.scrollTop = 0;
    fireEvent.scroll(list);
    expect(await screen.findByRole("button", { name: "Scroll to latest" })).toBeInTheDocument();

    height = 600;
    await act(async () => {
      emit?.({
        id: "growing-reply",
        conversationId: "conv-alpha",
        role: "assistant",
        text: "First chunk followed by much more content",
        createdAt: "2026-12-20T09:30:01.000Z",
        status: "streaming",
      });
    });
    expect(list.scrollTop).toBe(0);
    expect(screen.getByRole("button", { name: "Scroll to latest" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Scroll to latest" }));
    expect(list.scrollTop).toBe(500);
    expect(screen.queryByRole("button", { name: "Scroll to latest" })).not.toBeInTheDocument();
    await act(async () => pending.resolve());
  });

  it("binds each Retry button to its own failed prompt", async () => {
    const { service, state } = createFakeChatService([SAMPLE_CONVERSATION], async (input, handlers) => {
      handlers.onAccepted?.();
      const errorMessage = `failed ${input.text}`;
      handlers.onMessage({
        id: `error-${input.text}`,
        conversationId: input.conversationId,
        role: "assistant",
        text: "",
        createdAt: "2026-12-20T09:30:00.000Z",
        status: "error",
        error: errorMessage,
      });
      handlers.onError(errorMessage);
      handlers.onDone();
    });
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");
    const textarea = screen.getByRole("textbox", { name: "Message Droid" });

    fireEvent.change(textarea, { target: { value: "/fail A" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(await screen.findByText("failed /fail A")).toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: "/fail B" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(await screen.findByText("failed /fail B")).toBeInTheDocument();
    expect(state.sendCalls.map((call) => call.text)).toEqual(["/fail A", "/fail B"]);

    const retryButtons = screen.getAllByRole("button", { name: "Retry" });
    expect(retryButtons).toHaveLength(2);
    fireEvent.click(retryButtons[0]!);

    await waitFor(() => expect(state.sendCalls).toHaveLength(3));
    expect(state.sendCalls.map((call) => call.text)).toEqual(["/fail A", "/fail B", "/fail A"]);
  });

  it("keeps a failed submission scoped to its originating conversation", async () => {
    const pending = deferred<void>();
    const { service, state } = createFakeChatService(
      [SAMPLE_CONVERSATION, SECOND_CONVERSATION],
      async (input, handlers) => {
        if (input.conversationId === "conv-alpha") {
          handlers.onAccepted?.();
          await pending.promise;
          throw new Error("alpha failed later");
        }
        handlers.onAccepted?.();
        handlers.onMessage({
          id: "beta-reply",
          conversationId: input.conversationId,
          role: "assistant",
          text: "Beta reply",
          createdAt: "2026-12-20T09:31:00.000Z",
          status: "complete",
        });
        handlers.onDone();
      },
    );
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");
    fireEvent.change(screen.getByRole("textbox", { name: "Message Droid" }), { target: { value: "Alpha prompt" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Message Droid" }), { key: "Enter" });
    await waitFor(() => expect(state.sendCalls).toHaveLength(1));

    await selectConversation("Beta notes");
    expect(await screen.findByRole("heading", { level: 1, name: "Beta notes" })).toBeInTheDocument();
    await act(async () => {
      pending.reject(new Error("alpha failed later"));
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(screen.queryByText(/alpha failed later/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Retry/ })).not.toBeInTheDocument();

    await selectConversation("Alpha planning");
    expect(await screen.findByText(/alpha failed later/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry/ })).toBeInTheDocument();
  });

  it("does not create another conversation while a selected conversation is loading", async () => {
    const { service, state } = createFakeChatService([SAMPLE_CONVERSATION]);
    const pending = deferred<Conversation>();
    service.getConversation = vi.fn().mockReturnValue(pending.promise);
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");
    expect(screen.getByText("Loading conversation…")).toBeInTheDocument();

    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "Wait for load" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(await screen.findByText(/Conversation is still loading/)).toBeInTheDocument();
    expect(state.createCalls).toBe(0);
    expect(state.sendCalls).toHaveLength(0);
    expect(textarea).toHaveValue("Wait for load");
    await act(async () => pending.resolve(SAMPLE_CONVERSATION));
  });

  it("prevents concurrent initial submissions from creating duplicate conversations", async () => {
    const creation = deferred<Conversation>();
    const createMock = vi.fn().mockReturnValue(creation.promise);
    const { service, state } = createFakeChatService([]);
    service.createConversation = createMock;
    render(<App service={service} />);
    await screen.findByText(/Host ok · v0\.1\.0/);
    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "First message" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(createMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      creation.resolve({
        id: "new-conversation-1",
        title: "New chat",
        createdAt: "2026-12-20T09:32:00.000Z",
        updatedAt: "2026-12-20T09:32:00.000Z",
        messages: [],
      });
    });
    await waitFor(() => expect(state.sendCalls).toHaveLength(1));
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("synchronizes the sidebar title and heading after the first user message", async () => {
    const { service } = createFakeChatService([], async (input, handlers) => {
      handlers.onAccepted?.();
      handlers.onMessage({
        id: "title-reply",
        conversationId: input.conversationId,
        role: "assistant",
        text: "Done",
        createdAt: "2026-12-20T09:33:00.000Z",
        status: "complete",
      });
      handlers.onDone();
    });
    render(<App service={service} />);
    await screen.findByText(/Host ok · v0\.1\.0/);
    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "Plan my week" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(await screen.findByRole("heading", { level: 1, name: "Plan my week" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Plan my week/ })).toBeInTheDocument();
    expect(await within(screen.getByRole("main")).findByText("Done")).toBeInTheDocument();
  });

  it("preserves the draft and attachments when stopped before acceptance", async () => {
    const pending = deferred<void>();
    const { service, state } = createFakeChatService([SAMPLE_CONVERSATION], async () => {
      await pending.promise;
    });
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");
    fireEvent.change(screen.getByLabelText("Choose files to attach"), {
      target: { files: [new File(["data"], "notes.txt", { type: "text/plain" })] },
    });
    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "Unaccepted draft" } });
    expect(await screen.findByText("notes.txt")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(state.sendCalls).toHaveLength(1));

    fireEvent.click(await screen.findByRole("button", { name: "Stop generating" }));
    await waitFor(() => expect(state.cancelCalls).toContain("conv-alpha"));
    expect(await screen.findByText(/Stopped before the message was accepted/)).toBeInTheDocument();
    expect(textarea).toHaveValue("Unaccepted draft");
    expect(document.querySelector(".attachment-list--composer")?.textContent).toContain("notes.txt");
    await act(async () => pending.resolve());
  });

  it("limits cancellation cleanup to the cancelled turn and blocks overlapping sends", async () => {
    const pendingCancel = deferred<void>();
    const pendingFirst = deferred<void>();
    let streamNumber = 0;
    const { service, state } = createFakeChatService([SAMPLE_CONVERSATION], async (input, handlers) => {
      streamNumber += 1;
      handlers.onAccepted?.();
      const id = `stream-${streamNumber}`;
      handlers.onMessage({
        id,
        conversationId: input.conversationId,
        role: "assistant",
        text: `stream ${streamNumber}`,
        createdAt: "2026-12-20T09:34:00.000Z",
        status: "streaming",
      });
      if (streamNumber === 1) {
        await pendingFirst.promise;
        return;
      }
      handlers.onMessage({
        id,
        conversationId: input.conversationId,
        role: "assistant",
        text: `stream ${streamNumber} complete`,
        createdAt: "2026-12-20T09:34:01.000Z",
        status: "complete",
      });
      handlers.onDone();
    });
    const cancelMock = vi.fn(() => pendingCancel.promise);
    service.cancelRun = cancelMock;
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");
    const main = screen.getByRole("main");
    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "First run" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(await within(main).findByText("stream 1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Stop generating" }));
    await waitFor(() => expect(cancelMock).toHaveBeenCalledWith("conv-alpha"));
    expect(screen.getByRole("button", { name: "Stop generating" })).toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: "Second run" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(state.sendCalls).toHaveLength(1);

    await act(async () => pendingCancel.resolve());
    await waitFor(() => expect(screen.getByText("Stopped")).toBeInTheDocument());
    await act(async () => pendingFirst.resolve());

    fireEvent.change(textarea, { target: { value: "Second run" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    await waitFor(() => expect(state.sendCalls).toHaveLength(2));
    expect(await within(main).findByText("stream 2 complete")).toBeInTheDocument();
    expect(screen.getAllByText("Stopped")).toHaveLength(1);
  });

  it("keeps the run tracked and reports an error when cancellation fails", async () => {
    const pending = deferred<void>();
    const cancelMock = vi.fn().mockRejectedValue(new Error("cancel rejected"));
    const { service } = createFakeChatService([SAMPLE_CONVERSATION], async (input, handlers) => {
      handlers.onAccepted?.();
      handlers.onMessage({
        id: "cancel-reject-stream",
        conversationId: input.conversationId,
        role: "assistant",
        text: "Still running",
        createdAt: "2026-12-20T09:35:00.000Z",
        status: "streaming",
      });
      await pending.promise;
      handlers.onMessage({
        id: "cancel-reject-stream",
        conversationId: input.conversationId,
        role: "assistant",
        text: "Still running done",
        createdAt: "2026-12-20T09:35:01.000Z",
        status: "complete",
      });
      handlers.onDone();
    });
    service.cancelRun = cancelMock;
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");
    const main = screen.getByRole("main");
    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "Keep tracking" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(await within(main).findByText("Still running")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Stop generating" }));
    expect(await screen.findByText("cancel rejected")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop generating" })).toBeInTheDocument();
    await act(async () => pending.resolve());
    expect(await within(main).findByText("Still running done")).toBeInTheDocument();
  });

  it("reports clipboard failures and clears the error after a successful retry", async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error("denied")).mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const { service } = createFakeChatService([SAMPLE_CONVERSATION]);
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");
    const assistant = await screen.findByRole("article", { name: "Droid message" });

    fireEvent.click(within(assistant).getByRole("button", { name: "Copy message" }));
    expect(await within(assistant).findByRole("alert")).toHaveTextContent("Copy failed");
    fireEvent.click(within(assistant).getByRole("button", { name: "Copy message" }));
    expect(await within(assistant).findByRole("button", { name: "Copied message" })).toBeInTheDocument();
    expect(within(assistant).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renames the active conversation from the row menu and syncs the header and sidebar", async () => {
    const { service, conversations } = createFakeChatService([
      SAMPLE_CONVERSATION,
      SECOND_CONVERSATION,
    ]);
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Alpha planning");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Alpha planning" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Actions for Alpha planning" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    const input = await screen.findByRole("textbox", { name: "Conversation title" });
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: "  Quarterly   plan  " } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(conversations.get("conv-alpha")?.title).toBe("Quarterly plan"));
    expect(conversations.get("conv-alpha")?.named).toBe(true);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Quarterly plan" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Quarterly plan/ })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Actions for Quarterly plan" })).toHaveFocus(),
    );
  });

  it("pins, archives, unarchives and deletes conversations with safe selection fallback", async () => {
    const { service, conversations } = createFakeChatService([
      SAMPLE_CONVERSATION,
      SECOND_CONVERSATION,
    ]);
    render(<App service={service} />);
    await screen.findByRole("button", { name: /^Alpha planning/ });
    await selectConversation("Beta notes");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Beta notes" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Actions for Beta notes" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Pin" }));
    await waitFor(() => {
      expect(conversations.get("conv-beta")?.pinned).toBe(true);
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Actions for Beta notes" }));
    expect(await screen.findByRole("menuitem", { name: "Unpin" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Actions for Beta notes" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Archive" }));
    await waitFor(() => {
      expect(conversations.get("conv-beta")?.archived).toBe(true);
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
    expect(conversations.get("conv-beta")?.pinned).toBeUndefined();
    expect(screen.queryByRole("button", { name: /^Beta notes/ })).not.toBeInTheDocument();
    const archivedToggle = screen.getByRole("button", { name: /Archived/ });
    expect(archivedToggle).toHaveAttribute("aria-expanded", "false");
    expect(archivedToggle).toHaveTextContent("1");
    fireEvent.click(archivedToggle);
    expect(await screen.findByRole("button", { name: /^Beta notes/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Actions for Beta notes" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Unarchive" }));
    await waitFor(() => {
      expect(conversations.get("conv-beta")?.archived).toBe(false);
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
    expect(await screen.findByRole("button", { name: /^Beta notes/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Archived/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Actions for Beta notes" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Confirm delete conversation",
    });
    expect(within(dialog).getByText("Delete this chat permanently?")).toBeInTheDocument();
    expect(conversations.has("conv-beta")).toBe(true);
    fireEvent.click(within(dialog).getByRole("menuitem", { name: "Delete" }));
    await waitFor(() => {
      expect(conversations.has("conv-beta")).toBe(false);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Alpha planning" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Alpha planning/ })).toBeInTheDocument();
  });

  it("offers truthful starter prompts and labels the fixture preview", async () => {
    const previewService = createPreviewChatService();
    // The preview service is explicitly labelled and is never the default production service.
    render(<App service={previewService} />);

    expect(await screen.findByText(/Fixture preview/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Plan the Windows workspace/ })).toBeInTheDocument();
    await selectConversation("Plan the Windows workspace");
    expect(await screen.findByText("fixture preview", { selector: "strong" })).toBeInTheDocument();
  });
});
