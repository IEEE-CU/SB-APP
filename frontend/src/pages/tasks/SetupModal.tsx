import { useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button, ConfirmModal, Input, Modal, Select } from "@/components/ui";
import { useTaskMeta } from "@/queries/work";
import {
  taskService,
  type StatusCategory,
  type TaskListInfo,
  type TaskStatus,
  type TaskUnit,
} from "@/services/tasks";
import RepeatsSection from "./RepeatsSection";
import { unitName, useTaskAction } from "./taskUi";

const CATEGORY_NAMES: Record<StatusCategory, string> = {
  open: "To be done",
  done: "Finished",
  cancelled: "Cancelled",
};

const heading = "text-caption font-semibold text-ink-muted";

/** A unit's task lists, statuses and monthly repeats, for the people who manage it. */
export default function SetupModal({
  unit,
  onClose,
}: {
  unit: TaskUnit;
  onClose: () => void;
}) {
  const meta = useTaskMeta(unit.id).data;
  const { run, runOnce, busy } = useTaskAction();
  const statuses = (meta?.statuses ?? []).filter(
    (s) => s.societyId === unit.id,
  );
  const lists = (meta?.lists ?? []).filter((l) => l.societyId === unit.id);

  const [listName, setListName] = useState("");
  const [link, setLink] = useState("");
  const [statusName, setStatusName] = useState("");
  const [color, setColor] = useState("#64748b");
  const [category, setCategory] = useState<StatusCategory>("open");
  const [droppingList, setDroppingList] = useState<TaskListInfo | null>(null);
  const [dropping, setDropping] = useState<TaskStatus | null>(null);
  const [moveTo, setMoveTo] = useState("");

  const rename = (
    current: string,
    value: string,
    save: (name: string) => Promise<unknown>,
  ) => {
    const name = value.trim();
    if (name && name !== current) void save(name);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Lists, statuses and repeats · ${unitName(unit)}`}
      size="lg"
    >
      <div className="space-y-5">
        <section aria-label="Lists" className="space-y-2">
          <h3 className={heading}>Lists</h3>
          {lists.map((l) => (
            <div key={l.id} className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <Input
                  key={l.name}
                  aria-label={`Name of list ${l.name}`}
                  defaultValue={l.name}
                  maxLength={80}
                  onBlur={(e) =>
                    rename(l.name, e.target.value, (name) =>
                      run(
                        () => taskService.updateList(l.id, { name }),
                        "Failed to rename",
                      ),
                    )
                  }
                />
              </div>
              <span className="text-caption text-ink-muted truncate max-w-[10rem]">
                {l.project?.title ?? l.event?.title ?? ""}
              </span>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Delete list ${l.name}`}
                onClick={() => setDroppingList(l)}
              >
                <Trash2 size={14} />
              </Button>
            </div>
          ))}
          <form
            className="flex flex-wrap gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!listName.trim()) return;
              const [kind, id] = link.split(":");
              const ok = await runOnce(
                () =>
                  taskService.addList({
                    societyId: unit.id,
                    name: listName,
                    ...(id && { [`${kind}Id`]: id }),
                  }),
                "Failed to add the list",
              );
              if (ok) {
                setListName("");
                setLink("");
              }
            }}
          >
            <div className="flex-1 min-w-[10rem]">
              <Input
                aria-label="New list name"
                placeholder="New list"
                maxLength={80}
                value={listName}
                onChange={(e) => setListName(e.target.value)}
              />
            </div>
            <Select
              aria-label="For a project or event"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              className="max-w-[12rem]"
            >
              <option value="">No project or event</option>
              {(meta?.projects ?? []).map((p) => (
                <option key={p.id} value={`project:${p.id}`}>
                  Project: {p.title}
                </option>
              ))}
              {(meta?.events ?? []).map((ev) => (
                <option key={ev.id} value={`event:${ev.id}`}>
                  Event: {ev.title}
                </option>
              ))}
            </Select>
            <Button type="submit" size="sm" disabled={busy}>
              Add list
            </Button>
          </form>
        </section>

        <section aria-label="Statuses" className="space-y-2">
          <h3 className={heading}>Statuses</h3>
          {statuses.map((s, index) => (
            <div key={s.id} className="flex items-center gap-1.5">
              <input
                type="color"
                aria-label={`Colour of ${s.name}`}
                key={s.color}
                defaultValue={s.color}
                onBlur={(e) => {
                  if (e.target.value !== s.color)
                    void run(
                      () =>
                        taskService.updateStatus(s.id, {
                          color: e.target.value,
                        }),
                      "Failed to change the colour",
                    );
                }}
                className="w-8 h-8 flex-shrink-0 rounded border border-hairline bg-surface"
              />
              <div className="flex-1 min-w-0">
                <Input
                  key={s.name}
                  aria-label={`Name of status ${s.name}`}
                  defaultValue={s.name}
                  maxLength={40}
                  onBlur={(e) =>
                    rename(s.name, e.target.value, (name) =>
                      run(
                        () => taskService.updateStatus(s.id, { name }),
                        "Failed to rename",
                      ),
                    )
                  }
                />
              </div>
              <Select
                aria-label={`Meaning of ${s.name}`}
                value={s.category}
                disabled={busy}
                onChange={(e) => {
                  // read now: React puts the old value back before the write runs
                  const chosen = e.currentTarget.value;
                  void run(
                    () => taskService.updateStatus(s.id, { category: chosen }),
                    "Failed to change the status",
                  );
                }}
                className="w-28"
              >
                {Object.entries(CATEGORY_NAMES).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </Select>
              {([-1, 1] as const).map((by) => (
                <Button
                  key={by}
                  variant="ghost"
                  size="sm"
                  aria-label={`Move ${s.name} ${by < 0 ? "up" : "down"}`}
                  disabled={busy || !statuses[index + by]}
                  onClick={() =>
                    void run(
                      () =>
                        taskService.updateStatus(s.id, {
                          position: index + by,
                        }),
                      "Failed to reorder",
                    )
                  }
                >
                  {by < 0 ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
                </Button>
              ))}
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Delete status ${s.name}`}
                onClick={() => {
                  setDropping(s);
                  setMoveTo(statuses.find((o) => o.id !== s.id)?.id ?? "");
                }}
              >
                <Trash2 size={14} />
              </Button>
            </div>
          ))}
          <form
            className="flex flex-wrap gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!statusName.trim()) return;
              const ok = await runOnce(
                () =>
                  taskService.addStatus({
                    societyId: unit.id,
                    name: statusName,
                    color,
                    category,
                  }),
                "Failed to add the status",
              );
              if (ok) setStatusName("");
            }}
          >
            <input
              type="color"
              aria-label="Colour of the new status"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-8 h-8 rounded border border-hairline bg-surface"
            />
            <div className="flex-1 min-w-[10rem]">
              <Input
                aria-label="New status name"
                placeholder="New status"
                maxLength={40}
                value={statusName}
                onChange={(e) => setStatusName(e.target.value)}
              />
            </div>
            <Select
              aria-label="Meaning of the new status"
              value={category}
              onChange={(e) => setCategory(e.target.value as StatusCategory)}
              className="w-28"
            >
              {Object.entries(CATEGORY_NAMES).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </Select>
            <Button type="submit" size="sm" disabled={busy}>
              Add status
            </Button>
          </form>
        </section>

        <RepeatsSection societyId={unit.id} />
      </div>

      <ConfirmModal
        isOpen={!!droppingList}
        onClose={() => setDroppingList(null)}
        title={`Delete list ${droppingList?.name ?? ""}?`}
        description="Its tasks are kept, outside any list."
        confirmLabel="Delete"
        onConfirm={async () => {
          await run(
            () => taskService.removeList(droppingList!.id),
            "Failed to delete the list",
          );
          setDroppingList(null);
        }}
      />
      {dropping && (
        <Modal
          isOpen
          onClose={() => setDropping(null)}
          title={`Delete status ${dropping.name}?`}
        >
          <div className="space-y-3">
            <Select
              id="move-to"
              label="Move its tasks to"
              value={moveTo}
              onChange={(e) => setMoveTo(e.target.value)}
            >
              {statuses
                .filter((s) => s.id !== dropping.id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </Select>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDropping(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={busy}
                onClick={async () => {
                  await run(
                    () => taskService.removeStatus(dropping.id, moveTo),
                    "Failed to delete the status",
                  );
                  setDropping(null);
                }}
              >
                Delete
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
