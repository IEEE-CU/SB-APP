import { useEffect, useState } from "react";
import { MessageSquare, LayoutGrid } from "lucide-react";
import { channelsService } from "@/services/channels";
import { useSocietyStore } from "@/store/societyStore";
import { Button, Input, Modal } from "@/components/ui";
import { extractServerError } from "@/lib/format";

interface CreateChannelModalProps {
  isOpen: boolean;
  defaultType?: "chat" | "board";
  onClose: () => void;
  onSuccess?: () => void;
}

export default function CreateChannelModal({
  isOpen,
  defaultType = "chat",
  onClose,
  onSuccess,
}: CreateChannelModalProps) {
  const { activeSocietyId } = useSocietyStore();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("💬");
  const [type, setType] = useState<"chat" | "board">(defaultType);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) {
      setType(defaultType);
      setError("");
    }
  }, [isOpen, defaultType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Channel name is required");
      return;
    }
    const kebabName = name
      .toLowerCase()
      .trim()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "");

    if (!kebabName) {
      setError("Channel name must contain letters or numbers");
      return;
    }

    try {
      setLoading(true);
      setError("");
      await channelsService.createChannel({
        name: kebabName,
        icon,
        type,
        societyId: activeSocietyId || undefined,
      } as any);

      setName("");
      setIcon("💬");
      setType(defaultType);
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(extractServerError(err, "Failed to create channel"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Create channel">
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && (
          <div className="p-2.5 rounded-md border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/30 text-caption text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <Input
          id="channel-name"
          label="Channel name (kebab-case)"
          type="text"
          placeholder="e.g. general"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <Input
          id="channel-icon"
          label="Icon"
          type="text"
          value={icon}
          onChange={(e) => setIcon(e.target.value)}
          className="w-20 text-center"
        />

        <div className="flex flex-col gap-1">
          <span className="text-caption font-medium text-ink-secondary">
            Type
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setType("chat")}
              className={`p-2.5 rounded-md border text-left flex flex-col gap-0.5 ${
                type === "chat"
                  ? "bg-primary-soft border-primary text-primary"
                  : "bg-surface border-hairline text-ink-secondary hover:text-ink"
              }`}
            >
              <span className="flex items-center gap-1.5 text-body-sm font-medium">
                <MessageSquare size={14} /> Chat
              </span>
              <span className="text-caption text-ink-muted">
                Text messaging feed
              </span>
            </button>

            <button
              type="button"
              onClick={() => setType("board")}
              className={`p-2.5 rounded-md border text-left flex flex-col gap-0.5 ${
                type === "board"
                  ? "bg-primary-soft border-primary text-primary"
                  : "bg-surface border-hairline text-ink-secondary hover:text-ink"
              }`}
            >
              <span className="flex items-center gap-1.5 text-body-sm font-medium">
                <LayoutGrid size={14} /> Board
              </span>
              <span className="text-caption text-ink-muted">
                Kanban cards & columns
              </span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={loading}>
            Create channel
          </Button>
        </div>
      </form>
    </Modal>
  );
}
