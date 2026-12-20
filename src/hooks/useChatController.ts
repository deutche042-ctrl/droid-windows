import { useCallback, useEffect, useRef, useState } from "react";
import { formatIpcError } from "../lib/ipc";
import {
  conversationTitleFromPrompt,
  messagePreview,
  sortConversations,
} from "../lib/chat/format";
import type {
  ChatAttachment,
  ChatMessage,
  ChatService,
  ChatStreamHandlers,
  Conversation,
  ConversationSummary,
  SendMessageInput,
  SendResult,
} from "../lib/chat/types";

export type LoadState = "idle" | "loading" | "ready" | "error";

export interface ChatController {
  conversations: ConversationSummary[];
  conversationsState: LoadState;
  conversationsError: string | null;
  selectedConversationId: string | null;
  conversation: Conversation | null;
  conversationState: LoadState;
  conversationError: string | null;
  sending: boolean;
  running: boolean;
  sendError: string | null;
  hasFailedSend: boolean;
  loadConversations: () => Promise<void>;
  selectConversation: (id: string) => void;
  createConversation: () => Promise<void>;
  sendMessage: (text: string, attachments: ChatAttachment[]) => Promise<SendResult>;
  retrySend: () => Promise<void>;
  cancelRun: () => Promise<void>;
  clearSendError: () => void;
}

interface ActiveRun {
  conversationId: string;
  cancelled: boolean;
  streamingMessageIds: Set<string>;
  acknowledge: (result: SendResult) => void;
}

function summarize(conversation: Conversation): ConversationSummary {
  const last = conversation.messages[conversation.messages.length - 1];
  return {
    id: conversation.id,
    title: conversation.title,
    preview: last === undefined ? "No messages yet" : messagePreview(last),
    updatedAt: conversation.updatedAt,
    pinned: conversation.pinned,
  };
}

function applyStoppedMessages(
  conversation: Conversation,
  stopped: Map<string, Set<string>>,
): Conversation {
  const ids = stopped.get(conversation.id);
  if (ids === undefined || ids.size === 0) {
    return conversation;
  }
  return {
    ...conversation,
    messages: conversation.messages.map((item) =>
      ids.has(item.id) ? { ...item, status: "stopped" } : item,
    ),
  };
}

