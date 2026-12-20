import { useEffect, useState } from "react";
import { Building2, LayoutGrid, MessageSquare, Smile } from "lucide-react";
import { channelsService } from "@/services/channels";
import { invalidateAfterWrite, queryClient } from "@/lib/queryClient";
import { useSocietyStore } from "@/store/societyStore";
import { useHeldSocieties } from "@/hooks/useHeldSocieties";
import {
  CreateLayout,
  Input,
  Modal,
  PropertyChip,
  SelectChip,
} from "@/components/ui";
import { extractServerError } from "@/lib/format";
import type { Channel } from "@/types/models";

interface CreateChannelModalProps {
  isOpen: boolean;
  defaultType?: "chat" | "board";
  onClose: () => void;
  onSuccess?: (channel?: Channel) => void;
}

const PRESET_ICONS = ["💬", "📢", "📋", "🚀", "🛠️", "📅", "💡", "🎯"];

export default function CreateChannelModal({
  isOpen,
  defaultType = "chat",
  onClose,
  onSuccess,
}: CreateChannelModalProps) {
  const { activeSocietyId } = useSocietyStore();
  const { societies, defaultSocietyId, seesAll } = useHeldSocieties();

  const [name, setName] = useState("");
  const [icon, setIcon] = useState(defaultType === "board" ? "📋" : "💬");
  const [type, setType] = useState<"chat" | "board">(defaultType);
  const [categoryName, setCategoryName] = useState("");
  const [societyId, setSocietyId] = useState(
    activeSocietyId || defaultSocietyId || "",
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");

  useEffect(() => {
    if (isOpen) {
      setType(defaultType);
      setIcon(defaultType === "board" ? "📋" : "💬");
      setSocietyId(activeSocietyId || defaultSocietyId || "");
      setCategoryName("");
      setError("");
      setNameError("");
    }
  }, [isOpen, defaultType, activeSocietyId, defaultSocietyId]);

  const kebabName = name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNameError("");

    if (!name.trim()) {
      setNameError(
        type === "board"
          ? "Board name is required"
          : "Channel name is required",
      );
      return;
    }
    if (!kebabName) {
      setNameError("Name must contain letters or numbers");
      return;
    }

    try {
      setLoading(true);
      const res = await channelsService.createChannel({
        name: kebabName,
        icon: icon.trim() || "💬",
        type,
        categoryName: categoryName.trim() || undefined,
        societyId: societyId || activeSocietyId || undefined,
      });

      const created = res.data?.data;
      // The sidebar, Boards and chat pages read channels through the query cache.
      void invalidateAfterWrite(queryClient, "channels");
      setName("");
      setIcon(defaultType === "board" ? "📋" : "💬");
      setType(defaultType);
      setCategoryName("");
      onSuccess?.(created);
      onClose();
    } catch (err) {
      setError(
        extractServerError(
          err,
          type === "board"
            ? "Failed to create board"
            : "Failed to create channel",
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  const societyOptions = societies.map((s) => ({
    value: s.id,
    label: s.shortName || s.name,
    description: s.name,
  }));

  const typeOptions = [
    { value: "chat", label: "Chat", description: "Text messaging feed" },
    { value: "board", label: "Board", description: "Kanban cards & columns" },
  ];

  const isBoard = type === "board";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isBoard ? "New board" : "New channel"}
      size="lg"
    >
      <CreateLayout
        variant="dialog"
        formId="create-channel-form"
        onSubmit={handleSubmit}
        onCancel={onClose}
        submitLabel={isBoard ? "Create board" : "Create channel"}
        submitting={loading}
        serverError={error || null}
        titleInputProps={{
          id: "channel-name",
          placeholder: isBoard
            ? "Board name (e.g. sprint-planning)"
            : "Channel name (e.g. general)",
          "aria-label": isBoard ? "Board name" : "Channel name",
          value: name,
          onChange: (e) => {
            setName(e.target.value);
            if (nameError) setNameError("");
          },
        }}
        titleError={nameError}
        footerLeft={
          kebabName ? (
            <span className="font-mono text-caption text-ink-muted">
              #{kebabName}
            </span>
          ) : undefined
        }
        chips={
          <>
            {societies.length > 0 && (
              <SelectChip
                label="Unit"
                placeholder="Select unit"
                icon={<Building2 size={13} />}
                value={societyId}
                options={societyOptions}
                disabled={!seesAll && societies.length <= 1}
                onChange={setSocietyId}
              />
            )}
            <SelectChip
              label="Type"
              icon={
                isBoard ? <LayoutGrid size={13} /> : <MessageSquare size={13} />
              }
              value={type}
              options={typeOptions}
              onChange={(val) => setType(val === "board" ? "board" : "chat")}
            />
            <PropertyChip
              label="Icon"
              value={icon || "💬"}
              icon={<Smile size={13} />}
              popoverWidth={220}
            >
              {(close) => (
                <div className="p-1.5 flex flex-col gap-2">
                  <div className="grid grid-cols-4 gap-1">
                    {PRESET_ICONS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => {
                          setIcon(em);
                          close();
                        }}
                        className={`h-8 rounded text-base flex items-center justify-center hover:bg-surface-hover ${
                          icon === em
                            ? "bg-primary-soft ring-1 ring-primary"
                            : ""
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <Input
                    id="channel-icon"
                    value={icon}
                    onChange={(e) => setIcon(e.target.value)}
                    placeholder="Custom emoji"
                  />
                </div>
              )}
            </PropertyChip>
          </>
        }
      >
        <Input
          id="channel-category"
          label="Category"
          type="text"
          placeholder={isBoard ? "e.g. boards" : "e.g. text channels"}
          value={categoryName}
          onChange={(e) => setCategoryName(e.target.value)}
        />
      </CreateLayout>
    </Modal>
  );
}
