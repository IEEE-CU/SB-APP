import type { useChatMessages } from "./useChatMessages";
import PollCard from "@/components/channels/PollCard";
import { CornerDownRight, MessageSquare, Reply } from "lucide-react";
import { EmptyState } from "@/components/ui";

type Chat = ReturnType<typeof useChatMessages>;

type Props = Pick<
  Chat,
  | "messages"
  | "threadReplies"
  | "expandedThreads"
  | "loadingThreads"
  | "messagesEndRef"
  | "toggleThread"
  | "startReply"
  | "handleAddReaction"
  | "handleCastVote"
> & {
  userId?: string;
  /** Replies are threaded in channels only. */
  inChannel: boolean;
};

export function MessageList({
  messages,
  threadReplies,
  expandedThreads,
  loadingThreads,
  messagesEndRef,
  toggleThread,
  startReply,
  handleAddReaction,
  handleCastVote,
  userId,
  inChannel,
}: Props) {
  return (
    <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
      {messages.length === 0 ? (
        <EmptyState
          icon={<MessageSquare size={20} />}
          title="No messages yet"
          description="Start the conversation by sending a message below."
        />
      ) : (
        messages.map((msg) => {
          const isMe = msg.sender.id === userId;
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
                  <div className="whitespace-pre-wrap break-words">
                    {msg.content}
                  </div>

                  {msg.poll && (
                    <PollCard
                      messageId={msg.id}
                      poll={msg.poll}
                      currentUserId={userId}
                      onVote={handleCastVote}
                    />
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
                      onClick={() => handleAddReaction(msg.id, react.emoji)}
                      className={`flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-sm border ${
                        react.users.includes(userId || "")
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

              {inChannel && (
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

              {inChannel && isExpanded && (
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
                            {new Date(reply.createdAt).toLocaleTimeString([], {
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
  );
}
