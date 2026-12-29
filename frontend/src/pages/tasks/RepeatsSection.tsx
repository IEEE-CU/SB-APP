import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button, ConfirmModal, Input, Select } from "@/components/ui";
import { queryKey, staleTimeFor } from "@/lib/queryClient";
import { useScope } from "@/queries/useScope";
import { taskService, type TaskSchedule } from "@/services/tasks";
import { useTaskAction } from "./taskUi";

const PRESETS = ["Monthly report", "Meeting minutes", "vTools reporting"];
const POSITIONS = [
  ["secretary", "Secretary"],
  ["chair", "Chair"],
  ["treasurer", "Treasurer"],
  ["webmaster", "Webmaster"],
  ["", "Nobody"],
] as const;

const dayOf = (value: string) => {
  const day = Number(value);
  return Number.isInteger(day) && day >= 1 && day <= 28 ? day : null;
};

/** The tasks a unit gets every month. */
export default function RepeatsSection({ societyId }: { societyId: string }) {
  const { scope, enabled } = useScope();
  const schedules = useQuery({
    queryKey: queryKey("tasks", scope, "schedules", societyId),
    queryFn: ({ signal }) => taskService.schedules(societyId, signal),
    enabled,
    staleTime: staleTimeFor("tasks"),
  });
  const { run, runOnce, busy } = useTaskAction();
  const [title, setTitle] = useState("");
  const [dueDay, setDueDay] = useState("5");
  const [position, setPosition] = useState("secretary");
  const [dropping, setDropping] = useState<TaskSchedule | null>(null);
  const rows = schedules.data ?? [];

  const change = (id: string, body: Record<string, unknown>) =>
    run(() => taskService.updateSchedule(id, body), "Failed to save");

  return (
    <section aria-label="Monthly repeats" className="space-y-2">
      <h3 className="text-caption font-semibold text-ink-muted">
        Monthly repeats
      </h3>
      <p className="text-caption text-ink-muted">
        Each creates a task once a month, due on the day you choose. A completed
        event also gives the secretary a report task by itself.
      </p>
      {schedules.isError && (
        <p role="alert" className="text-body-sm text-danger">
          Could not load the repeats.
        </p>
      )}
      {rows.map((s) => (
        <div key={s.id} className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-body-sm text-ink flex-1 min-w-[10rem]">
            <input
              type="checkbox"
              checked={s.active}
              disabled={busy}
              onChange={(e) => void change(s.id, { active: e.target.checked })}
            />
            <span className="break-words min-w-0">{s.title}</span>
          </label>
          <label className="flex items-center gap-1.5 text-caption text-ink-muted">
            Day
            <span className="w-16 inline-block">
              <Input
                key={s.dueDay}
                type="number"
                min={1}
                max={28}
                aria-label={`Due day of ${s.title}`}
                defaultValue={s.dueDay}
                onBlur={async (e) => {
                  const input = e.target;
                  const day = dayOf(input.value);
                  if (day === null) {
                    input.value = String(s.dueDay);
                    toast.error("Choose a day from 1 to 28");
                  } else if (
                    day !== s.dueDay &&
                    !(await change(s.id, { dueDay: day }))
                  )
                    input.value = String(s.dueDay);
                }}
              />
            </span>
          </label>
          <Select
            aria-label={`Who does ${s.title}`}
            value={s.position}
            disabled={busy}
            onChange={(e) => {
              const chosen = e.currentTarget.value;
              void change(s.id, { position: chosen });
            }}
            className="w-32"
          >
            {POSITIONS.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Delete repeat ${s.title}`}
            onClick={() => setDropping(s)}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.filter(
          (p) => !rows.some((s) => s.title.toLowerCase() === p.toLowerCase()),
        ).map((p) => (
          <Button
            key={p}
            variant="ghost"
            size="sm"
            type="button"
            onClick={() => setTitle(p)}
          >
            {p}
          </Button>
        ))}
      </div>
      <form
        noValidate
        className="flex flex-wrap items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          const day = dayOf(dueDay);
          if (day === null) {
            toast.error("Choose a day from 1 to 28");
            return;
          }
          const ok = await runOnce(
            () =>
              taskService.addSchedule({
                societyId,
                title,
                dueDay: day,
                position,
              }),
            "Failed to add the repeat",
          );
          if (ok) setTitle("");
        }}
      >
        <div className="flex-1 min-w-[10rem]">
          <Input
            aria-label="New repeat name"
            placeholder="New monthly task"
            maxLength={150}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-1.5 text-caption text-ink-muted">
          Day
          <span className="w-16 inline-block">
            <Input
              type="number"
              min={1}
              max={28}
              aria-label="Due day of the new repeat"
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
            />
          </span>
        </label>
        <Select
          aria-label="Who does the new repeat"
          value={position}
          onChange={(e) => setPosition(e.target.value)}
          className="w-32"
        >
          {POSITIONS.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
        <Button type="submit" size="sm" disabled={busy}>
          Add repeat
        </Button>
      </form>
      <ConfirmModal
        isOpen={!!dropping}
        onClose={() => setDropping(null)}
        title={`Delete repeat ${dropping?.title ?? ""}?`}
        description="The tasks it already created are kept."
        confirmLabel="Delete"
        onConfirm={async () => {
          await run(
            () => taskService.removeSchedule(dropping!.id),
            "Failed to delete the repeat",
          );
          setDropping(null);
        }}
      />
    </section>
  );
}
