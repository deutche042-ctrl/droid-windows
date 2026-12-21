import { describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { ChatView } from "./ChatView";
import type {
  ChatAttachment,
  ChatMessage,
  ChatService,
  Conversation,
  SendResult,
} from "../lib/chat/types";

type SendHandler = (text: string, attachments: ChatAttachment[]) => Promise<SendResult>;

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    conversationId: "c1",
    role: "assistant",
    text: "Done.",
    createdAt: "2026-12-21T00:00:00.000Z",
    status: "complete",
    ...overrides,
  };
}

function conversation(messages: ChatMessage[]): Conversation {
  return {
    id: "c1",
    title: "Test chat",
    messages,
    createdAt: "2026-12-21T00:00:00.000Z",
    updatedAt: "2026-12-21T00:00:00.000Z",
  };
}

function renderChat(overrides: Partial<{
  conversation: Conversation | null;
  selectedConversationId: string | null;
  conversationState: "idle" | "loading" | "ready" | "error";
  conversationError: string | null;
  runtimeKind: ChatService["kind"];
  running: boolean;
  sending: boolean;
  controlSuspended: boolean;
  toolActivity: { name: string; description: string } | null;
  sendError: string | null;
  retryableMessageIds: string[];
  onSend: Mock<SendHandler>;
  onRetryMessage: Mock<(id: string) => void>;
  onRetryConversation: Mock<() => void>;
  onCancel: Mock<() => void>;
  onClearError: Mock<() => void>;
}> = {}) {
  const onSend = overrides.onSend ?? vi.fn<SendHandler>(async () => ({ ok: true }));
  const onRetryMessage = overrides.onRetryMessage ?? vi.fn<(id: string) => void>();
  const onRetryConversation = overrides.onRetryConversation ?? vi.fn<() => void>();
  const onCancel = overrides.onCancel ?? vi.fn<() => void>();
  const onClearError = overrides.onClearError ?? vi.fn<() => void>();
  const utils = render(
    <ChatView
      conversation={overrides.conversation ?? null}
      selectedConversationId={overrides.selectedConversationId ?? null}
      conversationState={overrides.conversationState ?? "ready"}
      conversationError={overrides.conversationError ?? null}
      runtimeKind={overrides.runtimeKind ?? "host"}
      running={overrides.running ?? false}
      sending={overrides.sending ?? false}
      controlSuspended={overrides.controlSuspended ?? false}
      toolActivity={overrides.toolActivity ?? null}
      sendError={overrides.sendError ?? null}
      retryableMessageIds={overrides.retryableMessageIds ?? []}
      onSend={onSend}
      onRetryMessage={onRetryMessage}
      onRetryConversation={onRetryConversation}
      onCancel={onCancel}
      onClearError={onClearError}
    />,
  );
  return { ...utils, onSend, onRetryMessage, onRetryConversation, onCancel, onClearError };
}

