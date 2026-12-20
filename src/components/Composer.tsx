import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import { CloseIcon, PaperclipIcon, SendIcon, StopIcon } from "./Icons";
import type { ChatAttachment, SendResult } from "../lib/chat/types";

interface ComposerProps {
  onSend: (text: string, attachments: ChatAttachment[]) => Promise<SendResult>;
  onCancel: () => void | Promise<void>;
  running: boolean;
  sending: boolean;
  placeholder?: string;
}

let nextAttachmentId = 0;

function attachmentId(): string {
  // Deterministic-enough local id for UI-only attachment metadata.
  nextAttachmentId += 1;
  return `attachment-${nextAttachmentId}`;
}

export function Composer({ onSend, onCancel, running, sending, placeholder = "Message Droid" }: ComposerProps) {
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const busy = running || sending;
  const canSend = draft.trim().length > 0 || attachments.length > 0;

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea === null) {
      return;
    }
    textarea.style.height = "auto";
    const nextHeight = Math.min(Math.max(textarea.scrollHeight, 52), 168);
    textarea.style.height = `${nextHeight}px`;
  }, [draft]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        textareaRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const handleSend = async (): Promise<void> => {
    if (!canSend || busy) {
      return;
    }
    const text = draft.trim();
    const submittedDraft = draft;
    const files = attachments.slice();
    let result: SendResult;
    try {
      result = await onSend(text, files);
    } catch {
      textareaRef.current?.focus();
      return;
    }
    if (!result.ok) {
      textareaRef.current?.focus();
      return;
    }
    setDraft((current) => (current === submittedDraft ? "" : current));
    setAttachments((current) =>
      current.length === files.length && current.every((attachment, index) => attachment.id === files[index]?.id)
        ? []
        : current,
    );
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void handleSend();
    }
  };

  const handleFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    const selected = Array.from(event.target.files ?? []);
    if (selected.length > 0) {
      setAttachments((previous) => [
        ...previous,
        ...selected.map((file) => ({
          id: attachmentId(),
          name: file.name,
          size: file.size,
          kind: file.type.startsWith("image/") ? ("image" as const) : ("file" as const),
        })),
      ]);
    }
    event.target.value = "";
  };

  const removeAttachment = (id: string): void => {
    setAttachments((previous) => previous.filter((attachment) => attachment.id !== id));
  };

  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSend();
      }}
    >
      {attachments.length > 0 && (
        <ul className="attachment-list attachment-list--composer" aria-label="Pending attachments">
          {attachments.map((attachment) => (
            <li key={attachment.id} className="attachment-chip">
              <span className="attachment-chip__kind" aria-hidden="true">
                {attachment.kind === "image" ? "IMG" : "FILE"}
              </span>
              <span className="attachment-chip__name">{attachment.name}</span>
              <button
                type="button"
                className="attachment-chip__remove"
                aria-label={`Remove ${attachment.name}`}
                onClick={() => removeAttachment(attachment.id)}
              >
                <CloseIcon size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="composer__row">
        <button
          type="button"
          className="icon-button composer__attach"
          aria-label="Attach files"
          onClick={() => fileInputRef.current?.click()}
        >
          <PaperclipIcon size={20} />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="visually-hidden"
          aria-label="Choose files to attach"
          tabIndex={-1}
          onChange={handleFiles}
        />
        <label className="visually-hidden" htmlFor="composer-input">
          {placeholder}
        </label>
        <textarea
          id="composer-input"
          ref={textareaRef}
          className="composer__input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={1}
          aria-label={placeholder}
          aria-busy={busy}
        />
        {busy ? (
          <button type="button" className="composer__stop" aria-label="Stop generating" onClick={() => void onCancel()}>
            <StopIcon size={18} />
          </button>
        ) : (
          <button type="submit" className="composer__send" aria-label="Send message" disabled={!canSend}>
            <SendIcon size={19} />
          </button>
        )}
      </div>
      <p className="composer__hint">Enter to send · Shift+Enter for a new line · Ctrl+K to focus</p>
    </form>
  );
}
