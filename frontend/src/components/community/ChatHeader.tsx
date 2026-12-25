import { Link } from "react-router-dom";
import { UserPresenceBadge } from "@/components/ui/UserPresenceBadge";
import { ArrowLeft, Hash, Lock, MessageSquare } from "lucide-react";
import { type Channel, type Conversation } from "@/types/models";

interface Props {
  selectedChannel: Channel | null;
  selectedConversation: Conversation | null;
  userId?: string;
  onBack: () => void;
}

export function ChatHeader({
  selectedChannel,
  selectedConversation,
  userId,
  onBack,
}: Props) {
  return (
    <div className="px-4 py-3 border-b border-hairline flex items-center justify-between gap-2 bg-surface">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          onClick={onBack}
          className="md:hidden p-1 rounded-md hover:bg-surface-hover text-ink-muted"
          aria-label="Back to list"
        >
          <ArrowLeft size={16} />
        </button>
        {selectedChannel ? (
          <>
            {selectedChannel.isPrivate ? (
              <Lock size={16} className="text-ink-muted flex-shrink-0" />
            ) : (
              <Hash size={16} className="text-ink-muted flex-shrink-0" />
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
            <Link
              to={`/channels/${selectedChannel.name}?view=board`}
              className="ml-auto text-caption font-medium text-primary hover:underline flex-shrink-0"
            >
              Whiteboard
            </Link>
          </>
        ) : (
          <>
            <MessageSquare size={16} className="text-ink-muted flex-shrink-0" />
            <h2 className="text-section text-ink truncate">
              {selectedConversation?.participants.find((p) => p.id !== userId)
                ?.name || "Direct Message"}
            </h2>
            <UserPresenceBadge
              userId={
                selectedConversation?.participants.find((p) => p.id !== userId)
                  ?.id
              }
            />
          </>
        )}
      </div>
    </div>
  );
}
