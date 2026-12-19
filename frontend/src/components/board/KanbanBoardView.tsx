import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { AlertCircle, LayoutGrid, Plus } from "lucide-react";
import api from "@/lib/api";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  LoadingSpinner,
  Modal,
  Select,
} from "@/components/ui";
import { extractServerError, statusBadgeVariant } from "@/lib/format";
import toast from "react-hot-toast";

export interface BoardCardItem {
  id: string;
  title: string;
  description?: string;
  status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  order: number;
  dueDate?: string;
  assignees?: { id: string; name: string }[];
  blockedBy?: string[];
}

const STATUS_COLUMNS: {
  key: BoardCardItem["status"];
  title: string;
}[] = [
  { key: "TODO", title: "To Do" },
  { key: "IN_PROGRESS", title: "In Progress" },
  { key: "IN_REVIEW", title: "In Review" },
  { key: "DONE", title: "Done" },
];

interface KanbanBoardViewProps {
  /** Resolved channel id. Falls back to the :channelId route param when omitted. */
  channelId?: string;
}

export default function KanbanBoardView({
  channelId: channelIdProp,
}: KanbanBoardViewProps = {}) {
  const { channelId: channelIdParam } = useParams<{ channelId?: string }>();
  const channelId = channelIdProp ?? channelIdParam;
  const [cards, setCards] = useState<BoardCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedColumn, setSelectedColumn] =
    useState<BoardCardItem["status"]>("TODO");
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newPriority, setNewPriority] =
    useState<BoardCardItem["priority"]>("MEDIUM");

  const fetchCards = useCallback(async () => {
    if (!channelId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await api.get(`/boards/${channelId}/cards`);
      setCards(res.data?.data || []);
    } catch (err) {
      setCards([]);
      setError(extractServerError(err, "Failed to load board cards."));
    } finally {
      setLoading(false);
    }
  }, [channelId]);

  useEffect(() => {
    void fetchCards();
  }, [fetchCards]);

  const handleStatusChange = async (
    cardId: string,
    newStatus: BoardCardItem["status"],
  ) => {
    const previous = cards;
    setCards((prev) =>
      prev.map((c) => (c.id === cardId ? { ...c, status: newStatus } : c)),
    );
    try {
      await api.put(`/boards/cards/${cardId}`, { status: newStatus });
    } catch (err) {
      setCards(previous);
      toast.error(extractServerError(err, "Failed to move card"));
    }
  };

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !channelId || creating) return;

    setCreating(true);
    try {
      const res = await api.post(`/boards/${channelId}/cards`, {
        title: newTitle.trim(),
        status: selectedColumn,
        priority: newPriority,
      });
      if (res.data?.data) {
        setCards((prev) => [...prev, res.data.data]);
      }
      setNewTitle("");
      setIsAddModalOpen(false);
      toast.success("Card created");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to create card"));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-surface rounded-md border border-hairline overflow-hidden">
      <div className="px-4 py-3 border-b border-hairline flex items-center justify-between bg-surface">
        <div className="flex items-center gap-2">
          <LayoutGrid size={16} className="text-primary" />
          <h2 className="text-section text-ink">Board</h2>
          <span className="text-caption text-ink-muted tabular-nums">
            {cards.length}
          </span>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setSelectedColumn("TODO");
            setIsAddModalOpen(true);
          }}
        >
          <Plus size={14} />
          Add card
        </Button>
      </div>

      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <LoadingSpinner />
        </div>
      ) : error ? (
        <div className="p-6">
          <EmptyState
            icon={<AlertCircle size={20} />}
            title="Could not load board cards"
            description={error}
            action={
              <Button size="sm" variant="secondary" onClick={fetchCards}>
                Retry
              </Button>
            }
          />
        </div>
      ) : (
        <div className="flex-1 overflow-x-auto p-4 grid grid-cols-1 md:grid-cols-4 gap-4 items-start">
          {STATUS_COLUMNS.map((col) => {
            const colCards = cards.filter((c) => c.status === col.key);
            return (
              <div
                key={col.key}
                className="bg-canvas-soft border border-hairline rounded-md p-3 flex flex-col gap-2.5 min-h-[420px]"
              >
                <div className="flex items-center justify-between pb-2 border-b border-hairline">
                  <span className="text-caption font-semibold text-ink-secondary">
                    {col.title} ({colCards.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedColumn(col.key);
                      setIsAddModalOpen(true);
                    }}
                    aria-label={`Add card to ${col.title}`}
                    className="p-1 rounded-sm hover:bg-surface text-ink-muted hover:text-ink"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                {colCards.length === 0 ? (
                  <p className="text-caption text-ink-faint py-4 text-center">
                    No cards
                  </p>
                ) : (
                  colCards.map((card) => (
                    <div
                      key={card.id}
                      className="bg-surface border border-hairline rounded-md p-3 space-y-2 hover:border-primary/40"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-body-sm font-medium text-ink leading-snug">
                          {card.title}
                        </h4>
                        <Badge variant={statusBadgeVariant(card.priority)}>
                          {card.priority.toLowerCase()}
                        </Badge>
                      </div>

                      {card.description && (
                        <p className="text-caption text-ink-muted line-clamp-2">
                          {card.description}
                        </p>
                      )}

                      <div className="pt-2 flex items-center justify-between border-t border-hairline text-caption text-ink-muted">
                        <span>Move:</span>
                        <div className="flex items-center gap-1">
                          {STATUS_COLUMNS.filter(
                            (s) => s.key !== card.status,
                          ).map((s) => (
                            <button
                              key={s.key}
                              type="button"
                              onClick={() => handleStatusChange(card.id, s.key)}
                              title={`Move to ${s.title}`}
                              className="px-1.5 py-0.5 rounded-sm hover:bg-surface-hover text-ink-secondary hover:text-primary font-medium"
                            >
                              {s.title}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={`Add card to ${STATUS_COLUMNS.find((c) => c.key === selectedColumn)?.title || selectedColumn}`}
      >
        <form onSubmit={handleCreateCard} className="space-y-3">
          <Input
            id="card-title"
            label="Title *"
            type="text"
            required
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Task title..."
          />

          <Select
            id="card-priority"
            label="Priority"
            value={newPriority}
            onChange={(e) =>
              setNewPriority(e.target.value as BoardCardItem["priority"])
            }
          >
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </Select>

          <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsAddModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={creating}>
              Create card
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
