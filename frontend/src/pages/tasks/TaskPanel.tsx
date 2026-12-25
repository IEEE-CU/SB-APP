import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Download, Trash2 } from "lucide-react";
import {
  Button,
  ConfirmModal,
  DatePicker,
  Input,
  LoadingSpinner,
  Modal,
  Select,
} from "@/components/ui";
import { Textarea } from "@/components/ui/Input";
import { classifyLoadError, extractServerError } from "@/lib/format";
import { useTask, useTaskList, useTaskMeta } from "@/queries/work";
import { taskService, type Priority, type TaskDetail } from "@/services/tasks";
import { PeoplePicker } from "./PeoplePicker";
import { dayOf, formatDay } from "./taskDates";
import {
  PRIORITIES,
  StatusDot,
  priorityName,
  unitName,
  useTaskAction,
} from "./taskUi";
import { useWrite } from "@/queries/useWrite";

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const heading = "text-caption font-semibold text-ink-muted";

export default function TaskPanel({
  id,
  onClose,
  onOpen,
}: {
  id: string;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const query = useTask(id);
  const task = query.data;
  const failure = query.isError
    ? classifyLoadError(query.error, "Failed to load the task.")
    : null;

  return (
    <Modal isOpen onClose={onClose} title={task ? "Task" : ""} size="lg">
      {task ? (
        <TaskBody key={task.id} task={task} onClose={onClose} onOpen={onOpen} />
      ) : failure ? (
        <div role="alert" className="space-y-2 py-4">
          <p className="text-section text-ink">
            {failure.status === "forbidden"
              ? "You don't have access to this task"
              : failure.status === "not-found"
                ? "Task not found"
                : "Could not load the task"}
          </p>
          <p className="text-body-sm text-ink-muted">
            {failure.status === "forbidden"
              ? "It belongs to a unit you can't view from your current position."
              : failure.status === "not-found"
                ? "It was deleted, or it is private to someone else."
                : failure.message}
          </p>
          {failure.status === "error" && (
            <Button size="sm" onClick={() => void query.refetch()}>
              Retry
            </Button>
          )}
        </div>
      ) : (
        <LoadingSpinner />
      )}
    </Modal>
  );
}

function TaskBody({
  task,
  onClose,
  onOpen,
}: {
  task: TaskDetail;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const client = useQueryClient();
  const meta = useTaskMeta(task.societyId).data;
  const { run, runOnce, busy } = useTaskAction();
  // nothing still on screen may re-read the task that is being deleted
  const removal = useWrite(
    "tasks",
    (taskId: string) => taskService.remove(taskId),
    { leavesPage: true },
  );
  const { can } = task;
  // null = not edited: show what the server has, so a refresh never overwrites typing
  const [title, setTitle] = useState<string | null>(null);
  const [description, setDescription] = useState<string | null>(null);
  const [label, setLabel] = useState<string | null>(null);
  const [item, setItem] = useState("");
  const [subtask, setSubtask] = useState("");
  const [comment, setComment] = useState("");
  const [deleting, setDeleting] = useState(false);
  const dirty = title !== null || description !== null || label !== null;

  const update = (body: Record<string, unknown>) =>
    run(() => taskService.update(task.id, body), "Failed to update task");

  const saveText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title !== null && !title.trim()) {
      toast.error("A task needs a title");
      return;
    }
    const ok = await update({
      ...(title !== null && { title }),
      ...(description !== null && { description }),
      ...(label !== null && { label }),
    });
    if (ok) {
      setTitle(null);
      setDescription(null);
      setLabel(null);
    }
  };

  const statuses = (meta?.statuses ?? []).filter(
    (s) => s.societyId === task.societyId,
  );
  const lists = (meta?.lists ?? []).filter(
    (l) => l.societyId === task.societyId,
  );
  const members = meta?.members ?? [];
  // Someone is mentioned when "@Their Name" is in the text.
  const mentions = members
    .filter((m) => comment.toLowerCase().includes(`@${m.name.toLowerCase()}`))
    .map((m) => m.id);

  const addSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subtask.trim()) return;
    const ok = await runOnce(
      () =>
        taskService.create({
          title: subtask,
          societyId: task.societyId,
          parentId: task.id,
          listId: task.list?.id ?? null,
        }),
      "Failed to add subtask",
    );
    if (ok) setSubtask("");
  };

  const remove = async () => {
    // the panel's own read must not be refetched once the task is gone
    await client.cancelQueries({ queryKey: ["tasks"] });
    try {
      await removal.mutateAsync(task.id);
    } catch (err) {
      toast.error(extractServerError(err, "Failed to delete task"));
      return;
    }
    setDeleting(false);
    onClose();
    client.removeQueries({
      predicate: (q) => q.queryKey[0] === "tasks" && q.queryKey[3] === task.id,
    });
    await run(async () => undefined, "");
    toast.success("Task deleted");
  };

  const download = async (attachmentId: string, fileName: string) => {
    try {
      const blob = await taskService.download(task.id, attachmentId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(extractServerError(err, "Failed to download the file"));
    }
  };

  return (
    <div className="space-y-5">
      {task.parent && (
        <button
          type="button"
          onClick={() => onOpen(task.parent!.id)}
          className="text-caption text-primary hover:underline"
        >
          ↑ Subtask of {task.parent.title}
        </button>
      )}

      <form onSubmit={saveText} className="space-y-3">
        {can.edit ? (
          <>
            <Input
              id="panel-title"
              label="Title"
              maxLength={200}
              value={title ?? task.title}
              disabled={busy}
              onChange={(e) => setTitle(e.target.value)}
            />
            <Textarea
              id="panel-description"
              label="Description"
              rows={3}
              maxLength={20000}
              value={description ?? task.description ?? ""}
              disabled={busy}
              onChange={(e) => setDescription(e.target.value)}
            />
            <Input
              id="panel-label"
              label="Label"
              maxLength={40}
              value={label ?? task.label ?? ""}
              disabled={busy}
              onChange={(e) => setLabel(e.target.value)}
            />
          </>
        ) : (
          <>
            <h2 className="text-title text-ink [overflow-wrap:anywhere]">
              {task.title}
            </h2>
            {task.description && (
              <p className="text-body-sm text-ink-secondary whitespace-pre-wrap [overflow-wrap:anywhere]">
                {task.description}
              </p>
            )}
            {task.label && (
              <p className="text-caption text-ink-muted">{task.label}</p>
            )}
          </>
        )}
        {dirty && (
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={busy}>
              Save changes
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setTitle(null);
                setDescription(null);
                setLabel(null);
              }}
            >
              Discard
            </Button>
          </div>
        )}
      </form>

      <p className="text-caption text-ink-muted">
        {task.isPrivate ? "Only visible to you" : unitName(task.society!)}
        {task.creator ? ` · created by ${task.creator.name}` : ""}
        {can.share && (
          <Button
            variant="secondary"
            size="sm"
            className="ml-2"
            disabled={busy}
            onClick={() => void update({ isPrivate: false })}
          >
            Share with the unit
          </Button>
        )}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {can.contribute ? (
          <Select
            id="panel-status"
            label="Status"
            value={task.status.id}
            disabled={busy}
            onChange={(e) => void update({ statusId: e.target.value })}
          >
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        ) : (
          <p className="text-body-sm text-ink">
            <StatusDot color={task.status.color} /> {task.status.name}
          </p>
        )}
        {can.edit ? (
          <>
            <Select
              id="panel-priority"
              label="Priority"
              value={task.priority}
              disabled={busy}
              onChange={(e) =>
                void update({ priority: e.target.value as Priority })
              }
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {priorityName(p)}
                </option>
              ))}
            </Select>
            <DatePicker
              id="panel-due"
              label="Due date"
              variant="field"
              value={dayOf(task.dueDate)}
              onChange={(day) => void update({ dueDate: day || null })}
            />
            {!task.isPrivate && !task.parentId && (
              <Select
                id="panel-list"
                label="List"
                value={task.list?.id ?? ""}
                disabled={busy}
                onChange={(e) =>
                  void update({ listId: e.target.value || null })
                }
              >
                <option value="">No list</option>
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            )}
          </>
        ) : (
          <p className="text-body-sm text-ink">
            {priorityName(task.priority)} priority
            {task.dueDate ? ` · due ${formatDay(task.dueDate)}` : ""}
            {task.list ? ` · ${task.list.name}` : ""}
          </p>
        )}
      </div>

      {!task.isPrivate && (
        <PeoplePicker
          label="Assignees"
          people={members}
          names={task.assignees}
          selected={task.assignees.map((a) => a.id)}
          disabled={!can.edit || busy}
          onChange={(assignees) => void update({ assignees })}
        />
      )}

      {!task.isPrivate && <Blockers task={task} update={update} />}

      <section aria-label="Checklist" className="space-y-1.5">
        <h3 className={heading}>
          Checklist
          {task.checklist.length > 0 &&
            ` ${task.checklist.filter((i) => i.done).length}/${task.checklist.length}`}
        </h3>
        <ul className="space-y-1">
          {task.checklist.map((i) => (
            <li key={i.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={i.done}
                disabled={!can.contribute || busy}
                aria-label={i.text}
                onChange={() =>
                  void run(
                    () =>
                      taskService.updateItem(task.id, i.id, { done: !i.done }),
                    "Failed to update the checklist",
                  )
                }
              />
              <span
                className={`flex-1 min-w-0 [overflow-wrap:anywhere] text-body-sm ${i.done ? "line-through text-ink-muted" : "text-ink"}`}
              >
                {i.text}
              </span>
              {can.contribute && (
                <button
                  type="button"
                  aria-label={`Remove checklist item ${i.text}`}
                  className="text-ink-muted hover:text-red-600"
                  onClick={() =>
                    void run(
                      () => taskService.removeItem(task.id, i.id),
                      "Failed to remove the item",
                    )
                  }
                >
                  <Trash2 size={13} />
                </button>
              )}
            </li>
          ))}
        </ul>
        {can.contribute && (
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!item.trim()) return;
              const ok = await runOnce(
                () => taskService.addItem(task.id, item),
                "Failed to add the item",
              );
              if (ok) setItem("");
            }}
          >
            <div className="flex-1">
              <Input
                aria-label="New checklist item"
                placeholder="Add an item"
                maxLength={300}
                value={item}
                onChange={(e) => setItem(e.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary" size="sm" disabled={busy}>
              Add
            </Button>
          </form>
        )}
      </section>

      {!task.isPrivate && !task.parentId && (
        <section aria-label="Subtasks" className="space-y-1.5">
          <h3 className={heading}>Subtasks</h3>
          <ul className="space-y-1">
            {task.subtasks.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <StatusDot color={s.status.color} />
                <button
                  type="button"
                  onClick={() => onOpen(s.id)}
                  className="text-body-sm text-ink text-left [overflow-wrap:anywhere] hover:underline"
                >
                  {s.title}
                </button>
                <span className="text-caption text-ink-muted">
                  {s.status.name}
                </span>
              </li>
            ))}
          </ul>
          {can.edit && (
            <form className="flex gap-2" onSubmit={addSubtask}>
              <div className="flex-1">
                <Input
                  aria-label="New subtask"
                  placeholder="Add a subtask"
                  maxLength={200}
                  value={subtask}
                  onChange={(e) => setSubtask(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                disabled={busy}
              >
                Add
              </Button>
            </form>
          )}
        </section>
      )}

      <section aria-label="Attachments" className="space-y-1.5">
        <h3 className={heading}>Attachments</h3>
        <ul className="space-y-1">
          {task.attachments.map((a) => (
            <li key={a.id} className="flex items-center gap-2 text-body-sm">
              <button
                type="button"
                onClick={() => void download(a.id, a.fileName)}
                className="inline-flex items-center gap-1 text-primary hover:underline min-w-0"
              >
                <Download size={13} className="flex-shrink-0" />
                <span className="truncate">{a.fileName}</span>
              </button>
              <span className="text-caption text-ink-muted flex-shrink-0">
                {size(a.size)}
              </span>
              {a.canDelete && (
                <button
                  type="button"
                  aria-label={`Delete ${a.fileName}`}
                  className="ml-auto text-ink-muted hover:text-red-600"
                  onClick={() =>
                    void run(
                      () => taskService.detach(task.id, a.id),
                      "Failed to delete the file",
                    )
                  }
                >
                  <Trash2 size={13} />
                </button>
              )}
            </li>
          ))}
        </ul>
        {can.contribute && (
          <input
            type="file"
            aria-label="Attach a file"
            disabled={busy}
            className="block w-full text-caption text-ink-secondary"
            onChange={(e) => {
              const input = e.target;
              const file = input.files?.[0];
              if (!file) return;
              if (file.size > 10 * 1024 * 1024)
                toast.error("Files can be at most 10 MB");
              else
                void runOnce(
                  () => taskService.attach(task.id, file),
                  "Failed to attach the file",
                );
              input.value = "";
            }}
          />
        )}
      </section>

      <section aria-label="Comments" className="space-y-2">
        <h3 className={heading}>Comments</h3>
        <ul className="space-y-2">
          {task.comments.map((c) => (
            <li key={c.id} className="border border-hairline rounded-md p-2">
              <div className="flex items-center gap-2 text-caption text-ink-muted">
                <span className="font-semibold text-ink">
                  {c.author?.name ?? "Former member"}
                </span>
                {when(c.createdAt)}
                {c.canDelete && (
                  <button
                    type="button"
                    aria-label="Delete comment"
                    className="ml-auto hover:text-red-600"
                    onClick={() =>
                      void run(
                        () => taskService.removeComment(task.id, c.id),
                        "Failed to delete the comment",
                      )
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
              <p className="text-body-sm text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">
                {c.body}
              </p>
            </li>
          ))}
        </ul>
        {can.comment && (
          <form
            className="space-y-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!comment.trim()) return;
              const ok = await runOnce(
                () => taskService.addComment(task.id, comment, mentions),
                "Failed to comment",
              );
              if (ok) setComment("");
            }}
          >
            <Textarea
              aria-label="Write a comment"
              rows={2}
              maxLength={5000}
              placeholder="Write a comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
            <div className="flex gap-2">
              {!task.isPrivate && members.length > 0 && (
                <Select
                  aria-label="Mention someone"
                  value=""
                  onChange={(e) => {
                    if (e.target.value)
                      setComment(
                        (text) =>
                          `${text}${text && !text.endsWith(" ") ? " " : ""}@${e.target.value} `,
                      );
                  }}
                >
                  <option value="">Mention…</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              )}
              <Button type="submit" size="sm" disabled={busy}>
                Comment
              </Button>
            </div>
          </form>
        )}
      </section>

      <details>
        <summary className={`${heading} cursor-pointer`}>
          History ({task.activity.length})
        </summary>
        <ul className="mt-2 space-y-1">
          {task.activity.map((a) => (
            <li key={a.id} className="text-caption text-ink-secondary">
              <span className="font-medium text-ink">
                {a.actor?.name ?? "Former member"}
              </span>{" "}
              {a.text}{" "}
              <span className="text-ink-muted">{when(a.createdAt)}</span>
            </li>
          ))}
        </ul>
      </details>

      {can.delete && (
        <div className="border-t border-hairline pt-3">
          <Button variant="danger" size="sm" onClick={() => setDeleting(true)}>
            Delete task
          </Button>
        </div>
      )}
      <ConfirmModal
        isOpen={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={remove}
        title="Delete task?"
        description="Its comments, files and the subtasks you may delete go with it. Other people's subtasks stay as tasks. This cannot be undone."
        confirmLabel="Delete"
      />
    </div>
  );
}

/** What this task is waiting on. */
function Blockers({
  task,
  update,
}: {
  task: TaskDetail;
  update: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const candidates =
    useTaskList({ societyId: task.societyId }).data?.data ?? [];
  const chosen = task.blockers.map((b) => b.id);
  if (!task.can.edit && !chosen.length) return null;
  return (
    <PeoplePicker
      label="Waiting on"
      people={candidates
        .filter((c) => c.id !== task.id && !c.isPrivate)
        .map((c) => ({ id: c.id, name: c.title }))}
      names={task.blockers.map((b) => ({ id: b.id, name: b.title }))}
      selected={chosen}
      disabled={!task.can.edit}
      onChange={(blockedBy) => void update({ blockedBy })}
    />
  );
}
