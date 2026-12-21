import { useEffect, useMemo, useRef, useState } from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from "react";
import { Dash } from "./Dash";
import {
  ArchiveIcon,
  ChevronDownIcon,
  EditIcon,
  MoreIcon,
  PinIcon,
  PlusIcon,
  RetryIcon,
  SearchIcon,
  SettingsIcon,
  TrashIcon,
} from "./Icons";
import { formatRelativeTime, sortConversations } from "../lib/chat/format";
import type { ConversationSummary } from "../lib/chat/types";
import type { AppInfo, HealthStatus } from "../lib/ipc";
import type { ChatActionResult, LoadState } from "../hooks/useChatController";

export type HostConnectionState =
  | { status: "connecting" }
  | { status: "ready"; appInfo: AppInfo; health: HealthStatus }
  | { status: "error"; message: string };

interface SidebarProps {
  open: boolean;
  isCompact: boolean;
  onClose: () => void;
  conversations: ConversationSummary[];
  conversationsState: LoadState;
  conversationsError: string | null;
  selectedConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onRetryConversations: () => void;
  onRenameConversation: (id: string, title: string) => Promise<ChatActionResult>;
  onSetConversationPinned: (id: string, pinned: boolean) => Promise<ChatActionResult>;
  onSetConversationArchived: (id: string, archived: boolean) => Promise<ChatActionResult>;
  onDeleteConversation: (id: string) => Promise<ChatActionResult>;
  onOpenProvider?: () => void;
  onOpenSettings?: () => void;
  providerButtonRef?: RefObject<HTMLButtonElement | null>;
  settingsButtonRef?: RefObject<HTMLButtonElement | null>;
  hostState: HostConnectionState;
  openerRef?: RefObject<HTMLElement | null>;
  sidebarWidth?: number;
  onSidebarWidthChange?: (width: number) => void;
  onSidebarWidthCommit?: (width: number) => void;
}

