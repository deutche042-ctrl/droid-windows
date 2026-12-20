import { describe, expect, it } from "vitest";
import {
  createDefaultChatService,
  createUnavailableChatService,
  ChatRuntimeUnavailableError,
  RUNTIME_UNAVAILABLE_MESSAGE,
} from "./chatService";
import { createPreviewChatService } from "./fixtureService";
import type { ChatMessage, ChatService, SendMessageInput } from "./types";

describe("chat runtime boundary", () => {
  it("production default service reports runtime unavailable and never fabricates replies", async () => {
    const service = createDefaultChatService();
    expect(service.kind).toBe("unavailable");
    expect(await service.listConversations()).toEqual([]);
    const input: SendMessageInput = { conversationId: "c1", text: "Hello", attachments: [] };
    await expect(
      service.sendMessage(input, { onMessage: () => {}, onError: () => {}, onDone: () => {} }),
    ).rejects.toBeInstanceOf(ChatRuntimeUnavailableError);
    await expect(service.createConversation()).rejects.toThrow(RUNTIME_UNAVAILABLE_MESSAGE);
    await expect(service.cancelRun("c1")).resolves.toBeUndefined();
  });

  it("exposes an explicit unavailable service for the Phase 3 adapter boundary", () => {
    const service = createUnavailableChatService();
    expect(service.kind).toBe("unavailable");
  });

  it("preview service streams deterministic fixture chunks and supports failure", async () => {
    const preview = createPreviewChatService();
    const service = preview as ChatService & { setStreamDelay(ms: number): void };
    service.setStreamDelay(0);

    expect(service.kind).toBe("preview");
    const summaries = await service.listConversations();
    expect(summaries.map((summary) => summary.id)).toContain("preview-planning");
    expect(await service.getConversation("preview-planning")).toMatchObject({ title: "Plan the Windows workspace" });

    const created = await service.createConversation();
    const messages: ChatMessage[] = [];
    await service.sendMessage(
      { conversationId: created.id, text: "Hello preview", attachments: [] },
      {
        onMessage: (message) => messages.push(message),
        onError: () => {},
        onDone: () => {},
      },
    );
    expect(messages.length).toBeGreaterThan(1);
    expect(messages.some((message) => message.status === "streaming")).toBe(true);
    expect(messages[messages.length - 1]?.status).toBe("complete");
    expect(messages[messages.length - 1]?.text).toContain("deterministic preview fixture");

    const errors: string[] = [];
    await service.sendMessage(
      { conversationId: created.id, text: "/fail", attachments: [] },
      { onMessage: () => {}, onError: (error) => errors.push(error), onDone: () => {} },
    );
    expect(errors).toContain("Preview failure requested by /fail.");
  });
});
