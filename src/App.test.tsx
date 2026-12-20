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
  fireEvent.click(screen.getByRole("button", { name: new RegExp(title) }));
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
    await screen.findByRole("button", { name: /Alpha planning/ });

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
    await screen.findByRole("button", { name: /Alpha planning/ });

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
    await screen.findByRole("button", { name: /Alpha planning/ });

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

    expect(await screen.findByRole("button", { name: /Alpha planning/ })).toBeInTheDocument();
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
    await screen.findByRole("button", { name: /Alpha planning/ });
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
    await screen.findByRole("button", { name: /Alpha planning/ });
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
    await screen.findByRole("button", { name: /Alpha planning/ });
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
    await screen.findByRole("button", { name: /Alpha planning/ });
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
    await screen.findByRole("button", { name: /Alpha planning/ });
    await selectConversation("Alpha planning");

    const fileInput = screen.getByLabelText("Choose files to attach");
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [file] } });
    expect(screen.getByText("notes.txt")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove notes.txt" }));
    expect(screen.queryByText("notes.txt")).not.toBeInTheDocument();

    fireEvent.change(fileInput, { target: { files: [new File(["img"], "shot.png", { type: "image/png" })] } });
    fireEvent.change(screen.getByRole("textbox", { name: "Message Droid" }), { target: { value: "See attached" } });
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
    expect(screen.getByText("notes.txt")).toBeInTheDocument();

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
    await screen.findByRole("button", { name: /Alpha planning/ });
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

  it("offers truthful starter prompts and labels the fixture preview", async () => {
    const previewService = createPreviewChatService();
    // The preview service is explicitly labelled and is never the default production service.
    render(<App service={previewService} />);

    expect(await screen.findByText(/Fixture preview/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Plan the Windows workspace/ })).toBeInTheDocument();
    await selectConversation("Plan the Windows workspace");
    expect(await screen.findByText("fixture preview", { selector: "strong" })).toBeInTheDocument();
  });
});
