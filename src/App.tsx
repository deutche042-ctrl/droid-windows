import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { ChatView } from "./components/ChatView";
import { PlusIcon, RetryIcon, SettingsIcon, SidebarIcon } from "./components/Icons";
import { Sidebar } from "./components/Sidebar";
import type { HostConnectionState } from "./components/Sidebar";
import { ProviderSetup } from "./components/ProviderSetup";
import { SettingsModal } from "./components/SettingsModal";
import { ApprovalModal, type ApprovalRequest } from "./components/ApprovalModal";
import { useChatController } from "./hooks/useChatController";
import { useIsCompact } from "./hooks/useIsCompact";
import { createDefaultChatService } from "./lib/chat/chatService";
import type { ChatService } from "./lib/chat/types";
import { checkHealth, formatIpcError, getAppInfo, logFrontendEvent } from "./lib/ipc";
import type { FrontendLogLevel } from "./lib/ipc";
import { getRuntimeStatus, type RuntimeStatus } from "./lib/providers";
import {
  DEFAULT_SETTINGS,
  getSettings,
  respondApproval,
  resumeControl,
  saveSettings,
  takeControl,
  type AppSettings,
} from "./lib/settings";
import {
  applyControlStateEvent,
  initialControlState,
  nextControlSeq,
  shouldApplyControlEvent,
  type ControlState,
  type ControlStateEvent,
} from "./lib/controlState";
import { applyAppearance } from "./lib/theme";

