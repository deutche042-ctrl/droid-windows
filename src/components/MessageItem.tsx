import { useEffect, useState } from "react";
import { DashMark } from "./DashMark";
import { CheckIcon, CopyIcon, RetryIcon } from "./Icons";
import { Markdown } from "./Markdown";
import { copyTextToClipboard } from "../lib/chat/clipboard";
import type { ChatAttachment, ChatMessage } from "../lib/chat/types";

interface MessageItemProps {
  message: ChatMessage;
  compact?: boolean;
  onRetry?: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AttachmentChips({ attachments }: { attachments: ChatAttachment[] }) {
  if (attachments.length === 0) {
    return null;
  }
  return (
    <ul className="attachment-list attachment-list--message" aria-label="Attachments">
      {attachments.map((attachment) => (
        <li key={attachment.id} className="attachment-chip">
          <span className="attachment-chip__kind" aria-hidden="true">
            {attachment.kind === "image" ? "IMG" : "FILE"}
          </span>
          <span className="attachment-chip__name">{attachment.name}</span>
          <span className="attachment-chip__size">{formatBytes(attachment.size)}</span>
        </li>
      ))}
    </ul>
  );
}

export function MessageItem({ message, compact = false, onRetry }: MessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const isAssistant = message.role === "assistant";
  const isUser = message.role === "user";
  const isStreaming = message.status === "streaming";
  const isError = message.status === "error";

  useEffect(() => {
    if (!copied) {
      return undefined;
    }
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleCopy = (): void => {
    void copyTextToClipboard(message.text).then((ok) => {
      if (ok) {
        setCopied(true);
        setCopyFailed(false);
      } else {
        setCopied(false);
        setCopyFailed(true);
      }
    });
  };

  const roleLabel = isUser ? "You" : isAssistant ? "Droid" : "System";
  const classes = [
    "message",
    isUser ? "message--user" : "message--assistant",
    message.role === "system" ? "message--system" : "",
    compact ? "message--compact" : "",
    isError ? "message--error" : "",
  ]
    .filter((value) => value.length > 0)
    .join(" ");

  return (
    <article className={classes} data-role={message.role} aria-label={`${roleLabel} message`}>
      {isAssistant && !compact && (
        <div className="message__avatar">
          <DashMark size={28} />
        </div>
      )}
      <div className="message__body">
        {!compact && <div className="message__role">{roleLabel}</div>}
        <div className="message__bubble">
          {message.attachments !== undefined && message.attachments.length > 0 && (
            <AttachmentChips attachments={message.attachments} />
          )}
          {isUser ? (
            <p className="message__user-text">{message.text}</p>
          ) : message.text.length > 0 ? (
            <Markdown text={message.text} />
          ) : null}
          {isStreaming && (
            <p className="message__streaming" aria-live="polite">
              <span className="typing-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span>Droid is responding…</span>
            </p>
          )}
          {message.status === "stopped" && <p className="message__status">Stopped</p>}
          {isError && (
            <div className="message__error" role="alert">
              <p>{message.error ?? "This message failed."}</p>
              {onRetry !== undefined && (
                <button type="button" className="text-button" onClick={onRetry}>
                  <RetryIcon size={15} />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}
        </div>
        <div className="message__actions">
          {copyFailed && (
            <span className="copy-error" role="alert">
              Copy failed
            </span>
          )}
          <button
            type="button"
            className="message-action"
            onClick={handleCopy}
            aria-label={copied ? "Copied message" : "Copy message"}
            title="Copy message"
            disabled={message.text.length === 0}
          >
            {copied ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
