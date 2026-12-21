import { describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { Composer } from "./Composer";
import type { ChatAttachment, SendResult } from "../lib/chat/types";

type SendHandler = (text: string, attachments: ChatAttachment[]) => Promise<SendResult>;

function renderComposer(overrides: Partial<{
  onSend: Mock<SendHandler>;
  onCancel: Mock<() => void>;
  running: boolean;
  sending: boolean;
  suspended: boolean;
}> = {}) {
  const onSend = overrides.onSend ?? vi.fn<SendHandler>(async () => ({ ok: true }));
  const onCancel = overrides.onCancel ?? vi.fn<() => void>();
  const utils = render(
    <Composer
      onSend={onSend}
      onCancel={onCancel}
      running={overrides.running ?? false}
      sending={overrides.sending ?? false}
      suspended={overrides.suspended ?? false}
    />,
  );
  return { ...utils, onSend, onCancel };
}

function fileWithSize(name: string, type: string, size: number): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("Composer", () => {
  it("attaches files with their bytes and sends text plus attachments", async () => {
    const { onSend } = renderComposer();
    const input = screen.getByLabelText("Choose files to attach");
    const file = new File(["hello attachment"], "notes.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText("notes.txt")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Pending attachments" })).toBeInTheDocument();

    const textarea = screen.getByLabelText("Message Droid");
    fireEvent.change(textarea, { target: { value: "  check this  " } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    const [text, attachments] = onSend.mock.calls[0] ?? [];
    expect(text).toBe("check this");
    expect(attachments).toHaveLength(1);
    expect(attachments?.[0]).toMatchObject({
      name: "notes.txt",
      kind: "file",
      mimeType: "text/plain",
      size: file.size,
    });
    expect(typeof attachments?.[0]?.dataBase64).toBe("string");
    expect((attachments?.[0]?.dataBase64 ?? "").length).toBeGreaterThan(0);

    await waitFor(() => expect(textarea).toHaveValue(""));
    expect(screen.queryByRole("list", { name: "Pending attachments" })).not.toBeInTheDocument();
  });

  it("pastes an image as an image attachment with a preview", async () => {
    renderComposer();
    const textarea = screen.getByLabelText("Message Droid");
    const image = new File([new Uint8Array([137, 80, 78, 71])], "pixel.png", { type: "image/png" });
    fireEvent.paste(textarea, { clipboardData: { files: [image] } });

    const preview = await screen.findByRole("img", { name: "pixel.png" });
    expect(preview).toHaveAttribute("src", expect.stringContaining("data:image/png"));
    expect(screen.getByText("Image")).toBeInTheDocument();
  });

  it("removes a pending attachment before sending", async () => {
    renderComposer();
    const input = screen.getByLabelText("Choose files to attach");
    fireEvent.change(input, {
      target: { files: [new File(["one"], "one.txt", { type: "text/plain" })] },
    });
    await screen.findByText("one.txt");
    fireEvent.click(screen.getByRole("button", { name: "Remove one.txt" }));
    expect(screen.queryByText("one.txt")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  });

  it("rejects unsupported image formats and files over 10 MB", async () => {
    renderComposer();
    const input = screen.getByLabelText("Choose files to attach");
    fireEvent.change(input, {
      target: { files: [new File(["x"], "scan.bmp", { type: "image/bmp" })] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "scan.bmp is an unsupported image format",
    );

    fireEvent.change(input, {
      target: { files: [fileWithSize("huge.bin", "application/octet-stream", 11 * 1024 * 1024)] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "huge.bin exceeds the 10 MB attachment limit",
    );
    expect(screen.queryByRole("list", { name: "Pending attachments" })).not.toBeInTheDocument();
  });

  it("enforces the 25 MB total attachment budget", async () => {
    renderComposer();
    const input = screen.getByLabelText("Choose files to attach");
    const files = [
      fileWithSize("a.bin", "application/octet-stream", 9 * 1024 * 1024),
      fileWithSize("b.bin", "application/octet-stream", 9 * 1024 * 1024),
      fileWithSize("c.bin", "application/octet-stream", 9 * 1024 * 1024),
    ];
    fireEvent.change(input, { target: { files } });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Attachments exceed the 25 MB total limit",
    );
    const pending = screen.getByRole("list", { name: "Pending attachments" });
    expect(pending.children).toHaveLength(2);
  });

  it("sends on Enter, preserves the draft on failure, and ignores Shift+Enter", async () => {
    const onSend = vi.fn<SendHandler>(async () => ({ ok: false, error: "host unavailable" }));
    renderComposer({ onSend });
    const textarea = screen.getByLabelText("Message Droid");
    fireEvent.change(textarea, { target: { value: "keep me" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.keyDown(textarea, { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toBe("keep me");
    expect(textarea).toHaveValue("keep me");
  });

  it("clears a successfully sent draft and supports Ctrl+K focus", async () => {
    const { onSend } = renderComposer();
    const textarea = screen.getByLabelText("Message Droid");
    fireEvent.change(textarea, { target: { value: "hello" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(textarea).toHaveValue(""));

    textarea.blur();
    expect(document.activeElement).not.toBe(textarea);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(document.activeElement).toBe(textarea);
  });

  it("blocks sending while the user holds desktop control", () => {
    const { onSend } = renderComposer({ suspended: true });
    const textarea = screen.getByLabelText("Message Droid");
    fireEvent.change(textarea, { target: { value: "hold on" } });
    const send = screen.getByRole("button", { name: "Send message" });
    expect(send).toBeDisabled();
    expect(send).toHaveAttribute("title", "Return control to send");
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea).toHaveValue("hold on");
    expect(
      screen.getByText("Desktop control is taken by the user. Return control to send."),
    ).toBeInTheDocument();
  });

  it("shows Stop generating while busy and calls onCancel", () => {
    const onCancel = vi.fn<() => void>();
    renderComposer({ running: true, onCancel });
    expect(screen.queryByRole("button", { name: "Send message" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop generating" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Message Droid")).toHaveAttribute("aria-busy", "true");
  });
});

function renderDraftComposer(overrides: Partial<ComponentProps<typeof Composer>> = {}) {
  const onSend = vi.fn(
    async (text: string, attachments: ChatAttachment[]): Promise<SendResult> => {
      void text;
      void attachments;
      return { ok: true };
    },
  );
  const onCancel = vi.fn();
  const props: ComponentProps<typeof Composer> = {
    onSend,
    onCancel,
    running: false,
    sending: false,
    draftKey: "conv-a",
    ...overrides,
  };
  const view = render(<Composer {...props} />);
  return { onSend, onCancel, props, ...view };
}

describe("Composer drafts, attachments and sizing", () => {
  it("keeps independent drafts and attachments per conversation", async () => {
    const { rerender, props } = renderDraftComposer();
    const textarea = screen.getByRole("textbox", { name: "Message Droid" });

    fireEvent.change(textarea, { target: { value: "Draft for alpha" } });
    fireEvent.change(screen.getByLabelText("Choose files to attach"), {
      target: { files: [new File(["alpha"], "alpha.txt", { type: "text/plain" })] },
    });
    expect(await screen.findByText("alpha.txt")).toBeInTheDocument();

    rerender(<Composer {...props} draftKey="conv-b" />);
    expect(textarea).toHaveValue("");
    expect(screen.queryByText("alpha.txt")).not.toBeInTheDocument();
    fireEvent.change(textarea, { target: { value: "Draft for beta" } });

    rerender(<Composer {...props} draftKey="conv-a" />);
    expect(textarea).toHaveValue("Draft for alpha");
    expect(screen.getByText("alpha.txt")).toBeInTheDocument();

    rerender(<Composer {...props} draftKey="conv-b" />);
    expect(textarea).toHaveValue("Draft for beta");
  });

  it("merges rapid attachment batches without dropping earlier chips", async () => {
    renderDraftComposer();
    const fileInput = screen.getByLabelText("Choose files to attach");

    fireEvent.change(fileInput, {
      target: { files: [new File(["one"], "first.txt", { type: "text/plain" })] },
    });
    fireEvent.change(fileInput, {
      target: { files: [new File(["two"], "second.txt", { type: "text/plain" })] },
    });

    expect(await screen.findByText("first.txt")).toBeInTheDocument();
    expect(await screen.findByText("second.txt")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("attaches pasted and dropped files and enforces the per-message limit", async () => {
    const onDroppedFilesConsumed = vi.fn();
    const { rerender, props } = renderDraftComposer();
    const textarea = screen.getByRole("textbox", { name: "Message Droid" });

    fireEvent.paste(textarea, {
      clipboardData: { files: [new File(["clip"], "pasted.txt", { type: "text/plain" })] },
    });
    expect(await screen.findByText("pasted.txt")).toBeInTheDocument();

    const dropped = new File(["drop"], "dropped.txt", { type: "text/plain" });
    rerender(
      <Composer
        {...props}
        droppedFiles={[dropped]}
        onDroppedFilesConsumed={onDroppedFilesConsumed}
      />,
    );
    expect(await screen.findByText("dropped.txt")).toBeInTheDocument();
    expect(onDroppedFilesConsumed).toHaveBeenCalled();

    const many = Array.from(
      { length: 9 },
      (_, index) => new File(["x"], `extra-${index}.txt`, { type: "text/plain" }),
    );
    fireEvent.change(screen.getByLabelText("Choose files to attach"), { target: { files: many } });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A message can include up to 10 attachments.",
    );
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(10));
    expect(screen.queryByText("extra-8.txt")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Attach files" })).toBeDisabled();
  });

  it("resizes the textarea at layout time, clamps growth and recomputes on window resize", () => {
    renderDraftComposer();
    const textarea = screen.getByRole("textbox", {
      name: "Message Droid",
    }) as HTMLTextAreaElement;
    expect(textarea.style.height).toBe("52px");

    let scrollHeight = 84;
    Object.defineProperty(textarea, "scrollHeight", {
      configurable: true,
      get: () => scrollHeight,
    });
    fireEvent.change(textarea, { target: { value: "two lines\nof text" } });
    expect(textarea.style.height).toBe("84px");

    scrollHeight = 260;
    fireEvent.change(textarea, { target: { value: "lots\nof\nlines\nhere" } });
    expect(textarea.style.height).toBe("168px");

    scrollHeight = 96;
    fireEvent(window, new Event("resize"));
    expect(textarea.style.height).toBe("96px");
  });

  it("clears only the submitted conversation after a successful send", async () => {
    const { onSend, rerender, props } = renderDraftComposer();
    const textarea = screen.getByRole("textbox", { name: "Message Droid" });
    fireEvent.change(textarea, { target: { value: "Send alpha draft" } });
    rerender(<Composer {...props} draftKey="conv-b" />);
    fireEvent.change(textarea, { target: { value: "Keep beta draft" } });
    rerender(<Composer {...props} draftKey="conv-a" />);
    expect(textarea).toHaveValue("Send alpha draft");

    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("Send alpha draft", []));
    await waitFor(() => expect(textarea).toHaveValue(""));

    rerender(<Composer {...props} draftKey="conv-b" />);
    expect(textarea).toHaveValue("Keep beta draft");
  });
});
