import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, LayoutGrid, Plus } from "lucide-react";
import { useChannels } from "@/queries/channels";
import { useSocietyStore } from "@/store/societyStore";
import {
  Button,
  DataTable,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import type { Column } from "@/components/ui/DataTable";
import CreateChannelModal from "@/components/channels/CreateChannelModal";
import { extractServerError, formatDate } from "@/lib/format";
import type { Channel } from "@/types/models";

export default function BoardsPage() {
  const { activeSocietyId } = useSocietyStore();
  const navigate = useNavigate();
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const channelsQuery = useChannels(activeSocietyId);
  const boards = (channelsQuery.data?.data ?? []).filter(
    (c) => c.type === "board",
  );
  const loading = channelsQuery.isLoading;
  // A refresh that fails while boards are on screen keeps them (a toast explains).
  const error =
    channelsQuery.isError && !channelsQuery.data
      ? extractServerError(channelsQuery.error, "Failed to load boards.")
      : null;
  const fetchBoards = () => void channelsQuery.refetch();

  const columns: Column[] = [
    {
      key: "name",
      header: "Board",
      render: (b: Channel) => (
        <span className="font-medium text-ink">
          {b.icon ? `${b.icon} ` : ""}
          {b.name}
        </span>
      ),
    },
    {
      key: "categoryName",
      header: "Category",
      render: (b: Channel) => (
        <span className="text-ink-secondary">
          {b.categoryName || "text channels"}
        </span>
      ),
    },
    {
      key: "createdAt",
      header: "Created",
      render: (b: Channel) => (
        <span className="text-ink-muted">{formatDate(b.createdAt)}</span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Boards"
        count={boards.length}
        actions={
          <Button size="sm" onClick={() => setIsCreateOpen(true)}>
            <Plus size={14} />
            New board
          </Button>
        }
      />

      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <EmptyState
          icon={<AlertCircle size={20} />}
          title="Could not load boards"
          description={error}
          action={
            <Button size="sm" variant="secondary" onClick={fetchBoards}>
              Retry
            </Button>
          }
        />
      ) : boards.length === 0 ? (
        <EmptyState
          icon={<LayoutGrid size={20} />}
          title="No boards yet"
          description="Create your first board channel to organize cards into columns."
          action={
            <Button size="sm" onClick={() => setIsCreateOpen(true)}>
              <Plus size={14} />
              Create first board
            </Button>
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={boards}
          onRowClick={(b) => navigate(`/boards/${b.name}`)}
        />
      )}

      <CreateChannelModal
        isOpen={isCreateOpen}
        defaultType="board"
        onClose={() => setIsCreateOpen(false)}
      />
    </div>
  );
}
