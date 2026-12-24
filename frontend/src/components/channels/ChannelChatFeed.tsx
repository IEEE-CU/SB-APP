import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  BarChart2,
  CornerDownRight,
  MessageSquare,
  Send,
} from "lucide-react";
import { Message } from "@/types/models";
import { connectSocket, getSocket } from "@/lib/socket";
import { useAuthStore } from "@/store/authStore";
import { normalizeMessage, normalizeMessages } from "@/lib/messageContract";
import { rejoinOnConnect, refreshOnReconnect } from "@/lib/socketRejoin";
import { channelsService } from "@/services/channels";
import { useChannelMessages } from "@/queries/channels";
import { useScope } from "@/queries/useScope";
import {
  channelMessagesKey,
  patchMessages,
  withMessage,
  withReplyCount,
} from "@/queries/messageCache";
import { Button, EmptyState, LoadingSpinner } from "@/components/ui";
import { extractServerError } from "@/lib/format";
import EmojiReactionPicker from "@/components/messaging/EmojiReactionPicker";
import TypingIndicator from "@/components/messaging/TypingIndicator";
import toast from "react-hot-toast";
import PollCard from "@/components/channels/PollCard";
import CreatePollModal, {
  type NewPoll,
} from "@/components/channels/CreatePollModal";

interface ChannelChatFeedProps {
  channelId: string;
  channelName: string;
}

type MessageWithThread = Message & { replyCount?: number };

