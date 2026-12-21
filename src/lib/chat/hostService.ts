import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { UnlistenFn } from "@tauri-apps/api/event";
import type {
  ChatMessage,
  ChatService,
  ChatStreamHandlers,
  Conversation,
  ConversationSummary,
  SendMessageInput,
} from "./types";

interface SendMessageResponse {
  runId: string;
  conversationId: string;
  userMessageId: string;
  assistantMessageId: string;
}

interface HostChatEvent {
  type?: string;
  runId?: string;
  conversationId?: string;
  message?: ChatMessage;
  error?: string;
  cancelled?: boolean;
  name?: string;
  description?: string;
}

/**
 * Production ChatService backed by the Rust Pi runtime manager.
 *
 * The host owns the bundled Node + Pi adapter process, session mapping,
 * conversation persistence, provider configuration and DPAPI key storage.
 * Streamed assistant events arrive over the Tauri `chat-event` channel.
 */
export function createHostChatService(): ChatService {
  return {
    kind: "host",
    async listConversations(): Promise<ConversationSummary[]> {
      return invoke<ConversationSummary[]>("chat_list_conversations");
    },
    async getConversation(id: string): Promise<Conversation> {
      return invoke<Conversation>("chat_get_conversation", { id });
    },
    async createConversation(): Promise<Conversation> {
      return invoke<Conversation>("chat_create_conversation");
    },
    async renameConversation(id: string, title: string): Promise<Conversation> {
      return invoke<Conversation>("chat_rename_conversation", { id, title });
    },
    async setConversationPinned(id: string, pinned: boolean): Promise<Conversation> {
      return invoke<Conversation>("chat_set_conversation_pinned", { id, pinned });
    },
    async setConversationArchived(id: string, archived: boolean): Promise<Conversation> {
      return invoke<Conversation>("chat_set_conversation_archived", { id, archived });
    },
    async deleteConversation(id: string): Promise<void> {
      await invoke<void>("chat_delete_conversation", { id });
    },
    async sendMessage(input: SendMessageInput, handlers: ChatStreamHandlers): Promise<void> {
      return new Promise<void>((resolve, reject) => {
        let runId: string | null = null;
        let settled = false;
        let unlisten: UnlistenFn | null = null;

        const cleanup = (): void => {
          if (unlisten !== null) {
            unlisten();
            unlisten = null;
          }
        };

        const onEvent = (event: { payload: HostChatEvent }): void => {
          const payload = event.payload;
          if (payload.conversationId !== input.conversationId) {
            return;
          }
          if (runId !== null && payload.runId !== undefined && payload.runId !== runId) {
            return;
          }
          if (payload.type === "message" && payload.message !== undefined) {
            handlers.onMessage(payload.message);
          } else if (payload.type === "tool") {
            handlers.onTool?.({
              name: payload.name ?? "tool",
              description: payload.description ?? "",
            });
          } else if (payload.type === "error" && payload.error !== undefined) {
            handlers.onError(payload.error);
          } else if (payload.type === "done") {
            if (settled) {
              return;
            }
            settled = true;
            cleanup();
            handlers.onDone();
            resolve();
          }
        };

        void (async () => {
          let stop: UnlistenFn;
          try {
            stop = await listen<HostChatEvent>("chat-event", onEvent);
          } catch (error) {
            if (!settled) {
              settled = true;
              reject(error);
            }
            return;
          }
          if (settled) {
            stop();
            return;
          }
          unlisten = stop;
          try {
            const response = await invoke<SendMessageResponse>("chat_send_message", { input });
            if (settled) {
              return;
            }
            runId = response.runId;
            handlers.onAccepted?.();
          } catch (error) {
            if (!settled) {
              settled = true;
              cleanup();
              reject(error);
            }
          }
        })();
      });
    },
    async cancelRun(conversationId: string): Promise<void> {
      await invoke<void>("chat_cancel_run", { conversationId });
    },
  };
}
