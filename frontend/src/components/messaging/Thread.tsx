import { CornerDownRight } from "lucide-react";
import type { Message } from "@/types/models";

export function ReplyToggle({
  count,
  expanded,
  onClick,
}: {
  count: number;
  expanded: boolean;
  onClick: () => void;
}) {
  const label = `${count} ${count === 1 ? "reply" : "replies"}`;
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 text-caption text-primary hover:underline font-medium"
    >
      <CornerDownRight size={12} />
      {expanded ? `Hide ${label}` : label}
    </button>
  );
}

export function ReplyList({
  replies,
  loading,
}: {
  replies: Message[];
  loading: boolean;
}) {
  if (loading) {
    return <p className="text-caption text-ink-muted">Loading replies...</p>;
  }
  if (replies.length === 0) {
    return <p className="text-caption text-ink-muted">No replies yet.</p>;
  }
  return replies.map((reply) => (
    <div key={reply.id} className="text-body-sm">
      <div className="flex items-baseline gap-2">
        <span className="text-caption font-medium text-ink">
          {reply.sender?.name || "Member"}
        </span>
        <span className="text-[11px] text-ink-muted">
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
  ));
}
