import { useState } from "react";
import { NavLink } from "react-router-dom";
import { ChevronDown, MessageSquare, Plus } from "lucide-react";
import { useSocietyStore } from "@/store/societyStore";
import { useAuthStore } from "@/store/authStore";
import { useChannels } from "@/queries/channels";
import CreateChannelModal from "@/components/channels/CreateChannelModal";

export default function CollapsibleChannelMenu() {
  const { activeSocietyId, societies } = useSocietyStore();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // The layout renders above the login gate; the hook does not call the API while logged out.
  const channelsQuery = useChannels(activeSocietyId, {
    enabled: isAuthenticated,
  });
  const channels = isAuthenticated ? (channelsQuery.data?.data ?? []) : [];
  const loading = channelsQuery.isLoading;

  const chatChannels = channels.filter((c) => (c.type ?? "chat") === "chat");
  // Looking at all units, two of them can each have a "general": say which is which.
  const unitOf = (societyId?: string) =>
    activeSocietyId
      ? undefined
      : societies.find((s) => s.id === societyId)?.shortName;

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
            onClick={() => setIsCreateModalOpen(true)}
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
                onClick={() => setIsCreateModalOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-caption text-primary hover:bg-surface-hover text-left"
              >
                <Plus size={12} />
                <span>Create first channel</span>
              </button>
            ) : (
              chatChannels.map((c) => (
                <NavLink
                  key={c.id}
                  to={`/channels/${c.id}`}
                  className={channelLinkClass}
                >
                  <span className="truncate"># {c.name}</span>
                  {unitOf(c.societyId) && (
                    <span className="ml-auto flex-shrink-0 text-caption text-ink-muted">
                      {unitOf(c.societyId)}
                    </span>
                  )}
                </NavLink>
              ))
            )}
          </div>
        )}
      </div>

      <CreateChannelModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
      />
    </div>
  );
}
