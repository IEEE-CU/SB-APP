import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMarkReadWhileOpen } from "@/queries/notifications";
import ImportModal from "@/components/ui/ImportModal";
import CreatePollModal from "@/components/channels/CreatePollModal";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { AlertCircle, MessageSquare, Plus } from "lucide-react";
import { channelsService } from "@/services/channels";
import {
  fetchQueryRetryingCancelled,
  queryClient,
  queryKey,
  staleTimeFor,
} from "@/lib/queryClient";
import { currentScope } from "@/queries/useScope";
import { activeSocietyId as getActiveSocietyId } from "@/lib/backendPayload";
import { conversationsService } from "@/services/conversations";
import { userService } from "@/services/users";
import { useAuthStore } from "@/store/authStore";
import { usePermissions } from "@/hooks/usePermissions";
import { useSocietyStore } from "@/store/societyStore";
import {
  Button,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { extractServerError } from "@/lib/format";
import { type Channel, type Conversation, type User } from "@/types/models";
import toast from "react-hot-toast";
import CreateChannelModal from "@/components/channels/CreateChannelModal";
import { withParticipants } from "@/components/community/types";
import { ChatSidebar } from "@/components/community/ChatSidebar";
import { ChatHeader } from "@/components/community/ChatHeader";
import { MessageList } from "@/components/community/MessageList";
import { MessageComposer } from "@/components/community/MessageComposer";
import { NewDmModal } from "@/components/community/NewDmModal";
import { useChatMessages } from "@/components/community/useChatMessages";

export default function CommunityPage() {
  const { user } = useAuthStore();
  const { isSuperAdmin, hasAccess } = usePermissions();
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
  const openConversationId = useRef<string | null>(null);
  useEffect(() => {
    openConversationId.current = selectedConversation?.id ?? null;
  }, [selectedConversation]);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  // Create channel modal
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [showCreateDm, setShowCreateDm] = useState(false);
  const isAdmin = isSuperAdmin;

  // Create Poll modal
  const [showCreatePoll, setShowCreatePoll] = useState(false);
  const [importing, setImporting] = useState(false);
  const [imports, setImports] = useState(0); // re-reads the open channel

  const chat = useChatMessages(selectedChannel, selectedConversation, imports);
  const { messages } = chat;

  const initData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const startedWith = useAuthStore.getState().token;
    try {
      const [chanRes, convRes] = await Promise.all([
        // through the query cache: the sidebar reads the same list, so this is one request
        fetchQueryRetryingCancelled(
          queryClient,
          {
            queryKey: queryKey(
              "channels",
              currentScope(),
              activeSocietyId ?? "",
            ),
            queryFn: ({ signal }) =>
              channelsService
                .getChannels(activeSocietyId || undefined, signal)
                .then((r) => r.data),
            staleTime: staleTimeFor("channels"),
          },
          () => useAuthStore.getState().token === startedWith,
        ),
        conversationsService.getConversations(activeSocietyId || undefined),
      ]);
      const chanList = Array.isArray(chanRes.data) ? chanRes.data : [];
      const chatOnly = chanList.filter((c) => (c.type ?? "chat") === "chat");
      setChannels(chatOnly);

      const rawConvs = Array.isArray(convRes.data.data)
        ? convRes.data.data
        : [];
      setConversations(rawConvs.map(withParticipants));

      // An open conversation stays open when the lists are read again; otherwise a channel
      // would be selected next to it and replace what is on screen.
      if (!rawConvs.some((c) => c.id === openConversationId.current)) {
        setSelectedConversation(null);
        setSelectedChannel((prev) => {
          if (prev && chatOnly.some((c) => c.id === prev.id)) return prev;
          return chatOnly[0] || null;
        });
      }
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
    void initData();
  }, [initData]);

  // A notification links to /community?conversation=<id>: open it once the list is there. One
  // that is not in the list may have been started since, so the list is read again once.
  const [searchParams, setSearchParams] = useSearchParams();
  const wantedConversation = searchParams.get("conversation");
  const rereadFor = useRef<string | null>(null);
  useEffect(() => {
    if (!wantedConversation || loading || loadError) return;
    const found = conversations.find((c) => c.id === wantedConversation);
    if (!found && rereadFor.current !== wantedConversation) {
      rereadFor.current = wantedConversation;
      void initData();
      return;
    }
    rereadFor.current = null;
    if (found) {
      setActiveTab("dms");
      setSelectedConversation(found);
      setSelectedChannel(null);
      setMobileShowChat(true);
    } else {
      toast.error("That conversation is not available in this unit.");
    }
    setSearchParams({}, { replace: true });
  }, [
    wantedConversation,
    loading,
    loadError,
    conversations,
    initData,
    setSearchParams,
  ]);
  // What of the open conversation is on screen. On a phone the list can cover it, and
  // replies are not shown in a direct conversation.
  const isWide = useMediaQuery("(min-width: 768px)");
  const shownUpTo =
    isWide || mobileShowChat
      ? messages
          .filter((m) => m.conversationId === selectedConversation?.id)
          .map((m) => m.createdAt)
          .reduce<string | null>(
            (latest, at) => (at && (!latest || at > latest) ? at : latest),
            null,
          )
      : null;
  useMarkReadWhileOpen(
    selectedConversation
      ? `/community?conversation=${selectedConversation.id}`
      : null,
    shownUpTo,
  );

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
            {activeSocietyId && hasAccess("community_hub", "create") && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setImporting(true)}
              >
                Import
              </Button>
            )}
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
        <ChatSidebar
          channels={channels}
          conversations={conversations}
          userId={user?.id}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          selectedChannel={selectedChannel}
          selectedConversation={selectedConversation}
          setSelectedChannel={setSelectedChannel}
          setSelectedConversation={setSelectedConversation}
          mobileShowChat={mobileShowChat}
          setMobileShowChat={setMobileShowChat}
          onNewDm={() => setShowCreateDm(true)}
        />

        {/* Right chat pane */}
        <div
          className={`flex-1 flex flex-col h-full bg-surface min-w-0 ${
            mobileShowChat ? "flex" : "hidden md:flex"
          }`}
        >
          {selectedChannel || selectedConversation ? (
            <>
              <ChatHeader
                selectedChannel={selectedChannel}
                selectedConversation={selectedConversation}
                userId={user?.id}
                onBack={() => setMobileShowChat(false)}
              />

              <MessageList
                {...chat}
                userId={user?.id}
                inChannel={Boolean(selectedChannel)}
              />

              <MessageComposer
                {...chat}
                onCreatePoll={
                  selectedChannel ? () => setShowCreatePoll(true) : undefined
                }
              />
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-6">
              <EmptyState
                icon={<MessageSquare size={22} />}
                title={
                  channels.length === 0
                    ? "Nothing open yet"
                    : "Select a channel or conversation"
                }
                description={
                  channels.length === 0
                    ? "Messages open here once a channel exists."
                    : "Pick a channel or direct message from the left to view messages."
                }
              />
            </div>
          )}
        </div>
      </div>

      {importing && activeSocietyId && (
        <ImportModal
          type="slack"
          societyId={activeSocietyId}
          onClose={() => {
            setImporting(false);
            // new channels and messages are only shown after reading again
            void initData();
            setImports((n) => n + 1);
          }}
        />
      )}

      {/* Create Channel Modal */}
      <CreateChannelModal
        isOpen={showCreateChannel}
        defaultType="chat"
        onClose={() => setShowCreateChannel(false)}
        onSuccess={(created) => {
          if (created) {
            setChannels((prev) => [...prev, created]);
            setSelectedChannel(created);
            setSelectedConversation(null);
            setMobileShowChat(true);
          }
          toast.success("Channel created");
        }}
      />

      <CreatePollModal
        isOpen={showCreatePoll}
        onClose={() => setShowCreatePoll(false)}
        onCreate={chat.handleCreatePoll}
      />

      <NewDmModal
        isOpen={showCreateDm}
        onClose={() => setShowCreateDm(false)}
        isAdmin={isAdmin}
        allUsers={allUsers}
        userId={user?.id}
        onSelect={handleStartDm}
      />
    </div>
  );
}