describe("ChatView", () => {
  it("offers starter prompts that send directly from the empty chat", () => {
    const { onSend } = renderChat();
    expect(screen.getByText("Hi, I'm Droid.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Summarize a document for me/ }));
    expect(onSend).toHaveBeenCalledWith("Summarize a document for me", []);
  });

  it("disables starter prompts and composer sends while the user holds control", () => {
    const { onSend } = renderChat({ controlSuspended: true });
    const starter = screen.getByRole("button", { name: /Summarize a document for me/ });
    expect(starter).toBeDisabled();
    fireEvent.click(starter);
    expect(onSend).not.toHaveBeenCalled();
    expect(
      screen.getByText("Desktop control is taken by the user. Return control to send."),
    ).toBeInTheDocument();
  });

  it("labels preview and unavailable runtimes honestly", () => {
    renderChat({ runtimeKind: "preview" });
    expect(screen.getByRole("note")).toHaveTextContent("Fixture preview");
    expect(screen.getByRole("note")).toHaveTextContent("not a live agent response");
  });

  it("explains when the host runtime is unavailable", () => {
    renderChat({ runtimeKind: "unavailable" });
    expect(screen.getByRole("note")).toHaveTextContent("Chat runtime not connected yet");
    expect(screen.getByText("Connect to the Droid host to start a conversation.")).toBeInTheDocument();
  });

  it("shows the empty conversation invitation once a chat is selected", () => {
    renderChat({ conversation: conversation([]), selectedConversationId: "c1" });
    expect(screen.getByText("Start a conversation")).toBeInTheDocument();
  });

  it("shows loading, error and retry states for conversation loading", () => {
    const onRetryConversation = vi.fn<() => void>();
    const { rerender } = render(
      <ChatView
        conversation={null}
        selectedConversationId="c1"
        conversationState="loading"
        conversationError={null}
        runtimeKind="host"
        running={false}
        sending={false}
        toolActivity={null}
        sendError={null}
        retryableMessageIds={[]}
        onSend={vi.fn<SendHandler>(async () => ({ ok: true }))}
        onRetryMessage={vi.fn<(id: string) => void>()}
        onRetryConversation={onRetryConversation}
        onCancel={vi.fn<() => void>()}
        onClearError={vi.fn<() => void>()}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Loading conversation");

    rerender(
      <ChatView
        conversation={null}
        selectedConversationId="c1"
        conversationState="error"
        conversationError="Could not load chat."
        runtimeKind="host"
        running={false}
        sending={false}
        toolActivity={null}
        sendError={null}
        retryableMessageIds={[]}
        onSend={vi.fn<SendHandler>(async () => ({ ok: true }))}
        onRetryMessage={vi.fn<(id: string) => void>()}
        onRetryConversation={onRetryConversation}
        onCancel={vi.fn<() => void>()}
        onClearError={vi.fn<() => void>()}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load chat.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetryConversation).toHaveBeenCalledTimes(1);
  });

  it("renders messages, retryable errors and tool activity", () => {
    const onRetryMessage = vi.fn<(id: string) => void>();
    renderChat({
      selectedConversationId: "c1",
      conversation: conversation([
        message({ id: "u1", role: "user", text: "Please read notes.txt" }),
        message({ id: "a1", status: "error", error: "Provider timed out" }),
      ]),
      retryableMessageIds: ["a1"],
      running: true,
      toolActivity: { name: "droid_read_file", description: "Reading notes.txt" },
      onRetryMessage,
    });
    expect(screen.getByText("Please read notes.txt")).toBeInTheDocument();
    expect(screen.getByText("Provider timed out")).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(retry);
    expect(onRetryMessage).toHaveBeenCalledWith("a1");

    const activity = screen.getByRole("status");
    expect(activity).toHaveTextContent("droid_read_file");
    expect(activity).toHaveTextContent("Reading notes.txt");
  });

  it("groups consecutive assistant replies but keeps stopped and error rows expanded", () => {
    renderChat({
      selectedConversationId: "c1",
      conversation: conversation([
        message({ id: "a1", text: "First answer", status: "complete" }),
        message({ id: "a2", text: "Second answer", status: "complete" }),
        message({ id: "a3", text: "Interrupted answer", status: "stopped" }),
        message({ id: "a4", text: "Failed answer", status: "error", error: "Boom" }),
      ]),
    });
    const articles = screen.getAllByLabelText("Droid message");
    expect(articles).toHaveLength(4);
    expect(articles[1]).toHaveClass("message--compact");
    expect(articles[2]).not.toHaveClass("message--compact");
    expect(articles[3]).not.toHaveClass("message--compact");
    expect(screen.getByRole("status")).toHaveTextContent("Stopped");
  });

  it("shows the drag overlay, accepts dropped files and clears the overlay", async () => {
    renderChat();
    const chat = screen.getByRole("region", { name: "Chat" });
    const dataTransfer = { types: ["Files"], files: [] };
    fireEvent.dragEnter(chat, { dataTransfer });
    expect(screen.getByText("Drop files on Droid")).toBeInTheDocument();

    const file = new File(["drop me"], "dropped.txt", { type: "text/plain" });
    fireEvent.drop(chat, { dataTransfer: { types: ["Files"], files: [file] } });

    expect(await screen.findByText("dropped.txt")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Drop files on Droid")).not.toBeInTheDocument());
  });

  it("keeps the welcome mascot, message rows and composer mounted across rerenders and streaming text", () => {
    const baseProps: ComponentProps<typeof ChatView> = {
      conversation: null,
      selectedConversationId: null,
      conversationState: "ready",
      conversationError: null,
      runtimeKind: "host",
      running: false,
      sending: false,
      controlSuspended: false,
      toolActivity: null,
      sendError: null,
      retryableMessageIds: [],
      onSend: vi.fn<SendHandler>(async () => ({ ok: true })),
      onRetryMessage: vi.fn<(id: string) => void>(),
      onRetryConversation: vi.fn<() => void>(),
      onCancel: vi.fn<() => void>(),
      onClearError: vi.fn<() => void>(),
    };
    const { rerender } = render(<ChatView {...baseProps} />);
    const mascot = screen.getByRole("img", { name: "Dash, the Droid mascot" });
    const composer = document.querySelector(".composer");
    expect(composer).not.toBeNull();
    expect(mascot.closest(".welcome--home")).not.toBeNull();

    // Opening an empty conversation reuses the unified Welcome component so
    // the mascot canvas and composer are not remounted.
    rerender(
      <ChatView
        {...baseProps}
        selectedConversationId="c1"
        conversation={conversation([])}
      />,
    );
    expect(screen.getByText("Start a conversation")).toBeInTheDocument();
    const conversationMascot = screen.getByRole("img", { name: "Dash, the Droid mascot" });
    expect(conversationMascot).toBe(mascot);
    expect(conversationMascot.closest(".welcome--conversation")).not.toBeNull();
    expect(document.querySelector(".composer")).toBe(composer);
    expect(composer).toHaveClass("composer--enter");

    // Streamed text updates the same message row in place; the composer does
    // not restart either.
    rerender(
      <ChatView
        {...baseProps}
        selectedConversationId="c1"
        conversation={conversation([
          message({ id: "a1", text: "Partial answer", status: "streaming" }),
        ])}
        running
      />,
    );
    const row = screen.getByText("Partial answer").closest("article");
    expect(row).not.toBeNull();
    expect(row).toHaveClass("message--enter");
    rerender(
      <ChatView
        {...baseProps}
        selectedConversationId="c1"
        conversation={conversation([
          message({ id: "a1", text: "Partial answer plus more", status: "streaming" }),
        ])}
        running
      />,
    );
    const updatedRow = screen.getByText("Partial answer plus more").closest("article");
    expect(updatedRow).toBe(row);
    expect(updatedRow).toHaveClass("message--streaming");
    expect(document.querySelector(".composer")).toBe(composer);
  });

  it("shows and dismisses send errors", () => {
    const onClearError = vi.fn<() => void>();
    renderChat({ sendError: "Could not reach the host.", onClearError });
    expect(screen.getByRole("alert")).toHaveTextContent("Could not reach the host.");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss error" }));
    expect(onClearError).toHaveBeenCalledTimes(1);
  });
});