export default function ChannelChatFeed({
  channelId,
  channelName,
}: ChannelChatFeedProps) {
  const [threadReplies, setThreadReplies] = useState<Record<string, Message[]>>(
    {},
  );
  const [expandedThreads, setExpandedThreads] = useState<
    Record<string, boolean>
  >({});
  const [loadingThreads, setLoadingThreads] = useState<Record<string, boolean>>(
    {},
  );
  const [inputText, setInputText] = useState("");
  const [activeThreadParent, setActiveThreadParent] =
    useState<MessageWithThread | null>(null);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  // ids of the threads whose replies are on screen, read by the reconnect refresh below
  const loadedThreadsRef = useRef<string[]>([]);
  useEffect(() => {
    loadedThreadsRef.current = Object.keys(threadReplies);
  }, [threadReplies]);
  const [showCreatePoll, setShowCreatePoll] = useState(false);
  const userId = useAuthStore((state) => state.user?.id);
  const token = useAuthStore((state) => state.token);
  const client = useQueryClient();
  const { scope } = useScope();
  const messagesKey = channelMessagesKey(scope, channelId);

  // Messages live in the query cache: opening a channel again shows what was there at once
  // while a fresh copy loads, and socket events below are written into the same cache entry.
  const messagesQuery = useChannelMessages(channelId);
  const messages = (messagesQuery.data?.data ?? []) as MessageWithThread[];
  const loading = messagesQuery.isLoading;
  // A refresh that fails while messages are on screen keeps them (a toast explains).
  const error =
    messagesQuery.isError && messages.length === 0
      ? extractServerError(
          messagesQuery.error,
          "Failed to load channel messages.",
        )
      : null;
  const setMessages = (
    change: (list: MessageWithThread[]) => MessageWithThread[],
  ) => patchMessages<MessageWithThread>(client, messagesKey, change);

  // A vote changes only the poll; what else the list holds for the message stays.
  const replaceMessage = (msg: MessageWithThread) =>
    patchMessages<MessageWithThread>(client, messagesKey, (list) =>
      list.map((m) => (m.id === msg.id ? { ...m, poll: msg.poll } : m)),
    );

  const castVote = async (messageId: string, optionIndex: number) => {
    try {
      const res = await channelsService.castVote(messageId, optionIndex);
      const msg = normalizeMessage(res.data.data) as MessageWithThread | null;
      if (msg) replaceMessage(msg);
    } catch (err) {
      toast.error(extractServerError(err, "Failed to cast vote"));
    }
  };

  const createPoll = async (poll: NewPoll) => {
    try {
      const res = await channelsService.sendChannelMessage(
        channelId,
        `Poll: ${poll.question}`,
        undefined,
        undefined,
        poll,
      );
      const sent = normalizeMessage(res.data?.data) as MessageWithThread | null;
      if (sent) setMessages((list) => withMessage(list, sent));
      toast.success("Poll created");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to create poll"));
      throw err;
    }
  };

  useEffect(() => {
    setThreadReplies({});
    setExpandedThreads({});
    setActiveThreadParent(null);

    if (!token) return undefined;
    connectSocket();
    const socket = getSocket();
    const stopRejoin = rejoinOnConnect(socket, () =>
      socket.emit("channel:join", { channelId }),
    );

    // messages sent while the connection was down are never replayed: read the channel again
    let closed = false;
    const stopRefresh = refreshOnReconnect(socket, () => {
      // cancel first: a read still pending from before the drop would otherwise be reused,
      // and it may have been answered before the messages sent during the outage
      void client
        .cancelQueries({ queryKey: messagesKey, exact: true })
        .then(() =>
          client.refetchQueries(
            { queryKey: messagesKey, exact: true },
            { cancelRefetch: true },
          ),
        );
      // threads already open missed their replies too
      for (const parentId of loadedThreadsRef.current) {
        channelsService
          .getMessageReplies(parentId)
          .then((res) => {
            if (closed) return;
            const list = normalizeMessages(res.data?.data);
            setThreadReplies((prev) => ({ ...prev, [parentId]: list }));
          })
          .catch(() => {
            // the reply count on the parent still shows that replies exist; reopening retries
          });
      }
    });

    const handleNewMessage = (raw: unknown) => {
      const msg = normalizeMessage(raw) as MessageWithThread | null;
      if (msg && msg.channelId === channelId && !msg.parentId) {
        patchMessages<MessageWithThread>(client, messagesKey, (list) =>
          withMessage(list, msg),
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
        patchMessages<MessageWithThread>(client, messagesKey, (list) =>
          withReplyCount(list, payload.parentMessageId!, payload.replyCount!),
        );
      }
    };

    const handlePollUpdate = (raw: unknown) => {
      const msg = normalizeMessage(raw) as MessageWithThread | null;
      if (msg && msg.channelId === channelId) replaceMessage(msg);
    };

    socket.on("message:poll:update", handlePollUpdate);
    socket.on("message:new", handleNewMessage);
    socket.on("message:reply", handleReplyEvent);

    return () => {
      closed = true;
      stopRejoin();
      stopRefresh();
      socket.emit("channel:leave", { channelId });
      socket.off("message:new", handleNewMessage);
      socket.off("message:poll:update", handlePollUpdate);
      socket.off("message:reply", handleReplyEvent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- messagesKey is derived from channelId and scope
  }, [channelId, token, scope, client]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const loadThreadReplies = async (messageId: string) => {
    if (loadingThreads[messageId]) return;
    setLoadingThreads((prev) => ({ ...prev, [messageId]: true }));
    try {
      const res = await channelsService.getMessageReplies(messageId);
      const list = normalizeMessages(res.data?.data);
      setThreadReplies((prev) => ({ ...prev, [messageId]: list }));
    } catch (err) {
      toast.error(extractServerError(err, "Failed to load thread replies"));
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
    setActiveThreadParent(msg);
    if (!expandedThreads[msg.id]) {
      setExpandedThreads((prev) => ({ ...prev, [msg.id]: true }));
      if (!threadReplies[msg.id]) {
        await loadThreadReplies(msg.id);
      }
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || sending) return;
    const text = inputText.trim();
    setInputText("");
    setSending(true);

    try {
      if (activeThreadParent) {
        const res = await channelsService.sendMessageReply(
          activeThreadParent.id,
          text,
        );
        const sentReply = normalizeMessage(res.data?.data);
        if (sentReply) {
          setThreadReplies((prev) => {
            const existing = prev[activeThreadParent.id] || [];
            if (existing.some((r) => r.id === sentReply.id)) return prev;
            return {
              ...prev,
              [activeThreadParent.id]: [...existing, sentReply],
            };
          });
          setMessages((list) =>
            list.map((m) =>
              m.id === activeThreadParent.id
                ? { ...m, replyCount: (m.replyCount || 0) + 1 }
                : m,
            ),
          );
          setExpandedThreads((prev) => ({
            ...prev,
            [activeThreadParent.id]: true,
          }));
        }
        setActiveThreadParent(null);
      } else {
        const res = await channelsService.sendChannelMessage(channelId, text);
        const sent = normalizeMessage(
          res.data?.data,
        ) as MessageWithThread | null;
        if (sent) {
          setMessages((list) => withMessage(list, sent));
        }
      }
    } catch (err) {
      setInputText(text);
      toast.error(extractServerError(err, "Failed to send message"));
    } finally {
      setSending(false);
    }
  };

  const parentMessages = messages.filter((m) => !m.parentId);

  return (
    <div className="flex flex-col h-full bg-surface rounded-md border border-hairline overflow-hidden">
      <div className="px-4 py-3 border-b border-hairline flex items-center justify-between bg-surface">
        <div className="flex items-center gap-2">
          <MessageSquare size={16} className="text-primary" />
          <h2 className="text-section text-ink"># {channelName}</h2>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {loading ? (
          <LoadingSpinner />
        ) : error ? (
          <EmptyState
            icon={<AlertCircle size={20} />}
            title="Could not load messages"
            description={error}
            action={
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void messagesQuery.refetch()}
              >
                Retry
              </Button>
            }
          />
        ) : parentMessages.length === 0 ? (
          <EmptyState
            icon={<MessageSquare size={20} />}
            title={`No messages in #${channelName}`}
            description="Send the first message below to start the conversation."
          />
        ) : (
          parentMessages.map((msg) => {
            const loadedReplies = threadReplies[msg.id] || [];
            const replyCount = Math.max(
              msg.replyCount || 0,
              loadedReplies.length,
            );
            const isExpanded = Boolean(expandedThreads[msg.id]);

            return (
              <div
                key={msg.id}
                className="flex gap-3 hover:bg-surface-hover p-2 rounded-md"
              >
                <div className="w-7 h-7 rounded-md bg-primary-soft text-primary flex items-center justify-center font-semibold text-caption uppercase flex-shrink-0">
                  {msg.sender?.name?.[0] || "U"}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="text-body-sm font-medium text-ink">
                      {msg.sender?.name || "Member"}
                    </span>
                    <span className="text-caption text-ink-muted">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="text-body-sm text-ink mt-0.5 whitespace-pre-wrap">
                    {msg.content}
                  </p>

                  {msg.poll && (
                    <PollCard
                      messageId={msg.id}
                      poll={msg.poll}
                      currentUserId={userId}
                      onVote={castVote}
                    />
                  )}

                  <EmojiReactionPicker
                    messageId={msg.id}
                    reactions={msg.reactions}
                  />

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
                    <button
                      type="button"
                      onClick={() => startReply(msg)}
                      className="text-caption text-ink-muted hover:text-primary font-medium"
                    >
                      Reply
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-2 pl-3 border-l-2 border-hairline space-y-2">
                      {loadingThreads[msg.id] ? (
                        <p className="text-caption text-ink-muted">
                          Loading replies...
                        </p>
                      ) : loadedReplies.length === 0 ? (
                        <p className="text-caption text-ink-muted">
                          No replies yet.
                        </p>
                      ) : (
                        loadedReplies.map((reply) => (
                          <div key={reply.id} className="text-body-sm">
                            <div className="flex items-baseline gap-2">
                              <span className="text-caption font-medium text-ink">
                                {reply.sender?.name || "Member"}
                              </span>
                              <span className="text-[11px] text-ink-muted">
                                {new Date(reply.createdAt).toLocaleTimeString(
                                  [],
                                  { hour: "2-digit", minute: "2-digit" },
                                )}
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
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {activeThreadParent && (
        <div className="px-4 py-2 bg-primary-soft border-t border-hairline flex items-center justify-between text-caption text-ink-secondary">
          <span className="truncate">
            Replying in thread to{" "}
            <strong>{activeThreadParent.sender?.name}</strong>:{" "}
            {activeThreadParent.content}
          </span>
          <button
            type="button"
            onClick={() => setActiveThreadParent(null)}
            className="text-primary hover:underline font-medium ml-2 flex-shrink-0"
          >
            Cancel
          </button>
        </div>
      )}

      <form
        onSubmit={handleSend}
        className="p-3 border-t border-hairline bg-canvas-soft flex flex-col gap-1"
      >
        <TypingIndicator channelId={channelId} />
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            title="Create Poll"
            aria-label="Create poll"
            onClick={() => setShowCreatePoll(true)}
          >
            <BarChart2 size={14} />
          </Button>
          <input
            type="text"
            placeholder={
              activeThreadParent
                ? `Reply to ${activeThreadParent.sender?.name}...`
                : `Message #${channelName}...`
            }
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value);
              getSocket().emit("typing:start", { channelId });
            }}
            className="flex-1 h-9 px-3 rounded-md bg-surface border border-hairline text-ink text-body-sm focus:outline-none focus:border-primary"
          />
          <Button
            type="submit"
            size="sm"
            disabled={!inputText.trim() || sending}
            loading={sending}
          >
            <Send size={14} />
          </Button>
        </div>
      </form>

      <CreatePollModal
        isOpen={showCreatePoll}
        onClose={() => setShowCreatePoll(false)}
        onCreate={createPoll}
      />
    </div>
  );
}
