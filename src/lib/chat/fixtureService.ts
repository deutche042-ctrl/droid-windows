import type {
  ChatAttachment,
  ChatMessage,
  ChatService,
  ChatStreamHandlers,
  Conversation,
  ConversationSummary,
  SendMessageInput,
} from "./types";
import { messagePreview } from "./format";

const FIXTURE_TIMESTAMP = "2026-12-20T09:00:00.000Z";

const PREVIEW_CONVERSATIONS: Conversation[] = [
  {
    id: "preview-planning",
    title: "Plan the Windows workspace",
    createdAt: FIXTURE_TIMESTAMP,
    updatedAt: FIXTURE_TIMESTAMP,
    pinned: true,
    messages: [
      {
        id: "preview-1",
        conversationId: "preview-planning",
        role: "user",
        text: "Show me a short Markdown summary with a code sample.",
        createdAt: FIXTURE_TIMESTAMP,
        status: "complete",
      },
      {
        id: "preview-2",
        conversationId: "preview-planning",
        role: "assistant",
        text: [
          "Here is a **fixture preview** of the chat renderer.",
          "",
          "- Inline `code` and *emphasis* work.",
          "- Code blocks copy with one click.",
          "",
          "```ts",
          "const greeting = \"Hello from the preview fixture\";",
          "console.log(greeting);",
          "```",
        ].join("\n"),
        createdAt: FIXTURE_TIMESTAMP,
        status: "complete",
      },
    ],
  },
  {
    id: "preview-welcome",
    title: "Welcome to Droid",
    createdAt: FIXTURE_TIMESTAMP,
    updatedAt: FIXTURE_TIMESTAMP,
    messages: [],
  },
];

function summarize(conversation: Conversation): ConversationSummary {
  const last = conversation.messages[conversation.messages.length - 1];
  return {
    id: conversation.id,
    title: conversation.title,
    preview: last === undefined ? "No messages yet" : messagePreview(last),
    updatedAt: conversation.updatedAt,
    pinned: conversation.pinned,
  };
}

const PREVIEW_REPLIES = [
  "This is a deterministic preview fixture, not a live agent response.",
  "The chat interface is wired to the `ChatService` boundary; Phase 3 replaces this preview with the Pi runtime.",
  "",
  "```text",
  "ChatService.sendMessage() -> streaming message updates -> onDone()",
  "```",
].join("\n");

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function attachmentLabel(attachments: ChatAttachment[]): string {
  if (attachments.length === 0) {
    return "";
  }
  return `\n\nAttached: ${attachments.map((attachment) => attachment.name).join(", ")}`;
}

/**
 * Deterministic in-memory preview used only for automated UI tests or an
 * explicitly labelled development preview. It must never be selected in a
 * production build.
 */
export function createPreviewChatService(seed: Conversation[] = PREVIEW_CONVERSATIONS): ChatService {
  const conversations = new Map<string, Conversation>();
  for (const conversation of seed) {
    conversations.set(conversation.id, {
      ...conversation,
      messages: conversation.messages.map((message) => ({ ...message, attachments: message.attachments?.slice() })),
    });
  }
  let nextId = 1;
  let previewStreamDelayMs = 5;

  const service: ChatService = {
    kind: "preview",
    async listConversations(): Promise<ConversationSummary[]> {
      return Array.from(conversations.values())
        .slice()
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
        .map(summarize);
    },
    async getConversation(id: string): Promise<Conversation> {
      const conversation = conversations.get(id);
      if (conversation === undefined) {
        throw new Error(`Conversation "${id}" was not found.`);
      }
      return {
        ...conversation,
        messages: conversation.messages.map((message) => ({
          ...message,
          attachments: message.attachments?.slice(),
        })),
      };
    },
    async createConversation(): Promise<Conversation> {
      const id = `preview-new-${nextId++}`;
      const conversation: Conversation = {
        id,
        title: "New chat",
        createdAt: FIXTURE_TIMESTAMP,
        updatedAt: FIXTURE_TIMESTAMP,
        messages: [],
      };
      conversations.set(id, conversation);
      return { ...conversation, messages: [] };
    },
    async sendMessage(input: SendMessageInput, handlers: ChatStreamHandlers): Promise<void> {
      const conversation = conversations.get(input.conversationId);
      if (conversation === undefined) {
        throw new Error(`Conversation "${input.conversationId}" was not found.`);
      }
      handlers.onAccepted?.();
      const userMessage: ChatMessage = {
        id: `preview-user-${nextId++}`,
        conversationId: conversation.id,
        role: "user",
        text: input.text,
        createdAt: FIXTURE_TIMESTAMP,
        status: "complete",
        attachments: input.attachments.slice(),
      };
      conversation.messages.push(userMessage);

      const assistantId = `preview-assistant-${nextId++}`;
      const assistant: ChatMessage = {
        id: assistantId,
        conversationId: conversation.id,
        role: "assistant",
        text: "",
        createdAt: FIXTURE_TIMESTAMP,
        status: "streaming",
      };
      conversation.messages.push(assistant);

      if (input.text.trim().toLowerCase().startsWith("/fail")) {
        const errorMessage = "Preview failure requested by /fail.";
        assistant.status = "error";
        assistant.error = errorMessage;
        conversation.updatedAt = FIXTURE_TIMESTAMP;
        handlers.onMessage({ ...assistant });
        handlers.onError(errorMessage);
        handlers.onDone();
        return;
      }

      const reply = `${PREVIEW_REPLIES}${attachmentLabel(input.attachments)}`;
      const chunks = reply.match(/.{1,24}/gs) ?? [reply];
      for (const chunk of chunks) {
        await delay(previewStreamDelayMs);
        assistant.text += chunk;
        handlers.onMessage({ ...assistant });
      }
      assistant.status = "complete";
      conversation.updatedAt = FIXTURE_TIMESTAMP;
      conversation.title = conversation.title === "New chat" ? input.text.trim().slice(0, 40) || "New chat" : conversation.title;
      handlers.onMessage({ ...assistant });
      handlers.onDone();
    },
    async cancelRun(): Promise<void> {
      // The preview emits chunks fast enough that cancellation simply ends the
      // UI run state; no background work persists after the turn.
    },
  };

  const withTestHooks = Object.assign(service, {
    setStreamDelay(ms: number): void {
      previewStreamDelayMs = ms;
    },
  });
  return withTestHooks;
}
