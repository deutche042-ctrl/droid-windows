import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, ClipboardEvent as ReactClipboardEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import { CloseIcon, ImageIcon, PaperclipIcon, SendIcon, StopIcon } from "./Icons";
import type { ChatAttachment, SendResult } from "../lib/chat/types";

interface ComposerProps {
  onSend: (text: string, attachments: ChatAttachment[]) => Promise<SendResult>;
  onCancel: () => void | Promise<void>;
  running: boolean;
  sending: boolean;
  placeholder?: string;
  droppedFiles?: File[];
  onDroppedFilesConsumed?: () => void;
}

let nextAttachmentId = 0;

const MAX_ATTACHMENTS = 10;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_BYTES = 25 * 1024 * 1024;
const SUPPORTED_IMAGES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

function attachmentId(): string {
  nextAttachmentId += 1;
  return `attachment-${Date.now()}-${nextAttachmentId}`;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Unable to read ${file.name || "file"}.`));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === "string") {
        resolve(result);
      } else {
        reject(new Error(`Unable to read ${file.name || "file"}.`));
      }
    };
    reader.readAsDataURL(file);
  });
}

async function fileToAttachment(file: File): Promise<ChatAttachment> {
  const name = file.name && file.name.length > 0 ? file.name : `pasted-${Date.now()}.png`;
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`${name} exceeds the 10 MB attachment limit.`);
  }
  const isImage = file.type.startsWith("image/");
  if (isImage && !SUPPORTED_IMAGES.includes(file.type)) {
    throw new Error(`${name} is an unsupported image format. Use PNG, JPEG, WebP or GIF.`);
  }
  const dataUrl = await readAsDataUrl(file);
  const comma = dataUrl.indexOf(",");
  const dataBase64 = comma >= 0 ? dataUrl.slice(comma + 1) : "";
  return {
    id: attachmentId(),
    name,
    size: file.size,
    kind: isImage ? "image" : "file",
    mimeType: file.type || null,
    dataBase64,
    previewUrl: isImage ? dataUrl : null,
  };
}

export function Composer({
  onSend,
  onCancel,
  running,
  sending,
  placeholder = "Message Droid",
  droppedFiles,
  onDroppedFilesConsumed,
}: ComposerProps) {
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [reading, setReading] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const addFilesRef = useRef<(files: File[]) => Promise<void>>(async () => {});
  const busy = running || sending;

  const addFiles = async (incoming: File[]): Promise<void> => {
    if (incoming.length === 0) {
      return;
    }
    setAttachmentError(null);
    setReading(true);
    const added: ChatAttachment[] = [];
    let error: string | null = null;
    let total = attachments.reduce((sum, item) => sum + item.size, 0);
    const slots = Math.max(0, MAX_ATTACHMENTS - attachments.length);
    for (const file of incoming.slice(0, slots)) {
      try {
        const attachment = await fileToAttachment(file);
        if (total + attachment.size > MAX_TOTAL_BYTES) {
          error = "Attachments exceed the 25 MB total limit.";
          break;
        }
        total += attachment.size;
        added.push(attachment);
      } catch (readError) {
        error = readError instanceof Error ? readError.message : "Unable to attach file.";
      }
    }
    if (incoming.length > slots) {
      error = `A message can include up to ${MAX_ATTACHMENTS} attachments.`;
    }
    if (added.length > 0) {
      setAttachments((previous) => [...previous, ...added]);
    }
    if (error !== null) {
      setAttachmentError(error);
    }
    setReading(false);
  };
  addFilesRef.current = addFiles;

  useEffect(() => {
    if (droppedFiles !== undefined && droppedFiles.length > 0) {
      void addFilesRef.current(droppedFiles);
      onDroppedFilesConsumed?.();
    }
  }, [droppedFiles, onDroppedFilesConsumed]);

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
    if ((draft.trim().length === 0 && attachments.length === 0) || busy || reading) {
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
      void addFiles(selected);
    }
    event.target.value = "";
  };

  const handlePaste = (event: ReactClipboardEvent<HTMLTextAreaElement>): void => {
    const pasted = Array.from(event.clipboardData?.files ?? []);
    if (pasted.length > 0) {
      event.preventDefault();
      void addFiles(pasted);
    }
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
      {attachmentError !== null && (
        <p className="composer__error" role="alert">
          {attachmentError}
        </p>
      )}
      <div className={attachments.length > 0 ? "composer__surface composer__surface--with-files" : "composer__surface"}>
        {attachments.length > 0 && (
          <ul className="attachment-list attachment-list--composer" aria-label="Pending attachments">
            {attachments.map((attachment) => (
              <li
                key={attachment.id}
                className={attachment.kind === "image" ? "attachment-chip attachment-chip--image" : "attachment-chip"}
              >
                {attachment.previewUrl ? (
                  <img className="attachment-thumb" src={attachment.previewUrl} alt={attachment.name} />
                ) : (
                  <span className="attachment-chip__kind" aria-hidden="true">
                    <ImageIcon size={18} />
                  </span>
                )}
                <span className="attachment-chip__meta">
                  <span className="attachment-chip__name">{attachment.name}</span>
                  <span className="attachment-chip__size">
                    {attachment.kind === "image" ? "Image" : "File"}
                  </span>
                </span>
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
            disabled={attachments.length >= MAX_ATTACHMENTS}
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
            onPaste={handlePaste}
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
            <button
              type="submit"
              className="composer__send"
              aria-label="Send message"
              disabled={(draft.trim().length === 0 && attachments.length === 0) || reading}
            >
              <SendIcon size={19} />
            </button>
          )}
        </div>
      </div>
      <p className="composer__hint">
        {reading ? "Reading attachments…" : "Enter to send · Shift+Enter for a new line · Ctrl+K to focus · Drop or paste files"}
      </p>
    </form>
  );
}
