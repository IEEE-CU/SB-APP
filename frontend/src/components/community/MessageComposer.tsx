import type { useChatMessages } from "./useChatMessages";
import { BarChart2, Send } from "lucide-react";
import { Button } from "@/components/ui";

type Chat = ReturnType<typeof useChatMessages>;

type Props = Pick<
  Chat,
  | "newMessage"
  | "sending"
  | "replyTo"
  | "setReplyTo"
  | "typingUsers"
  | "handleInputChange"
  | "handleSend"
> & {
  /** Only channels have polls. */
  onCreatePoll?: () => void;
};

export function MessageComposer({
  newMessage,
  sending,
  replyTo,
  setReplyTo,
  typingUsers,
  handleInputChange,
  handleSend,
  onCreatePoll,
}: Props) {
  return (
    <>
      {Object.keys(typingUsers).length > 0 && (
        <div className="px-4 py-1 text-caption text-ink-muted">
          {Object.values(typingUsers).join(", ")}{" "}
          {Object.keys(typingUsers).length === 1 ? "is" : "are"} typing...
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
          {onCreatePoll && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onCreatePoll}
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
  );
}
