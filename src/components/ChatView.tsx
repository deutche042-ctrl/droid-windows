import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Composer } from "./Composer";
import { DashMark } from "./DashMark";
import { ArrowDownIcon, CloseIcon, RetryIcon } from "./Icons";
import { MessageItem } from "./MessageItem";
import type { ChatAttachment, ChatMessage, ChatService, Conversation } from "../lib/chat/types";
import type { LoadState } from "../hooks/useChatController";

interface ChatViewProps {
  conversation: Conversation | null;
  selectedConversationId: string | null;
  conversationState: LoadState;
  conversationError: string | null;
  runtimeKind: ChatService["kind"];
  running: boolean;
  sending: boolean;
  sendError: string | null;
  hasFailedSend: boolean;
  onSend: (text: string, attachments: ChatAttachment[]) => void | Promise<void>;
  onRetrySend: () => void | Promise<void>;
  onRetryConversation: () => void;
  onCancel: () => void | Promise<void>;
  onClearError: () => void;
}

const STARTER_PROMPTS = [
  "Summarize a document for me",
  "Help me plan a task",
  "Write a quick reply",
];

function EmptyChat({
  runtimeKind,
  onSend,
}: {
  runtimeKind: ChatService["kind"];
  onSend: (text: string, attachments: ChatAttachment[]) => void | Promise<void>;
}) {
  return (
    <div className="empty-chat">
      <DashMark size={56} className="dash-mark--large" />
      <h2 className="empty-chat__title">Hi, I&apos;m Droid.</h2>
      <p className="empty-chat__copy">
        {runtimeKind === "unavailable"
          ? "Your conversations will appear here once the Droid runtime is connected. The interface is ready for Phase 3."
          : "Pick up where you left off or start a new conversation from the sidebar."}
      </p>
      <div className="starter-list" aria-label="Try saying">
        <h3 className="starter-list__heading">Try saying</h3>
        {STARTER_PROMPTS.map((prompt) => (
          <button key={prompt} type="button" className="starter-card" onClick={() => void onSend(prompt, [])}>
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}

function isGroupedWithPrevious(messages: ChatMessage[], index: number): boolean {
  if (index === 0) {
    return false;
  }
  const previous = messages[index - 1];
  const current = messages[index];
  if (previous === undefined || current === undefined) {
    return false;
  }
  return previous.role === current.role && previous.role === "assistant";
}

export function ChatView({
  conversation,
  selectedConversationId,
  conversationState,
  conversationError,
  runtimeKind,
  running,
  sending,
  sendError,
  hasFailedSend,
  onSend,
  onRetrySend,
  onRetryConversation,
  onCancel,
  onClearError,
}: ChatViewProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [showJump, setShowJump] = useState(false);
  const messageCount = conversation?.messages.length ?? 0;

  useEffect(() => {
    const list = listRef.current;
    if (list === null) {
      return;
    }
    const distance = list.scrollHeight - list.scrollTop - list.clientHeight;
    if (distance <= 160) {
      list.scrollTop = list.scrollHeight;
      setShowJump(false);
    } else {
      setShowJump(true);
    }
  }, [messageCount, selectedConversationId]);

  const handleScroll = (): void => {
    const list = listRef.current;
    if (list === null) {
      return;
    }
    setShowJump(list.scrollHeight - list.scrollTop - list.clientHeight > 160);
  };

  const scrollToLatest = (): void => {
    const list = listRef.current;
    if (list !== null) {
      list.scrollTop = list.scrollHeight;
    }
    setShowJump(false);
  };

  let content: ReactNode;
  if (selectedConversationId === null) {
    content = <EmptyChat runtimeKind={runtimeKind} onSend={onSend} />;
  } else if (conversationState === "loading") {
    content = (
      <div className="chat-state" role="status">
        Loading conversation…
      </div>
    );
  } else if (conversationState === "error") {
    content = (
      <div className="chat-state chat-state--error" role="alert">
        <p>{conversationError ?? "Unable to load this conversation."}</p>
        <button type="button" className="button-primary" onClick={onRetryConversation}>
          <RetryIcon size={16} />
          Retry
        </button>
      </div>
    );
  } else if (conversation === null) {
    content = <EmptyChat runtimeKind={runtimeKind} onSend={onSend} />;
  } else if (conversation.messages.length === 0) {
    content = (
      <div className="empty-conversation">
        <DashMark size={40} />
        <h2 className="empty-chat__title">Start a conversation</h2>
        <p className="empty-chat__copy">Send a message below and Droid will respond here.</p>
      </div>
    );
  } else {
    content = (
      <div className="message-list" ref={listRef} onScroll={handleScroll} aria-label="Messages">
        <div className="message-list__inner">
          {conversation.messages.map((message, index) => (
            <MessageItem
              key={message.id}
              message={message}
              compact={isGroupedWithPrevious(conversation.messages, index)}
              onRetry={message.status === "error" && hasFailedSend ? () => void onRetrySend() : undefined}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <section className="chat-view" aria-label="Chat">
      {runtimeKind === "unavailable" && (
        <div className="runtime-banner runtime-banner--unavailable" role="note">
          Chat runtime not connected yet — live conversations and replies arrive in Phase 3.
        </div>
      )}
      {runtimeKind === "preview" && (
        <div className="runtime-banner runtime-banner--preview" role="note">
          Fixture preview — deterministic sample data, not a live agent response.
        </div>
      )}
      {content}
      {showJump && selectedConversationId !== null && conversationState === "ready" && (
        <button type="button" className="jump-latest" onClick={scrollToLatest} aria-label="Scroll to latest">
          <ArrowDownIcon size={16} />
          <span>Latest</span>
        </button>
      )}
      {sendError !== null && (
        <div className="chat-error-banner" role="alert">
          <p>{sendError}</p>
          {hasFailedSend && (
            <button type="button" className="text-button" onClick={() => void onRetrySend()}>
              <RetryIcon size={15} />
              <span>Retry</span>
            </button>
          )}
          <button type="button" className="icon-button" aria-label="Dismiss error" onClick={onClearError}>
            <CloseIcon size={15} />
          </button>
        </div>
      )}
      <Composer
        onSend={onSend}
        onCancel={onCancel}
        running={running}
        sending={sending}
        placeholder={selectedConversationId === null ? "Start a new conversation…" : "Message Droid"}
      />
    </section>
  );
}
