import { useEffect, useRef, useState } from "react";
import { type NewPoll } from "@/components/channels/CreatePollModal";
import { channelsService } from "@/services/channels";
import { conversationsService } from "@/services/conversations";
import { useAuthStore } from "@/store/authStore";
import { getSocket, connectSocket } from "@/lib/socket";
import { rejoinOnConnect } from "@/lib/socketRejoin";
import {
  groupReactions,
  normalizeMessage,
  normalizeMessages,
} from "@/lib/messageContract";
import { extractServerError } from "@/lib/format";
import { type Channel, type Conversation, type Message } from "@/types/models";
import toast from "react-hot-toast";
import { type MessageWithThread } from "@/components/community/types";

/** The open channel or conversation: its messages, threads, typing and what you can do there. */
export function useChatMessages(
  selectedChannel: Channel | null,
  selectedConversation: Conversation | null,
  /** Changes after an import, to read the open channel again. */
  imports: number,
) {
  const { token, user } = useAuthStore();
  const [messages, setMessages] = useState<MessageWithThread[]>([]);
  const [threadReplies, setThreadReplies] = useState<Record<string, Message[]>>(
    {},
  );
  const [expandedThreads, setExpandedThreads] = useState<
    Record<string, boolean>
  >({});
  const [loadingThreads, setLoadingThreads] = useState<Record<string, boolean>>(
    {},
  );

  const [newMessage, setNewMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<MessageWithThread | null>(null);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const typingTimeoutRef = useRef<
    Record<string, ReturnType<typeof setTimeout>>
  >({});
  const isTypingRef = useRef(false);
  const lastTypingTimeRef = useRef<number>(0);
  const localTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Socket setup
  useEffect(() => {
    if (!token) return;
    connectSocket();
    const socket = getSocket();

    const stopRejoin = rejoinOnConnect(socket, () => {
      if (selectedChannel) {
        socket.emit("channel:join", selectedChannel.id);
      }
      if (selectedConversation) {
        socket.emit("conversation:join", selectedConversation.id);
      }
    });

    const handleNewMessage = (raw: unknown) => {
      const msg = normalizeMessage(raw) as MessageWithThread | null;
      if (!msg || msg.parentId) return;
      if (selectedChannel && msg.channelId === selectedChannel.id) {
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
        );
      } else if (
        selectedConversation &&
        msg.conversationId === selectedConversation.id
      ) {
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
        );
      }
    };

    const handleReplyEvent = (payload: {
      parentMessageId?: string;
      reply?: unknown;
      replyCount?: number;
    }) => {
      if (!payload?.parentMessageId) return;
      const normalizedReply = normalizeMessage(payload.reply);
      if (normalizedReply) {
        setThreadReplies((prev) => {
          const existing = prev[payload.parentMessageId!] || [];
          if (existing.some((r) => r.id === normalizedReply.id)) return prev;
          return {
            ...prev,
            [payload.parentMessageId!]: [...existing, normalizedReply],
          };
        });
      }
      if (typeof payload.replyCount === "number") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === payload.parentMessageId
              ? {
                  ...m,
                  replyCount: payload.replyCount,
                }
              : m,
          ),
        );
      }
    };

    const handleReactionUpdate = ({
      messageId,
      reactions,
    }: {
      messageId: string;
      reactions: any[];
    }) => {
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId
            ? { ...msg, reactions: groupReactions(reactions) }
            : msg,
        ),
      );
    };

    const handleTypingStart = ({
      userId,
      userName,
      channelId,
      conversationId,
    }: any) => {
      if (userId === user?.id) return;
      if (
        (selectedChannel && channelId === selectedChannel.id) ||
        (selectedConversation && conversationId === selectedConversation.id)
      ) {
        setTypingUsers((prev) => ({ ...prev, [userId]: userName }));
        if (typingTimeoutRef.current[userId]) {
          clearTimeout(typingTimeoutRef.current[userId]);
        }
        typingTimeoutRef.current[userId] = setTimeout(() => {
          setTypingUsers((prev) => {
            const next = { ...prev };
            delete next[userId];
            return next;
          });
        }, 3000);
      }
    };

    const handleTypingStop = ({ userId }: any) => {
      setTypingUsers((prev) => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
    };

    const handlePollUpdate = (raw: unknown) => {
      const updatedMsg = normalizeMessage(raw) as MessageWithThread | null;
      if (!updatedMsg) return;
      setMessages((prev) =>
        prev.map((msg) => (msg.id === updatedMsg.id ? updatedMsg : msg)),
      );
    };

    socket.on("message:new", handleNewMessage);
    socket.on("message:reply", handleReplyEvent);
    socket.on("message:reactions", handleReactionUpdate);
    socket.on("message:poll:update", handlePollUpdate);
    socket.on("typing:start", handleTypingStart);
    socket.on("typing:stop", handleTypingStop);

    return () => {
      stopRejoin();
      if (selectedChannel) {
        socket.emit("channel:leave", selectedChannel.id);
      }
      if (selectedConversation) {
        socket.emit("conversation:leave", selectedConversation.id);
      }
      socket.off("message:new", handleNewMessage);
      socket.off("message:reply", handleReplyEvent);
      socket.off("message:reactions", handleReactionUpdate);
      socket.off("message:poll:update", handlePollUpdate);
      socket.off("typing:start", handleTypingStart);
      socket.off("typing:stop", handleTypingStop);
    };
  }, [token, selectedChannel, selectedConversation, user?.id]);

  // Load message history
  useEffect(() => {
    // Something else was opened meanwhile: a late answer must not replace its messages.
    let left = false;
    const loadMessages = async () => {
      setMessages([]);
      setThreadReplies({});
      setExpandedThreads({});
      setReplyTo(null);
      setTypingUsers({});
      if (selectedChannel) {
        try {
          const res = await channelsService.getChannelMessages(
            selectedChannel.id,
          );
          if (left) return;
          setMessages(normalizeMessages(res.data.data) as MessageWithThread[]);
        } catch {
          if (!left) toast.error("Failed to load messages");
        }
      } else if (selectedConversation) {
        try {
          const res = await conversationsService.getConversationMessages(
            selectedConversation.id,
          );
          if (left) return;
          setMessages(normalizeMessages(res.data.data) as MessageWithThread[]);
        } catch {
          if (!left) toast.error("Failed to load messages");
        }
      }
    };
    void loadMessages();
    return () => {
      left = true;
    };
  }, [selectedChannel, selectedConversation, imports]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    return () => {
      Object.values(typingTimeoutRef.current).forEach(clearTimeout);
      if (localTypingTimeoutRef.current) {
        clearTimeout(localTypingTimeoutRef.current);
      }
    };
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewMessage(e.target.value);
    if (!token) return;
    const socket = getSocket();

    if (!isTypingRef.current) {
      isTypingRef.current = true;
      socket.emit("typing:start", {
        channelId: selectedChannel?.id,
        conversationId: selectedConversation?.id,
      });
      lastTypingTimeRef.current = Date.now();
    } else {
      lastTypingTimeRef.current = Date.now();
    }

    if (localTypingTimeoutRef.current) {
      clearTimeout(localTypingTimeoutRef.current);
    }

    localTypingTimeoutRef.current = setTimeout(() => {
      const timeDiff = Date.now() - lastTypingTimeRef.current;
      if (timeDiff >= 2000 && isTypingRef.current) {
        socket.emit("typing:stop", {
          channelId: selectedChannel?.id,
          conversationId: selectedConversation?.id,
        });
        isTypingRef.current = false;
      }
    }, 2000);
  };

  const loadThreadReplies = async (messageId: string) => {
    if (loadingThreads[messageId]) return;
    setLoadingThreads((prev) => ({ ...prev, [messageId]: true }));
    try {
      const res = await channelsService.getMessageReplies(messageId);
      setThreadReplies((prev) => ({
        ...prev,
        [messageId]: normalizeMessages(res.data?.data),
      }));
    } catch (err) {
      toast.error(extractServerError(err, "Failed to load replies"));
    } finally {
      setLoadingThreads((prev) => ({ ...prev, [messageId]: false }));
    }
  };

  const toggleThread = async (msg: MessageWithThread) => {
    const nextOpen = !expandedThreads[msg.id];
    setExpandedThreads((prev) => ({ ...prev, [msg.id]: nextOpen }));
    if (nextOpen && !threadReplies[msg.id]) {
      await loadThreadReplies(msg.id);
    }
  };

  const startReply = async (msg: MessageWithThread) => {
    setReplyTo(msg);
    if (selectedChannel && !expandedThreads[msg.id]) {
      setExpandedThreads((prev) => ({ ...prev, [msg.id]: true }));
      if (!threadReplies[msg.id]) {
        await loadThreadReplies(msg.id);
      }
    }
  };

  const handleSend = async () => {
    if (!newMessage.trim() || sending) return;
    const text = newMessage.trim();
    setSending(true);

    if (isTypingRef.current) {
      getSocket().emit("typing:stop", {
        channelId: selectedChannel?.id,
        conversationId: selectedConversation?.id,
      });
      isTypingRef.current = false;
    }

    try {
      if (selectedChannel && replyTo) {
        // Persist thread reply via dedicated replies endpoint
        const res = await channelsService.sendMessageReply(replyTo.id, text);
        const sentReply = normalizeMessage(res.data.data);
        if (sentReply) {
          setThreadReplies((prev) => {
            const existing = prev[replyTo.id] || [];
            if (existing.some((r) => r.id === sentReply.id)) return prev;
            return { ...prev, [replyTo.id]: [...existing, sentReply] };
          });
          setMessages((prev) =>
            prev.map((m) =>
              m.id === replyTo.id
                ? { ...m, replyCount: (m.replyCount || 0) + 1 }
                : m,
            ),
          );
          setExpandedThreads((prev) => ({ ...prev, [replyTo.id]: true }));
        }
      } else if (selectedChannel) {
        const res = await channelsService.sendChannelMessage(
          selectedChannel.id,
          text,
        );
        const sent = normalizeMessage(
          res.data.data,
        ) as MessageWithThread | null;
        if (sent) {
          setMessages((prev) =>
            prev.some((m) => m.id === sent.id) ? prev : [...prev, sent],
          );
        }
      } else if (selectedConversation) {
        const res = await conversationsService.sendConversationMessage(
          selectedConversation.id,
          text,
          replyTo?.id || undefined,
        );
        const sent = normalizeMessage(
          res.data.data,
        ) as MessageWithThread | null;
        if (sent) {
          setMessages((prev) =>
            prev.some((m) => m.id === sent.id) ? prev : [...prev, sent],
          );
        }
      }

      setNewMessage("");
      setReplyTo(null);
    } catch (err) {
      toast.error(extractServerError(err, "Failed to send message"));
    } finally {
      setSending(false);
    }
  };

  const handleAddReaction = async (messageId: string, emoji: string) => {
    try {
      await channelsService.toggleReaction(messageId, emoji);
    } catch {
      toast.error("Failed to update reaction");
    }
  };

  const handleCastVote = async (messageId: string, optionIndex: number) => {
    try {
      const res = await channelsService.castVote(messageId, optionIndex);
      const updated = normalizeMessage(
        res.data.data,
      ) as MessageWithThread | null;
      if (updated) {
        setMessages((prev) =>
          prev.map((msg) => (msg.id === messageId ? updated : msg)),
        );
      }
    } catch {
      toast.error("Failed to cast vote");
    }
  };

  const handleCreatePoll = async (poll: NewPoll) => {
    if (!selectedChannel) return;
    try {
      const res = await channelsService.sendChannelMessage(
        selectedChannel.id,
        `Poll: ${poll.question}`,
        undefined,
        undefined,
        poll,
      );
      const created = normalizeMessage(
        res.data.data,
      ) as MessageWithThread | null;
      if (created) {
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [...prev, created],
        );
      }
      toast.success("Poll created");
    } catch (err) {
      toast.error("Failed to create poll");
      throw err;
    }
  };

  return {
    messages,
    threadReplies,
    expandedThreads,
    loadingThreads,
    newMessage,
    sending,
    replyTo,
    setReplyTo,
    typingUsers,
    messagesEndRef,
    handleInputChange,
    toggleThread,
    startReply,
    handleSend,
    handleAddReaction,
    handleCastVote,
    handleCreatePoll,
  };
}
