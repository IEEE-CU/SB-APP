import { useChannels } from "@/queries/channels";
import { useParams } from "react-router-dom";
import { useSocietyStore } from "@/store/societyStore";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import {
  DetailPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
import KanbanBoardView from "@/components/board/KanbanBoardView";

export default function BoardDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { activeSocietyId } = useSocietyStore();
  const channelsQuery = useChannels(activeSocietyId);
  const channel =
    (channelsQuery.data?.data ?? []).find(
      (c) => (c.id === slug || c.name === slug) && c.type === "board",
    ) ?? null;
  const loading = channelsQuery.isLoading;
  // A refresh that fails while the channel is known keeps it on screen (a toast explains).
  const failure =
    channelsQuery.isError && !channelsQuery.data
      ? classifyLoadError(channelsQuery.error, "Failed to load board.")
      : null;
  const loadStatus = !slug ? "not-found" : (failure?.status ?? "ready");
  const error = failure?.message ?? null;

  useBreadcrumbLabel(slug, channel?.name, "Board");

  const loadBoard = () => void channelsQuery.refetch();

  return (
    <DetailPageLayout
      backTo="/boards"
      backLabel="All boards"
      title={channel?.name || "Board"}
      fallbackTitle="Board"
      subtitle={channel?.description}
      loading={loading}
      forbidden={loadStatus === "forbidden"}
      notFound={loadStatus === "not-found" || (!loading && !error && !channel)}
      notFoundTitle="Board not found"
      notFoundMessage="This board does not exist in the selected workspace."
      error={loadStatus === "error" ? error : null}
      onRetry={loadBoard}
    >
      {channel && (
        <div className="h-[calc(100vh-12rem)] min-h-[420px] flex flex-col">
          <KanbanBoardView channelId={channel.id} />
        </div>
      )}
    </DetailPageLayout>
  );
}