function logSafely(level: FrontendLogLevel, event: string, message: string): void {
  try {
    logFrontendEvent(level, event, message).catch(() => {
      // Host logging is unavailable; the UI must keep working regardless.
    });
  } catch {
    // Ignore synchronous failures from the logging bridge as well.
  }
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

interface AppProps {
  /** Injected only by tests or an explicitly labelled development preview. */
  service?: ChatService;
}

export default function App({ service: injectedService }: AppProps = {}) {
  const isCompact = useIsCompact();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const providerButtonRef = useRef<HTMLButtonElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const [sidebarOpen, setSidebarOpen] = useState(() => !isCompact);
  const [sidebarWidth, setSidebarWidth] = useState(264);
  const [sidebarDefaultOpen, setSidebarDefaultOpen] = useState(true);
  const settingsRef = useRef<AppSettings | null>(null);
  const [hostState, setHostState] = useState<HostConnectionState>({ status: "connecting" });
  const [hostAttempt, setHostAttempt] = useState(0);
  const [providerOpen, setProviderOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [runtime, setRuntime] = useState<RuntimeStatus | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [control, setControl] = useState<ControlState>(initialControlState);
  const [controlError, setControlError] = useState<string | null>(null);
  const controlSeqRef = useRef(0);
  const [service] = useState<ChatService>(() => injectedService ?? createDefaultChatService());
  const controller = useChatController(service);
  const controlActive = control.active;
  const controlSuspended = control.suspended;
  const applyControlEvent = useCallback((payload: ControlStateEvent): void => {
    if (!shouldApplyControlEvent(controlSeqRef.current, payload)) {
      return;
    }
    controlSeqRef.current = nextControlSeq(controlSeqRef.current, payload);
    setControl((current) => applyControlStateEvent(current, payload));
  }, []);

  useEffect(() => {
    setSidebarOpen(!isCompact && sidebarDefaultOpen);
  }, [isCompact, sidebarDefaultOpen]);

  useEffect(() => {
    let active = true;
    applyAppearance(DEFAULT_SETTINGS);
    getSettings()
      .then((loaded) => {
        if (!active) {
          return;
        }
        settingsRef.current = loaded;
        applyAppearance(loaded);
        setSidebarWidth(loaded.appearance.sidebarWidth);
        setSidebarDefaultOpen(loaded.appearance.openSidebarOnLaunch);
      })
      .catch(() => {
        // Defaults apply when settings cannot be loaded.
      });
    getRuntimeStatus()
      .then((status) => {
        if (active) {
          setRuntime(status);
        }
      })
      .catch(() => {
        // Runtime status is refreshed by Provider setup / Settings later.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return undefined;
    }
    let active = true;
    const stops: UnlistenFn[] = [];
    const register = async (): Promise<void> => {
      try {
        const stopApproval = await listen<ApprovalRequest>("approval-request", (event) => {
          setApprovals((current) =>
            current.some((item) => item.id === event.payload.id) ? current : [...current, event.payload],
          );
        });
        if (!active) {
          stopApproval();
          return;
        }
        stops.push(stopApproval);
        const stopApprovalSettled = await listen<{ id: string }>("approval-settled", (event) => {
          setApprovals((current) => current.filter((item) => item.id !== event.payload.id));
        });
        if (!active) {
          stopApprovalSettled();
          return;
        }
        stops.push(stopApprovalSettled);
        const stopControl = await listen<ControlStateEvent>("control-state", (event) => {
          applyControlEvent(event.payload);
        });
        if (!active) {
          stopControl();
          return;
        }
        stops.push(stopControl);
      } catch {
        // Event bridge unavailable; host calls still work without live notifications.
      }
    };
    void register();
    return () => {
      active = false;
      for (const stop of stops) {
        stop();
      }
    };
  }, [applyControlEvent]);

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

  const handleApproval = useCallback(
    (approved: boolean): void => {
      const current = approvals[0];
      if (current === undefined) {
        return;
      }
      setApprovalBusy(true);
      respondApproval(current.id, approved)
        .catch(() => {
          // Approval may already be settled by timeout.
        })
        .finally(() => {
          setApprovals((queue) => queue.filter((item) => item.id !== current.id));
          setApprovalBusy(false);
        });
    },
    [approvals],
  );

  const handleTakeControl = useCallback((): void => {
    setControlError(null);
    void takeControl()
      .then((result) => {
        if (typeof result.seq === "number") {
          controlSeqRef.current = Math.max(controlSeqRef.current, result.seq);
        }
        setControl((current) => applyControlStateEvent(current, { suspended: true, active: false }));
      })
      .catch((error: unknown) => {
        // Keep the current control state and tell the user why the change failed.
        setControlError(`Could not take desktop control: ${formatIpcError(error)}`);
      });
  }, []);

  const handleResumeControl = useCallback((): void => {
    setControlError(null);
    void resumeControl()
      .then((result) => {
        if (typeof result.seq === "number") {
          controlSeqRef.current = Math.max(controlSeqRef.current, result.seq);
        }
        setControl((current) => applyControlStateEvent(current, { suspended: false, active: false }));
      })
      .catch((error: unknown) => {
        setControlError(`Could not return desktop control: ${formatIpcError(error)}`);
      });
  }, []);

  const title = useMemo(() => {
    return controller.conversation?.title ?? "Droid";
  }, [controller.conversation]);

  const hostReady = hostState.status === "ready";
  const subtitle =
    hostState.status === "ready"
      ? `${hostState.appInfo.name} ${hostState.appInfo.version} · ${hostState.appInfo.platform}`
      : "Droid for Windows";
  const sidebarOpenClass = sidebarOpen ? "sidebar--open" : "";
  const layoutClass = [
    "app-layout",
    controlActive && !controlSuspended ? "app-layout--control-active" : "",
    controlSuspended ? "app-layout--control-suspended" : "",
  ]
    .filter((value) => value.length > 0)
    .join(" ");

  return (
    <div className={layoutClass}>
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
        onRenameConversation={controller.renameConversation}
        onSetConversationPinned={controller.setConversationPinned}
        onSetConversationArchived={controller.setConversationArchived}
        onDeleteConversation={controller.deleteConversation}
        onOpenProvider={() => setProviderOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        providerButtonRef={providerButtonRef}
        settingsButtonRef={settingsButtonRef}
        hostState={hostState}
        openerRef={menuButtonRef}
        sidebarWidth={sidebarWidth}
        onSidebarWidthChange={(width) => {
          setSidebarWidth(width);
          const root = document.documentElement;
          root.style.setProperty("--droid-sidebar-width", `${width}px`);
          root.style.setProperty("--droid-sidebar-width-wide", `${width}px`);
        }}
        onSidebarWidthCommit={(width) => {
          const current = settingsRef.current;
          if (current === null) {
            return;
          }
          const next: AppSettings = {
            ...current,
            appearance: { ...current.appearance, sidebarWidth: width },
          };
          saveSettings(next)
            .then((saved) => {
              settingsRef.current = saved;
              applyAppearance(saved);
            })
            .catch((error: unknown) => {
              logSafely(
                "warn",
                "settings.sidebar_width",
                `Unable to persist sidebar width: ${formatIpcError(error)}`,
              );
            });
        }}
      />
      <ProviderSetup
        open={providerOpen}
        onClose={() => setProviderOpen(false)}
        returnFocusRef={providerButtonRef}
      />
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSaved={(saved) => {
          settingsRef.current = saved;
          applyAppearance(saved);
          setSidebarWidth(saved.appearance.sidebarWidth);
          setSidebarDefaultOpen(saved.appearance.openSidebarOnLaunch);
        }}
        onOpenProvider={() => setProviderOpen(true)}
        runtime={runtime}
        health={hostState.status === "ready" ? hostState.health : null}
        returnFocusRef={settingsButtonRef}
      />
      <ApprovalModal
        request={approvals[0] ?? null}
        busy={approvalBusy}
        onApprove={() => handleApproval(true)}
        onDeny={() => handleApproval(false)}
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
            {controlError !== null && (
              <span className="control-error" role="alert" title={controlError}>
                {controlError}
              </span>
            )}
            {controlSuspended && (
              <>
                <span className="control-chip" role="status">
                  <span className="control-chip__dot" aria-hidden="true" />
                  You have control
                </span>
                <button
                  type="button"
                  className="secondary-button control-button"
                  onClick={handleResumeControl}
                >
                  Return control
                </button>
              </>
            )}
            {controlActive && !controlSuspended && (
              <button type="button" className="control-button control-button--take" onClick={handleTakeControl}>
                <span className="control-button__dot" aria-hidden="true" />
                Take Control
              </button>
            )}
            {controller.running && (
              <span className="working-chip" role="status">
                Working…
              </span>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label="Open settings"
              onClick={() => setSettingsOpen(true)}
            >
              <SettingsIcon size={19} />
            </button>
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
              controlSuspended={controlSuspended}
              toolActivity={controller.toolActivity}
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
