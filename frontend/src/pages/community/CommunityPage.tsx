import { useCallback, useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";
import {
  AlertCircle,
  ArrowLeft,
  BarChart2,
  CornerDownRight,
  Hash,
  Lock,
  MessageSquare,
  Plus,
  Reply,
  Send,
} from "lucide-react";
import { channelsService } from "@/services/channels";
import { activeSocietyId as getActiveSocietyId } from "@/lib/backendPayload";
import { conversationsService } from "@/services/conversations";
import { userService } from "@/services/users";
import { useAuthStore } from "@/store/authStore";
import { usePermissions } from "@/hooks/usePermissions";
import { useSocietyStore } from "@/store/societyStore";
import { getSocket, connectSocket } from "@/lib/socket";
import { rejoinOnConnect } from "@/lib/socketRejoin";
import {
  groupReactions,
  normalizeMessage,
  normalizeMessages,
} from "@/lib/messageContract";
import {
  Button,
  EmptyState,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  Textarea,
} from "@/components/ui";
import { extractServerError } from "@/lib/format";
import type { Channel, Conversation, Message, User } from "@/types/models";
import toast from "react-hot-toast";

type MessageWithThread = Message & { replyCount?: number };

const withParticipants = (c: any): Conversation => {
  if (c.participants) return c;
  const participants = [];
  if (c.userOneId) {
    participants.push(
      typeof c.userOneId === "object"
        ? {
            id: c.userOneId._id || c.userOneId.id,
            name: c.userOneId.name || "User",
          }
        : { id: c.userOneId, name: "User" },
    );
  }
  if (c.userTwoId) {
    participants.push(
      typeof c.userTwoId === "object"
        ? {
            id: c.userTwoId._id || c.userTwoId.id,
            name: c.userTwoId.name || "User",
          }
        : { id: c.userTwoId, name: "User" },
    );
  }
  return { ...c, participants };
};

export default function CommunityPage() {
  const { token, user } = useAuthStore();
  const { isSuperAdmin } = usePermissions();
  const { activeSocietyId } = useSocietyStore();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [channels, setChannels] = useState<Channel[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);

  const [activeTab, setActiveTab] = useState<"channels" | "dms">("channels");
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [selectedConversation, setSelectedConversation] =
    useState<Conversation | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);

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

  // Create channel modal
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelDesc, setNewChannelDesc] = useState("");
  const [newChannelPrivate, setNewChannelPrivate] = useState(false);
  const [newChannelCategory, setNewChannelCategory] = useState("");
  const [creatingChannel, setCreatingChannel] = useState(false);

  // Create DM modal
  const [showCreateDm, setShowCreateDm] = useState(false);
  const [recipients, setRecipients] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [recipientsStatus, setRecipientsStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const isAdmin = isSuperAdmin;

  // Create Poll modal
  const [showCreatePoll, setShowCreatePoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const initData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [chanRes, convRes] = await Promise.all([
        channelsService.getChannels(activeSocietyId || undefined),
        conversationsService.getConversations(),
      ]);
      const chanList = Array.isArray(chanRes.data.data)
        ? chanRes.data.data
        : [];
      const chatOnly = chanList.filter((c) => (c.type ?? "chat") === "chat");
      setChannels(chatOnly);

      const rawConvs = Array.isArray(convRes.data.data)
        ? convRes.data.data
        : [];
      setConversations(rawConvs.map(withParticipants));

      setSelectedChannel((prev) => {
        if (prev && chatOnly.some((c) => c.id === prev.id)) return prev;
        return chatOnly[0] || null;
      });
    } catch (err) {
      setLoadError(extractServerError(err, "Failed to load community chat."));
    } finally {
      setLoading(false);
    }

    if (isSuperAdmin) {
      try {
        const userRes = await userService.getUsers(1, 100);
        setAllUsers(
          Array.isArray((userRes.data as any).data)
            ? (userRes.data as any).data
            : [],
        );
      } catch {
        setAllUsers([]);
      }
    }
  }, [activeSocietyId, isSuperAdmin]);

  useEffect(() => {
    initData();
  }, [initData]);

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
              ? { ...m, replyCount: payload.replyCount }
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
          setMessages(normalizeMessages(res.data.data) as MessageWithThread[]);
        } catch {
          toast.error("Failed to load messages");
        }
      } else if (selectedConversation) {
        try {
          const res = await conversationsService.getConversationMessages(
            selectedConversation.id,
          );
          setMessages(normalizeMessages(res.data.data) as MessageWithThread[]);
        } catch {
          toast.error("Failed to load messages");
        }
      }
    };
    loadMessages();
  }, [selectedChannel, selectedConversation]);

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

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim()) return;
    setCreatingChannel(true);
    try {
      const res = await channelsService.createChannel({
        name: newChannelName.trim().toLowerCase().replace(/\s+/g, "-"),
        description: newChannelDesc.trim() || undefined,
        isPrivate: newChannelPrivate,
        societyId: activeSocietyId || user?.societyId || undefined,
        categoryName: newChannelCategory.trim() || undefined,
      } as any);
      const created = res.data.data;
      setChannels((prev) => [...prev, created]);
      setSelectedChannel(created);
      setSelectedConversation(null);
      setMobileShowChat(true);
      setShowCreateChannel(false);
      setNewChannelName("");
      setNewChannelDesc("");
      setNewChannelCategory("");
      setNewChannelPrivate(false);
      window.dispatchEvent(new Event("channel-created"));
      toast.success("Channel created");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to create channel"));
    } finally {
      setCreatingChannel(false);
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

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !pollQuestion.trim() ||
      pollOptions.filter((o) => o.trim()).length < 2
    ) {
      toast.error("Question and at least 2 options are required");
      return;
    }
    setSending(true);
    try {
      const pollData = {
        question: pollQuestion.trim(),
        options: pollOptions
          .filter((o) => o.trim())
          .map((text) => ({ text, votes: [] })),
      };

      if (selectedChannel) {
        const res = await channelsService.sendChannelMessage(
          selectedChannel.id,
          `Poll: ${pollQuestion}`,
          undefined,
          undefined,
          pollData,
        );
        const created = normalizeMessage(
          res.data.data,
        ) as MessageWithThread | null;
        if (created) {
          setMessages((prev) =>
            prev.some((m) => m.id === created.id) ? prev : [...prev, created],
          );
        }
      }
      setShowCreatePoll(false);
      setPollQuestion("");
      setPollOptions(["", ""]);
      toast.success("Poll created");
    } catch {
      toast.error("Failed to create poll");
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (!showCreateDm || isAdmin) return;
    let cancelled = false;
    setRecipients([]);
    setRecipientsStatus("loading");
    conversationsService
      .getRecipients()
      .then((res) => {
        if (cancelled) return;
        const data = res.data?.data;
        setRecipients(Array.isArray(data) ? data : []);
        setRecipientsStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setRecipients([]);
        setRecipientsStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [showCreateDm, isAdmin, user?.id]);

  const handleStartDm = async (targetUser: { id: string }) => {
    try {
      const targetSociety = (targetUser as { societyId?: unknown }).societyId;
      const targetSocietyId =
        typeof targetSociety === "string"
          ? targetSociety
          : ((targetSociety as { id?: string; _id?: string } | null)?.id ??
            (targetSociety as { _id?: string } | null)?._id);
      const res = await conversationsService.createConversation(
        [targetUser.id],
        isAdmin ? targetSocietyId || getActiveSocietyId() : undefined,
      );
      const created = withParticipants(res.data.data);
      setConversations((prev) =>
        prev.some((c) => c.id === created.id) ? prev : [...prev, created],
      );
      setSelectedConversation(created);
      setSelectedChannel(null);
      setMobileShowChat(true);
      setShowCreateDm(false);
    } catch {
      toast.error("Failed to start conversation");
    }
  };

  if (loading) return <LoadingSpinner />;

  if (loadError) {
    return (
      <div className="space-y-4">
        <PageHeader title="Chat" />
        <EmptyState
          icon={<AlertCircle size={20} />}
          title="Could not load chat"
          description={loadError}
          action={
            <Button size="sm" variant="secondary" onClick={initData}>
              Retry
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 h-[calc(100vh-7rem)]">
      <PageHeader
        title="Chat"
        count={channels.length}
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowCreateDm(true)}
            >
              <Plus size={14} />
              New DM
            </Button>
            <Button size="sm" onClick={() => setShowCreateChannel(true)}>
              <Plus size={14} />
              New channel
            </Button>
          </div>
        }
      />

      <div className="flex-1 min-h-0 flex bg-surface border border-hairline rounded-md overflow-hidden">
        {/* Left list */}
        <div
          className={`w-full md:w-64 border-r border-hairline bg-canvas-soft flex flex-col h-full ${
            mobileShowChat ? "hidden md:flex" : "flex"
          }`}
        >
          <div className="flex p-2 border-b border-hairline gap-1 bg-surface">
            <button
              type="button"
              onClick={() => setActiveTab("channels")}
              className={`flex-1 py-1.5 px-2.5 rounded-md text-caption font-medium ${
                activeTab === "channels"
                  ? "bg-primary-soft text-primary"
                  : "text-ink-secondary hover:bg-surface-hover"
              }`}
            >
              Channels
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("dms")}
              className={`flex-1 py-1.5 px-2.5 rounded-md text-caption font-medium ${
                activeTab === "dms"
                  ? "bg-primary-soft text-primary"
                  : "text-ink-secondary hover:bg-surface-hover"
              }`}
            >
              Direct messages
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
            {activeTab === "channels" ? (
              channels.length === 0 ? (
                <div className="py-6 px-2 text-center space-y-2">
                  <p className="text-caption text-ink-muted">
                    No channels yet.
                  </p>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowCreateChannel(true)}
                  >
                    <Plus size={13} />
                    Create first channel
                  </Button>
                </div>
              ) : (
                Object.entries(
                  channels.reduce(
                    (acc, chan) => {
                      const cat = chan.categoryName || "text channels";
                      if (!acc[cat]) acc[cat] = [];
                      acc[cat].push(chan);
                      return acc;
                    },
                    {} as Record<string, Channel[]>,
                  ),
                ).map(([category, chans]) => (
                  <div key={category} className="space-y-1">
                    <p className="text-caption font-medium text-ink-muted px-2 capitalize">
                      {category}
                    </p>
                    <div className="space-y-0.5">
                      {chans.map((chan) => (
                        <button
                          type="button"
                          key={chan.id}
                          onClick={() => {
                            setSelectedChannel(chan);
                            setSelectedConversation(null);
                            setMobileShowChat(true);
                          }}
                          className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-body-sm ${
                            selectedChannel?.id === chan.id
                              ? "bg-primary-soft text-primary font-medium"
                              : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                          }`}
                        >
                          {chan.isPrivate ? (
                            <Lock size={14} className="flex-shrink-0" />
                          ) : (
                            <Hash size={14} className="flex-shrink-0" />
                          )}
                          <span className="truncate">{chan.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )
            ) : conversations.length === 0 ? (
              <div className="py-6 px-2 text-center space-y-2">
                <p className="text-caption text-ink-muted">
                  No direct messages yet.
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowCreateDm(true)}
                >
                  <Plus size={13} />
                  Start a DM
                </Button>
              </div>
            ) : (
              <div className="space-y-0.5">
                {conversations.map((conv) => {
                  const participants = conv.participants || [];
                  const partner =
                    participants.find((p) => p.id !== user?.id) ||
                    participants[0];
                  return (
                    <button
                      type="button"
                      key={conv.id}
                      onClick={() => {
                        setSelectedConversation(conv);
                        setSelectedChannel(null);
                        setMobileShowChat(true);
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-body-sm ${
                        selectedConversation?.id === conv.id
                          ? "bg-primary-soft text-primary font-medium"
                          : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                      }`}
                    >
                      <div className="w-6 h-6 rounded-md bg-primary-soft text-primary flex items-center justify-center font-semibold text-caption uppercase flex-shrink-0">
                        {partner?.name?.[0] || "U"}
                      </div>
                      <span className="truncate font-medium">
                        {partner?.name || "User"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right chat pane */}
        <div
          className={`flex-1 flex flex-col h-full bg-surface min-w-0 ${
            mobileShowChat ? "flex" : "hidden md:flex"
          }`}
        >
          {selectedChannel || selectedConversation ? (
            <>
              <div className="px-4 py-3 border-b border-hairline flex items-center justify-between gap-2 bg-surface">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    className="md:hidden p-1 rounded-md hover:bg-surface-hover text-ink-muted"
                    aria-label="Back to list"
                  >
                    <ArrowLeft size={16} />
                  </button>
                  {selectedChannel ? (
                    <>
                      {selectedChannel.isPrivate ? (
                        <Lock
                          size={16}
                          className="text-ink-muted flex-shrink-0"
                        />
                      ) : (
                        <Hash
                          size={16}
                          className="text-ink-muted flex-shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <h2 className="text-section text-ink truncate">
                          {selectedChannel.name}
                        </h2>
                        {selectedChannel.description && (
                          <p className="text-caption text-ink-muted truncate">
                            {selectedChannel.description}
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <MessageSquare
                        size={16}
                        className="text-ink-muted flex-shrink-0"
                      />
                      <h2 className="text-section text-ink truncate">
                        {selectedConversation?.participants.find(
                          (p) => p.id !== user?.id,
                        )?.name || "Direct Message"}
                      </h2>
                    </>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                {messages.length === 0 ? (
                  <EmptyState
                    icon={<MessageSquare size={20} />}
                    title="No messages yet"
                    description="Start the conversation by sending a message below."
                  />
                ) : (
                  messages.map((msg) => {
                    const isMe = msg.sender.id === user?.id;
                    const loadedReplies = threadReplies[msg.id] || [];
                    const replyCount = Math.max(
                      msg.replyCount || 0,
                      loadedReplies.length,
                    );
                    const isExpanded = Boolean(expandedThreads[msg.id]);

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMe ? "items-end" : "items-start"} group/msg`}
                      >
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-caption font-medium text-ink-secondary">
                            {msg.sender.name}
                          </span>
                          <span className="text-[11px] text-ink-faint">
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>

                        <div className="relative max-w-[85%] sm:max-w-[70%]">
                          <div
                            className={`rounded-md px-3 py-2 text-body-sm border ${
                              isMe
                                ? "bg-primary text-on-primary border-primary"
                                : "bg-canvas-soft text-ink border-hairline"
                            }`}
                          >
                            <div
                              dangerouslySetInnerHTML={{
                                __html: DOMPurify.sanitize(msg.content),
                              }}
                            />

                            {(msg as any).poll &&
                              (msg as any).poll.question && (
                                <div className="mt-2 p-2.5 bg-surface text-ink rounded-md border border-hairline space-y-1.5">
                                  <p className="font-medium text-body-sm">
                                    {(msg as any).poll.question}
                                  </p>
                                  <div className="space-y-1">
                                    {(msg as any).poll.options.map(
                                      (opt: any, optIdx: number) => {
                                        const totalVotes = (
                                          msg as any
                                        ).poll.options.reduce(
                                          (sum: number, o: any) =>
                                            sum + o.votes.length,
                                          0,
                                        );
                                        const percent =
                                          totalVotes > 0
                                            ? Math.round(
                                                (opt.votes.length /
                                                  totalVotes) *
                                                  100,
                                              )
                                            : 0;
                                        const hasVoted = opt.votes.includes(
                                          user?.id || "",
                                        );
                                        return (
                                          <button
                                            type="button"
                                            key={optIdx}
                                            onClick={() =>
                                              handleCastVote(msg.id, optIdx)
                                            }
                                            className={`w-full relative overflow-hidden text-left px-2.5 py-1.5 rounded-sm border text-caption flex items-center justify-between ${
                                              hasVoted
                                                ? "border-primary text-primary font-medium"
                                                : "border-hairline hover:bg-surface-hover text-ink-secondary"
                                            }`}
                                          >
                                            <div
                                              className={`absolute left-0 top-0 bottom-0 ${
                                                hasVoted
                                                  ? "bg-primary-soft"
                                                  : "bg-canvas-soft"
                                              }`}
                                              style={{ width: `${percent}%` }}
                                            />
                                            <span className="relative z-10">
                                              {opt.text}
                                            </span>
                                            <span className="relative z-10 tabular-nums">
                                              {percent}% ({opt.votes.length})
                                            </span>
                                          </button>
                                        );
                                      },
                                    )}
                                  </div>
                                </div>
                              )}
                          </div>

                          {/* Hover actions */}
                          <div className="absolute -top-3 right-1 flex items-center bg-surface border border-hairline rounded-md shadow-popover px-1 py-0.5 opacity-0 group-hover/msg:opacity-100 gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleAddReaction(msg.id, "👍")}
                              className="hover:bg-surface-hover p-1 rounded-sm text-caption"
                            >
                              👍
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAddReaction(msg.id, "❤️")}
                              className="hover:bg-surface-hover p-1 rounded-sm text-caption"
                            >
                              ❤️
                            </button>
                            <button
                              type="button"
                              onClick={() => startReply(msg)}
                              className="hover:bg-surface-hover p-1 rounded-sm text-ink-secondary hover:text-ink"
                              title="Reply"
                            >
                              <Reply size={13} />
                            </button>
                          </div>
                        </div>

                        {msg.reactions && msg.reactions.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {msg.reactions.map((react, idx) => (
                              <button
                                type="button"
                                key={idx}
                                onClick={() =>
                                  handleAddReaction(msg.id, react.emoji)
                                }
                                className={`flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-sm border ${
                                  react.users.includes(user?.id || "")
                                    ? "bg-primary-soft border-primary/30 text-primary font-medium"
                                    : "bg-surface border-hairline text-ink-secondary"
                                }`}
                              >
                                <span>{react.emoji}</span>
                                <span>{react.users.length}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {selectedChannel && (
                          <div className="mt-1 flex items-center gap-3">
                            {replyCount > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleThread(msg)}
                                className="flex items-center gap-1 text-caption text-primary hover:underline font-medium"
                              >
                                <CornerDownRight size={12} />
                                {isExpanded
                                  ? `Hide ${replyCount} ${replyCount === 1 ? "reply" : "replies"}`
                                  : `${replyCount} ${replyCount === 1 ? "reply" : "replies"}`}
                              </button>
                            )}
                          </div>
                        )}

                        {selectedChannel && isExpanded && (
                          <div className="mt-1.5 pl-3 border-l-2 border-hairline space-y-1.5 max-w-[85%] sm:max-w-[70%]">
                            {loadingThreads[msg.id] ? (
                              <p className="text-caption text-ink-muted">
                                Loading replies...
                              </p>
                            ) : (
                              loadedReplies.map((reply) => (
                                <div key={reply.id} className="text-body-sm">
                                  <div className="flex items-baseline gap-2">
                                    <span className="text-caption font-medium text-ink">
                                      {reply.sender.name}
                                    </span>
                                    <span className="text-[11px] text-ink-faint">
                                      {new Date(
                                        reply.createdAt,
                                      ).toLocaleTimeString([], {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                    </span>
                                  </div>
                                  <p className="text-body-sm text-ink-secondary whitespace-pre-wrap">
                                    {reply.content}
                                  </p>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {Object.keys(typingUsers).length > 0 && (
                <div className="px-4 py-1 text-caption text-ink-muted">
                  {Object.values(typingUsers).join(", ")}{" "}
                  {Object.keys(typingUsers).length === 1 ? "is" : "are"}{" "}
                  typing...
                </div>
              )}

              {replyTo && (
                <div className="mx-4 mb-1 px-3 py-1.5 bg-primary-soft border-l-2 border-primary rounded-r-md flex items-center justify-between text-caption text-ink-secondary">
                  <span className="truncate">
                    Replying to <strong>{replyTo.sender.name}</strong>:{" "}
                    {replyTo.content}
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="text-primary font-medium ml-2"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <div className="p-3 border-t border-hairline bg-canvas-soft">
                <div className="flex gap-2 items-center">
                  {selectedChannel && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowCreatePoll(true)}
                      title="Create Poll"
                    >
                      <BarChart2 size={14} />
                    </Button>
                  )}
                  <input
                    type="text"
                    value={newMessage}
                    onChange={handleInputChange}
                    onKeyDown={(e) => e.key === "Enter" && handleSend()}
                    placeholder={
                      replyTo
                        ? `Reply to ${replyTo.sender.name}...`
                        : "Type your message..."
                    }
                    className="flex-1 h-9 px-3 bg-surface border border-hairline rounded-md text-body-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-primary"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSend}
                    loading={sending}
                    disabled={!newMessage.trim()}
                  >
                    <Send size={14} />
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-6">
              <EmptyState
                icon={<MessageSquare size={22} />}
                title={
                  channels.length === 0
                    ? "No channels yet"
                    : "Select a channel or conversation"
                }
                description={
                  channels.length === 0
                    ? "Create the first channel in this workspace to start collaborating."
                    : "Pick a channel or direct message from the left to view messages."
                }
                action={
                  channels.length === 0 ? (
                    <Button
                      size="sm"
                      onClick={() => setShowCreateChannel(true)}
                    >
                      <Plus size={14} />
                      Create first channel
                    </Button>
                  ) : undefined
                }
              />
            </div>
          )}
        </div>
      </div>

      {/* Create Channel Modal */}
      <Modal
        isOpen={showCreateChannel}
        onClose={() => setShowCreateChannel(false)}
        title="Create channel"
      >
        <form onSubmit={handleCreateChannel} className="space-y-3">
          <Input
            id="comm-chan-name"
            label="Channel name *"
            value={newChannelName}
            onChange={(e) => setNewChannelName(e.target.value)}
            placeholder="e.g. general"
            required
          />
          <Input
            id="comm-chan-cat"
            label="Category"
            value={newChannelCategory}
            onChange={(e) => setNewChannelCategory(e.target.value)}
            placeholder="e.g. text channels"
          />
          <Textarea
            id="comm-chan-desc"
            label="Description"
            value={newChannelDesc}
            onChange={(e) => setNewChannelDesc(e.target.value)}
            placeholder="What is this channel about?"
            rows={3}
          />
          <label className="flex items-center gap-2 text-body-sm text-ink-secondary">
            <input
              type="checkbox"
              checked={newChannelPrivate}
              onChange={(e) => setNewChannelPrivate(e.target.checked)}
              className="rounded border-hairline text-primary focus:ring-primary"
            />
            Make private channel
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowCreateChannel(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              loading={creatingChannel}
              disabled={!newChannelName.trim()}
            >
              Create channel
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create Poll Modal */}
      <Modal
        isOpen={showCreatePoll}
        onClose={() => setShowCreatePoll(false)}
        title="Create poll"
      >
        <form onSubmit={handleCreatePoll} className="space-y-3">
          <Input
            id="poll-question"
            label="Question *"
            value={pollQuestion}
            onChange={(e) => setPollQuestion(e.target.value)}
            placeholder="What is your question?"
            required
          />
          <div className="space-y-2">
            <span className="text-caption font-medium text-ink-secondary block">
              Options
            </span>
            {pollOptions.map((opt, idx) => (
              <Input
                key={idx}
                value={opt}
                onChange={(e) => {
                  const next = [...pollOptions];
                  next[idx] = e.target.value;
                  setPollOptions(next);
                }}
                placeholder={`Option ${idx + 1}`}
              />
            ))}
            <button
              type="button"
              onClick={() => setPollOptions([...pollOptions, ""])}
              className="text-caption text-primary font-medium hover:underline"
            >
              + Add option
            </button>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowCreatePoll(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              loading={sending}
              disabled={
                !pollQuestion.trim() ||
                pollOptions.filter((o) => o.trim()).length < 2
              }
            >
              Create poll
            </Button>
          </div>
        </form>
      </Modal>

      {/* New DM Modal */}
      <Modal
        isOpen={showCreateDm}
        onClose={() => setShowCreateDm(false)}
        title="New direct message"
      >
        <div className="space-y-3">
          <p className="text-caption text-ink-muted">
            Select a member to start chatting with:
          </p>
          <div className="max-h-60 overflow-y-auto border border-hairline rounded-md divide-y divide-hairline">
            {!isAdmin && recipientsStatus === "loading" && (
              <p className="px-3 py-2 text-caption text-ink-muted">
                Loading members...
              </p>
            )}
            {!isAdmin && recipientsStatus === "error" && (
              <p className="px-3 py-2 text-caption text-red-600">
                Could not load members. Close and try again.
              </p>
            )}
            {!isAdmin &&
              recipientsStatus === "ready" &&
              recipients.length === 0 && (
                <p className="px-3 py-2 text-caption text-ink-muted">
                  No other members are available to message.
                </p>
              )}
            {(isAdmin ? allUsers : recipients)
              .filter((u) => u.id !== user?.id)
              .map((target) => (
                <button
                  type="button"
                  key={target.id}
                  onClick={() => handleStartDm(target)}
                  className="w-full text-left px-3 py-2 hover:bg-surface-hover flex items-center gap-2.5"
                >
                  <div className="w-6 h-6 rounded-md bg-primary-soft text-primary flex items-center justify-center font-semibold text-caption uppercase flex-shrink-0">
                    {target.name[0]}
                  </div>
                  <span className="text-body-sm font-medium text-ink">
                    {target.name}
                  </span>
                </button>
              ))}
          </div>
          <div className="flex justify-end">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowCreateDm(false)}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
