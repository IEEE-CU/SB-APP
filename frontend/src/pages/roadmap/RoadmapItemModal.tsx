import { useState } from "react";
import { Button, Input, Modal } from "@/components/ui";
import { Select, Textarea } from "@/components/ui/Input";
import type { Milestone, RoadmapKind, Sprint } from "@/services/roadmap";

// the two statuses differ, so the shared form holds it as a string
export type RoadmapItem = Partial<Omit<Sprint, "status">> &
  Partial<Omit<Milestone, "status">> & { status?: string };

interface Props {
  kind: RoadmapKind;
  /** No id means a new one. */
  item: RoadmapItem;
  onClose: () => void;
  onSave: (data: object) => Promise<void>;
}

const dateValue = (value?: string) => value?.slice(0, 10) ?? "";

export default function RoadmapItemModal({
  kind,
  item,
  onClose,
  onSave,
}: Props) {
  const sprint = kind === "sprints";
  const [form, setForm] = useState({
    title: (sprint ? item.name : item.title) ?? "",
    text: (sprint ? item.goal : item.description) ?? "",
    start: dateValue(item.startDate),
    end: dateValue(sprint ? item.endDate : item.dueDate),
    status: item.status ?? (sprint ? "planned" : "pending"),
    total: String(item.totalPoints ?? 0),
    done: String(item.completedPoints ?? 0),
  });
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const noun = sprint ? "sprint" : "milestone";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    // dates left as they were are not sent, so their time of day survives. A sprint's two
    // go together: the server compares them.
    const same = (value: string, was?: string) =>
      Boolean(item.id) && value === dateValue(was);
    const sprintDates =
      same(form.start, item.startDate) && same(form.end, item.endDate)
        ? {}
        : { startDate: form.start, endDate: form.end };
    try {
      await onSave(
        sprint
          ? {
              name: form.title.trim(),
              goal: form.text,
              ...sprintDates,
              status: form.status,
              // the server takes points only on an existing sprint
              ...(item.id && {
                totalPoints: Number(form.total),
                completedPoints: Number(form.done),
              }),
            }
          : {
              title: form.title.trim(),
              description: form.text,
              ...(!same(form.end, item.dueDate) && { dueDate: form.end }),
              status: form.status,
            },
      );
      onClose();
    } catch {
      // the caller has shown why
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={() => !saving && onClose()}
      title={`${item.id ? "Edit" : "New"} ${noun}`}
    >
      <form onSubmit={submit} inert={saving} className="space-y-3">
        <Input
          id="roadmap-title"
          label={sprint ? "Name *" : "Title *"}
          value={form.title}
          onChange={set("title")}
          required
        />
        <Textarea
          id="roadmap-text"
          label={sprint ? "Goal" : "Description"}
          value={form.text}
          onChange={set("text")}
          rows={2}
        />
        <div className="grid grid-cols-2 gap-3">
          {sprint && (
            <Input
              id="roadmap-start"
              type="date"
              label="Start *"
              value={form.start}
              onChange={set("start")}
              required
            />
          )}
          <Input
            id="roadmap-end"
            type="date"
            label={sprint ? "End *" : "Due *"}
            value={form.end}
            min={sprint ? form.start : undefined}
            onChange={set("end")}
            required
          />
          <Select
            id="roadmap-status"
            label="Status"
            value={form.status}
            onChange={set("status")}
          >
            {(sprint
              ? ["planned", "active", "completed"]
              : ["pending", "in_progress", "achieved"]
            ).map((s) => (
              <option key={s} value={s}>
                {s.replace("_", " ")}
              </option>
            ))}
          </Select>
          {sprint && item.id && (
            <>
              <Input
                id="roadmap-total"
                type="number"
                min={0}
                label="Total points"
                value={form.total}
                onChange={set("total")}
              />
              <Input
                id="roadmap-done"
                type="number"
                min={0}
                label="Completed points"
                value={form.done}
                onChange={set("done")}
              />
            </>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            loading={saving}
            disabled={!form.title.trim()}
          >
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
