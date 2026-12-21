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

interface SendFailure {
  conversationId: string;
  messageId: string;
  userMessageId: string;
  input: SendMessageInput;
  error: string;
}

export type ChatActionResult = { ok: true } | { ok: false; error: string };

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
  toolActivity: { name: string; description: string } | null;
  sendError: string | null;
  retryableMessageIds: string[];
  loadConversations: () => Promise<void>;
  selectConversation: (id: string) => void;
  createConversation: () => Promise<void>;
  renameConversation: (id: string, title: string) => Promise<ChatActionResult>;
  setConversationPinned: (id: string, pinned: boolean) => Promise<ChatActionResult>;
  setConversationArchived: (id: string, archived: boolean) => Promise<ChatActionResult>;
  deleteConversation: (id: string) => Promise<ChatActionResult>;
  sendMessage: (text: string, attachments: ChatAttachment[]) => Promise<SendResult>;
  retryMessage: (messageId: string) => Promise<void>;
  cancelRun: () => Promise<void>;
  clearSendError: () => void;
}

interface ActiveRun {
  conversationId: string;
  userMessageId: string;
  errorMessageId: string | null;
  accepted: boolean;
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
    named: conversation.named,
    archived: conversation.archived,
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

function applyFailureMessages(
  conversation: Conversation,
  failures: Record<string, SendFailure>,
): Conversation {
  let changed = false;
  const messages = conversation.messages.map((item) => {
    const failure = failures[item.id];
    if (failure === undefined) {
      return item;
    }
    if (item.status === "error" && item.error === failure.error) {
      return item;
    }
    changed = true;
    return { ...item, status: "error" as const, error: failure.error };
  });
  return changed ? { ...conversation, messages } : conversation;
}

export function useChatController(service: ChatService): ChatController {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const conversationsRef = useRef<ConversationSummary[]>([]);
  const [conversationsState, setConversationsState] = useState<LoadState>("loading");
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [conversationState, setConversationState] = useState<LoadState>("idle");
  const [conversationError, setConversationError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [running, setRunning] = useState(false);
  const [toolActivity, setToolActivity] = useState<{ name: string; description: string } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [failures, setFailures] = useState<Record<string, SendFailure>>({});

  const requestRef = useRef(0);
  const messageCounterRef = useRef(0);
  const mountedRef = useRef(true);
  const sendingRef = useRef(false);
  const runningRef = useRef(false);
  const submittingRef = useRef(false);
  const conversationRef = useRef<Conversation | null>(null);
  const selectedRef = useRef<string | null>(null);
  const activeRunRef = useRef<ActiveRun | null>(null);
  const stoppedMessagesRef = useRef<Map<string, Set<string>>>(new Map());
  const failuresRef = useRef<Record<string, SendFailure>>({});
  const conversationCacheRef = useRef<Map<string, Conversation>>(new Map());
  conversationRef.current = conversation;
  conversationsRef.current = conversations;
  selectedRef.current = selectedConversationId;
  sendingRef.current = sending;
  runningRef.current = running;
  failuresRef.current = failures;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (conversation !== null) {
      conversationCacheRef.current.set(conversation.id, conversation);
    }
  }, [conversation]);

