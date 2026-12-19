import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { channelsService } from "@/services/channels";
import { useSocietyStore } from "@/store/societyStore";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import {
  DetailPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
import KanbanBoardView from "@/components/board/KanbanBoardView";
import type { Channel } from "@/types/models";

export default function BoardDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { activeSocietyId } = useSocietyStore();
  const [channel, setChannel] = useState<Channel | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadStatus, setLoadStatus] = useState<
    "ready" | "not-found" | "forbidden" | "error"
  >("ready");
  const [error, setError] = useState<string | null>(null);

  useBreadcrumbLabel(slug, channel?.name, "Board");

  const loadBoard = useCallback(async () => {
    if (!slug) {
      setLoadStatus("not-found");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setLoadStatus("ready");
    try {
      const res = await channelsService.getChannels(
        activeSocietyId || undefined,
      );
      const match = (res.data.data || []).find(
        (c) => (c.id === slug || c.name === slug) && c.type === "board",
      );
      if (!match) {
        setChannel(null);
        setLoadStatus("not-found");
        return;
      }
      setChannel(match);
    } catch (err) {
      const classified = classifyLoadError(err, "Failed to load board.");
      setLoadStatus(classified.status);
      setError(classified.message);
      setChannel(null);
    } finally {
      setLoading(false);
    }
  }, [slug, activeSocietyId]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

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
