import type { MessagePoll } from "@/types/models";

interface PollCardProps {
  messageId: string;
  poll: MessagePoll;
  currentUserId?: string;
  onVote: (messageId: string, optionIndex: number) => void;
}

/** One poll under its message: a button per option, with its share of the votes. */
export default function PollCard({
  messageId,
  poll,
  currentUserId,
  onVote,
}: PollCardProps) {
  if (!poll?.question || !poll.options) return null;
  const total = poll.options.reduce((sum, o) => sum + o.votes.length, 0);

  return (
    <div className="mt-2 p-2.5 max-w-md bg-surface text-ink rounded-md border border-hairline space-y-1.5">
      <p className="font-medium text-body-sm">{poll.question}</p>
      <div className="space-y-1">
        {poll.options.map((option, index) => {
          const percent = total
            ? Math.round((option.votes.length / total) * 100)
            : 0;
          const mine = option.votes.includes(currentUserId || "");
          return (
            <button
              type="button"
              key={index}
              aria-pressed={mine}
              onClick={() => onVote(messageId, index)}
              className={`w-full relative overflow-hidden text-left px-2.5 py-1.5 rounded-sm border text-caption flex items-center justify-between gap-2 ${
                mine
                  ? "border-primary text-ink font-semibold"
                  : "border-hairline hover:bg-surface-hover text-ink-secondary"
              }`}
            >
              <span
                className={`absolute left-0 top-0 bottom-0 ${mine ? "bg-primary-soft" : "bg-canvas-soft"}`}
                style={{ width: `${percent}%` }}
              />
              <span className="relative z-10">{option.text}</span>
              <span className="relative z-10 tabular-nums">
                {option.votes.length} ({percent}%)
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
