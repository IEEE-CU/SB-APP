import { useChannels } from "@/queries/channels";
import { useParams, useSearchParams } from "react-router-dom";
import { useSocietyStore } from "@/store/societyStore";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import {
  DetailPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
import ChannelChatFeed from "@/components/channels/ChannelChatFeed";
import CollaborativeCanvasView from "@/components/canvas/CollaborativeCanvasView";

export default function ChannelDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { activeSocietyId } = useSocietyStore();
  const channelsQuery = useChannels(activeSocietyId);
  const channel =
    (channelsQuery.data?.data ?? []).find(
      (c) =>
        (c.id === slug || c.name === slug) && (c.type ?? "chat") === "chat",
    ) ?? null;
  const loading = channelsQuery.isLoading;
  // A refresh that fails while the channel is known keeps it on screen (a toast explains).
  const failure =
    channelsQuery.isError && !channelsQuery.data
      ? classifyLoadError(channelsQuery.error, "Failed to load channel.")
      : null;
  const loadStatus = !slug ? "not-found" : (failure?.status ?? "ready");
  const error = failure?.message ?? null;

  const [params, setParams] = useSearchParams();
  const onBoard = params.get("view") === "board";

  useBreadcrumbLabel(
    slug,
    channel ? `# ${channel.name}` : undefined,
    "Channel",
  );

  const loadChannel = () => void channelsQuery.refetch();

  return (
    <DetailPageLayout
      backTo="/community"
      backLabel="All channels"
      title={channel ? `# ${channel.name}` : "Channel"}
      fallbackTitle="Channel"
      subtitle={channel?.description}
      loading={loading}
      forbidden={loadStatus === "forbidden"}
      notFound={loadStatus === "not-found" || (!loading && !error && !channel)}
      notFoundTitle="Channel not found"
      notFoundMessage="This channel does not exist in the selected workspace."
      error={loadStatus === "error" ? error : null}
      onRetry={loadChannel}
    >
      {channel && (
        <div className="h-[calc(100vh-12rem)] min-h-[420px] flex flex-col gap-2">
          <div role="tablist" className="flex gap-1">
            {(["chat", "board"] as const).map((view) => (
              <button
                key={view}
                type="button"
                role="tab"
                aria-selected={onBoard === (view === "board")}
                onClick={() =>
                  setParams(view === "board" ? { view } : {}, {
                    replace: true,
                  })
                }
                className={`px-3 py-1 rounded-md text-body-sm ${
                  onBoard === (view === "board")
                    ? "bg-primary-soft text-ink font-semibold"
                    : "text-ink-muted hover:bg-surface-hover"
                }`}
              >
                {view === "chat" ? "Chat" : "Whiteboard"}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0">
            {onBoard ? (
              <CollaborativeCanvasView
                key={channel.id}
                channelId={channel.id}
              />
            ) : (
              <ChannelChatFeed
                channelId={channel.id}
                channelName={channel.name}
              />
            )}
          </div>
        </div>
      )}
    </DetailPageLayout>
  );
}
