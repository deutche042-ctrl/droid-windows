import { useEffect, useMemo, useRef, useState } from "react";
import { ChatView } from "./components/ChatView";
import { PlusIcon, RetryIcon, SidebarIcon } from "./components/Icons";
import { Sidebar } from "./components/Sidebar";
import type { HostConnectionState } from "./components/Sidebar";
import { ProviderSetup } from "./components/ProviderSetup";
import { useChatController } from "./hooks/useChatController";
import { useIsCompact } from "./hooks/useIsCompact";
import { createDefaultChatService } from "./lib/chat/chatService";
import type { ChatService } from "./lib/chat/types";
import { checkHealth, formatIpcError, getAppInfo, logFrontendEvent } from "./lib/ipc";
import type { FrontendLogLevel } from "./lib/ipc";

function logSafely(level: FrontendLogLevel, event: string, message: string): void {
  try {
    logFrontendEvent(level, event, message).catch(() => {
      // Host logging is unavailable; the UI must keep working regardless.
    });
  } catch {
    // Ignore synchronous failures from the logging bridge as well.
  }
}

interface AppProps {
  /** Injected only by tests or an explicitly labelled development preview. */
  service?: ChatService;
}

export default function App({ service: injectedService }: AppProps = {}) {
  const isCompact = useIsCompact();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const providerButtonRef = useRef<HTMLButtonElement>(null);
  const [sidebarOpen, setSidebarOpen] = useState(() => !isCompact);
  const [hostState, setHostState] = useState<HostConnectionState>({ status: "connecting" });
  const [hostAttempt, setHostAttempt] = useState(0);
  const [providerOpen, setProviderOpen] = useState(false);
  const [service] = useState<ChatService>(() => injectedService ?? createDefaultChatService());
  const controller = useChatController(service);

  useEffect(() => {
    setSidebarOpen(!isCompact);
  }, [isCompact]);

  useEffect(() => {
    let active = true;
    setHostState({ status: "connecting" });

    const connect = async (): Promise<void> => {
      try {
        const [appInfo, health] = await Promise.all([getAppInfo(), checkHealth()]);
        if (!active) {
          return;
        }
        setHostState({ status: "ready", appInfo, health });
        logSafely("info", "ui.ready", "Frontend shell connected to the Droid host.");
      } catch (error) {
        if (!active) {
          return;
        }
        setHostState({ status: "error", message: formatIpcError(error) });
        logSafely("error", "ui.error", "Frontend shell failed to connect to the Droid host.");
      }
    };

    connect().catch(() => {
      // connect handles its own failures.
    });

    return () => {
      active = false;
    };
  }, [hostAttempt]);

  useEffect(() => {
    if (!isCompact || !sidebarOpen) {
      return undefined;
    }
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isCompact, sidebarOpen]);

  const retryHost = (): void => {
    setHostAttempt((current) => current + 1);
  };

  const handleSelectConversation = (id: string): void => {
    controller.selectConversation(id);
    if (isCompact) {
      setSidebarOpen(false);
    }
  };

  const handleNewConversation = (): void => {
    void controller.createConversation();
    if (isCompact) {
      setSidebarOpen(false);
    }
  };

  const handleRetryConversation = (): void => {
    if (controller.selectedConversationId !== null) {
      controller.selectConversation(controller.selectedConversationId);
    }
  };

  const title = useMemo(() => {
    return controller.conversation?.title ?? "Droid";
  }, [controller.conversation]);

  const hostReady = hostState.status === "ready";
  const subtitle =
    hostState.status === "ready"
      ? `${hostState.appInfo.name} ${hostState.appInfo.version} · ${hostState.appInfo.platform}`
      : "Droid for Windows";
  const sidebarOpenClass = sidebarOpen ? "sidebar--open" : "";

  return (
    <div className="app-layout">
      <a className="skip-link" href="#main-content">
        Skip to chat
      </a>
      {isCompact && sidebarOpen && (
        <div className="sidebar-scrim" aria-hidden="true" onClick={() => setSidebarOpen(false)} />
      )}
      <Sidebar
        open={sidebarOpen}
        isCompact={isCompact}
        onClose={() => setSidebarOpen(false)}
        conversations={controller.conversations}
        conversationsState={controller.conversationsState}
        conversationsError={controller.conversationsError}
        selectedConversationId={controller.selectedConversationId}
        onSelectConversation={handleSelectConversation}
        onNewConversation={handleNewConversation}
        onRetryConversations={() => void controller.loadConversations()}
        onOpenProvider={() => setProviderOpen(true)}
        providerButtonRef={providerButtonRef}
        hostState={hostState}
        openerRef={menuButtonRef}
      />
      <ProviderSetup
        open={providerOpen}
        onClose={() => setProviderOpen(false)}
        returnFocusRef={providerButtonRef}
      />
      <div className={sidebarOpenClass.length > 0 ? "app-main-column app-main-column--sidebar-open" : "app-main-column"}>
        <header className="topbar">
          <button
            ref={menuButtonRef}
            type="button"
            className="icon-button topbar__menu"
            aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
            aria-expanded={sidebarOpen}
            aria-controls="conversation-sidebar"
            onClick={() => setSidebarOpen((current) => !current)}
          >
            <SidebarIcon size={20} />
          </button>
          <div className="topbar__heading">
            <h1 className="topbar__title">{title}</h1>
            <p className="topbar__subtitle">{subtitle}</p>
          </div>
          <div className="topbar__actions">
            {controller.running && (
              <span className="working-chip" role="status">
                Working…
              </span>
            )}
            <button type="button" className="icon-button topbar__new" aria-label="New chat" onClick={handleNewConversation}>
              <PlusIcon size={20} />
            </button>
          </div>
        </header>

        <main id="main-content" className="main-content">
          {hostState.status === "connecting" && (
            <div className="chat-state" role="status">
              <span className="shell-spinner" aria-hidden="true" />
              <span>Connecting to the Droid host...</span>
            </div>
          )}
          {hostState.status === "error" && (
            <div className="chat-state chat-state--error" role="alert">
              <h2 className="chat-state__heading">Unable to connect to the Droid host</h2>
              <p>{hostState.message}</p>
              <button type="button" className="button-primary" onClick={retryHost}>
                <RetryIcon size={16} />
                Retry
              </button>
            </div>
          )}
          {hostReady && (
            <ChatView
              conversation={controller.conversation}
              selectedConversationId={controller.selectedConversationId}
              conversationState={controller.conversationState}
              conversationError={controller.conversationError}
              runtimeKind={service.kind}
              running={controller.running}
              sending={controller.sending}
              sendError={controller.sendError}
              retryableMessageIds={controller.retryableMessageIds}
              onSend={controller.sendMessage}
              onRetryMessage={controller.retryMessage}
              onRetryConversation={handleRetryConversation}
              onCancel={controller.cancelRun}
              onClearError={controller.clearSendError}
            />
          )}
        </main>
      </div>
    </div>
  );
}
