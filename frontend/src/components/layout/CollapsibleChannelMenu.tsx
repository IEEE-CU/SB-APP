import { useState } from "react";
import { NavLink } from "react-router-dom";
import { ChevronDown, LayoutGrid, MessageSquare, Plus } from "lucide-react";
import { useSocietyStore } from "@/store/societyStore";
import { useAuthStore } from "@/store/authStore";
import { useChannels } from "@/queries/channels";
import CreateChannelModal from "@/components/channels/CreateChannelModal";

export default function CollapsibleChannelMenu() {
  const { activeSocietyId } = useSocietyStore();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [isBoardOpen, setIsBoardOpen] = useState(true);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createDefaultType, setCreateDefaultType] = useState<"chat" | "board">(
    "chat",
  );

  // The layout renders above the login gate; the hook does not call the API while logged out.
  const channelsQuery = useChannels(activeSocietyId, {
    enabled: isAuthenticated,
  });
  const channels = isAuthenticated ? (channelsQuery.data?.data ?? []) : [];
  const loading = channelsQuery.isLoading;

  const chatChannels = channels.filter((c) => (c.type ?? "chat") === "chat");
  const boardChannels = channels.filter((c) => c.type === "board");

  const channelLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 px-2.5 py-1.5 rounded-md text-body-sm ${
      isActive
        ? "bg-primary-soft text-primary font-medium"
        : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
    }`;

  return (
    <div className="flex flex-col gap-2">
      {/* Chat Channels Group */}
      <div>
        <div className="flex items-center justify-between px-2 py-1">
          <button
            type="button"
            onClick={() => setIsChatOpen(!isChatOpen)}
            className="flex items-center gap-1.5 text-caption font-medium text-ink-muted hover:text-ink"
          >
            <MessageSquare size={13} />
            <span>Channels</span>
            <ChevronDown size={12} className={isChatOpen ? "" : "-rotate-90"} />
          </button>
          <button
            type="button"
            onClick={() => {
              setCreateDefaultType("chat");
              setIsCreateModalOpen(true);
            }}
            className="p-0.5 rounded-sm hover:bg-surface-hover text-ink-muted hover:text-ink"
            title="Create channel"
            aria-label="Create channel"
          >
            <Plus size={13} />
          </button>
        </div>

        {isChatOpen && (
          <div className="mt-0.5 flex flex-col gap-0.5 pl-2">
            {loading ? (
              <p className="px-2.5 py-1 text-caption text-ink-muted">
                Loading...
              </p>
            ) : chatChannels.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  setCreateDefaultType("chat");
                  setIsCreateModalOpen(true);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-caption text-primary hover:bg-surface-hover text-left"
              >
                <Plus size={12} />
                <span>Create first channel</span>
              </button>
            ) : (
              chatChannels.map((c) => (
                <NavLink
                  key={c.id}
                  to={`/channels/${c.name}`}
                  className={channelLinkClass}
                >
                  <span className="truncate"># {c.name}</span>
                </NavLink>
              ))
            )}
          </div>
        )}
      </div>

      {/* Board Channels Group */}
      <div>
        <div className="flex items-center justify-between px-2 py-1">
          <button
            type="button"
            onClick={() => setIsBoardOpen(!isBoardOpen)}
            className="flex items-center gap-1.5 text-caption font-medium text-ink-muted hover:text-ink"
          >
            <LayoutGrid size={13} />
            <span>Boards</span>
            <ChevronDown
              size={12}
              className={isBoardOpen ? "" : "-rotate-90"}
            />
          </button>
          <button
            type="button"
            onClick={() => {
              setCreateDefaultType("board");
              setIsCreateModalOpen(true);
            }}
            className="p-0.5 rounded-sm hover:bg-surface-hover text-ink-muted hover:text-ink"
            title="Create board"
            aria-label="Create board"
          >
            <Plus size={13} />
          </button>
        </div>

        {isBoardOpen && (
          <div className="mt-0.5 flex flex-col gap-0.5 pl-2">
            {boardChannels.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  setCreateDefaultType("board");
                  setIsCreateModalOpen(true);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-caption text-primary hover:bg-surface-hover text-left"
              >
                <Plus size={12} />
                <span>Create first board</span>
              </button>
            ) : (
              boardChannels.map((c) => (
                <NavLink
                  key={c.id}
                  to={`/boards/${c.name}`}
                  className={channelLinkClass}
                >
                  <span className="truncate">{c.name}</span>
                </NavLink>
              ))
            )}
          </div>
        )}
      </div>

      <CreateChannelModal
        isOpen={isCreateModalOpen}
        defaultType={createDefaultType}
        onClose={() => setIsCreateModalOpen(false)}
      />
    </div>
  );
}
