import { showsLoadError } from "@/lib/queryErrors";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckSquare, Plus, Trash2, Clock } from "lucide-react";
import { taskService } from "@/services/tasks";
import { useTasks } from "@/queries/work";
import { useScope } from "@/queries/useScope";
import { useWrite } from "@/queries/useWrite";
import {
  patchById,
  patchRows,
  reinsert,
  removeById,
} from "@/queries/optimistic";
import { queryKey } from "@/lib/queryClient";
import { useSocietyStore } from "@/store/societyStore";
import { useAuthStore } from "@/store/authStore";
import { usePermissions } from "@/hooks/usePermissions";
import { resolveTaskSociety, taskSocietyNotice } from "@/lib/taskSociety";
import {
  Badge,
  Button,
  DatePicker,
  EmptyState,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from "@/components/ui";
import {
  extractServerError,
  formatDate,
  statusBadgeVariant,
} from "@/lib/format";
import toast from "react-hot-toast";
import ImportModal from "@/components/ui/ImportModal";

export interface TaskItem {
  id: string;
  title: string;
  description?: string;
  completed: boolean;
  status: "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" | "ON_HOLD";
  dueDate?: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  categoryName: string;
  categoryColor: string;
}

export default function TasksPage() {
  const { activeSocietyId, societies, setActiveSociety } = useSocietyStore();
  const user = useAuthStore((state) => state.user);
  const { isSuperAdmin, hasAccess } = usePermissions();
  const [importing, setImporting] = useState(false);
  const taskSociety = resolveTaskSociety({
    user,
    isSuperAdmin,
    activeSocietyId,
    societies,
  });
  const taskSocietyStatus = taskSociety.status;
  const taskSocietyId =
    taskSociety.status === "ready" ? taskSociety.societyId : null;
  const societyNotice = taskSocietyNotice(taskSociety, activeSocietyId);

  const [submitting, setSubmitting] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [categoryName, setCategoryName] = useState("General");

  const client = useQueryClient();
  const { scope } = useScope();
  const tasksKey = queryKey("tasks", scope, "list", taskSocietyId);
  const tasksQuery = useTasks<TaskItem>(taskSocietyId);
  const tasks = tasksQuery.data ?? [];
  const loading = taskSocietyStatus === "loading" || tasksQuery.isLoading;
  const error = showsLoadError(tasksQuery)
    ? extractServerError(tasksQuery.error, "Failed to load tasks.")
    : null;
  const fetchTasks = () => void tasksQuery.refetch();
  const editTask = useWrite(
    "tasks",
    ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      taskService.update(id, data),
  );
  const removeTask = useWrite("tasks", (id: string) => taskService.remove(id));
  const createTask = useWrite("tasks", (data: Record<string, unknown>) =>
    taskService.create<TaskItem>(data),
  );

  const toggleTaskCompleted = async (task: TaskItem) => {
    const newStatus = task.status === "COMPLETED" ? "IN_PROGRESS" : "COMPLETED";
    await patchRows<TaskItem>(
      client,
      tasksKey,
      patchById<TaskItem>(task.id, {
        status: newStatus,
        completed: newStatus === "COMPLETED",
      }),
    );
    try {
      await editTask.mutateAsync({ id: task.id, data: { status: newStatus } });
    } catch (err) {
      await patchRows<TaskItem>(
        client,
        tasksKey,
        patchById<TaskItem>(task.id, {
          status: task.status,
          completed: task.status === "COMPLETED",
        }),
        { revert: true },
      );
      toast.error(extractServerError(err, "Failed to update task status"));
    }
  };

  const handleDeleteTask = async (id: string) => {
    const index = tasks.findIndex((t) => t.id === id);
    const removed = tasks[index];
    await patchRows<TaskItem>(client, tasksKey, removeById<TaskItem>(id));
    try {
      await removeTask.mutateAsync(id);
      toast.success("Task deleted");
    } catch (err) {
      if (removed) {
        await patchRows<TaskItem>(
          client,
          tasksKey,
          reinsert<TaskItem>(removed, index),
          { revert: true },
        );
      }
      toast.error(extractServerError(err, "Failed to delete task"));
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !taskSocietyId) return;

    try {
      setSubmitting(true);
      await createTask.mutateAsync({
        title: title.trim(),
        description: description.trim() || undefined,
        dueDate: dueDate || null,
        categoryName: categoryName.trim() || "General",
        societyId: taskSocietyId,
      });
      toast.success("Task created");
      setTitle("");
      setDescription("");
      setDueDate("");
      setCategoryName("General");
      setIsAddModalOpen(false);
    } catch (err) {
      toast.error(extractServerError(err, "Failed to create task"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* imported into the unit whose tasks this page lists */}
      {importing && taskSocietyId && (
        <ImportModal
          type="todoist"
          societyId={taskSocietyId}
          onClose={() => setImporting(false)}
        />
      )}

      <PageHeader
        title="My Tasks"
        count={tasks.length}
        subtitle={
          taskSocietyStatus === "ready" ? societyNotice || undefined : undefined
        }
        actions={
          <div className="flex items-center gap-2">
            {activeSocietyId && hasAccess("community_hub", "create") && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setImporting(true)}
              >
                Import
              </Button>
            )}
            {isSuperAdmin && societies.length > 0 && (
              <Select
                aria-label="Select society"
                value={activeSocietyId || ""}
                onChange={(e) => {
                  const next =
                    societies.find((s) => s.id === e.target.value) || null;
                  setActiveSociety(next);
                }}
                className="w-40 sm:w-48 h-8 text-body-sm"
              >
                <option value="">Select society...</option>
                {societies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shortName || s.name}
                  </option>
                ))}
              </Select>
            )}
            <Button
              size="sm"
              onClick={() => setIsAddModalOpen(true)}
              disabled={!taskSocietyId}
            >
              <Plus size={14} />
              New task
            </Button>
          </div>
        }
      />

      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <EmptyState
          icon={<AlertCircle size={20} />}
          title="Could not load tasks"
          description={error}
          action={
            <Button size="sm" variant="secondary" onClick={fetchTasks}>
              Retry
            </Button>
          }
        />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<CheckSquare size={20} />}
          title="No tasks yet"
          description={
            taskSocietyId
              ? "Create your first task to track personal or team work."
              : societyNotice || "Select a society workspace to view tasks."
          }
        />
      ) : (
        <div className="bg-surface border border-hairline rounded-md divide-y divide-hairline">
          {tasks.map((t) => {
            const isDone = t.status === "COMPLETED" || t.completed;
            return (
              <div
                key={t.id}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-hover"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={isDone}
                    onChange={() => toggleTaskCompleted(t)}
                    aria-label={`Mark ${t.title} as ${isDone ? "incomplete" : "complete"}`}
                    className="mt-0.5 w-4 h-4 rounded border-hairline text-primary focus:ring-primary cursor-pointer"
                  />
                  <div className="min-w-0">
                    <p
                      className={`text-body-sm font-medium ${
                        isDone ? "line-through text-ink-muted" : "text-ink"
                      }`}
                    >
                      {t.title}
                    </p>
                    {t.description && (
                      <p
                        className={`text-caption mt-0.5 ${
                          isDone
                            ? "line-through text-ink-faint"
                            : "text-ink-secondary"
                        }`}
                      >
                        {t.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      <Badge variant="primary">
                        {t.categoryName || "General"}
                      </Badge>
                      <Badge variant={statusBadgeVariant(t.priority)}>
                        {t.priority.toLowerCase()}
                      </Badge>
                      {t.dueDate && (
                        <span className="inline-flex items-center gap-1 text-caption text-ink-muted">
                          <Clock size={12} />
                          {formatDate(t.dueDate)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDeleteTask(t.id)}
                  aria-label={`Delete ${t.title}`}
                  className="text-ink-muted hover:text-red-600"
                >
                  <Trash2 size={14} />
                </Button>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="New task"
      >
        <form onSubmit={handleCreateTask} className="space-y-3">
          <Input
            id="task-title"
            label="Title *"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task title..."
          />

          <Textarea
            id="task-description"
            label="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Task description..."
            rows={3}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              id="task-category"
              label="Category"
              type="text"
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
              placeholder="General, Finance, Event..."
            />
            <DatePicker
              id="task-due-date"
              label="Due date"
              variant="field"
              value={dueDate}
              onChange={setDueDate}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsAddModalOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              loading={submitting}
              disabled={submitting}
            >
              Create task
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
