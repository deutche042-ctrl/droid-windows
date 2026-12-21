/**
 * Shared conversation and message types for the Droid Windows UI.
 *
 * These types mirror the Android Store.kt model closely enough for the Phase 3
 * Pi runtime adapter to map engine events onto the same structures without
 * rewriting the interface. Nothing in this module talks to a runtime.
 */

export type MessageRole = "user" | "assistant" | "system";

export type MessageStatus = "streaming" | "complete" | "error" | "stopped";

export interface ChatAttachment {
  id: string;
  name: string;
  size: number;
  kind: "file" | "image";
  mimeType?: string | null;
  /** Base64 payload sent to the Rust host; stripped before persistence. */
  dataBase64?: string | null;
  /** Local preview URL for the current session only; never persisted. */
  previewUrl?: string | null;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: MessageRole;
  text: string;
  createdAt: string;
  status: MessageStatus;
  attachments?: ChatAttachment[];
  error?: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  preview: string;
  updatedAt: string;
  pinned?: boolean;
  needsYou?: boolean;
  named?: boolean;
  archived?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
  pinned?: boolean;
  named?: boolean;
  archived?: boolean;
}

export interface SendMessageInput {
  conversationId: string;
  text: string;
  attachments: ChatAttachment[];
}

/** Result returned to the composer when it submits a message. */
export type SendResult = { ok: true } | { ok: false; error: string };

/**
 * Handlers a runtime implementation calls while a turn is in progress.
 * The UI owns the optimistic user message; a runtime reports assistant
 * updates through onMessage, errors through onError, and completion through
 * onDone (a future Pi adapter may call onMessage repeatedly while streaming).
 * onAccepted is optional: it signals that the runtime accepted the turn
 * before any assistant output exists; otherwise the first streaming message
 * or turn completion counts as acceptance.
 */
export interface ChatStreamHandlers {
  onAccepted?: () => void;
  onMessage: (message: ChatMessage) => void;
  onTool?: (tool: { name: string; description: string }) => void;
  onError: (message: string) => void;
  onDone: () => void;
}

/**
 * Explicit runtime boundary between the chat UI and the agent runtime.
 * Phase 3 supplies a host-backed implementation; the UI never synthesizes
 * assistant replies itself.
 */
export interface ChatService {
  readonly kind: "unavailable" | "host" | "preview";
  listConversations(): Promise<ConversationSummary[]>;
  getConversation(id: string): Promise<Conversation>;
  createConversation(): Promise<Conversation>;
  renameConversation(id: string, title: string): Promise<Conversation>;
  setConversationPinned(id: string, pinned: boolean): Promise<Conversation>;
  setConversationArchived(id: string, archived: boolean): Promise<Conversation>;
  deleteConversation(id: string): Promise<void>;
  sendMessage(input: SendMessageInput, handlers: ChatStreamHandlers): Promise<void>;
  cancelRun(conversationId: string): Promise<void>;
}
