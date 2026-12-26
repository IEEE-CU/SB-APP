import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui";
import type { TaskCard, TaskMeta } from "@/services/tasks";
import { dayOf, localDay, monthGrid } from "./taskDates";
import { StatusDot, StatusSelect, TaskFacts, canMove } from "./taskUi";

export interface ViewProps {
  tasks: TaskCard[];
  meta: TaskMeta | undefined;
  showUnit: boolean;
  onOpen: (task: TaskCard) => void;
  onMove: (task: TaskCard, statusId: string, beforeId?: string | null) => void;
}

/** The status a tick or untick moves a task to, if its unit has one. */
export function toggledStatus(task: TaskCard, meta: TaskMeta | undefined) {
  const wanted = task.completed ? "open" : "done";
  return meta?.statuses.find(
    (s) => s.societyId === task.societyId && s.category === wanted,
  );
}

const titleClass = (task: TaskCard) =>
  `text-body-sm font-medium text-left [overflow-wrap:anywhere] hover:underline ${
    task.status.category === "open" ? "text-ink" : "line-through text-ink-muted"
  }`;

export function TaskRow({
  task,
  meta,
  showUnit,
  onOpen,
  onMove,
}: { task: TaskCard } & Omit<ViewProps, "tasks">) {
  const toggle = toggledStatus(task, meta);
  return (
    <li className="flex items-start gap-3 px-3 sm:px-4 py-3 hover:bg-surface-hover">
      <input
        type="checkbox"
        checked={task.completed}
        disabled={!toggle || !canMove(task, meta)}
        onChange={() => toggle && onMove(task, toggle.id)}
        aria-label={`Mark ${task.title} as ${task.completed ? "incomplete" : "complete"}`}
        className="mt-1 w-4 h-4 rounded border-hairline text-primary"
      />
      <div className="min-w-0 flex-1 space-y-1">
        <button
          type="button"
          onClick={() => onOpen(task)}
          className={titleClass(task)}
        >
          {task.parentId ? "↳ " : ""}
          {task.title}
        </button>
        <TaskFacts task={task} showUnit={showUnit} />
      </div>
      <StatusSelect
        task={task}
        meta={meta}
        onMove={onMove}
        className="max-w-[8.5rem]"
      />
    </li>
  );
}