interface RowMenuState {
  conversationId: string;
  x: number;
  y: number;
  confirmDelete: boolean;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

const MENU_WIDTH = 216;
const MENU_HEIGHT = 264;

function clampMenuPosition(x: number, y: number): { x: number; y: number } {
  const viewportWidth = typeof window === "undefined" ? 1024 : window.innerWidth;
  const viewportHeight = typeof window === "undefined" ? 768 : window.innerHeight;
  return {
    x: Math.max(8, Math.min(x, Math.max(8, viewportWidth - MENU_WIDTH - 8))),
    y: Math.max(8, Math.min(y, Math.max(8, viewportHeight - MENU_HEIGHT - 8))),
  };
}

export function Sidebar({
  open,
  isCompact,
  onClose,
  conversations,
  conversationsState,
  conversationsError,
  selectedConversationId,
  onSelectConversation,
  onNewConversation,
  onRetryConversations,
  onRenameConversation,
  onSetConversationPinned,
  onSetConversationArchived,
  onDeleteConversation,
  onOpenProvider,
  onOpenSettings,
  providerButtonRef,
  settingsButtonRef,
  hostState,
  openerRef,
  sidebarWidth,
  onSidebarWidthChange,
  onSidebarWidthCommit,
}: SidebarProps) {
  const sidebarRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const renamePendingRef = useRef(false);
  const renameCancelRef = useRef(false);
  const restoreTriggerRef = useRef<string | null>(null);
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState<RowMenuState | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [liveWidth, setLiveWidth] = useState(sidebarWidth ?? 264);
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    if (sidebarWidth !== undefined) {
      setLiveWidth(sidebarWidth);
    }
  }, [sidebarWidth]);

  const commitWidth = (next: number): void => {
    const clamped = Math.round(Math.min(360, Math.max(220, next)));
    setLiveWidth(clamped);
    onSidebarWidthChange?.(clamped);
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = liveWidth;
    setResizing(true);
    const handleMove = (moveEvent: PointerEvent): void => {
      commitWidth(startWidth + (moveEvent.clientX - startX));
    };
    const handleUp = (upEvent: PointerEvent): void => {
      const finalWidth = Math.round(
        Math.min(360, Math.max(220, startWidth + (upEvent.clientX - startX))),
      );
      commitWidth(finalWidth);
      onSidebarWidthCommit?.(finalWidth);
      setResizing(false);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  const resizeWithKeyboard = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const delta = event.key === "ArrowLeft" ? -12 : event.key === "ArrowRight" ? 12 : 0;
    if (delta === 0) {
      return;
    }
    event.preventDefault();
    const next = Math.round(Math.min(360, Math.max(220, liveWidth + delta)));
    commitWidth(next);
    onSidebarWidthCommit?.(next);
  };

  useEffect(() => {
    if (!isCompact || !open) {
      return undefined;
    }
    const node = sidebarRef.current;
    if (node === null) {
      return undefined;
    }
    const getFocusable = (): HTMLElement[] =>
      Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    const opener = openerRef?.current;
    const first = getFocusable()[0];
    first?.focus();

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Tab") {
        return;
      }
      const items = getFocusable();
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (firstItem === undefined || lastItem === undefined) {
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey && (active === firstItem || active === node)) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && active === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };

    node.addEventListener("keydown", handleKeyDown);
    return () => {
      node.removeEventListener("keydown", handleKeyDown);
      if (opener !== null && opener !== undefined) {
        opener.focus();
      }
    };
  }, [isCompact, open, openerRef]);

  useEffect(() => {
    if (menu === null) {
      return undefined;
    }
    const firstItem = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    firstItem?.focus();

    const handlePointer = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      if (menuRef.current?.contains(target) === true) {
        return;
      }
      if (target.closest(`[data-conversation-menu-trigger="${menu.conversationId}"]`) !== null) {
        return;
      }
      setMenu(null);
      setActionError(null);
    };
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const conversationId = menu.conversationId;
      setMenu(null);
      setActionError(null);
      const trigger = sidebarRef.current?.querySelector<HTMLElement>(
        `[data-conversation-menu-trigger="${conversationId}"]`,
      );
      trigger?.focus();
    };
    const closeOnViewportChange = (): void => {
      setMenu(null);
    };
    document.addEventListener("pointerdown", handlePointer, true);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", closeOnViewportChange);
    window.addEventListener("scroll", closeOnViewportChange, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointer, true);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", closeOnViewportChange);
      window.removeEventListener("scroll", closeOnViewportChange, true);
    };
  }, [menu]);

  useEffect(() => {
    if (renamingId === null) {
      const restoreId = restoreTriggerRef.current;
      if (restoreId === null) {
        return;
      }
      restoreTriggerRef.current = null;
      sidebarRef.current
        ?.querySelector<HTMLElement>(`[data-conversation-menu-trigger="${restoreId}"]`)
        ?.focus();
      return;
    }
    const input = renameInputRef.current;
    if (input !== null) {
      input.focus();
      input.select();
    }
  }, [renamingId]);

  const normalizedQuery = query.trim().toLowerCase();
  const visible = useMemo(() => {
    const sorted = sortConversations(conversations);
    if (normalizedQuery.length === 0) {
      return sorted;
    }
    return sorted.filter((conversation) => {
      return (
        conversation.title.toLowerCase().includes(normalizedQuery) ||
        conversation.preview.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [conversations, normalizedQuery]);

  const activeConversations = visible.filter((conversation) => conversation.archived !== true);
  const archivedConversations = visible.filter((conversation) => conversation.archived === true);
  const pinned = activeConversations.filter((conversation) => conversation.pinned === true);
  const recent = activeConversations.filter((conversation) => conversation.pinned !== true);

  const focusRowTrigger = (conversationId: string): void => {
    sidebarRef.current
      ?.querySelector<HTMLElement>(`[data-conversation-menu-trigger="${conversationId}"]`)
      ?.focus();
  };

  const closeMenu = (restoreFocus: boolean): void => {
    const id = menu?.conversationId ?? null;
    setMenu(null);
    setActionError(null);
    if (restoreFocus && id !== null) {
      focusRowTrigger(id);
    }
  };

  const openMenuAt = (conversation: ConversationSummary, x: number, y: number): void => {
    const clamped = clampMenuPosition(x, y);
    setActionError(null);
    setRenamingId(null);
    setMenu({ conversationId: conversation.id, x: clamped.x, y: clamped.y, confirmDelete: false });
  };

  const openMenuFromTrigger = (
    conversation: ConversationSummary,
    trigger: HTMLElement,
  ): void => {
    const rect = trigger.getBoundingClientRect();
    openMenuAt(conversation, rect.right - MENU_WIDTH, rect.bottom + 4);
  };

  const startRename = (conversation: ConversationSummary): void => {
    renameCancelRef.current = false;
    setMenu(null);
    setActionError(null);
    setRenameValue(conversation.title);
    setRenamingId(conversation.id);
  };

  const commitRename = async (
    conversation: ConversationSummary,
    restoreFocus: boolean,
  ): Promise<void> => {
    if (renamePendingRef.current) {
      return;
    }
    const value = renameValue.trim().replace(/\s+/g, " ");
    if (value.length === 0) {
      setActionError("Conversation title cannot be empty.");
      return;
    }
    if (value === conversation.title) {
      if (restoreFocus) {
        restoreTriggerRef.current = conversation.id;
      }
      setRenamingId(null);
      setActionError(null);
      return;
    }
    renamePendingRef.current = true;
    try {
      const result = await onRenameConversation(conversation.id, value);
      if (!result.ok) {
        setActionError(result.error);
        return;
      }
      if (restoreFocus) {
        restoreTriggerRef.current = conversation.id;
      }
      setRenamingId(null);
      setActionError(null);
    } finally {
      renamePendingRef.current = false;
    }
  };

  const runMenuAction = async (action: () => Promise<ChatActionResult>): Promise<void> => {
    const conversationId = menu?.conversationId ?? null;
    setActionError(null);
    const result = await action();
    if (!result.ok) {
      setActionError(result.error);
      return;
    }
    setMenu(null);
    if (conversationId !== null) {
      focusRowTrigger(conversationId);
    }
  };

  const menuConversation =
    menu === null ? undefined : conversations.find((item) => item.id === menu.conversationId);

  const renderRow = (conversation: ConversationSummary) => {
    const selected = conversation.id === selectedConversationId;
    const isRenaming = renamingId === conversation.id;
    const isMenuOpen = menu?.conversationId === conversation.id;
    const triggerId = `conversation-menu-trigger-${conversation.id}`;
    return (
      <li
        key={conversation.id}
        className={`conversation-item${selected ? " conversation-item--selected" : ""}${
          conversation.archived === true ? " conversation-item--archived" : ""
        }`}
      >
        {isRenaming ? (
          <div className="conversation-row conversation-row--selected conversation-row--renaming">
            <input
              ref={renameInputRef}
              className="conversation-row__rename"
              value={renameValue}
              maxLength={80}
              aria-label="Conversation title"
              onChange={(event) => setRenameValue(event.target.value)}
              onKeyDown={(event: ReactKeyboardEvent<HTMLInputElement>) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void commitRename(conversation, true);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  renameCancelRef.current = true;
                  restoreTriggerRef.current = conversation.id;
                  setRenamingId(null);
                  setActionError(null);
                }
              }}
              onBlur={() => {
                if (renameCancelRef.current) {
                  renameCancelRef.current = false;
                  return;
                }
                if (renamingId === conversation.id) {
                  void commitRename(conversation, false);
                }
              }}
            />
          </div>
        ) : (
          <button
            type="button"
            className={selected ? "conversation-row conversation-row--selected" : "conversation-row"}
            aria-current={selected ? "true" : undefined}
            onClick={() => onSelectConversation(conversation.id)}
            onContextMenu={(event: ReactMouseEvent<HTMLButtonElement>) => {
              event.preventDefault();
              openMenuAt(conversation, event.clientX, event.clientY);
            }}
            onKeyDown={(event: ReactKeyboardEvent<HTMLButtonElement>) => {
              if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                event.preventDefault();
                const rect = event.currentTarget.getBoundingClientRect();
                openMenuAt(conversation, rect.right - MENU_WIDTH, rect.bottom + 4);
              }
            }}
          >
            <span className="conversation-row__title">{conversation.title}</span>
            <span className="conversation-row__time">{formatRelativeTime(conversation.updatedAt)}</span>
            <span className="conversation-row__meta">
              <span className="conversation-row__preview">{conversation.preview}</span>
              {conversation.needsYou === true && <span className="conversation-row__badge">Needs you</span>}
            </span>
          </button>
        )}
        {!isRenaming && (
          <button
            type="button"
            className="conversation-row__menu-trigger"
            aria-label={`Actions for ${conversation.title}`}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            aria-controls={isMenuOpen ? "conversation-row-menu" : undefined}
            data-conversation-menu-trigger={conversation.id}
            onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
              event.stopPropagation();
              if (isMenuOpen) {
                closeMenu(true);
              } else {
                openMenuFromTrigger(conversation, event.currentTarget);
              }
            }}
            onKeyDown={(event: ReactKeyboardEvent<HTMLButtonElement>) => {
              if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                openMenuFromTrigger(conversation, event.currentTarget);
              }
            }}
          >
            <MoreIcon size={16} />
          </button>
        )}
        {isRenaming && (
          <span className="visually-hidden" id={triggerId}>
            Editing conversation title
          </span>
        )}
      </li>
    );
  };

  return (
    <aside
      id="conversation-sidebar"
      ref={sidebarRef}
      className={
        resizing
          ? "sidebar sidebar--open sidebar--resizing"
          : open
            ? "sidebar sidebar--open"
            : "sidebar"
      }
      data-width={liveWidth}
      aria-label="Conversations"
      aria-hidden={!open && isCompact ? "true" : undefined}
    >
      <div className="sidebar__brand">
        <Dash size={40} feel="content" interactive className="sidebar__dash" label="Dash, the Droid mascot" />
        <div className="sidebar__brand-text">
          <span className="sidebar__wordmark">Droid</span>
          <span className="sidebar__tagline">Your Windows companion</span>
        </div>
        {isCompact && (
          <button type="button" className="icon-button sidebar__close" onClick={onClose} aria-label="Close navigation">
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>

      <div className="sidebar__primary">
        <button type="button" className="new-chat-button" onClick={onNewConversation}>
          <span className="new-chat-button__icon" aria-hidden="true">
            <PlusIcon size={18} />
          </span>
          <span>New chat</span>
        </button>

        <label className="sidebar__search">
          <SearchIcon size={17} />
          <span className="visually-hidden">Search conversations</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find a chat"
            aria-label="Find a chat"
          />
        </label>
      </div>

      <div className="sidebar__section" aria-label="Conversation list">
        {actionError !== null && (
          <div className="sidebar__error sidebar__action-error" role="alert">
            <p>{actionError}</p>
            <button type="button" className="text-button" onClick={() => setActionError(null)}>
              Dismiss
            </button>
          </div>
        )}
        {conversationsState === "loading" && (
          <p className="sidebar__state" role="status">
            Loading conversations…
          </p>
        )}
        {conversationsState === "error" && (
          <div className="sidebar__error" role="alert">
            <p>{conversationsError ?? "Unable to load conversations."}</p>
            <button type="button" className="text-button" onClick={onRetryConversations}>
              <RetryIcon size={15} />
              <span>Retry</span>
            </button>
          </div>
        )}
        {conversationsState === "ready" && visible.length === 0 && (
          <p className="sidebar__state">
            {normalizedQuery.length > 0 ? "No matching conversations." : "No conversations yet. Start chatting with Droid."}
          </p>
        )}
        {conversationsState === "ready" && visible.length > 0 && activeConversations.length === 0 && (
          <p className="sidebar__state">No active conversations. Open Archived to restore one.</p>
        )}
        {pinned.length > 0 && (
          <section className="sidebar__group" aria-label="Pinned conversations">
            <h2 className="sidebar__heading">
              Pinned
              <span className="sidebar__count" aria-hidden="true">
                {pinned.length}
              </span>
            </h2>
            <ul className="conversation-list">{pinned.map(renderRow)}</ul>
          </section>
        )}
        {recent.length > 0 && (
          <section className="sidebar__group" aria-label="Recent conversations">
            <h2 className="sidebar__heading">
              Recent
              <span className="sidebar__count" aria-hidden="true">
                {recent.length}
              </span>
            </h2>
            <ul className="conversation-list">{recent.map(renderRow)}</ul>
          </section>
        )}
        {conversationsState === "ready" && archivedConversations.length > 0 && (
          <section className="sidebar__archived" aria-label="Archived conversations">
            <button
              type="button"
              className="sidebar__archived-toggle"
              aria-expanded={archivedOpen}
              aria-controls="archived-conversation-list"
              onClick={() => setArchivedOpen((current) => !current)}
            >
              <ChevronDownIcon
                size={15}
                className={
                  archivedOpen
                    ? "sidebar__archived-chevron sidebar__archived-chevron--open"
                    : "sidebar__archived-chevron"
                }
              />
              <span>Archived</span>
              <span className="sidebar__count">{archivedConversations.length}</span>
            </button>
            {archivedOpen && (
              <ul id="archived-conversation-list" className="conversation-list">
                {archivedConversations.map(renderRow)}
              </ul>
            )}
          </section>
        )}
      </div>

      {menu !== null && menuConversation !== undefined && (
        <div
          id="conversation-row-menu"
          ref={menuRef}
          className="conversation-menu"
          role={menu.confirmDelete ? "alertdialog" : "menu"}
          aria-label={
            menu.confirmDelete
              ? "Confirm delete conversation"
              : `Actions for ${menuConversation.title}`
          }
          aria-modal="false"
          style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
          onContextMenu={(event) => event.preventDefault()}
        >
          {menu.confirmDelete ? (
            <div className="conversation-menu__confirm">
              <p className="conversation-menu__confirm-text">Delete this chat permanently?</p>
              <div className="conversation-menu__confirm-actions">
                <button
                  type="button"
                  role="menuitem"
                  className="conversation-menu__item conversation-menu__item--danger"
                  onClick={() => void runMenuAction(() => onDeleteConversation(menuConversation.id))}
                >
                  <TrashIcon size={15} />
                  <span>Delete</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="conversation-menu__item"
                  onClick={() => setMenu({ ...menu, confirmDelete: false })}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                className="conversation-menu__item"
                onClick={() => startRename(menuConversation)}
              >
                <EditIcon size={15} />
                <span>Rename</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="conversation-menu__item"
                onClick={() =>
                  void runMenuAction(() =>
                    onSetConversationPinned(menuConversation.id, menuConversation.pinned !== true),
                  )
                }
              >
                <PinIcon size={15} />
                <span>{menuConversation.pinned === true ? "Unpin" : "Pin"}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="conversation-menu__item"
                onClick={() =>
                  void runMenuAction(() =>
                    onSetConversationArchived(
                      menuConversation.id,
                      menuConversation.archived !== true,
                    ),
                  )
                }
              >
                <ArchiveIcon size={15} />
                <span>{menuConversation.archived === true ? "Unarchive" : "Archive"}</span>
              </button>
              <div className="conversation-menu__separator" role="separator" />
              <button
                type="button"
                role="menuitem"
                className="conversation-menu__item conversation-menu__item--danger"
                onClick={() => setMenu({ ...menu, confirmDelete: true })}
              >
                <TrashIcon size={15} />
                <span>Delete</span>
              </button>
            </>
          )}
        </div>
      )}

      <div className="sidebar__footer">
        <div className="sidebar__tools">
          {onOpenProvider !== undefined && (
            <button
              ref={providerButtonRef}
              type="button"
              className="text-button sidebar__provider"
              onClick={onOpenProvider}
            >
              <SlidersGlyph />
              <span>Provider setup</span>
            </button>
          )}
          {onOpenSettings !== undefined && (
            <button
              ref={settingsButtonRef}
              type="button"
              className="text-button sidebar__settings"
              onClick={onOpenSettings}
            >
              <SettingsIcon size={16} />
              <span>Settings</span>
            </button>
          )}
        </div>
        {hostState.status === "connecting" && (
          <p className="host-status" role="status">
            Connecting to the Droid host…
          </p>
        )}
        {hostState.status === "ready" && (
          <p className="host-status" role="status" aria-label="Host status">
            <span className="status-dot" aria-hidden="true" />
            <span>
              Host {hostState.health.status} · v{hostState.appInfo.version}
            </span>
          </p>
        )}
        {hostState.status === "error" && (
          <p className="host-status host-status--error">
            <span>Host unavailable</span>
          </p>
        )}
        <p className="sidebar__footnote">Droid for Windows · {hostState.status === "ready" ? hostState.appInfo.platform : "local"}</p>
      </div>
      {!isCompact && (onSidebarWidthChange !== undefined || onSidebarWidthCommit !== undefined) && (
        <div
          className="sidebar__resizer"
          role="separator"
          aria-label="Resize sidebar"
          aria-orientation="vertical"
          aria-valuemin={220}
          aria-valuemax={360}
          aria-valuenow={liveWidth}
          tabIndex={0}
          onPointerDown={startResize}
          onKeyDown={resizeWithKeyboard}
        />
      )}
    </aside>
  );
}

function SlidersGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M6 15v4" />
    </svg>
  );
}