export function useChatController(service: ChatService): ChatController {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationsState, setConversationsState] = useState<LoadState>("loading");
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [conversationState, setConversationState] = useState<LoadState>("idle");
  const [conversationError, setConversationError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [running, setRunning] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [failedSend, setFailedSend] = useState<SendMessageInput | null>(null);

  const requestRef = useRef(0);
  const messageCounterRef = useRef(0);
  const mountedRef = useRef(true);
  const sendingRef = useRef(false);
  const runningRef = useRef(false);
  const conversationRef = useRef<Conversation | null>(null);
  const selectedRef = useRef<string | null>(null);
  const activeRunRef = useRef<ActiveRun | null>(null);
  const stoppedMessagesRef = useRef<Map<string, Set<string>>>(new Map());
  conversationRef.current = conversation;
  selectedRef.current = selectedConversationId;
  sendingRef.current = sending;
  runningRef.current = running;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadConversations = useCallback(async (): Promise<void> => {
    setConversationsState("loading");
    setConversationsError(null);
    try {
      const list = await service.listConversations();
      if (!mountedRef.current) {
        return;
      }
      setConversations(sortConversations(list));
      setConversationsState("ready");
    } catch (error) {
      if (!mountedRef.current) {
        return;
      }
      setConversationsError(formatIpcError(error));
      setConversationsState("error");
    }
  }, [service]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const updateConversationMessage = useCallback((message: ChatMessage): void => {
    setConversation((previous) => {
      if (previous === null || previous.id !== message.conversationId) {
        return previous;
      }
      const exists = previous.messages.some((item) => item.id === message.id);
      const messages = exists
        ? previous.messages.map((item) => (item.id === message.id ? message : item))
        : [...previous.messages, message];
      return { ...previous, messages, updatedAt: message.createdAt };
    });
    setConversations((previous) =>
      sortConversations(
        previous.map((summary) => {
          if (summary.id !== message.conversationId) {
            return summary;
          }
          const title =
            summary.title === "New chat" && message.role === "user"
              ? conversationTitleFromPrompt(message.text)
              : summary.title;
          return {
            ...summary,
            title,
            preview: messagePreview(message),
            updatedAt: message.createdAt,
          };
        }),
      ),
    );
  }, []);

  const selectConversation = useCallback(
    (id: string): void => {
      const requestId = requestRef.current + 1;
      requestRef.current = requestId;
      setSelectedConversationId(id);
      setConversation(null);
      setConversationState("loading");
      setConversationError(null);
      setSendError(null);
      setFailedSend(null);

      const load = async (): Promise<void> => {
        try {
          const loaded = await service.getConversation(id);
          if (requestRef.current !== requestId || !mountedRef.current) {
            return;
          }
          setConversation(applyStoppedMessages(loaded, stoppedMessagesRef.current));
          setConversationState("ready");
        } catch (error) {
          if (requestRef.current !== requestId || !mountedRef.current) {
            return;
          }
          setConversationError(formatIpcError(error));
          setConversationState("error");
        }
      };
      void load();
    },
    [service],
  );

  const createConversationInternal = useCallback(
    async (): Promise<{ conversation: Conversation | null; error: string | null }> => {
      setSendError(null);
      setFailedSend(null);
      try {
        const created = await service.createConversation();
        if (!mountedRef.current) {
          return { conversation: null, error: "The interface is no longer mounted." };
        }
        requestRef.current += 1;
        setSelectedConversationId(created.id);
        setConversation(created);
        setConversationState("ready");
        setConversationError(null);
        setConversations((previous) =>
          sortConversations([summarize(created), ...previous.filter((item) => item.id !== created.id)]),
        );
        selectedRef.current = created.id;
        conversationRef.current = created;
        return { conversation: created, error: null };
      } catch (error) {
        const message = formatIpcError(error);
        if (!mountedRef.current) {
          return { conversation: null, error: message };
        }
        setSendError(message);
        return { conversation: null, error: message };
      }
    },
    [service],
  );

  const createConversation = useCallback(async (): Promise<void> => {
    await createConversationInternal();
  }, [createConversationInternal]);

  const runSend = useCallback(
    async (input: SendMessageInput): Promise<SendResult> => {
      if (sendingRef.current || runningRef.current) {
        return { ok: false, error: "A response is already in progress." };
      }

      let acknowledgeOuter: ((result: SendResult) => void) | null = null;
      const acceptance = new Promise<SendResult>((resolve) => {
        acknowledgeOuter = resolve;
      });
      let acknowledged = false;
      const acknowledge = (result: SendResult): void => {
        const resolve = acknowledgeOuter;
        if (acknowledged || resolve === null) {
          return;
        }
        acknowledged = true;
        resolve(result);
      };

      const run: ActiveRun = {
        conversationId: input.conversationId,
        cancelled: false,
        streamingMessageIds: new Set<string>(),
        acknowledge,
      };
      activeRunRef.current = run;
      setSending(true);
      setRunning(true);
      sendingRef.current = true;
      runningRef.current = true;
      setSendError(null);
      setFailedSend(null);
      setConversation((previous) => {
        if (previous === null) {
          return previous;
        }
        return {
          ...previous,
          messages: previous.messages.map((item) =>
            item.role === "user" && item.status === "error"
              ? { ...item, status: "complete", error: undefined }
              : item,
          ),
        };
      });

      const handlers: ChatStreamHandlers = {
        onAccepted: () => {
          if (!run.cancelled) {
            acknowledge({ ok: true });
          }
        },
        onMessage: (message) => {
          if (run.cancelled) {
            return;
          }
          if (message.status === "streaming") {
            run.streamingMessageIds.add(message.id);
          }
          updateConversationMessage(message);
          acknowledge({ ok: true });
        },
        onError: (message) => {
          if (run.cancelled) {
            return;
          }
          if (mountedRef.current) {
            setSendError(message);
            setFailedSend(input);
          }
          acknowledge({ ok: false, error: message });
        },
        onDone: () => {
          if (run.cancelled || activeRunRef.current !== run) {
            return;
          }
          activeRunRef.current = null;
          if (mountedRef.current) {
            setSending(false);
            setRunning(false);
            sendingRef.current = false;
            runningRef.current = false;
          }
          acknowledge({ ok: true });
        },
      };

      const handleSendFailure = (error: unknown): SendResult => {
        const message = formatIpcError(error);
        if (!run.cancelled) {
          if (activeRunRef.current === run) {
            activeRunRef.current = null;
          }
          if (mountedRef.current) {
            setSendError(message);
            setFailedSend(input);
            setSending(false);
            setRunning(false);
            sendingRef.current = false;
            runningRef.current = false;
            setConversation((previous) => {
              if (previous === null || previous.id !== input.conversationId) {
                return previous;
              }
              const lastUser = [...previous.messages].reverse().find((item) => item.role === "user");
              if (lastUser === undefined) {
                return previous;
              }
              return {
                ...previous,
                messages: previous.messages.map((item) =>
                  item.id === lastUser.id ? { ...item, status: "error", error: message } : item,
                ),
              };
            });
          }
          acknowledge({ ok: false, error: message });
        }
        return { ok: false, error: message };
      };

      let servicePromise: Promise<void>;
      try {
        servicePromise = Promise.resolve(service.sendMessage(input, handlers));
      } catch (error) {
        return handleSendFailure(error);
      }

      servicePromise
        .then(() => {
          if (run.cancelled || activeRunRef.current !== run) {
            return;
          }
          activeRunRef.current = null;
          if (mountedRef.current) {
            setSending(false);
            setRunning(false);
            sendingRef.current = false;
            runningRef.current = false;
          }
          acknowledge({ ok: true });
        })
        .catch((error: unknown) => {
          handleSendFailure(error);
        });

      return acceptance;
    },
    [service, updateConversationMessage],
  );

  const sendMessage = useCallback(
    async (text: string, attachments: ChatAttachment[]): Promise<SendResult> => {
      const trimmed = text.trim();
      if ((trimmed.length === 0 && attachments.length === 0) || sendingRef.current || runningRef.current) {
        return { ok: false, error: "" };
      }

      let target = conversationRef.current;
      if (target === null || target.id !== selectedRef.current) {
        const created = await createConversationInternal();
        if (created.conversation === null) {
          return { ok: false, error: created.error ?? "Unable to create a conversation." };
        }
        target = created.conversation;
        conversationRef.current = created.conversation;
        selectedRef.current = created.conversation.id;
      }

      const activeTarget: Conversation = target;
      const userMessage: ChatMessage = {
        id: `local-user-${messageCounterRef.current++}`,
        conversationId: activeTarget.id,
        role: "user",
        text: trimmed,
        createdAt: new Date().toISOString(),
        status: "complete",
        attachments: attachments.slice(),
      };

      setConversation((previous) => {
        const base =
          previous !== null && previous.id === activeTarget.id
            ? previous
            : { ...activeTarget, messages: [] };
        return {
          ...base,
          messages: [...base.messages, userMessage],
          updatedAt: userMessage.createdAt,
        };
      });
      setConversations((previous) =>
        sortConversations(
          previous.map((summary) => {
            if (summary.id !== activeTarget.id) {
              return summary;
            }
            return {
              ...summary,
              title:
                summary.title === "New chat" && trimmed.length > 0
                  ? conversationTitleFromPrompt(trimmed)
                  : summary.title,
              preview: messagePreview(userMessage),
              updatedAt: userMessage.createdAt,
            };
          }),
        ),
      );

      return runSend({ conversationId: activeTarget.id, text: trimmed, attachments: attachments.slice() });
    },
    [createConversationInternal, runSend],
  );

  const retrySend = useCallback(async (): Promise<void> => {
    if (failedSend === null) {
      return;
    }
    await runSend(failedSend);
  }, [failedSend, runSend]);

  const cancelRun = useCallback(async (): Promise<void> => {
    const run = activeRunRef.current;
    if (run === null) {
      return;
    }
    const conversationId = run.conversationId;
    run.cancelled = true;
    activeRunRef.current = null;
    run.acknowledge({ ok: true });

    let stoppedSet = stoppedMessagesRef.current.get(conversationId);
    if (stoppedSet === undefined) {
      stoppedSet = new Set<string>();
      stoppedMessagesRef.current.set(conversationId, stoppedSet);
    }
    for (const messageId of run.streamingMessageIds) {
      stoppedSet.add(messageId);
    }
    const stoppedForConversation = stoppedSet;

    setSending(false);
    setRunning(false);
    sendingRef.current = false;
    runningRef.current = false;

    try {
      await service.cancelRun(conversationId);
    } catch (error) {
      if (mountedRef.current) {
        setSendError(formatIpcError(error));
      }
    }

    if (!mountedRef.current) {
      return;
    }
    setConversation((previous) => {
      if (previous === null || previous.id !== conversationId) {
        return previous;
      }
      return {
        ...previous,
        messages: previous.messages.map((item) =>
          item.status === "streaming" || stoppedForConversation.has(item.id)
            ? { ...item, status: "stopped" }
            : item,
        ),
      };
    });
  }, [service]);

  const clearSendError = useCallback((): void => {
    setSendError(null);
    setFailedSend(null);
  }, []);

  return {
    conversations,
    conversationsState,
    conversationsError,
    selectedConversationId,
    conversation,
    conversationState,
    conversationError,
    sending,
    running,
    sendError,
    hasFailedSend: failedSend !== null,
    loadConversations,
    selectConversation,
    createConversation,
    sendMessage,
    retrySend,
    cancelRun,
    clearSendError,
  };
}
