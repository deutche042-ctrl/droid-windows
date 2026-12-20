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
  sendMessage: (text: string, attachments: ChatAttachment[]) => Promise<void>;
  retrySend: () => Promise<void>;
  cancelRun: () => Promise<void>;
  clearSendError: () => void;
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
          setConversation(loaded);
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

  const createConversation = useCallback(async (): Promise<Conversation | null> => {
    setSendError(null);
    setFailedSend(null);
    try {
      const created = await service.createConversation();
      if (!mountedRef.current) {
        return null;
      }
      requestRef.current += 1;
      setSelectedConversationId(created.id);
      setConversation(created);
      setConversationState("ready");
      setConversationError(null);
      setConversations((previous) => sortConversations([summarize(created), ...previous.filter((item) => item.id !== created.id)]));
      return created;
    } catch (error) {
      if (!mountedRef.current) {
        return null;
      }
      setSendError(formatIpcError(error));
      return null;
    }
  }, [service]);

  const runSend = useCallback(
    async (input: SendMessageInput): Promise<void> => {
      if (sendingRef.current || runningRef.current) {
        return;
      }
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
        onMessage: (message) => updateConversationMessage(message),
        onError: (message) => {
          if (mountedRef.current) {
            setSendError(message);
            setFailedSend(input);
          }
        },
        onDone: () => {
          if (mountedRef.current) {
            setSending(false);
            setRunning(false);
            sendingRef.current = false;
            runningRef.current = false;
          }
        },
      };

      try {
        await service.sendMessage(input, handlers);
        if (mountedRef.current) {
          setSending(false);
          setRunning(false);
          sendingRef.current = false;
          runningRef.current = false;
        }
      } catch (error) {
        if (!mountedRef.current) {
          return;
        }
        const message = formatIpcError(error);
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
    },
    [service, updateConversationMessage],
  );

  const sendMessage = useCallback(
    async (text: string, attachments: ChatAttachment[]): Promise<void> => {
      const trimmed = text.trim();
      if ((trimmed.length === 0 && attachments.length === 0) || sendingRef.current || runningRef.current) {
        return;
      }

      let target = conversationRef.current;
      if (target === null || target.id !== selectedRef.current) {
        const created = await createConversation();
        if (created === null) {
          return;
        }
        target = created;
        conversationRef.current = created;
        selectedRef.current = created.id;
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

      await runSend({ conversationId: activeTarget.id, text: trimmed, attachments: attachments.slice() });
    },
    [createConversation, runSend],
  );

  const retrySend = useCallback(async (): Promise<void> => {
    if (failedSend === null) {
      return;
    }
    await runSend(failedSend);
  }, [failedSend, runSend]);

  const cancelRun = useCallback(async (): Promise<void> => {
    const conversationId = selectedRef.current;
    if (conversationId === null) {
      return;
    }
    try {
      await service.cancelRun(conversationId);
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
            item.status === "streaming" ? { ...item, status: "stopped" } : item,
          ),
        };
      });
      setSending(false);
      setRunning(false);
      sendingRef.current = false;
      runningRef.current = false;
    } catch (error) {
      if (mountedRef.current) {
        setSendError(formatIpcError(error));
      }
    }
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
    createConversation: async (): Promise<void> => {
      await createConversation();
    },
    sendMessage,
    retrySend,
    cancelRun,
    clearSendError,
  };
}
