import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertCircle, CheckSquare } from "lucide-react";
import {
  Button,
  DatePicker,
  EmptyState,
  Input,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { extractServerError } from "@/lib/format";
import { showsLoadError } from "@/lib/queryErrors";
import { useMyTasks, useTaskMeta } from "@/queries/work";
import { taskService, type TaskCard } from "@/services/tasks";
import TaskPanel from "./TaskPanel";
import { TaskRow } from "./TaskViews";
import { groupByDue } from "./taskDates";
import { switchToUnit, useTaskAction } from "./taskUi";

/** Everything waiting on the signed-in person, across their units, by when it is due. */
export default function MyWorkPage() {
  const [params, setParams] = useSearchParams();
  const taskId = params.get("task");
  const mine = useMyTasks();
  const unitMeta = useTaskMeta(undefined).data;
  const { run, runOnce, busy } = useTaskAction();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const tasks = mine.data?.data ?? [];
  const meta = unitMeta && {
    ...unitMeta,
    statuses: mine.data?.statuses ?? unitMeta.statuses,
  };

  const show = (id: string | null, replace = false) =>
    setParams(id ? { task: id } : {}, { replace });

  const unitOf = async (task: TaskCard) => {
    if (!task.isPrivate) await switchToUnit(task.societyId);
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const ok = await runOnce(
      () =>
        taskService.create({ title, dueDate: due || null, isPrivate: true }),
      "Failed to add the task",
    );
    if (ok) {
      setTitle("");
      setDue("");
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="My Work" count={mine.data?.total} />

      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <div className="flex-1 min-w-[12rem]">
          <Input
            aria-label="New private task"
            placeholder="Add a task only you can see"
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <DatePicker
          id="quick-due"
          placeholder="Due date"
          value={due}
          onChange={setDue}
        />
        <Button type="submit" size="sm" disabled={busy || !title.trim()}>
          Add
        </Button>
      </form>

      {mine.data?.truncated && (
        <p className="text-caption text-ink-muted">
          Showing {tasks.length} of {mine.data.total}.
        </p>
      )}

      {mine.isLoading ? (
        <LoadingSpinner />
      ) : showsLoadError(mine) ? (
        <EmptyState
          icon={<AlertCircle size={20} />}
          title="Could not load your tasks"
          description={extractServerError(mine.error, "Failed to load tasks.")}
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void mine.refetch()}
            >
              Retry
            </Button>
          }
        />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<CheckSquare size={20} />}
          title="Nothing waiting on you"
          description="Tasks assigned to you, and your private tasks, show up here."
        />
      ) : (
        groupByDue(tasks).map(([group, rows]) => (
          <section key={group} aria-label={group}>
            <h2
              className={`text-caption font-semibold mb-1 ${group === "Overdue" ? "text-red-600" : "text-ink-muted"}`}
            >
              {group} · {rows.length}
            </h2>
            <ul className="bg-surface border border-hairline rounded-md divide-y divide-hairline">
              {rows.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  meta={meta}
                  showUnit
                  onOpen={async (t) => {
                    await unitOf(t);
                    show(t.id);
                  }}
                  onMove={async (t, statusId) => {
                    await unitOf(t);
                    await run(
                      () => taskService.update(t.id, { statusId }),
                      "Failed to update the task",
                    );
                  }}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      {taskId && (
        <TaskPanel
          id={taskId}
          onClose={() => show(null, true)}
          onOpen={(id) => show(id, true)}
        />
      )}
    </div>
  );
}
