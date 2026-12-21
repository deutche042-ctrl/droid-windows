import type { ChatMessage, ConversationSummary } from "./types";

export function messagePreview(message: ChatMessage): string {
  const text = message.text.replace(/\s+/g, " ").trim();
  if (text.length === 0) {
    return "No messages yet";
  }
  if (text.length <= 80) {
    return text;
  }
  return `${text.slice(0, 79).trimEnd()}\u2026`;
}

export function conversationTitleFromPrompt(prompt: string): string {
  const line = prompt
    .split(/\r?\n/)
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  if (line === undefined) {
    return "New chat";
  }
  const normalized = line.replace(/[.!?,;:]+$/u, "");
  if (normalized.length <= 60) {
    return normalized.charAt(0).toUpperCase() + normalized.slice(1);
  }
  return `${normalized.slice(0, 59).trimEnd()}\u2026`;
}

export function formatRelativeTime(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) {
    return "";
  }
  // Keep this deterministic for tests and previews: render a compact date/time.
  const date = new Date(time);
  const month = date.toLocaleString("en-US", { month: "short" });
  const day = date.getDate();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${month} ${day}, ${hours}:${minutes}`;
}

export function sortConversations(conversations: ConversationSummary[]): ConversationSummary[] {
  return conversations.slice().sort((left, right) => {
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
  });
}
