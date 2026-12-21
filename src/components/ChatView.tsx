import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DragEvent as ReactDragEvent, ReactNode } from "react";
import { Composer } from "./Composer";
import { Dash } from "./Dash";
import { ArrowDownIcon, CloseIcon, RetryIcon } from "./Icons";
import { MessageItem } from "./MessageItem";
import type { ChatAttachment, ChatMessage, ChatService, Conversation, SendResult } from "../lib/chat/types";
import type { LoadState } from "../hooks/useChatController";

interface ChatViewProps {
  conversation: Conversation | null;
  selectedConversationId: string | null;
  conversationState: LoadState;
  conversationError: string | null;
  runtimeKind: ChatService["kind"];
  running: boolean;
  sending: boolean;
  controlSuspended?: boolean;
  toolActivity?: { name: string; description: string } | null;
  sendError: string | null;
  retryableMessageIds: string[];
  onSend: (text: string, attachments: ChatAttachment[]) => Promise<SendResult>;
  onRetryMessage: (messageId: string) => void | Promise<void>;
  onRetryConversation: () => void;
  onCancel: () => void | Promise<void>;
  onClearError: () => void;
}

const STARTER_PROMPTS = [
  "Summarize a document for me",
  "Open Notepad and type a short note",
  "Help me plan a task",
  "Inspect this folder and summarize the files",
];

/** Android `Home.kt`: he greets HAPPY for 1.4 s, then settles into IDLE. */
const GREETING_MS = 1400;

