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
    named: conversation.named,
    archived: conversation.archived,
  };
}

function cloneConversation(conversation: Conversation): Conversation {
  return {
    ...conversation,
    messages: conversation.messages.map((message) => ({
      ...message,
      attachments: message.attachments?.slice(),
    })),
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

interface PreviewTurn {
  cancelled: boolean;
  timer: number | null;
  wake: (() => void) | null;
  assistant: ChatMessage | null;
}

function waitForChunk(ms: number, turn: PreviewTurn): Promise<void> {
  return new Promise((resolve) => {
    if (turn.cancelled) {
      resolve();
      return;
    }
    const wake = (): void => {
      if (turn.timer !== null) {
        window.clearTimeout(turn.timer);
        turn.timer = null;
      }
      turn.wake = null;
      resolve();
    };
    turn.wake = wake;
    turn.timer = window.setTimeout(wake, ms);
  });
}

function conversionSafeTitle(text: string): string {
  const line = text.split(/\r?\n/).map((part) => part.trim()).find((part) => part.length > 0);
  if (line === undefined) {
    return "New chat";
  }
  const short = line.replace(/[.!?,;:]+$/u, "");
  const title = short.length <= 60 ? short : `${short.slice(0, 59).trimEnd()}\u2026`;
  return title.charAt(0).toUpperCase() + title.slice(1);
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
  const activeTurns = new Map<string, PreviewTurn>();

  const service: ChatService = {
    kind: "preview",
    async listConversations(): Promise<ConversationSummary[]> {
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
      const conversation = conversations.get(id);
      if (conversation === undefined) {
        throw new Error(`Conversation "${id}" was not found.`);
      }
      return cloneConversation(conversation);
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
      const active = activeTurns.get(id);
      if (active !== undefined) {
        throw new Error("Stop the active response before deleting this conversation.");
      }
      conversations.delete(id);
    },
    async sendMessage(input: SendMessageInput, handlers: ChatStreamHandlers): Promise<void> {
      const conversation = conversations.get(input.conversationId);
      if (conversation === undefined) {
        throw new Error(`Conversation "${input.conversationId}" was not found.`);
      }
      handlers.onAccepted?.();
      const turn: PreviewTurn = { cancelled: false, timer: null, wake: null, assistant: null };
      activeTurns.set(conversation.id, turn);
      try {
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
        turn.assistant = assistant;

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
          await waitForChunk(previewStreamDelayMs, turn);
          if (turn.cancelled) {
            assistant.status = "stopped";
            conversation.updatedAt = FIXTURE_TIMESTAMP;
            handlers.onMessage({ ...assistant });
            return;
          }
          assistant.text += chunk;
          handlers.onMessage({ ...assistant });
        }
        if (turn.cancelled) {
          assistant.status = "stopped";
          handlers.onMessage({ ...assistant });
          return;
        }
        assistant.status = "complete";
        conversation.updatedAt = FIXTURE_TIMESTAMP;
        conversation.title =
          conversation.named !== true && conversation.title === "New chat"
            ? conversionSafeTitle(input.text)
            : conversation.title;
        handlers.onMessage({ ...assistant });
        handlers.onDone();
      } finally {
        if (activeTurns.get(conversation.id) === turn) {
          activeTurns.delete(conversation.id);
        }
      }
    },
    async cancelRun(conversationId: string): Promise<void> {
      const turn = activeTurns.get(conversationId);
      if (turn === undefined) {
        return;
      }
      turn.cancelled = true;
      if (turn.assistant !== null) {
        turn.assistant.status = "stopped";
      }
      const wake = turn.wake;
      if (wake !== null) {
        wake();
      }
    },
  };

  const withTestHooks = Object.assign(service, {
    setStreamDelay(ms: number): void {
      previewStreamDelayMs = ms;
    },
  });
  return withTestHooks;
}
