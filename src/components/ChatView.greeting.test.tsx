import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { ChatView } from "./ChatView";
import type { ChatAttachment, Conversation, SendResult } from "../lib/chat/types";

vi.mock("./Dash", () => ({
  Dash: ({ feel = "idle", label }: { feel?: string; label?: string }) => (
    <span data-testid="mascot" data-feel={feel} role="img" aria-label={label} />
  ),
}));

type SendHandler = (text: string, attachments: ChatAttachment[]) => Promise<SendResult>;

function emptyConversation(id: string): Conversation {
  return {
    id,
    title: "New chat",
    messages: [],
    createdAt: "2026-12-21T00:00:00.000Z",
    updatedAt: "2026-12-21T00:00:00.000Z",
  };
}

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

describe("ChatView mascot greeting", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("greets HAPPY for 1400 ms like Android Home, then rests IDLE on the same canvas", () => {
    vi.useFakeTimers();
    render(<ChatView {...baseProps} />);
    const mascot = screen.getByTestId("mascot");
    expect(mascot).toHaveAttribute("data-feel", "happy");

    act(() => {
      vi.advanceTimersByTime(1399);
    });
    expect(screen.getByTestId("mascot")).toHaveAttribute("data-feel", "happy");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId("mascot")).toHaveAttribute("data-feel", "idle");
    expect(screen.getByTestId("mascot")).toBe(mascot);
  });

  it("restarts the greeting for a new session without remounting the mascot", () => {
    vi.useFakeTimers();
    const { rerender, unmount } = render(<ChatView {...baseProps} />);
    const mascot = screen.getByTestId("mascot");
    act(() => {
      vi.advanceTimersByTime(1400);
    });
    expect(screen.getByTestId("mascot")).toHaveAttribute("data-feel", "idle");

    rerender(
      <ChatView
        {...baseProps}
        selectedConversationId="c1"
        conversation={emptyConversation("c1")}
      />,
    );
    expect(screen.getByTestId("mascot")).toBe(mascot);
    expect(mascot).toHaveAttribute("data-feel", "happy");

    // Switching to another empty session mid-greeting restarts the 1400 ms
    // window so the fresh session also gets a full greeting.
    act(() => {
      vi.advanceTimersByTime(900);
    });
    rerender(
      <ChatView
        {...baseProps}
        selectedConversationId="c2"
        conversation={emptyConversation("c2")}
      />,
    );
    expect(screen.getByTestId("mascot")).toBe(mascot);
    expect(mascot).toHaveAttribute("data-feel", "happy");
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(mascot).toHaveAttribute("data-feel", "happy");
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(mascot).toHaveAttribute("data-feel", "idle");
    unmount();
  });
});