  const registerFailure = useCallback((failure: SendFailure): void => {
    setFailures((previous) => ({ ...previous, [failure.messageId]: failure }));
    setConversation((previous) => {
      if (previous === null || previous.id !== failure.conversationId) {
        return previous;
      }
      return {
        ...previous,
        messages: previous.messages.map((item) =>
          item.id === failure.messageId
            ? { ...item, status: "error", error: failure.error }
            : item,
        ),
      };
    });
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
      const title =
        previous.named !== true && previous.title === "New chat" && message.role === "user"
          ? conversationTitleFromPrompt(message.text)
          : previous.title;
      return { ...previous, title, messages, updatedAt: message.createdAt };
    });
    setConversations((previous) =>
      sortConversations(
        previous.map((summary) => {
          if (summary.id !== message.conversationId) {
            return summary;
          }
          const title =
            summary.named !== true && summary.title === "New chat" && message.role === "user"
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
      setConversationState("loading");
      setConversationError(null);
      setSendError(null);

      const cached = conversationCacheRef.current.get(id);
      if (cached !== undefined) {
        const stopped = applyStoppedMessages(cached, stoppedMessagesRef.current);
        setConversation(applyFailureMessages(stopped, failuresRef.current));
        setConversationState("ready");
        return;
      }

      setConversation(null);
      const load = async (): Promise<void> => {
        try {
          const loaded = await service.getConversation(id);
          if (requestRef.current !== requestId || !mountedRef.current) {
            return;
          }
          const stopped = applyStoppedMessages(loaded, stoppedMessagesRef.current);
          setConversation(applyFailureMessages(stopped, failuresRef.current));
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
        conversationCacheRef.current.set(created.id, created);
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

  const applyConversationUpdate = useCallback((updated: Conversation): void => {
    conversationCacheRef.current.set(updated.id, updated);
    setConversation((previous) => {
      if (previous === null || previous.id !== updated.id) {
        return previous;
      }
      const merged = applyFailureMessages(
        applyStoppedMessages(updated, stoppedMessagesRef.current),
        failuresRef.current,
      );
      return merged;
    });
    setConversations((previous) => {
      const exists = previous.some((item) => item.id === updated.id);
      const next = exists
        ? previous.map((item) => (item.id === updated.id ? summarize(updated) : item))
        : [...previous, summarize(updated)];
      return sortConversations(next);
    });
  }, []);

  const renameConversation = useCallback(
    async (id: string, title: string): Promise<ChatActionResult> => {
      try {
        const updated = await service.renameConversation(id, title);
        if (!mountedRef.current) {
          return { ok: true };
        }
        applyConversationUpdate(updated);
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatIpcError(error) };
      }
    },
    [applyConversationUpdate, service],
  );

  const setConversationPinned = useCallback(
    async (id: string, pinned: boolean): Promise<ChatActionResult> => {
      try {
        const updated = await service.setConversationPinned(id, pinned);
        if (!mountedRef.current) {
          return { ok: true };
        }
        applyConversationUpdate(updated);
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatIpcError(error) };
      }
    },
    [applyConversationUpdate, service],
  );

  const setConversationArchived = useCallback(
    async (id: string, archived: boolean): Promise<ChatActionResult> => {
      try {
        const updated = await service.setConversationArchived(id, archived);
        if (!mountedRef.current) {
          return { ok: true };
        }
        applyConversationUpdate(updated);
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatIpcError(error) };
      }
    },
    [applyConversationUpdate, service],
  );

  const deleteConversation = useCallback(
    async (id: string): Promise<ChatActionResult> => {
      try {
        await service.deleteConversation(id);
      } catch (error) {
        return { ok: false, error: formatIpcError(error) };
      }
      if (!mountedRef.current) {
        return { ok: true };
      }
      conversationCacheRef.current.delete(id);
      setFailures((previous) => {
        const next: Record<string, SendFailure> = {};
        for (const [messageId, failure] of Object.entries(previous)) {
          if (failure.conversationId !== id) {
            next[messageId] = failure;
          }
        }
        return next;
      });
      const remaining = sortConversations(
        conversationsRef.current.filter((item) => item.id !== id),
      );
      conversationsRef.current = remaining;
      setConversations(remaining);
      if (selectedRef.current === id) {
        const nextConversation = remaining.find((item) => item.archived !== true);
        if (nextConversation !== undefined) {
          selectConversation(nextConversation.id);
        } else {
          requestRef.current += 1;
          selectedRef.current = null;
          conversationRef.current = null;
          setSelectedConversationId(null);
          setConversation(null);
          setConversationState("idle");
          setConversationError(null);
          setSendError(null);
        }
      }
      return { ok: true };
    },
    [selectConversation, service],
  );

  const runSend = useCallback(
    async (input: SendMessageInput, userMessageId: string): Promise<SendResult> => {
      if (sendingRef.current || runningRef.current || activeRunRef.current !== null) {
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
        userMessageId,
        errorMessageId: null,
        accepted: false,
        cancelled: false,
        streamingMessageIds: new Set<string>(),
        acknowledge,
      };
      activeRunRef.current = run;
      setSending(true);
      setRunning(true);
      setToolActivity(null);
      sendingRef.current = true;
      runningRef.current = true;
      setSendError(null);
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
          if (run.cancelled) {
            return;
          }
          run.accepted = true;
          acknowledge({ ok: true });
        },
        onMessage: (message) => {
          if (run.cancelled) {
            return;
          }
          if (message.status === "error") {
            run.errorMessageId = message.id;
          } else if (message.status === "streaming") {
            run.streamingMessageIds.add(message.id);
          }
          updateConversationMessage(message);
          if (message.status !== "error") {
            run.accepted = true;
            acknowledge({ ok: true });
          }
        },
        onTool: (tool) => {
          if (run.cancelled) {
            return;
          }
          if (mountedRef.current) {
            setToolActivity(tool);
          }
          if (!run.accepted) {
            run.accepted = true;
            acknowledge({ ok: true });
          }
        },
        onError: (message) => {
          if (run.cancelled) {
            return;
          }
          const errorText = formatIpcError(message);
          registerFailure({
            conversationId: input.conversationId,
            messageId: run.errorMessageId ?? run.userMessageId,
            userMessageId: run.userMessageId,
            input,
            error: errorText,
          });
          acknowledge({ ok: false, error: errorText });
        },
        onDone: () => {
          if (run.cancelled || activeRunRef.current !== run) {
            return;
          }
          activeRunRef.current = null;
          if (mountedRef.current) {
            setSending(false);
            setRunning(false);
            setToolActivity(null);
            sendingRef.current = false;
            runningRef.current = false;
          }
          run.accepted = true;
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
            setSending(false);
            setRunning(false);
            setToolActivity(null);
            sendingRef.current = false;
            runningRef.current = false;
            registerFailure({
              conversationId: input.conversationId,
              messageId: run.errorMessageId ?? run.userMessageId,
              userMessageId: run.userMessageId,
              input,
              error: message,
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
            setToolActivity(null);
            sendingRef.current = false;
            runningRef.current = false;
          }
          run.accepted = true;
          acknowledge({ ok: true });
        })
        .catch((error: unknown) => {
          handleSendFailure(error);
        });

      return acceptance;
    },
    [registerFailure, service, updateConversationMessage],
  );

  const sendMessage = useCallback(
    async (text: string, attachments: ChatAttachment[]): Promise<SendResult> => {
      if (submittingRef.current) {
        return { ok: false, error: "A message is already being sent." };
      }
      if (sendingRef.current || runningRef.current || activeRunRef.current !== null) {
        return { ok: false, error: "A response is already in progress." };
      }
      const trimmed = text.trim();
      if (trimmed.length === 0 && attachments.length === 0) {
        return { ok: false, error: "" };
      }

      submittingRef.current = true;
      try {
        let target = conversationRef.current;
        if (selectedRef.current === null) {
          const created = await createConversationInternal();
          if (created.conversation === null) {
            return { ok: false, error: created.error ?? "Unable to create a conversation." };
          }
          target = created.conversation;
          conversationRef.current = created.conversation;
          selectedRef.current = created.conversation.id;
        } else if (target === null || target.id !== selectedRef.current) {
          const error = "Conversation is still loading. Try again when it is ready.";
          setSendError(error);
          return { ok: false, error };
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
        const nextTitle =
          activeTarget.named !== true && activeTarget.title === "New chat" && trimmed.length > 0
            ? conversationTitleFromPrompt(trimmed)
            : activeTarget.title;

        setConversation((previous) => {
          const base =
            previous !== null && previous.id === activeTarget.id
              ? previous
              : { ...activeTarget, messages: [] };
          return {
            ...base,
            title: nextTitle,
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
                  summary.named !== true && summary.title === "New chat" && trimmed.length > 0
                    ? conversationTitleFromPrompt(trimmed)
                    : summary.title,
                preview: messagePreview(userMessage),
                updatedAt: userMessage.createdAt,
              };
            }),
          ),
        );

        return await runSend(
          { conversationId: activeTarget.id, text: trimmed, attachments: attachments.slice() },
          userMessage.id,
        );
      } finally {
        submittingRef.current = false;
      }
    },
    [createConversationInternal, runSend],
  );

  const retryMessage = useCallback(
    async (messageId: string): Promise<void> => {
      const failure = failuresRef.current[messageId];
      if (failure === undefined || selectedRef.current !== failure.conversationId) {
        return;
      }
      setFailures((previous) => {
        const next = { ...previous };
        delete next[messageId];
        return next;
      });
      setSendError(null);
      await runSend(failure.input, failure.userMessageId);
    },
    [runSend],
  );

  const cancelRun = useCallback(async (): Promise<void> => {
    const run = activeRunRef.current;
    if (run === null || run.cancelled) {
      return;
    }
    const conversationId = run.conversationId;
    run.cancelled = true;

    let stoppedSet = stoppedMessagesRef.current.get(conversationId);
    if (stoppedSet === undefined) {
      stoppedSet = new Set<string>();
      stoppedMessagesRef.current.set(conversationId, stoppedSet);
    }
    for (const messageId of run.streamingMessageIds) {
      stoppedSet.add(messageId);
    }
    const stoppedForConversation = stoppedSet;

    try {
      await service.cancelRun(conversationId);
    } catch (error) {
      run.cancelled = false;
      if (mountedRef.current) {
        setSendError(formatIpcError(error));
      }
      return;
    }

    if (activeRunRef.current === run) {
      activeRunRef.current = null;
    }
    if (!run.accepted) {
      const error = "Stopped before the message was accepted.";
      if (mountedRef.current) {
        setSendError(error);
      }
      run.acknowledge({ ok: false, error });
    }
    if (!mountedRef.current) {
      return;
    }
    setSending(false);
    setRunning(false);
    setToolActivity(null);
    sendingRef.current = false;
    runningRef.current = false;
    setConversation((previous) => {
      if (previous === null || previous.id !== conversationId) {
        return previous;
      }
      return {
        ...previous,
        messages: previous.messages.map((item) =>
          stoppedForConversation.has(item.id) ? { ...item, status: "stopped" } : item,
        ),
      };
    });
  }, [service]);

  const clearSendError = useCallback((): void => {
    setSendError(null);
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
    toolActivity,
    sendError,
    retryableMessageIds: Object.keys(failures),
    loadConversations,
    selectConversation,
    createConversation,
    renameConversation,
    setConversationPinned,
    setConversationArchived,
    deleteConversation,
    sendMessage,
    retryMessage,
    cancelRun,
    clearSendError,
  };
}
