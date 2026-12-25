import { UserPresenceBadge } from "@/components/ui/UserPresenceBadge";
import { Hash, Lock, Plus } from "lucide-react";
import { Button, EmptyState } from "@/components/ui";
import { useSocietyStore } from "@/store/societyStore";
import { type Channel, type Conversation } from "@/types/models";

interface Props {
  channels: Channel[];
  conversations: Conversation[];
  userId?: string;
  activeTab: "channels" | "dms";
  setActiveTab: (tab: "channels" | "dms") => void;
  selectedChannel: Channel | null;
  selectedConversation: Conversation | null;
  setSelectedChannel: (channel: Channel | null) => void;
  setSelectedConversation: (conversation: Conversation | null) => void;
  mobileShowChat: boolean;
  setMobileShowChat: (show: boolean) => void;
  onNewDm: () => void;
}

export function ChatSidebar({
  channels,
  conversations,
  userId,
  activeTab,
  setActiveTab,
  selectedChannel,
  selectedConversation,
  setSelectedChannel,
  setSelectedConversation,
  mobileShowChat,
  setMobileShowChat,
  onNewDm,
}: Props) {
  const { activeSocietyId, societies } = useSocietyStore();
  // Looking at all units, two of them can each have a "general": say which is which.
  const unitOf = (societyId?: string) =>
    activeSocietyId
      ? undefined
      : societies.find((s) => s.id === societyId)?.shortName;

  return (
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
            <EmptyState
              className="border-0 bg-transparent py-6"
              icon={<Hash size={18} />}
              title="No channels yet"
              description="Use New channel above to create one."
            />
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
                      {unitOf(chan.societyId) && (
                        <span className="ml-auto text-caption text-ink-muted flex-shrink-0">
                          {unitOf(chan.societyId)}
                        </span>
                      )}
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
            <Button size="sm" variant="secondary" onClick={onNewDm}>
              <Plus size={13} />
              Start a DM
            </Button>
          </div>
        ) : (
          <div className="space-y-0.5">
            {conversations.map((conv) => {
              const participants = conv.participants || [];
              const partner =
                participants.find((p) => p.id !== userId) || participants[0];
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
                  <div className="relative w-6 h-6 rounded-md bg-primary-soft text-primary flex items-center justify-center font-semibold text-caption uppercase flex-shrink-0">
                    {partner?.name?.[0] || "U"}
                    <UserPresenceBadge
                      userId={partner?.id}
                      className="absolute -bottom-0.5 -right-0.5"
                    />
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
  );
}
