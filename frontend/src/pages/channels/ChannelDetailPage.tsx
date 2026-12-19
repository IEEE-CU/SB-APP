import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { channelsService } from "@/services/channels";
import { useSocietyStore } from "@/store/societyStore";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import {
  DetailPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
import ChannelChatFeed from "@/components/channels/ChannelChatFeed";
import type { Channel } from "@/types/models";

export default function ChannelDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { activeSocietyId } = useSocietyStore();
  const [channel, setChannel] = useState<Channel | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadStatus, setLoadStatus] = useState<
    "ready" | "not-found" | "forbidden" | "error"
  >("ready");
  const [error, setError] = useState<string | null>(null);

  useBreadcrumbLabel(
    slug,
    channel ? `# ${channel.name}` : undefined,
    "Channel",
  );

  const loadChannel = useCallback(async () => {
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
        (c) =>
          (c.id === slug || c.name === slug) && (c.type ?? "chat") === "chat",
      );
      if (!match) {
        setChannel(null);
        setLoadStatus("not-found");
        return;
      }
      setChannel(match);
    } catch (err) {
      const classified = classifyLoadError(err, "Failed to load channel.");
      setLoadStatus(classified.status);
      setError(classified.message);
      setChannel(null);
    } finally {
      setLoading(false);
    }
  }, [slug, activeSocietyId]);

  useEffect(() => {
    void loadChannel();
  }, [loadChannel]);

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
        <div className="h-[calc(100vh-12rem)] min-h-[420px] flex flex-col">
          <ChannelChatFeed channelId={channel.id} channelName={channel.name} />
        </div>
      )}
    </DetailPageLayout>
  );
}
