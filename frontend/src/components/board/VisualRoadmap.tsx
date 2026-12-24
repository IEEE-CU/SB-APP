import { Pencil, Trash2 } from "lucide-react";
import type { Milestone, Sprint } from "@/services/roadmap";

interface VisualRoadmapProps {
  sprints: Sprint[];
  milestones: Milestone[];
  /** Left out when the caller may not do it. */
  onEditSprint?: (sprint: Sprint) => void;
  onEditMilestone?: (milestone: Milestone) => void;
  onDeleteSprint?: (sprint: Sprint) => void;
  onDeleteMilestone?: (milestone: Milestone) => void;
}

const TONE: Record<string, string> = {
  active: "bg-primary-soft text-ink",
  in_progress: "bg-primary-soft text-ink",
  completed: "bg-green-500/15 text-green-700 dark:text-green-400",
  achieved: "bg-green-500/15 text-green-700 dark:text-green-400",
};

const day = (value: string) => new Date(value).toLocaleDateString();

function Status({ value }: { value: string }) {
  return (
    <span
      className={`px-2 py-0.5 rounded-sm text-caption font-medium capitalize whitespace-nowrap ${TONE[value] ?? "bg-canvas-soft text-ink-secondary"}`}
    >
      {value.replace("_", " ")}
    </span>
  );
}

function Actions({
  name,
  onEdit,
  onDelete,
}: {
  name: string;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const button = "p-1 rounded text-ink-muted hover:bg-surface-hover";
  return (
    <span className="flex gap-1">
      {onEdit && (
        <button
          type="button"
          aria-label={`Edit ${name}`}
          onClick={onEdit}
          className={button}
        >
          <Pencil size={14} />
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          aria-label={`Delete ${name}`}
          onClick={onDelete}
          className={button}
        >
          <Trash2 size={14} />
        </button>
      )}
    </span>
  );
}

export function VisualRoadmap({
  sprints,
  milestones,
  onEditSprint,
  onEditMilestone,
  onDeleteSprint,
  onDeleteMilestone,
}: VisualRoadmapProps) {
  return (
    <div className="space-y-6">
      <section>
        <h2 className="text-section text-ink mb-2">Sprints</h2>
        {sprints.length === 0 && (
          <p className="text-body-sm text-ink-muted">No sprints yet.</p>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          {sprints.map((sprint) => {
            const progress = sprint.totalPoints
              ? Math.min(
                  100,
                  Math.round(
                    (sprint.completedPoints / sprint.totalPoints) * 100,
                  ),
                )
              : 0;
            return (
              <article
                key={sprint.id}
                className="p-4 rounded-md border border-hairline bg-surface space-y-2 min-w-0"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-body-sm font-semibold text-ink break-words min-w-0">
                    {sprint.name}
                  </h3>
                  <span className="flex items-center gap-2">
                    <Status value={sprint.status} />
                    <Actions
                      name={sprint.name}
                      onEdit={onEditSprint && (() => onEditSprint(sprint))}
                      onDelete={
                        onDeleteSprint && (() => onDeleteSprint(sprint))
                      }
                    />
                  </span>
                </div>
                {sprint.goal && (
                  <p className="text-caption text-ink-secondary">
                    {sprint.goal}
                  </p>
                )}
                <p className="text-caption text-ink-muted">
                  {day(sprint.startDate)} - {day(sprint.endDate)}
                </p>
                <p className="text-caption text-ink-muted">
                  {sprint.completedPoints}/{sprint.totalPoints} points (
                  {progress}%)
                </p>
                <div className="h-2 rounded-full bg-canvas-soft overflow-hidden">
                  <div
                    className="h-full bg-primary"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="text-section text-ink mb-2">Milestones</h2>
        {milestones.length === 0 && (
          <p className="text-body-sm text-ink-muted">No milestones yet.</p>
        )}
        <ol className="border-l-2 border-primary ml-1 space-y-3">
          {milestones.map((m) => (
            <li key={m.id} className="pl-4 flex justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-body-sm font-semibold text-ink break-words">
                  {m.title}
                </h3>
                {m.description && (
                  <p className="text-caption text-ink-secondary">
                    {m.description}
                  </p>
                )}
                <p className="text-caption text-ink-muted">
                  Due {day(m.dueDate)}
                </p>
              </div>
              <span className="flex items-start gap-2">
                <Status value={m.status} />
                <Actions
                  name={m.title}
                  onEdit={onEditMilestone && (() => onEditMilestone(m))}
                  onDelete={onDeleteMilestone && (() => onDeleteMilestone(m))}
                />
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
