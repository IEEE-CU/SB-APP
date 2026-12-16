import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { channelsService } from "@/services/channels";
import { useSocietyStore } from "@/store/societyStore";
import {
  Button,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import KanbanBoardView from "@/components/board/KanbanBoardView";
import { extractServerError } from "@/lib/format";
import type { Channel } from "@/types/models";

export default function BoardDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { activeSocietyId } = useSocietyStore();
  const navigate = useNavigate();
  const [channel, setChannel] = useState<Channel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    channelsService
      .getChannels(activeSocietyId || undefined)
      .then((res) => {
        const match = (res.data.data || []).find(
          (c) => c.name === slug && c.type === "board",
        );
        setChannel(match || null);
      })
      .catch((err) => {
        setChannel(null);
        setError(extractServerError(err, "Failed to load board."));
      })
      .finally(() => setLoading(false));
  }, [slug, activeSocietyId]);

  if (loading) return <LoadingSpinner />;

  if (error || !channel) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Board"
          actions={
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("/boards")}
            >
              <ArrowLeft size={14} />
              All boards
            </Button>
          }
        />
        <EmptyState
          icon={<AlertCircle size={20} />}
          title={error ? "Could not load board" : "Board not found"}
          description={
            error || "This board does not exist in the selected workspace."
          }
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate("/boards")}
            >
              Back to boards
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-7rem)] flex flex-col gap-4">
      <PageHeader
        title={channel.name}
        actions={
          <Button variant="ghost" size="sm" onClick={() => navigate("/boards")}>
            <ArrowLeft size={14} />
            All boards
          </Button>
        }
      />
      <div className="flex-1 min-h-0">
        <KanbanBoardView channelId={channel.id} />
      </div>
    </div>
  );
}
