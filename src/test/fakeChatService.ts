import type { ChatStreamHandlers, ChatService, Conversation, ConversationSummary, SendMessageInput } from "../lib/chat/types";
import { messagePreview } from "../lib/chat/format";

export interface FakeChatServiceState {
  listCalls: number;
  getCalls: string[];
  createCalls: number;
  sendCalls: SendMessageInput[];
  cancelCalls: string[];
}

function cloneConversation(conversation: Conversation): Conversation {
  return {
    ...conversation,
    messages: conversation.messages.map((message) => ({
      ...message,
      attachments: message.attachments?.map((attachment) => ({ ...attachment })),
    })),
  };
}

function summarize(conversation: Conversation): ConversationSummary {
  const last = conversation.messages[conversation.messages.length - 1];
  return {
    id: conversation.id,
    title: conversation.title,
    preview: last === undefined ? "No messages yet" : messagePreview(last),
    updatedAt: conversation.updatedAt,
    pinned: conversation.pinned,
    named: conversation.named,
    archived: conversation.archived,
  };
}

export function createFakeChatService(
  seed: Conversation[] = [],
  sendOverride?: (input: SendMessageInput, handlers: ChatStreamHandlers) => Promise<void>,
): { service: ChatService; conversations: Map<string, Conversation>; state: FakeChatServiceState } {
  const conversations = new Map<string, Conversation>();
  for (const conversation of seed) {
    conversations.set(conversation.id, cloneConversation(conversation));
  }
  const state: FakeChatServiceState = {
    listCalls: 0,
    getCalls: [],
    createCalls: 0,
    sendCalls: [],
    cancelCalls: [],
  };
  let nextId = 1;

  const service: ChatService = {
    kind: "host",
    async listConversations(): Promise<ConversationSummary[]> {
      state.listCalls += 1;
      return Array.from(conversations.values())
        .slice()
        .sort((left, right) => {
          const leftArchived = left.archived === true;
          const rightArchived = right.archived === true;
          if (leftArchived !== rightArchived) {
            return leftArchived ? 1 : -1;
          }
          const leftPinned = left.pinned === true && !leftArchived;
          const rightPinned = right.pinned === true && !rightArchived;
          if (leftPinned !== rightPinned) {
            return leftPinned ? -1 : 1;
          }
          return right.updatedAt.localeCompare(left.updatedAt);
        })
        .map(summarize);
    },
    async getConversation(id: string): Promise<Conversation> {
      state.getCalls.push(id);
      const conversation = conversations.get(id);
      if (conversation === undefined) {
        throw new Error(`Conversation "${id}" was not found.`);
      }
      return cloneConversation(conversation);
    },
    async createConversation(): Promise<Conversation> {
      state.createCalls += 1;
      const id = `fake-new-${nextId++}`;
      const conversation: Conversation = {
        id,
        title: "New chat",
        createdAt: "2026-12-20T09:00:00.000Z",
        updatedAt: "2026-12-20T09:00:00.000Z",
        messages: [],
      };
      conversations.set(id, conversation);
      return cloneConversation(conversation);
    },
    async renameConversation(id: string, title: string): Promise<Conversation> {
      const conversation = conversations.get(id);
      if (conversation === undefined) {
        throw new Error(`Conversation "${id}" was not found.`);
      }
      const collapsed = title.trim().replace(/\s+/g, " ");
      if (collapsed.length === 0) {
        throw new Error("Conversation title cannot be empty.");
      }
      conversation.title = collapsed.slice(0, 80);
      conversation.named = true;
      return cloneConversation(conversation);
    },
    async setConversationPinned(id: string, pinned: boolean): Promise<Conversation> {
      const conversation = conversations.get(id);
      if (conversation === undefined) {
        throw new Error(`Conversation "${id}" was not found.`);
      }
      conversation.pinned = pinned ? true : undefined;
      return cloneConversation(conversation);
    },
    async setConversationArchived(id: string, archived: boolean): Promise<Conversation> {
      const conversation = conversations.get(id);
      if (conversation === undefined) {
        throw new Error(`Conversation "${id}" was not found.`);
      }
      conversation.archived = archived;
      if (archived) {
        conversation.pinned = undefined;
      }
      return cloneConversation(conversation);
    },
    async deleteConversation(id: string): Promise<void> {
      if (!conversations.has(id)) {
        throw new Error(`Conversation "${id}" was not found.`);
      }
      conversations.delete(id);
    },
    async sendMessage(input: SendMessageInput, handlers: ChatStreamHandlers): Promise<void> {
      state.sendCalls.push(input);
      if (sendOverride !== undefined) {
        await sendOverride(input, handlers);
        return;
      }
      const assistant = {
        id: `fake-assistant-${nextId++}`,
        conversationId: input.conversationId,
        role: "assistant" as const,
        text: "Fixture reply.",
        createdAt: "2026-12-20T09:00:01.000Z",
        status: "complete" as const,
      };
      handlers.onMessage(assistant);
      handlers.onDone();
    },
    async cancelRun(conversationId: string): Promise<void> {
      state.cancelCalls.push(conversationId);
    },
  };

  return { service, conversations, state };
}

export const SAMPLE_CONVERSATION: Conversation = {
  id: "conv-alpha",
  title: "Alpha planning",
  createdAt: "2026-12-20T09:00:00.000Z",
  updatedAt: "2026-12-20T09:05:00.000Z",
  pinned: true,
  messages: [
    {
      id: "msg-1",
      conversationId: "conv-alpha",
      role: "user",
      text: "Show me **markdown**.",
      createdAt: "2026-12-20T09:00:00.000Z",
      status: "complete",
    },
    {
      id: "msg-2",
      conversationId: "conv-alpha",
      role: "assistant",
      text: ["Hello **Droid**.", "", "```ts", "const answer = 42;", "```"].join("\n"),
      createdAt: "2026-12-20T09:00:01.000Z",
      status: "complete",
    },
  ],
};

export const SECOND_CONVERSATION: Conversation = {
  id: "conv-beta",
  title: "Beta notes",
  createdAt: "2026-12-20T08:00:00.000Z",
  updatedAt: "2026-12-20T08:02:00.000Z",
  messages: [
    {
      id: "msg-3",
      conversationId: "conv-beta",
      role: "user",
      text: "Beta message",
      createdAt: "2026-12-20T08:00:00.000Z",
      status: "complete",
    },
  ],
};
