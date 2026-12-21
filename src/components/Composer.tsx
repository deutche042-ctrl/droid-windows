import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChangeEvent, ClipboardEvent as ReactClipboardEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import { CloseIcon, ImageIcon, PaperclipIcon, SendIcon, StopIcon } from "./Icons";
import type { ChatAttachment, SendResult } from "../lib/chat/types";

interface ComposerProps {
  onSend: (text: string, attachments: ChatAttachment[]) => Promise<SendResult>;
  onCancel: () => void | Promise<void>;
  running: boolean;
  sending: boolean;
  /** True while the user holds desktop control; sending is blocked until they return it. */
  suspended?: boolean;
  placeholder?: string;
  /** Key used to keep an independent draft and attachment list per conversation. */
  draftKey?: string;
  droppedFiles?: File[];
  onDroppedFilesConsumed?: () => void;
}

interface DraftState {
  draft: string;
  attachments: ChatAttachment[];
}

const EMPTY_DRAFT: DraftState = { draft: "", attachments: [] };
const COMPOSER_MIN_HEIGHT = 52;
const COMPOSER_MAX_HEIGHT = 168;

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
  suspended = false,
  placeholder = "Message Droid",
  draftKey = "default",
  droppedFiles,
  onDroppedFilesConsumed,
}: ComposerProps) {
  // The ref is the synchronous source of truth so queued attachment batches
  // and in-flight sends always observe the latest draft state; React state
  // mirrors it for rendering.
  const storeRef = useRef<Record<string, DraftState>>({});
  const [store, setStore] = useState<Record<string, DraftState>>(storeRef.current);
  const [readingCount, setReadingCount] = useState(0);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const addFilesRef = useRef<(files: File[]) => Promise<void>>(async () => {});
  const fileQueueRef = useRef<Promise<void>>(Promise.resolve());
  const busy = running || sending;
  const reading = readingCount > 0;

  const currentEntry = store[draftKey] ?? EMPTY_DRAFT;
  const draft = currentEntry.draft;
  const attachments = currentEntry.attachments;

  const commitStore = useCallback((next: Record<string, DraftState>): void => {
    storeRef.current = next;
    setStore(next);
  }, []);

  const updateEntry = useCallback(
    (key: string, updater: (entry: DraftState) => DraftState): void => {
      const current = storeRef.current[key] ?? EMPTY_DRAFT;
      const updated = updater(current);
      if (updated === current) {
        return;
      }
      commitStore({ ...storeRef.current, [key]: updated });
    },
    [commitStore],
  );

  const processFiles = useCallback(
    async (key: string, incoming: File[]): Promise<void> => {
      if (incoming.length === 0) {
        return;
      }
      setAttachmentError(null);
      setReadingCount((count) => count + 1);
      let error: string | null = null;
      try {
        const entry = storeRef.current[key] ?? EMPTY_DRAFT;
        const slots = Math.max(0, MAX_ATTACHMENTS - entry.attachments.length);
        if (incoming.length > slots) {
          error = `A message can include up to ${MAX_ATTACHMENTS} attachments.`;
        }
        let total = entry.attachments.reduce((sum, item) => sum + item.size, 0);
        const selected: File[] = [];
        for (const file of incoming.slice(0, slots)) {
          if (total + file.size > MAX_TOTAL_BYTES) {
            error = "Attachments exceed the 25 MB total limit.";
            break;
          }
          total += file.size;
          selected.push(file);
        }
        const added: ChatAttachment[] = [];
        for (const file of selected) {
          try {
            added.push(await fileToAttachment(file));
          } catch (readError) {
            error = readError instanceof Error ? readError.message : "Unable to attach file.";
          }
        }
        if (added.length > 0) {
          updateEntry(key, (current) => ({
            ...current,
            attachments: [...current.attachments, ...added],
          }));
        }
        if (error !== null) {
          setAttachmentError(error);
        }
      } finally {
        setReadingCount((count) => Math.max(0, count - 1));
      }
    },
    [updateEntry],
  );

  const addFiles = useCallback(
    (incoming: File[]): Promise<void> => {
      if (incoming.length === 0) {
        return Promise.resolve();
      }
      // Capture the target conversation when the batch is requested and run
      // batches one after another so limits and chips never race.
      const key = draftKey;
      const task = fileQueueRef.current.then(() => processFiles(key, incoming));
      fileQueueRef.current = task.catch(() => undefined);
      return task;
    },
    [draftKey, processFiles],
  );
  addFilesRef.current = addFiles;

  useEffect(() => {
    if (droppedFiles !== undefined && droppedFiles.length > 0) {
      void addFilesRef.current(droppedFiles);
      onDroppedFilesConsumed?.();
    }
  }, [droppedFiles, onDroppedFilesConsumed]);

  const resizeTextarea = useCallback((): void => {
    const textarea = textareaRef.current;
    if (textarea === null) {
      return;
    }
    textarea.style.height = "auto";
    const nextHeight = Math.min(
      Math.max(textarea.scrollHeight, COMPOSER_MIN_HEIGHT),
      COMPOSER_MAX_HEIGHT,
    );
    textarea.style.height = `${nextHeight}px`;
  }, []);

  useLayoutEffect(() => {
    resizeTextarea();
  }, [draft, draftKey, resizeTextarea]);

  useEffect(() => {
    window.addEventListener("resize", resizeTextarea);
    return () => window.removeEventListener("resize", resizeTextarea);
  }, [resizeTextarea]);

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
    const key = draftKey;
    const entry = storeRef.current[key] ?? EMPTY_DRAFT;
    if (
      suspended ||
      (entry.draft.trim().length === 0 && entry.attachments.length === 0) ||
      busy ||
      reading
    ) {
      return;
    }
    const text = entry.draft.trim();
    const submittedDraft = entry.draft;
    const files = entry.attachments.slice();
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
    updateEntry(key, (current) => {
      const nextDraft = current.draft === submittedDraft ? "" : current.draft;
      const sameFiles =
        current.attachments.length === files.length &&
        current.attachments.every((attachment, index) => attachment.id === files[index]?.id);
      const nextAttachments = sameFiles ? [] : current.attachments;
      if (nextDraft === current.draft && nextAttachments === current.attachments) {
        return current;
      }
      return { draft: nextDraft, attachments: nextAttachments };
    });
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
    const key = draftKey;
    updateEntry(key, (current) => ({
      ...current,
      attachments: current.attachments.filter((attachment) => attachment.id !== id),
    }));
  };

  return (
    <form
      className="composer composer--enter"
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
            title="Attach files (up to 10 files, 25 MB total)"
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
            onChange={(event) => {
              const value = event.target.value;
              updateEntry(draftKey, (current) => ({ ...current, draft: value }));
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={placeholder}
            rows={1}
            aria-label={placeholder}
            aria-busy={busy}
          />
          {busy ? (
            <button
              type="button"
              className="composer__stop"
              aria-label="Stop generating"
              title="Stop generating"
              onClick={() => void onCancel()}
            >
              <StopIcon size={18} />
            </button>
          ) : (
            <button
              type="submit"
              className="composer__send"
              aria-label="Send message"
              title={suspended ? "Return control to send" : "Send message (Enter)"}
              disabled={
                suspended ||
                (draft.trim().length === 0 && attachments.length === 0) ||
                reading
              }
            >
              <SendIcon size={19} />
            </button>
          )}
        </div>
      </div>
      <p className="composer__hint">
        {reading
          ? "Reading attachments…"
          : suspended
            ? "Desktop control is taken by the user. Return control to send."
            : busy
              ? "Droid is working… press Stop to cancel"
              : "Enter to send · Shift+Enter for a new line · Ctrl+K to focus · Drop or paste files"}
      </p>
    </form>
  );
}
