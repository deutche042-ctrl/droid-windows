import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.fn();
const unlistenMock = vi.fn();
const listenMock = vi.fn();
let eventHandler: ((event: { payload: unknown }) => void) | null = null;

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: (...args: unknown[]) => listenMock(...args),
}));

import { createHostChatService } from "./hostService";
import type { ChatMessage } from "./types";

const MESSAGE: ChatMessage = {
  id: "assistant-1",
  conversationId: "conv-1",
  role: "assistant",
  text: "Hello from Pi",
  createdAt: "2026-12-20T10:00:00.000Z",
  status: "complete",
};

describe("host-backed ChatService", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    unlistenMock.mockReset();
    listenMock.mockReset();
    listenMock.mockImplementation(async (_event: string, handler: (event: { payload: unknown }) => void) => {
      eventHandler = handler;
      return unlistenMock;
    });
    eventHandler = null;
  });

  it("maps conversation commands to host IPC", async () => {
    invokeMock
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ id: "conv-1", title: "Chat", messages: [], createdAt: "", updatedAt: "" })
      .mockResolvedValueOnce({ id: "conv-2", title: "New chat", messages: [], createdAt: "", updatedAt: "" });
    const service = createHostChatService();
    expect(service.kind).toBe("host");
    expect(await service.listConversations()).toEqual([]);
    expect(await service.getConversation("conv-1")).toMatchObject({ id: "conv-1" });
    expect(await service.createConversation()).toMatchObject({ id: "conv-2" });
    expect(invokeMock).toHaveBeenNthCalledWith(1, "chat_list_conversations");
    expect(invokeMock).toHaveBeenNthCalledWith(2, "chat_get_conversation", { id: "conv-1" });
    expect(invokeMock).toHaveBeenNthCalledWith(3, "chat_create_conversation");
  });

  it("maps session management mutations to host IPC", async () => {
    const updated = { id: "conv-1", title: "Renamed", messages: [], createdAt: "", updatedAt: "" };
    invokeMock
      .mockResolvedValueOnce(updated)
      .mockResolvedValueOnce(updated)
      .mockResolvedValueOnce(updated)
      .mockResolvedValueOnce(undefined);
    const service = createHostChatService();
    expect(await service.renameConversation("conv-1", "Renamed")).toMatchObject({ title: "Renamed" });
    expect(await service.setConversationPinned("conv-1", true)).toMatchObject({ id: "conv-1" });
    expect(await service.setConversationArchived("conv-1", true)).toMatchObject({ id: "conv-1" });
    await service.deleteConversation("conv-1");
    expect(invokeMock).toHaveBeenNthCalledWith(1, "chat_rename_conversation", {
      id: "conv-1",
      title: "Renamed",
    });
    expect(invokeMock).toHaveBeenNthCalledWith(2, "chat_set_conversation_pinned", {
      id: "conv-1",
      pinned: true,
    });
    expect(invokeMock).toHaveBeenNthCalledWith(3, "chat_set_conversation_archived", {
      id: "conv-1",
      archived: true,
    });
    expect(invokeMock).toHaveBeenNthCalledWith(4, "chat_delete_conversation", { id: "conv-1" });
  });

  it("streams assistant events and resolves when the runtime reports done", async () => {
    invokeMock.mockResolvedValueOnce({
      runId: "run-1",
      conversationId: "conv-1",
      userMessageId: "user-1",
      assistantMessageId: "assistant-1",
    });
    const service = createHostChatService();
    const onAccepted = vi.fn();
    const onMessage = vi.fn();
    const onError = vi.fn();
    const onDone = vi.fn();
    const promise = service.sendMessage(
      { conversationId: "conv-1", text: "Hello", attachments: [] },
      { onAccepted, onMessage, onError, onDone },
    );
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(onAccepted).toHaveBeenCalledTimes(1);

    eventHandler?.({
      payload: { type: "message", runId: "run-1", conversationId: "conv-1", message: MESSAGE },
    });
    expect(onMessage).toHaveBeenCalledWith(MESSAGE);

    eventHandler?.({
      payload: { type: "message", runId: "other-run", conversationId: "conv-1", message: MESSAGE },
    });
    expect(onMessage).toHaveBeenCalledTimes(1);

    eventHandler?.({
      payload: { type: "done", runId: "run-1", conversationId: "conv-1", cancelled: false },
    });
    await expect(promise).resolves.toBeUndefined();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(unlistenMock).toHaveBeenCalled();
  });

  it("registers the event listener before invoking chat_send_message", async () => {
    const resolvers: Array<(stop: () => void) => void> = [];
    listenMock.mockImplementation(
      (_event: string, handler: (event: { payload: unknown }) => void) =>
        new Promise<() => void>((resolve) => {
          eventHandler = handler;
          resolvers.push(resolve);
        }),
    );
    invokeMock.mockResolvedValueOnce({
      runId: "run-1",
      conversationId: "conv-1",
      userMessageId: "user-1",
      assistantMessageId: "assistant-1",
    });
    const service = createHostChatService();
    const promise = service.sendMessage(
      { conversationId: "conv-1", text: "Hello", attachments: [] },
      { onMessage: vi.fn(), onError: vi.fn(), onDone: vi.fn() },
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(invokeMock).not.toHaveBeenCalled();
    expect(resolvers).toHaveLength(1);
    const resolveListen = resolvers[0];
    expect(resolveListen).toBeDefined();
    resolveListen?.(unlistenMock);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(invokeMock).toHaveBeenCalledTimes(1);
    eventHandler?.({
      payload: { type: "done", runId: "run-1", conversationId: "conv-1", cancelled: false },
    });
    await expect(promise).resolves.toBeUndefined();
  });

  it("rejects without starting a turn when listener registration fails", async () => {
    listenMock.mockRejectedValueOnce(new Error("listener unavailable"));
    const service = createHostChatService();
    await expect(
      service.sendMessage(
        { conversationId: "conv-1", text: "Hello", attachments: [] },
        { onMessage: vi.fn(), onError: vi.fn(), onDone: vi.fn() },
      ),
    ).rejects.toThrow("listener unavailable");
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("propagates errors and cancels the conversation-scoped runtime run", async () => {
    invokeMock.mockRejectedValueOnce(new Error("Pi runtime unavailable"));
    const service = createHostChatService();
    const onError = vi.fn();
    await expect(
      service.sendMessage(
        { conversationId: "conv-1", text: "Hello", attachments: [] },
        { onMessage: vi.fn(), onError, onDone: vi.fn() },
      ),
    ).rejects.toThrow("Pi runtime unavailable");
    expect(unlistenMock).toHaveBeenCalled();

    invokeMock.mockResolvedValueOnce(undefined);
    await service.cancelRun("conv-1");
    expect(invokeMock).toHaveBeenLastCalledWith("chat_cancel_run", { conversationId: "conv-1" });
  });
});
