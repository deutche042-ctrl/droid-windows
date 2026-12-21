import { useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { DashMark } from "./DashMark";
import { PlusIcon, RetryIcon, SearchIcon, SettingsIcon } from "./Icons";
import { formatRelativeTime, sortConversations } from "../lib/chat/format";
import type { ConversationSummary } from "../lib/chat/types";
import type { AppInfo, HealthStatus } from "../lib/ipc";
import type { LoadState } from "../hooks/useChatController";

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
  onOpenProvider?: () => void;
  onOpenSettings?: () => void;
  providerButtonRef?: RefObject<HTMLButtonElement | null>;
  settingsButtonRef?: RefObject<HTMLButtonElement | null>;
  hostState: HostConnectionState;
  openerRef?: RefObject<HTMLElement | null>;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

function ConversationRow({
  conversation,
  selected,
  onSelect,
}: {
  conversation: ConversationSummary;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={selected ? "conversation-row conversation-row--selected" : "conversation-row"}
        aria-current={selected ? "true" : undefined}
        onClick={onSelect}
      >
        <span className="conversation-row__title">{conversation.title}</span>
        <span className="conversation-row__time">{formatRelativeTime(conversation.updatedAt)}</span>
        <span className="conversation-row__meta">
          <span className="conversation-row__preview">{conversation.preview}</span>
          {conversation.needsYou === true && <span className="conversation-row__badge">Needs you</span>}
        </span>
      </button>
    </li>
  );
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
  onOpenProvider,
  onOpenSettings,
  providerButtonRef,
  settingsButtonRef,
  hostState,
  openerRef,
}: SidebarProps) {
  const sidebarRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState("");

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

  const pinned = visible.filter((conversation) => conversation.pinned === true);
  const recent = visible.filter((conversation) => conversation.pinned !== true);

  return (
    <aside
      id="conversation-sidebar"
      ref={sidebarRef}
      className={open ? "sidebar sidebar--open" : "sidebar"}
      aria-label="Conversations"
      aria-hidden={!open && isCompact ? "true" : undefined}
    >
      <div className="sidebar__brand">
        <DashMark size={32} className="sidebar__mark" />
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

      <div className="sidebar__section" aria-label="Conversation list">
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
        {pinned.length > 0 && (
          <>
            <h2 className="sidebar__heading">Pinned</h2>
            <ul className="conversation-list">
              {pinned.map((conversation) => (
                <ConversationRow
                  key={conversation.id}
                  conversation={conversation}
                  selected={conversation.id === selectedConversationId}
                  onSelect={() => onSelectConversation(conversation.id)}
                />
              ))}
            </ul>
          </>
        )}
        {recent.length > 0 && (
          <>
            {pinned.length > 0 && <h2 className="sidebar__heading">Recent</h2>}
            <ul className="conversation-list">
              {recent.map((conversation) => (
                <ConversationRow
                  key={conversation.id}
                  conversation={conversation}
                  selected={conversation.id === selectedConversationId}
                  onSelect={() => onSelectConversation(conversation.id)}
                />
              ))}
            </ul>
          </>
        )}
      </div>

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
