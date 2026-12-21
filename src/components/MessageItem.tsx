import { useEffect, useState } from "react";
import { Dash } from "./Dash";
import { CheckIcon, CopyIcon, RetryIcon, StopIcon } from "./Icons";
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

function attachmentPreview(attachment: ChatAttachment): string | null {
  if (attachment.previewUrl !== undefined && attachment.previewUrl !== null) {
    return attachment.previewUrl;
  }
  if (
    attachment.kind === "image" &&
    typeof attachment.dataBase64 === "string" &&
    attachment.dataBase64.length > 0
  ) {
    const mime = attachment.mimeType ?? "image/png";
    return `data:${mime};base64,${attachment.dataBase64}`;
  }
  return null;
}

function AttachmentChips({ attachments }: { attachments: ChatAttachment[] }) {
  if (attachments.length === 0) {
    return null;
  }
  return (
    <ul className="attachment-list attachment-list--message" aria-label="Attachments">
      {attachments.map((attachment) => {
        const preview = attachmentPreview(attachment);
        const extension = attachment.name.includes(".")
          ? attachment.name.split(".").pop()?.toUpperCase() ?? "FILE"
          : "FILE";
        return (
          <li
            key={attachment.id}
            className={preview === null ? "attachment-chip" : "attachment-chip attachment-chip--image"}
          >
            {preview !== null ? (
              <img className="attachment-thumb" src={preview} alt={attachment.name} />
            ) : (
              <span className="attachment-chip__kind" aria-hidden="true">
                {attachment.kind === "image" ? "IMG" : extension.slice(0, 4)}
              </span>
            )}
            <span className="attachment-chip__meta">
              <span className="attachment-chip__name">{attachment.name}</span>
              <span className="attachment-chip__size">{formatBytes(attachment.size)}</span>
            </span>
          </li>
        );
      })}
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
    "message--enter",
    isUser ? "message--user" : "message--assistant",
    message.role === "system" ? "message--system" : "",
    compact ? "message--compact" : "",
    isError ? "message--error" : "",
    isStreaming ? "message--streaming" : "",
  ]
    .filter((value) => value.length > 0)
    .join(" ");

  return (
    <article className={classes} data-role={message.role} aria-label={`${roleLabel} message`}>
      {isAssistant && !compact && (
        <div className="message__avatar">
          <Dash size={34} feel={isStreaming ? "thinking" : isError ? "confused" : "content"} />
        </div>
      )}
      <div className="message__body">
        {!compact && isUser && <div className="message__role">You</div>}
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
          {message.status === "stopped" && (
            <p className="message__status" role="status">
              <span className="message__status-icon" aria-hidden="true">
                <StopIcon size={13} />
              </span>
              <span>Stopped</span>
            </p>
          )}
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
