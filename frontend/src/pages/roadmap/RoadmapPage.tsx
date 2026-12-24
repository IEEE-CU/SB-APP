import { useState } from "react";
import { Plus, Route } from "lucide-react";
import toast from "react-hot-toast";
import { VisualRoadmap } from "@/components/board/VisualRoadmap";
import {
  Button,
  ConfirmModal,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { usePermissions } from "@/hooks/usePermissions";
import { extractServerError } from "@/lib/format";
import { useRoadmap } from "@/queries/roadmap";
import { useWrite } from "@/queries/useWrite";
import {
  roadmapService,
  type Milestone,
  type RoadmapKind,
  type Sprint,
} from "@/services/roadmap";
import { useSocietyStore } from "@/store/societyStore";
import RoadmapItemModal, { type RoadmapItem } from "./RoadmapItemModal";

type Target = { kind: RoadmapKind; item: RoadmapItem };

/** Sprints and milestones of the unit picked in the sidebar. */
export default function RoadmapPage() {
  const societyId = useSocietyStore((s) => s.activeSocietyId);
  const { hasAccess } = usePermissions();
  const canCreate = hasAccess("community_hub", "create");
  const canEdit = hasAccess("community_hub", "edit");
  const canDelete = hasAccess("community_hub", "delete");
  const sprints = useRoadmap<Sprint>(societyId, "sprints");
  const milestones = useRoadmap<Milestone>(societyId, "milestones");
  const [editing, setEditing] = useState<Target | null>(null);
  const [deleting, setDeleting] = useState<Target | null>(null);

  const save = useWrite(
    "roadmap",
    ({ target, data }: { target: Target; data: object }) =>
      target.item.id
        ? roadmapService.update(societyId!, target.kind, target.item.id, data)
        : roadmapService.create(societyId!, target.kind, data),
  );
  const remove = useWrite("roadmap", (target: Target) =>
    roadmapService.remove(societyId!, target.kind, target.item.id!),
  );

  const onSave = async (data: object) => {
    try {
      await save.mutateAsync({ target: editing!, data });
      toast.success("Saved");
    } catch (err) {
      toast.error(extractServerError(err, "Could not save"));
      throw err;
    }
  };

  const onDelete = async () => {
    try {
      await remove.mutateAsync(deleting!);
      toast.success("Deleted");
    } catch (err) {
      toast.error(extractServerError(err, "Could not delete"));
    } finally {
      setDeleting(null);
    }
  };

  const loading = sprints.isLoading || milestones.isLoading;
  const failed = sprints.isError || milestones.isError;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Roadmap"
        actions={
          societyId && canCreate ? (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setEditing({ kind: "milestones", item: {} })}
              >
                <Plus size={14} /> Milestone
              </Button>
              <Button
                size="sm"
                onClick={() => setEditing({ kind: "sprints", item: {} })}
              >
                <Plus size={14} /> Sprint
              </Button>
            </div>
          ) : undefined
        }
      />

      {!societyId ? (
        <EmptyState
          icon={<Route size={20} />}
          title="Pick a unit"
          description="Choose a society in the sidebar to see its roadmap."
        />
      ) : loading ? (
        <LoadingSpinner />
      ) : failed ? (
        <EmptyState
          title="Could not load the roadmap"
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void sprints.refetch();
                void milestones.refetch();
              }}
            >
              Retry
            </Button>
          }
        />
      ) : (
        <VisualRoadmap
          sprints={sprints.data ?? []}
          milestones={milestones.data ?? []}
          onEditSprint={
            canEdit
              ? (item) => setEditing({ kind: "sprints", item })
              : undefined
          }
          onEditMilestone={
            canEdit
              ? (item) => setEditing({ kind: "milestones", item })
              : undefined
          }
          onDeleteSprint={
            canDelete
              ? (item) => setDeleting({ kind: "sprints", item })
              : undefined
          }
          onDeleteMilestone={
            canDelete
              ? (item) => setDeleting({ kind: "milestones", item })
              : undefined
          }
        />
      )}

      {editing && (
        <RoadmapItemModal
          kind={editing.kind}
          item={editing.item}
          onClose={() => setEditing(null)}
          onSave={onSave}
        />
      )}
      <ConfirmModal
        isOpen={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={onDelete}
        loading={remove.isPending}
        title="Delete"
        description={`Delete "${deleting?.item.name ?? deleting?.item.title}"? This cannot be undone.`}
        confirmLabel="Delete"
      />
    </div>
  );
}
