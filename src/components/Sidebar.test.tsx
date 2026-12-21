import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { Sidebar } from "./Sidebar";
import type { ChatActionResult } from "../hooks/useChatController";
import type { ConversationSummary } from "../lib/chat/types";

type SidebarProps = ComponentProps<typeof Sidebar>;

const CONVERSATIONS: ConversationSummary[] = [
  {
    id: "conv-alpha",
    title: "Alpha planning",
    preview: "Show me markdown",
    updatedAt: "2026-12-20T09:05:00.000Z",
    pinned: true,
  },
  {
    id: "conv-beta",
    title: "Beta notes",
    preview: "Beta message",
    updatedAt: "2026-12-20T08:02:00.000Z",
  },
  {
    id: "conv-archived",
    title: "Old project",
    preview: "Archived notes",
    updatedAt: "2026-12-18T08:02:00.000Z",
    archived: true,
  },
];

function renderSidebar(overrides: Partial<SidebarProps> = {}) {
  const actions = {
    onClose: vi.fn(),
    onSelectConversation: vi.fn(),
    onNewConversation: vi.fn(),
    onRetryConversations: vi.fn(),
    onRenameConversation: vi.fn(
      async (id: string, title: string): Promise<ChatActionResult> => {
        void id;
        void title;
        return { ok: true };
      },
    ),
    onSetConversationPinned: vi.fn(
      async (id: string, pinned: boolean): Promise<ChatActionResult> => {
        void id;
        void pinned;
        return { ok: true };
      },
    ),
    onSetConversationArchived: vi.fn(
      async (id: string, archived: boolean): Promise<ChatActionResult> => {
        void id;
        void archived;
        return { ok: true };
      },
    ),
    onDeleteConversation: vi.fn(async (id: string): Promise<ChatActionResult> => {
      void id;
      return { ok: true };
    }),
  };
  const props: SidebarProps = {
    open: true,
    isCompact: false,
    conversations: CONVERSATIONS,
    conversationsState: "ready",
    conversationsError: null,
    selectedConversationId: "conv-alpha",
    hostState: { status: "connecting" },
    ...actions,
    ...overrides,
  };
  const view = render(<Sidebar {...props} />);
  return { ...actions, ...view };
}

