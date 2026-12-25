import { useRef } from "react";
import { Lock, MessageSquare, Paperclip, CheckSquare } from "lucide-react";
import toast from "react-hot-toast";
import { Badge } from "@/components/ui";
import { extractServerError, formatDate } from "@/lib/format";
import { useWrite } from "@/queries/useWrite";
import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";
import type { Priority, TaskCard, TaskMeta } from "@/services/tasks";
import { dayOf, isOverdue } from "./taskDates";

export const PRIORITIES: Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const PRIORITY_VARIANT = {
  LOW: "neutral",
  MEDIUM: "primary",
  HIGH: "warning",
  URGENT: "danger",
} as const;

export const priorityName = (p: Priority) => p[0] + p.slice(1).toLowerCase();

export const PriorityBadge = ({ priority }: { priority: Priority }) => (
  <Badge variant={PRIORITY_VARIANT[priority]}>{priorityName(priority)}</Badge>
);

export const unitName = (u?: { name: string; shortName?: string | null }) =>
  u ? u.shortName || u.name : "";

/** Runs a task write, shows why it failed, and says whether it worked. */
export function useTaskAction() {
  const write = useWrite("tasks", (fn: () => Promise<unknown>) => fn());
  const adding = useRef(false);
  const run = async (fn: () => Promise<unknown>, failed: string) => {
    try {
      await write.mutateAsync(fn);
      return true;
    } catch (err) {
      toast.error(extractServerError(err, failed));
      return false;
    }
  };
  return {
    busy: write.isPending,
    run,
    // For writes that add something: a double click must not add it twice, and the
    // disabled button only shows up after the next render.
    runOnce: async (fn: () => Promise<unknown>, failed: string) => {
      if (adding.current) return false;
      adding.current = true;
      try {
        return await run(fn, failed);
      } finally {
        adding.current = false;
      }
    },
  };
}

/**
 * Someone holding positions in several units works in one at a time: make it the task's unit
 * before opening or changing that task.
 */
export async function switchToUnit(societyId: string) {
  const store = useSocietyStore.getState();
  if (store.seesAll || store.activeSocietyId === societyId) return;
  const unit = store.societies.find((s) => s.id === societyId);
  if (!unit) return;
  store.setActiveSociety(unit);
  await useAuthStore.getState().fetchPermissions();
}

/** Mirrors the server's "may change the status" rule, so no card offers what would be refused. */
export function canMove(task: TaskCard, meta: TaskMeta | undefined) {
  if (!meta) return false;
  return (
    task.isPrivate ||
    task.createdById === meta.userId ||
    task.assignees.some((a) => a.id === meta.userId) ||
    !!meta.units.find((u) => u.id === task.societyId)?.canManage
  );
}

export function StatusSelect({
  task,
  meta,
  onMove,
  className = "",
}: {
  task: TaskCard;
  meta: TaskMeta | undefined;
  onMove: (task: TaskCard, statusId: string) => void;
  className?: string;
}) {
  const options = (meta?.statuses ?? []).filter(
    (s) => s.societyId === task.societyId,
  );
  if (!canMove(task, meta) || !options.length)
    return (
      <span className="inline-flex items-center gap-1.5 text-caption text-ink-secondary">
        <StatusDot color={task.status.color} />
        {task.status.name}
      </span>
    );
  return (
    <select
      aria-label={`Status of ${task.title}`}
      value={task.status.id}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onMove(task, e.target.value)}
      className={`h-7 rounded-md border border-hairline bg-surface px-1.5 text-caption text-ink ${className}`}
    >
      {options.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
}

export const StatusDot = ({ color }: { color: string }) => (
  <span
    aria-hidden="true"
    className="inline-block w-2 h-2 rounded-full flex-shrink-0"
    style={{ backgroundColor: color }}
  />
);

export function TaskFacts({
  task,
  showUnit,
}: {
  task: TaskCard;
  showUnit?: boolean;
}) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-muted">
      <PriorityBadge priority={task.priority} />
      {task.isPrivate && (
        <span className="inline-flex items-center gap-1">
          <Lock size={11} /> Only you
        </span>
      )}
      {showUnit && task.society && <span>{unitName(task.society)}</span>}
      {task.label && <Badge variant="neutral">{task.label}</Badge>}
      {task.dueDate && (
        <span className={isOverdue(task) ? "text-red-600 font-medium" : ""}>
          {isOverdue(task) ? "Overdue " : "Due "}
          {formatDate(dayOf(task.dueDate))}
        </span>
      )}
      {task.blocked && task.status.category === "open" && (
        <Badge variant="warning">Blocked</Badge>
      )}
      {task.checklistCount + task.subtaskCount > 0 && (
        <span className="inline-flex items-center gap-1">
          <CheckSquare size={11} />
          {task.checklistDone + task.subtaskDone}/
          {task.checklistCount + task.subtaskCount}
        </span>
      )}
      {task.commentCount > 0 && (
        <span className="inline-flex items-center gap-1">
          <MessageSquare size={11} />
          {task.commentCount}
        </span>
      )}
      {task.attachmentCount > 0 && (
        <span className="inline-flex items-center gap-1">
          <Paperclip size={11} />
          {task.attachmentCount}
        </span>
      )}
      {task.assignees.length > 0 && (
        <span className="truncate">
          {task.assignees.map((a) => a.name).join(", ")}
        </span>
      )}
    </span>
  );
}
