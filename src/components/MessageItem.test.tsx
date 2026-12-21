import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MessageItem } from "./MessageItem";
import type { ChatMessage } from "../lib/chat/types";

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

function mockClipboard(impl: (text: string) => Promise<void>): ReturnType<typeof vi.fn> {
  const writeText = vi.fn(impl);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  return writeText;
}

describe("MessageItem", () => {
  it("shows animated typing dots while an assistant message is streaming", () => {
    const { container } = render(<MessageItem message={message({ status: "streaming", text: "" })} />);
    expect(screen.getByText("Droid is responding…")).toBeInTheDocument();
    const dots = container.querySelector(".message__streaming .typing-dots");
    expect(dots).not.toBeNull();
    expect(dots?.children).toHaveLength(3);
    // The streaming indicator no longer nests a second Dash avatar inside the bubble.
    expect(container.querySelector(".message__streaming .dash")).toBeNull();
  });

  it("renders a stopped status chip with an icon and status role", () => {
    render(<MessageItem message={message({ status: "stopped", text: "Partial answer" })} />);
    const chip = screen.getByRole("status");
    expect(chip).toHaveTextContent("Stopped");
    expect(chip.querySelector("svg")).not.toBeNull();
  });

  it("renders errors with an optional retry button", () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <MessageItem message={message({ status: "error", error: "Provider timed out" })} onRetry={onRetry} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Provider timed out");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<MessageItem message={message({ status: "error", error: "Provider timed out" })} />);
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  it("copies message text and reports success or clipboard failure", async () => {
    const writeText = mockClipboard(async () => undefined);
    render(<MessageItem message={message({ text: "Copy me" })} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy message" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Copied message" })).toBeInTheDocument());
    expect(writeText).toHaveBeenCalledWith("Copy me");

    mockClipboard(async () => {
      throw new Error("denied");
    });
    fireEvent.click(screen.getByRole("button", { name: "Copied message" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Copy failed"));
  });

  it("disables copying when a message has no text", () => {
    render(<MessageItem message={message({ text: "", attachments: [] })} />);
    expect(screen.getByRole("button", { name: "Copy message" })).toBeDisabled();
  });

  it("renders attachment chips with formatted sizes and image previews", () => {
    render(
      <MessageItem
        message={message({
          text: "See attached",
          attachments: [
            {
              id: "a1",
              name: "report.pdf",
              size: 2048,
              kind: "file",
              mimeType: "application/pdf",
            },
            {
              id: "a2",
              name: "pixel.png",
              size: 512,
              kind: "image",
              mimeType: "image/png",
              previewUrl: "data:image/png;base64,AAAA",
            },
          ],
        })}
      />,
    );
    expect(screen.getByText("report.pdf")).toBeInTheDocument();
    expect(screen.getByText("2.0 KB")).toBeInTheDocument();
    const image = screen.getByRole("img", { name: "pixel.png" });
    expect(image).toHaveAttribute("src", "data:image/png;base64,AAAA");
  });
});
