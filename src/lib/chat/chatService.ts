import { createHostChatService } from "./hostService";
import { createPreviewChatService } from "./fixtureService";
import type {
  ChatService,
  Conversation,
  ConversationSummary,
} from "./types";

export class ChatRuntimeUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatRuntimeUnavailableError";
  }
}

export const RUNTIME_UNAVAILABLE_MESSAGE =
  "The Droid runtime is not connected yet. Live chat becomes available in Phase 3.";

/**
 * Default production service. It deliberately returns no fake assistant
 * output: the shell can render its empty and error states, and sending a
 * message reports a truthful runtime-unavailable error until the Phase 3 Pi
 * adapter implements the ChatService contract.
 */
export function createUnavailableChatService(): ChatService {
  return {
    kind: "unavailable",
    async listConversations(): Promise<ConversationSummary[]> {
      return [];
    },
    async getConversation(id: string): Promise<Conversation> {
      throw new ChatRuntimeUnavailableError(`Conversation "${id}" is unavailable until the runtime is connected.`);
    },
    async createConversation(): Promise<Conversation> {
      throw new ChatRuntimeUnavailableError(RUNTIME_UNAVAILABLE_MESSAGE);
    },
    async renameConversation(): Promise<Conversation> {
      throw new ChatRuntimeUnavailableError(RUNTIME_UNAVAILABLE_MESSAGE);
    },
    async setConversationPinned(): Promise<Conversation> {
      throw new ChatRuntimeUnavailableError(RUNTIME_UNAVAILABLE_MESSAGE);
    },
    async setConversationArchived(): Promise<Conversation> {
      throw new ChatRuntimeUnavailableError(RUNTIME_UNAVAILABLE_MESSAGE);
    },
    async deleteConversation(): Promise<void> {
      throw new ChatRuntimeUnavailableError(RUNTIME_UNAVAILABLE_MESSAGE);
    },
    async sendMessage(): Promise<void> {
      throw new ChatRuntimeUnavailableError(RUNTIME_UNAVAILABLE_MESSAGE);
    },
    async cancelRun(): Promise<void> {
      // Nothing is running without a runtime.
    },
  };
}

/**
 * The single production selection point for the chat service. Fixture preview
 * data is opt-in in development only and is visibly labelled by the UI; it is
 * never selected in a production build.
 */
export function createDefaultChatService(): ChatService {
  if (import.meta.env.DEV && import.meta.env.VITE_DROID_PREVIEW === "fixtures") {
    return createPreviewChatService();
  }
  return createHostChatService();
}

export function isChatRuntimeUnavailable(service: ChatService): boolean {
  return service.kind === "unavailable";
}