function Welcome({
  variant,
  runtimeKind,
  onSend,
  disabled,
  greetingKey,
}: {
  variant: "home" | "conversation";
  runtimeKind: ChatService["kind"];
  onSend: (text: string, attachments: ChatAttachment[]) => Promise<SendResult>;
  disabled: boolean;
  greetingKey: string;
}) {
  const home = variant === "home";
  const [greeting, setGreeting] = useState({ key: greetingKey, on: true });
  const greetingOn = greeting.key === greetingKey && greeting.on;
  useEffect(() => {
    if (greeting.key !== greetingKey) {
      // A new tab/session restarts the greeting on the same mounted canvas:
      // Dash sees `happy` again and replays the Android enter hop.
      setGreeting({ key: greetingKey, on: true });
      return undefined;
    }
    if (!greeting.on) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setGreeting((current) =>
        current.key === greetingKey ? { key: current.key, on: false } : current,
      );
    }, GREETING_MS);
    return () => window.clearTimeout(timer);
  }, [greeting.key, greeting.on, greetingKey]);
  const copy =
    runtimeKind === "unavailable"
      ? "Connect to the Droid host to start a conversation."
      : home
        ? "Ask me to read or edit files, run commands, open apps, or get things done on your desktop."
        : "Send a message below and Droid will respond here.";
  return (
    <div
      className={
        home
          ? "empty-chat welcome welcome--home"
          : "empty-chat empty-conversation welcome welcome--conversation"
      }
    >
      <div className="empty-chat__hero">
        <Dash size={132} feel={greetingOn ? "happy" : "idle"} interactive label="Dash, the Droid mascot" />
        <div className="speech-bubble">
          <h2 className="empty-chat__title">{home ? "Hi, I'm Droid." : "Start a conversation"}</h2>
        </div>
      </div>
      <p className="empty-chat__copy">{copy}</p>
      <div className="starter-list" aria-label="Try saying">
        <h3 className="starter-list__heading">Try saying</h3>
        {STARTER_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="starter-card"
            disabled={disabled}
            title={disabled ? "Return control to send" : undefined}
            onClick={() => void onSend(prompt, [])}
          >
            <span className="starter-card__spark" aria-hidden="true">
              ✦
            </span>
            <span>{prompt}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function scrollListToBottom(list: HTMLElement | null): void {
  if (list === null) {
    return;
  }
  const bottom = Math.max(0, list.scrollHeight - list.clientHeight);
  list.scrollTop = bottom;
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
  // Streaming, stopped and error rows carry their own state and controls, so
  // they keep a full avatar/role header instead of collapsing into the
  // previous assistant message.
  const stateful = (message: ChatMessage): boolean =>
    message.status === "streaming" || message.status === "stopped" || message.status === "error";
  if (stateful(previous) || stateful(current)) {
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
  controlSuspended = false,
  toolActivity = null,
  sendError,
  retryableMessageIds,
  onSend,
  onRetryMessage,
  onRetryConversation,
  onCancel,
  onClearError,
}: ChatViewProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const followingRef = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const [dragDepth, setDragDepth] = useState(0);
  const [droppedFiles, setDroppedFiles] = useState<File[] | undefined>(undefined);
  const messageCount = conversation?.messages.length ?? 0;
  const contentLength =
    conversation?.messages.reduce((total, message) => total + message.text.length, 0) ?? 0;

  useLayoutEffect(() => {
    followingRef.current = true;
    setShowJump(false);
    scrollListToBottom(listRef.current);
  }, [selectedConversationId]);

  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (inner === null || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      const list = listRef.current;
      if (list === null) {
        return;
      }
      if (followingRef.current) {
        scrollListToBottom(list);
        setShowJump(false);
      } else {
        setShowJump(list.scrollHeight - list.scrollTop - list.clientHeight > 160);
      }
    });
    observer.observe(inner);
    return () => observer.disconnect();
  }, [selectedConversationId, conversationState]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list === null) {
      return;
    }
    if (followingRef.current) {
      scrollListToBottom(list);
      setShowJump(false);
    } else {
      setShowJump(list.scrollHeight - list.scrollTop - list.clientHeight > 160);
    }
  }, [contentLength, messageCount, selectedConversationId, conversationState]);

  const handleScroll = (): void => {
    const list = listRef.current;
    if (list === null) {
      return;
    }
    const distance = list.scrollHeight - list.scrollTop - list.clientHeight;
    followingRef.current = distance <= 80;
    setShowJump(distance > 160);
  };

  const scrollToLatest = (): void => {
    scrollListToBottom(listRef.current);
    followingRef.current = true;
    setShowJump(false);
  };

  const handleDragEnter = (event: ReactDragEvent<HTMLElement>): void => {
    if (event.dataTransfer.types.includes("Files")) {
      event.preventDefault();
      setDragDepth((current) => current + 1);
    }
  };
  const handleDragOver = (event: ReactDragEvent<HTMLElement>): void => {
    if (event.dataTransfer.types.includes("Files")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  };
  const handleDragLeave = (event: ReactDragEvent<HTMLElement>): void => {
    if (event.dataTransfer.types.includes("Files")) {
      event.preventDefault();
      setDragDepth((current) => Math.max(0, current - 1));
    }
  };
  const handleDrop = (event: ReactDragEvent<HTMLElement>): void => {
    if (!event.dataTransfer.types.includes("Files")) {
      return;
    }
    event.preventDefault();
    setDragDepth(0);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length > 0) {
      setDroppedFiles(files);
    }
  };

  const greetingKey = selectedConversationId ?? "home";
  let content: ReactNode;
  if (selectedConversationId === null) {
    content = (
      <Welcome
        variant="home"
        runtimeKind={runtimeKind}
        onSend={onSend}
        disabled={controlSuspended}
        greetingKey={greetingKey}
      />
    );
  } else if (conversationState === "loading") {
    content = (
      <div className="chat-state" role="status">
        <span className="shell-spinner" aria-hidden="true" />
        <span>Loading conversation…</span>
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
    content = (
      <Welcome
        variant="conversation"
        runtimeKind={runtimeKind}
        onSend={onSend}
        disabled={controlSuspended}
        greetingKey={greetingKey}
      />
    );
  } else if (conversation.messages.length === 0) {
    content = (
      <Welcome
        variant="conversation"
        runtimeKind={runtimeKind}
        onSend={onSend}
        disabled={controlSuspended}
        greetingKey={greetingKey}
      />
    );
  } else {
    content = (
      <div className="message-list" ref={listRef} onScroll={handleScroll} aria-label="Messages">
        <div className="message-list__inner" ref={innerRef}>
          {conversation.messages.map((message, index) => (
            <MessageItem
              key={message.id}
              message={message}
              compact={isGroupedWithPrevious(conversation.messages, index)}
              onRetry={
                message.status === "error" && retryableMessageIds.includes(message.id)
                  ? () => void onRetryMessage(message.id)
                  : undefined
              }
            />
          ))}
          {running && (
            <div className="activity-row" role="status" aria-live="polite">
              <Dash size={52} feel={toolActivity !== null ? "working" : "thinking"} />
              <div className="activity-row__body">
                <span className="activity-row__label">
                  {toolActivity !== null ? toolActivity.name : "Droid is working…"}
                </span>
                {toolActivity !== null && toolActivity.description.length > 0 && (
                  <span className="activity-row__detail">{toolActivity.description}</span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <section
      className={dragDepth > 0 ? "chat-view chat-view--dragging" : "chat-view"}
      aria-label="Chat"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {runtimeKind === "unavailable" && (
        <div className="runtime-banner runtime-banner--unavailable" role="note">
          Chat runtime not connected yet — configure the host connection to start chatting.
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
          <button type="button" className="icon-button" aria-label="Dismiss error" onClick={onClearError}>
            <CloseIcon size={15} />
          </button>
        </div>
      )}
      {dragDepth > 0 && (
        <div className="drag-overlay" aria-hidden="true">
          <div className="drag-overlay__card">
            <div className="drag-overlay__icon">
              <Dash size={64} feel="excited" />
            </div>
            <strong>Drop files on Droid</strong>
            <span>Images and documents will be attached to your message</span>
          </div>
        </div>
      )}
      <Composer
        draftKey={selectedConversationId ?? "new"}
        onSend={onSend}
        onCancel={onCancel}
        running={running}
        sending={sending}
        suspended={controlSuspended}
        droppedFiles={droppedFiles}
        onDroppedFilesConsumed={() => setDroppedFiles(undefined)}
      />
    </section>
  );
}
