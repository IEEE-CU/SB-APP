import { useState } from "react";
import toast from "react-hot-toast";
import { Button, DatePicker, Input, Modal, Select } from "@/components/ui";
import { Textarea } from "@/components/ui/Input";
import { useTaskMeta } from "@/queries/work";
import { taskService, type Priority, type TaskMeta } from "@/services/tasks";
import { PeoplePicker } from "./PeoplePicker";
import {
  PRIORITIES,
  priorityName,
  switchToUnit,
  unitName,
  useTaskAction,
} from "./taskUi";

/**
 * A new task. It is shared with a unit when the person may create there, and otherwise (or by
 * choice) visible to them alone.
 */
export default function NewTaskModal({
  meta,
  unitId,
  listId,
  onClose,
}: {
  meta: TaskMeta;
  unitId: string | null;
  listId: string | null;
  onClose: () => void;
}) {
  const writable = meta.units.filter((u) => u.canCreate);
  const [societyId, setSocietyId] = useState(
    () =>
      writable.find((u) => u.id === unitId)?.id ??
      (unitId ? "" : (writable[0]?.id ?? "")),
  );
  const [onlyMe, setOnlyMe] = useState(!societyId);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const [list, setList] = useState(listId ?? "");
  const [assignees, setAssignees] = useState<string[]>([]);
  const { runOnce, busy } = useTaskAction();

  const shared = !onlyMe && !!societyId;
  const unitMeta = useTaskMeta(societyId || undefined, shared);
  const lists = (unitMeta.data?.lists ?? []).filter(
    (l) => l.societyId === societyId,
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("A task needs a title");
      return;
    }
    const ok = await runOnce(async () => {
      if (shared) await switchToUnit(societyId);
      await taskService.create({
        title,
        description,
        priority,
        dueDate: dueDate || null,
        // a private task goes to the person's own unit unless they are looking at another
        societyId: shared ? societyId : (unitId ?? undefined),
        isPrivate: !shared,
        listId: shared ? list || null : null,
        assignees: shared ? assignees : [],
      });
    }, "Failed to create task");
    if (ok) {
      toast.success("Task created");
      onClose();
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="New task" size="lg">
      <form onSubmit={submit} className="space-y-3">
        <Input
          id="task-title"
          label="Title *"
          required
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Textarea
          id="task-description"
          label="Description"
          rows={3}
          maxLength={20000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <label className="flex items-center gap-2 text-body-sm text-ink">
          <input
            type="checkbox"
            checked={!shared}
            disabled={!writable.length}
            onChange={(e) => {
              setOnlyMe(e.target.checked);
              if (!e.target.checked && !societyId)
                setSocietyId(writable[0]!.id);
            }}
          />
          Only visible to me
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {shared && (
            <Select
              id="task-unit"
              label="Unit"
              value={societyId}
              onChange={(e) => {
                setSocietyId(e.target.value);
                setList("");
                setAssignees([]);
              }}
            >
              {writable.map((u) => (
                <option key={u.id} value={u.id}>
                  {unitName(u)}
                </option>
              ))}
            </Select>
          )}
          {shared && (
            <Select
              id="task-list"
              label="List"
              value={list}
              onChange={(e) => setList(e.target.value)}
            >
              <option value="">No list</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          )}
          <Select
            id="task-priority"
            label="Priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as Priority)}
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {priorityName(p)}
              </option>
            ))}
          </Select>
          <DatePicker
            id="task-due-date"
            label="Due date"
            variant="field"
            value={dueDate}
            onChange={setDueDate}
          />
        </div>
        {shared && (
          <PeoplePicker
            label="Assignees"
            people={unitMeta.data?.members ?? []}
            selected={assignees}
            onChange={setAssignees}
          />
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={busy} disabled={busy}>
            Create task
          </Button>
        </div>
      </form>
    </Modal>
  );
}
