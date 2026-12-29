import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Button, DatePicker, Input, Modal, Select } from "@/components/ui";
import { queryKey, staleTimeFor } from "@/lib/queryClient";
import { useScope } from "@/queries/useScope";
import { taskService, type TaskMeta } from "@/services/tasks";
import { branchDay } from "./taskDates";
import { switchToUnit, unitName, useTaskAction } from "./taskUi";

const offset = (days: number) =>
  days === 0
    ? "on the day"
    : `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} ${days < 0 ? "before" : "after"}`;

/** Creates a ready-made set of tasks: the steps, who does each and by when. */
export default function TemplateModal({
  meta,
  unitId,
  listId,
  onClose,
  onCreated,
}: {
  meta: TaskMeta;
  unitId: string | null;
  listId: string | null;
  onClose: () => void;
  onCreated: (taskId: string) => void;
}) {
  const { scope, enabled } = useScope();
  const templates = useQuery({
    queryKey: queryKey("tasks", scope, "templates"),
    queryFn: ({ signal }) => taskService.templates(signal),
    enabled,
    staleTime: staleTimeFor("tasks"),
  });
  const writable = meta.units.filter((u) => u.canCreate);
  const [societyId, setSocietyId] = useState(
    () => writable.find((u) => u.id === unitId)?.id ?? writable[0]?.id ?? "",
  );
  const [chosen, setChosen] = useState("");
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const { runOnce, busy } = useTaskAction();
  const template =
    templates.data?.find((t) => t.key === chosen) ?? templates.data?.[0];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!template) return;
    if (template.nameRequired && !name.trim()) {
      toast.error(`${template.nameLabel} is required`);
      return;
    }
    if (!date) {
      toast.error("Choose a date");
      return;
    }
    if (date < branchDay()) {
      toast.error("Choose today or a later date");
      return;
    }
    let created = "";
    const ok = await runOnce(async () => {
      await switchToUnit(societyId);
      const task = await taskService.useTemplate(template.key, {
        societyId,
        date,
        name,
        // the chosen list belongs to the unit being looked at
        listId: societyId === unitId ? listId : null,
      });
      created = task.id;
    }, "Failed to create the tasks");
    if (ok) {
      toast.success(`${template.steps.length + 1} tasks created`);
      onClose();
      onCreated(created);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="New from template" size="lg">
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            id="template"
            label="Template"
            value={template?.key ?? ""}
            onChange={(e) => setChosen(e.target.value)}
          >
            {(templates.data ?? []).map((t) => (
              <option key={t.key} value={t.key}>
                {t.name}
              </option>
            ))}
          </Select>
          <Select
            id="template-unit"
            label="Unit"
            value={societyId}
            onChange={(e) => setSocietyId(e.target.value)}
          >
            {writable.map((u) => (
              <option key={u.id} value={u.id}>
                {unitName(u)}
              </option>
            ))}
          </Select>
        </div>
        {templates.isError && (
          <p role="alert" className="text-body-sm text-danger">
            Could not load the templates.
          </p>
        )}
        {template && (
          <>
            <p className="text-body-sm text-ink-secondary">
              {template.description}
            </p>
            <Input
              id="template-name"
              label={`${template.nameLabel}${template.nameRequired ? " *" : ""}`}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <DatePicker
              id="template-date"
              label={`${template.dateLabel} *`}
              variant="field"
              value={date}
              onChange={setDate}
            />
            <ul
              aria-label="Steps"
              className="border border-hairline rounded-md divide-y divide-hairline"
            >
              {template.steps.map((step) => (
                <li
                  key={step.title}
                  className="flex justify-between gap-3 px-3 py-1.5 text-body-sm"
                >
                  <span className="text-ink">{step.title}</span>
                  <span className="text-ink-muted text-right">
                    <span className="capitalize">{step.position}</span>,{" "}
                    {offset(step.days)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-caption text-ink-muted">
              Steps go to whoever holds that position in the unit. A step with
              nobody in the position stays unassigned.
            </p>
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={busy || !template}>
            Create tasks
          </Button>
        </div>
      </form>
    </Modal>
  );
}