describe("Sidebar conversation actions", () => {
  it("opens the row menu from the trigger, right-click and keyboard, clamps it and restores focus on Escape", () => {
    renderSidebar();
    const trigger = screen.getByRole("button", { name: "Actions for Alpha planning" });
    fireEvent.click(trigger);

    expect(screen.getByRole("menu", { name: "Actions for Alpha planning" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Rename" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    const row = screen.getByRole("button", { name: /^Alpha planning/ });
    fireEvent.contextMenu(row, { clientX: 9000, clientY: 9000 });
    const menu = screen.getByRole("menu", { name: "Actions for Alpha planning" });
    expect(parseFloat(menu.style.left)).toBeLessThanOrEqual(window.innerWidth - 216 - 8);
    expect(parseFloat(menu.style.top)).toBeLessThanOrEqual(window.innerHeight - 264 - 8);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.keyDown(row, { key: "F10", shiftKey: true });
    expect(screen.getByRole("menu", { name: "Actions for Alpha planning" })).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("commits inline rename on Enter, validates empty values and restores focus", async () => {
    const { onRenameConversation } = renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Actions for Alpha planning" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const input = screen.getByRole("textbox", { name: "Conversation title" });
    expect(input).toHaveValue("Alpha planning");
    expect(input).toHaveFocus();

    fireEvent.change(input, { target: { value: "  Quarterly   plan  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(onRenameConversation).toHaveBeenCalledWith("conv-alpha", "Quarterly plan"),
    );
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Conversation title" })).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Actions for Alpha planning" })).toHaveFocus(),
    );
    expect(screen.getByRole("button", { name: /^Alpha planning/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Actions for Alpha planning" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const secondInput = screen.getByRole("textbox", { name: "Conversation title" });
    fireEvent.change(secondInput, { target: { value: "   " } });
    fireEvent.keyDown(secondInput, { key: "Enter" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Conversation title cannot be empty.",
    );
    expect(onRenameConversation).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("textbox", { name: "Conversation title" })).toBeInTheDocument();

    fireEvent.keyDown(secondInput, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Conversation title" })).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Actions for Alpha planning" })).toHaveFocus(),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("commits inline rename on blur", async () => {
    const onRenameConversation = vi.fn(
      async (): Promise<ChatActionResult> => ({ ok: true }),
    );
    renderSidebar({ onRenameConversation });
    fireEvent.click(screen.getByRole("button", { name: "Actions for Alpha planning" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const input = screen.getByRole("textbox", { name: "Conversation title" });
    fireEvent.change(input, { target: { value: "Blurred title" } });
    fireEvent.blur(input);
    await waitFor(() =>
      expect(onRenameConversation).toHaveBeenCalledWith("conv-alpha", "Blurred title"),
    );
  });

  it("keeps the rename field open and surfaces host rename errors", async () => {
    const onRenameConversation = vi.fn(
      async (): Promise<ChatActionResult> => ({ ok: false, error: "Host rejected rename" }),
    );
    renderSidebar({ onRenameConversation });
    fireEvent.click(screen.getByRole("button", { name: "Actions for Alpha planning" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    const input = screen.getByRole("textbox", { name: "Conversation title" });
    fireEvent.change(input, { target: { value: "Rejected title" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Host rejected rename");
    expect(screen.getByRole("textbox", { name: "Conversation title" })).toBeInTheDocument();
  });

  it("pins, unpins, archives and unarchives through the accessible row menu", async () => {
    const { onSetConversationPinned, onSetConversationArchived } = renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Actions for Beta notes" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Pin" }));
    await waitFor(() =>
      expect(onSetConversationPinned).toHaveBeenCalledWith("conv-beta", true),
    );
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Actions for Alpha planning" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Unpin" }));
    await waitFor(() =>
      expect(onSetConversationPinned).toHaveBeenCalledWith("conv-alpha", false),
    );
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Actions for Beta notes" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive" }));
    await waitFor(() =>
      expect(onSetConversationArchived).toHaveBeenCalledWith("conv-beta", true),
    );
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    const archivedToggle = screen.getByRole("button", { name: /Archived/ });
    expect(archivedToggle).toHaveAttribute("aria-expanded", "false");
    expect(archivedToggle).toHaveTextContent("1");
    expect(screen.queryByRole("button", { name: /^Old project/ })).not.toBeInTheDocument();
    fireEvent.click(archivedToggle);
    expect(archivedToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: /^Old project/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Actions for Old project" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Unarchive" }));
    await waitFor(() =>
      expect(onSetConversationArchived).toHaveBeenCalledWith("conv-archived", false),
    );
  });

  it("requires explicit delete confirmation and keeps the conversation on cancel", async () => {
    const { onDeleteConversation, onSelectConversation } = renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Actions for Beta notes" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));

    const dialog = screen.getByRole("alertdialog", { name: "Confirm delete conversation" });
    expect(within(dialog).getByText("Delete this chat permanently?")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("menuitem", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onDeleteConversation).not.toHaveBeenCalled();
    expect(screen.getByRole("menu", { name: "Actions for Beta notes" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    const confirmDialog = screen.getByRole("alertdialog", {
      name: "Confirm delete conversation",
    });
    fireEvent.click(within(confirmDialog).getByRole("menuitem", { name: "Delete" }));
    await waitFor(() =>
      expect(onDeleteConversation).toHaveBeenCalledWith("conv-beta"),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onSelectConversation).not.toHaveBeenCalled();
  });

  it("shows row action failures without dismissing the menu and allows retry", async () => {
    const onSetConversationPinned = vi.fn(
      async (id: string, pinned: boolean): Promise<ChatActionResult> => {
        void id;
        void pinned;
        return { ok: true };
      },
    );
    onSetConversationPinned
      .mockResolvedValueOnce({ ok: false, error: "Pin failed" })
      .mockResolvedValueOnce({ ok: true });
    renderSidebar({ onSetConversationPinned });
    fireEvent.click(screen.getByRole("button", { name: "Actions for Beta notes" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Pin" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Pin failed");
    expect(screen.getByRole("menu", { name: "Actions for Beta notes" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitem", { name: "Pin" }));
    await waitFor(() => expect(onSetConversationPinned).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("resizes the sidebar by keyboard and pointer within bounds and hides the handle in compact mode", () => {
    const onSidebarWidthChange = vi.fn();
    const onSidebarWidthCommit = vi.fn();
    const { unmount } = renderSidebar({
      sidebarWidth: 264,
      onSidebarWidthChange,
      onSidebarWidthCommit,
    });
    const handle = screen.getByRole("separator", { name: "Resize sidebar" });
    expect(handle).toHaveAttribute("aria-valuenow", "264");
    expect(handle).toHaveAttribute("aria-valuemin", "220");
    expect(handle).toHaveAttribute("aria-valuemax", "360");

    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(onSidebarWidthChange).toHaveBeenLastCalledWith(276);
    expect(onSidebarWidthCommit).toHaveBeenLastCalledWith(276);
    expect(handle).toHaveAttribute("aria-valuenow", "276");

    for (let step = 0; step < 12; step += 1) {
      fireEvent.keyDown(handle, { key: "ArrowLeft" });
    }
    expect(handle).toHaveAttribute("aria-valuenow", "220");
    expect(onSidebarWidthChange).toHaveBeenLastCalledWith(220);
    expect(onSidebarWidthCommit).toHaveBeenLastCalledWith(220);

    act(() => {
      handle.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 220 }));
    });
    act(() => {
      window.dispatchEvent(new MouseEvent("pointermove", { clientX: 310 }));
    });
    expect(onSidebarWidthChange).toHaveBeenLastCalledWith(310);
    act(() => {
      window.dispatchEvent(new MouseEvent("pointerup", { clientX: 500 }));
    });
    expect(onSidebarWidthChange).toHaveBeenLastCalledWith(360);
    expect(onSidebarWidthCommit).toHaveBeenLastCalledWith(360);
    expect(handle).toHaveAttribute("aria-valuenow", "360");
    unmount();

    renderSidebar({ isCompact: true, onSidebarWidthChange, onSidebarWidthCommit });
    expect(screen.queryByRole("separator", { name: "Resize sidebar" })).not.toBeInTheDocument();
  });

  it("groups pinned and recent conversations, filters them and keeps archived rows separate", () => {
    renderSidebar();
    const pinnedHeading = screen.getByRole("heading", { level: 2, name: "Pinned" });
    const recentHeading = screen.getByRole("heading", { level: 2, name: "Recent" });
    expect(pinnedHeading.compareDocumentPosition(recentHeading)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(screen.getByRole("button", { name: /^Alpha planning/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Beta notes/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Old project/ })).not.toBeInTheDocument();

    const search = screen.getByRole("searchbox", { name: "Find a chat" });
    fireEvent.change(search, { target: { value: "beta" } });
    expect(screen.getByRole("button", { name: /^Beta notes/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Alpha planning/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Archived/ })).not.toBeInTheDocument();
  });
});