/** Tasks under the list they belong to. */
export function ListView(props: ViewProps) {
  const groups = new Map<string, { name: string; rows: TaskCard[] }>();
  for (const task of props.tasks) {
    const key = task.list?.id ?? "";
    if (!groups.has(key))
      groups.set(key, { name: task.list?.name ?? "No list", rows: [] });
    groups.get(key)!.rows.push(task);
  }
  // Tasks outside any list come last.
  const ordered = [...groups].sort(
    ([a, x], [b, y]) => Number(!a) - Number(!b) || x.name.localeCompare(y.name),
  );
  return (
    <div className="space-y-4">
      {ordered.map(([key, group]) => (
        <section key={key} aria-label={group.name}>
          <h2 className="text-caption font-semibold text-ink-muted mb-1">
            {group.name} · {group.rows.length}
          </h2>
          <ul className="bg-surface border border-hairline rounded-md divide-y divide-hairline">
            {group.rows.map((task) => (
              <TaskRow key={task.id} {...props} task={task} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * One column per status name. Looking at several units at once, statuses with the same name
 * share a column.
 */
export function BoardView({
  tasks,
  meta,
  showUnit,
  unitId,
  onOpen,
  onMove,
}: ViewProps & { unitId: string | null }) {
  const [dragged, setDragged] = useState<string | null>(null);
  const columns = new Map<
    string,
    { name: string; color: string; rows: TaskCard[] }
  >();
  const column = (name: string, color: string) => {
    const key = name.toLowerCase();
    if (!columns.has(key)) columns.set(key, { name, color, rows: [] });
    return columns.get(key)!;
  };
  for (const s of meta?.statuses ?? [])
    if (!unitId || s.societyId === unitId) column(s.name, s.color);
  for (const task of tasks)
    column(task.status.name, task.status.color).rows.push(task);

  const drop = (key: string, before?: TaskCard) => {
    const task = tasks.find((t) => t.id === dragged);
    setDragged(null);
    if (!task || task.id === before?.id) return;
    const status = meta?.statuses.find(
      (s) => s.societyId === task.societyId && s.name.toLowerCase() === key,
    );
    if (!status) return;
    // Ordering is only kept inside one unit.
    // null is the end of the column
    const beforeId = !before
      ? null
      : before.societyId === task.societyId
        ? before.id
        : undefined;
    if (status.id === task.status.id && beforeId === undefined) return;
    onMove(task, status.id, beforeId);
  };

  return (
    <div className="flex gap-3 overflow-x-auto pb-2 items-start">
      {[...columns].map(([key, col]) => (
        <section
          key={key}
          aria-label={col.name}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => drop(key)}
          className="w-64 flex-shrink-0 bg-canvas-soft border border-hairline rounded-md p-2"
        >
          <h2 className="flex items-center gap-1.5 px-1 pb-2 text-caption font-semibold text-ink">
            <StatusDot color={col.color} />
            {col.name}
            <span className="text-ink-muted">{col.rows.length}</span>
          </h2>
          <ul className="space-y-2 min-h-[2rem]">
            {col.rows.map((task) => (
              <li
                key={task.id}
                draggable={canMove(task, meta)}
                onDragStart={() => setDragged(task.id)}
                onDragEnd={() => setDragged(null)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.stopPropagation();
                  drop(key, task);
                }}
                className="bg-surface border border-hairline rounded-md p-2 space-y-1.5"
              >
                <button
                  type="button"
                  onClick={() => onOpen(task)}
                  className={titleClass(task)}
                >
                  {task.parentId ? "↳ " : ""}
                  {task.title}
                </button>
                <TaskFacts task={task} showUnit={showUnit} />
                {/* dragging does not work by touch or keyboard; this does */}
                <StatusSelect
                  task={task}
                  meta={meta}
                  onMove={onMove}
                  className="w-full"
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** A month of due dates; on a narrow screen, the days that have something, in order. */
export function CalendarView({ tasks, onOpen }: ViewProps) {
  const today = localDay();
  const [shown, setShown] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const step = (by: number) => {
    const next = new Date(shown.year, shown.month + by, 1);
    setShown({ year: next.getFullYear(), month: next.getMonth() });
  };
  const prefix = `${shown.year}-${String(shown.month + 1).padStart(2, "0")}`;
  const byDay = new Map<string, TaskCard[]>();
  for (const task of tasks) {
    const day = dayOf(task.dueDate);
    if (day) byDay.set(day, [...(byDay.get(day) ?? []), task]);
  }
  const undated = tasks.filter((t) => !t.dueDate).length;
  const busyDays = [...byDay.keys()].filter((d) => d.startsWith(prefix)).sort();

  const chip = (task: TaskCard) => (
    <button
      key={task.id}
      type="button"
      onClick={() => onOpen(task)}
      title={task.title}
      className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-left text-caption text-ink hover:bg-surface-hover"
    >
      <StatusDot color={task.status.color} />
      <span
        className={`truncate ${task.status.category === "open" ? "" : "line-through text-ink-muted"}`}
      >
        {task.title}
      </span>
    </button>
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          aria-label="Previous month"
          onClick={() => step(-1)}
        >
          <ChevronLeft size={14} />
        </Button>
        <h2 className="text-section text-ink min-w-[10rem] text-center">
          {new Date(shown.year, shown.month, 1).toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
          })}
        </h2>
        <Button
          variant="secondary"
          size="sm"
          aria-label="Next month"
          onClick={() => step(1)}
        >
          <ChevronRight size={14} />
        </Button>
        {undated > 0 && (
          <span className="text-caption text-ink-muted">
            {undated} without a date
          </span>
        )}
      </div>

      <div className="hidden sm:block bg-surface border border-hairline rounded-md overflow-hidden">
        <div className="grid grid-cols-7 border-b border-hairline text-caption text-ink-muted">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="px-2 py-1">
              {d}
            </div>
          ))}
        </div>
        {monthGrid(shown.year, shown.month).map((week) => (
          <div key={week[0]} className="grid grid-cols-7">
            {week.map((day) => (
              <div
                key={day}
                data-day={day}
                className={`min-h-[6rem] min-w-0 border-b border-r border-hairline p-1 ${
                  day.startsWith(prefix) ? "" : "bg-canvas-soft"
                }`}
              >
                <div
                  className={`text-caption px-1 ${day === today ? "font-bold text-primary" : "text-ink-muted"}`}
                >
                  {Number(day.slice(8))}
                </div>
                {(byDay.get(day) ?? []).map(chip)}
              </div>
            ))}
          </div>
        ))}
      </div>

      <ul className="sm:hidden space-y-2">
        {busyDays.length === 0 && (
          <li className="text-body-sm text-ink-muted">
            Nothing is due this month.
          </li>
        )}
        {busyDays.map((day) => (
          <li
            key={day}
            className="bg-surface border border-hairline rounded-md p-2"
          >
            <div className="text-caption font-semibold text-ink-muted px-1">
              {new Date(`${day}T00:00:00`).toLocaleDateString(undefined, {
                weekday: "short",
                day: "numeric",
                month: "short",
              })}
            </div>
            {byDay.get(day)!.map(chip)}
          </li>
        ))}
      </ul>
    </div>
  );
}
