import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertCircle, CheckSquare, Plus, Settings2 } from "lucide-react";
import {
  Button,
  EmptyState,
  Input,
  LoadingSpinner,
  PageHeader,
  Select,
} from "@/components/ui";
import FilterNote from "@/components/ui/FilterNote";
import ImportModal from "@/components/ui/ImportModal";
import { usePermissions } from "@/hooks/usePermissions";
import { extractServerError } from "@/lib/format";
import { showsLoadError } from "@/lib/queryErrors";
import { useTaskList, useTaskMeta } from "@/queries/work";
import { taskService, type TaskCard } from "@/services/tasks";
import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";
import NewTaskModal from "./NewTaskModal";
import SetupModal from "./SetupModal";
import TaskPanel from "./TaskPanel";
import TemplateModal from "./TemplateModal";
import { BoardView, CalendarView, ListView } from "./TaskViews";
import { switchToUnit, unitName, useTaskAction } from "./taskUi";

const VIEWS = ["list", "board", "calendar"] as const;
type View = (typeof VIEWS)[number];

export default function TasksPage() {
  const [params, setParams] = useSearchParams();
  const { activeSocietyId, societies, seesAll, setActiveSociety } =
    useSocietyStore();
  const fetchPermissions = useAuthStore((state) => state.fetchPermissions);
  const { hasAccess } = usePermissions();
  const [creating, setCreating] = useState(false);
  const [settingUp, setSettingUp] = useState(false);
  const [importing, setImporting] = useState(false);
  const [templating, setTemplating] = useState(false);

  const change = (next: Record<string, string>, replace = true) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current);
        for (const [key, value] of Object.entries(next))
          if (value) copy.set(key, value);
          else copy.delete(key);
        return copy;
      },
      { replace },
    );

  // Picking another unit in the sidebar wins over what the address says.
  const lastUnit = useRef(activeSocietyId);
  useEffect(() => {
    if (lastUnit.current === activeSocietyId) return;
    lastUnit.current = activeSocietyId;
    if (params.has("unit") || params.has("list"))
      change({ unit: "", list: "" });
  });

  const asked = params.get("unit") ?? activeSocietyId ?? "all";
  const unitId = societies.some((s) => s.id === asked) ? asked : null;
  const view: View = VIEWS.find((v) => v === params.get("view")) ?? "list";
  const listId = params.get("list");
  const taskId = params.get("task");
  const mine = params.get("mine") === "1";
  const overdue = params.get("overdue") === "1";
  const q = params.get("q") ?? "";
  // What is typed shows at once; the address, and so the request, follows a moment later.
  const [typed, setTyped] = useState(q);
  // the last search this box and the address agreed on
  const agreed = useRef(q);
  useEffect(() => {
    // the address moved on its own (a link, Back): the box follows it
    if (q === agreed.current) return;
    agreed.current = q;
    setTyped(q);
  }, [q]);
  useEffect(() => {
    if (typed === agreed.current) return;
    const timer = setTimeout(() => {
      agreed.current = typed;
      change({ q: typed });
    }, 300);
    return () => clearTimeout(timer);
  });

  const metaQuery = useTaskMeta(unitId ?? undefined);
  const meta = metaQuery.data;
  const unit = meta?.units.find((u) => u.id === unitId);
  const listsHere = (meta?.lists ?? []).filter(
    (l) => !unitId || l.societyId === unitId,
  );
  const list = listsHere.find((l) => l.id === listId);
  const tasksQuery = useTaskList({
    ...(unitId && { societyId: unitId }),
    ...(list && { listId: list.id }),
    ...(mine && { mine: "true" }),
    ...(overdue && { overdue: "true" }),
    ...(q.trim() && { q: q.trim() }),
  });
  const page = tasksQuery.data;
  const tasks = page?.data ?? [];
  const error = [metaQuery, tasksQuery].find(showsLoadError)?.error;

  const { run } = useTaskAction();
  const move = async (
    task: TaskCard,
    statusId: string,
    beforeId?: string | null,
  ) => {
    if (!task.isPrivate) await switchToUnit(task.societyId);
    await run(
      () =>
        taskService.update(task.id, {
          statusId,
          ...(beforeId !== undefined && { beforeId }),
        }),
      "Failed to move the task",
    );
  };

  const open = async (id: string, societyId?: string) => {
    if (societyId) await switchToUnit(societyId);
    change({ task: id }, false);
  };

  const chooseUnit = async (value: string) => {
    const next = societies.find((s) => s.id === value) ?? null;
    lastUnit.current = next?.id ?? (seesAll ? null : activeSocietyId);
    change({ unit: next ? "" : "all", list: "" });
    if (next || seesAll) {
      setActiveSociety(next);
      await fetchPermissions();
    }
  };

  const views = { list: ListView, calendar: CalendarView };
  const viewProps = {
    tasks,
    meta,
    showUnit: !unitId,
    onOpen: (task: TaskCard) =>
      void open(task.id, task.isPrivate ? undefined : task.societyId),
    onMove: (task: TaskCard, statusId: string, beforeId?: string | null) =>
      void move(task, statusId, beforeId),
  };

  return (
    <div className="space-y-4">
      {importing && unitId && (
        <ImportModal
          type="todoist"
          societyId={unitId}
          onClose={() => setImporting(false)}
        />
      )}
      <PageHeader
        title="Tasks"
        count={page?.total}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {societies.length > 1 && (
              <Select
                aria-label="Unit"
                value={unitId ?? "all"}
                onChange={(e) => void chooseUnit(e.target.value)}
                className="w-40 h-8 text-body-sm"
              >
                <option value="all">All units</option>
                {societies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {unitName(s)}
                  </option>
                ))}
              </Select>
            )}
            {unit?.canManage && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSettingUp(true)}
              >
                <Settings2 size={14} />
                Lists, statuses and repeats
              </Button>
            )}
            {unit?.id === activeSocietyId &&
              unit &&
              hasAccess("community_hub", "create") && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setImporting(true)}
                >
                  Import
                </Button>
              )}
            {meta?.units.some((u) => u.canCreate) && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setTemplating(true)}
              >
                From template
              </Button>
            )}
            <Button
              size="sm"
              disabled={!meta}
              onClick={() => setCreating(true)}
            >
              <Plus size={14} />
              New task
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="View"
          className="inline-flex rounded-md border border-hairline overflow-hidden"
        >
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => change({ view: v === "list" ? "" : v })}
              className={`h-8 px-3 text-body-sm capitalize ${
                view === v
                  ? "bg-surface-hover font-semibold text-ink"
                  : "bg-surface text-ink-secondary"
              }`}
            >
              {v}
            </button>
          ))}
        </div>
        <Select
          aria-label="List"
          value={list?.id ?? ""}
          onChange={(e) => change({ list: e.target.value })}
          className="w-44 h-8 text-body-sm"
        >
          <option value="">All lists</option>
          {listsHere.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
              {!unitId
                ? ` (${unitName(meta?.units.find((u) => u.id === l.societyId))})`
                : ""}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-1.5 text-body-sm text-ink">
          <input
            type="checkbox"
            checked={mine}
            onChange={(e) => change({ mine: e.target.checked ? "1" : "" })}
          />
          Assigned to me
        </label>
        <div className="w-full sm:w-56 sm:ml-auto">
          <Input
            aria-label="Search tasks"
            type="search"
            placeholder="Search tasks"
            maxLength={100}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
      </div>

      {overdue && (
        <FilterNote onClear={() => change({ overdue: "" })}>
          Overdue: unfinished shared tasks past their day
        </FilterNote>
      )}

      {page?.truncated && (
        <p className="text-caption text-ink-muted">
          Showing {tasks.length} of {page.total}. Narrow by unit, list or search
          to see the rest.
        </p>
      )}

      {tasksQuery.isLoading || metaQuery.isLoading ? (
        <LoadingSpinner />
      ) : error ? (
        <EmptyState
          icon={<AlertCircle size={20} />}
          title="Could not load tasks"
          description={extractServerError(error, "Failed to load tasks.")}
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void metaQuery.refetch();
                void tasksQuery.refetch();
              }}
            >
              Retry
            </Button>
          }
        />
      ) : view === "board" ? (
        <BoardView {...viewProps} unitId={unitId} />
      ) : tasks.length === 0 && view === "list" ? (
        <EmptyState
          icon={<CheckSquare size={20} />}
          title={
            q || mine || list || overdue ? "No matching tasks" : "No tasks yet"
          }
          description={
            q || mine || list || overdue
              ? "Try removing a filter."
              : "Create a task to start tracking work."
          }
        />
      ) : (
        (() => {
          const Shown = views[view];
          return <Shown {...viewProps} />;
        })()
      )}

      {creating && meta && (
        <NewTaskModal
          meta={meta}
          unitId={unitId}
          listId={list?.id ?? null}
          onClose={() => setCreating(false)}
        />
      )}
      {templating && meta && (
        <TemplateModal
          meta={meta}
          unitId={unitId}
          listId={list?.id ?? null}
          onClose={() => setTemplating(false)}
          onCreated={(id) => change({ task: id }, false)}
        />
      )}
      {settingUp && unit && (
        <SetupModal unit={unit} onClose={() => setSettingUp(false)} />
      )}
      {taskId && (
        <TaskPanel
          id={taskId}
          onClose={() => change({ task: "" })}
          onOpen={(id) => change({ task: id })}
        />
      )}
    </div>
  );
}
