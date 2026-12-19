import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckSquare,
  Calendar,
  FolderKanban,
  FileText,
  Plus,
  AlertCircle,
} from "lucide-react";
import {
  PageHeader,
  StatTile,
  DataTable,
  EmptyState,
  Badge,
  Button,
} from "@/components/ui";
import type { BadgeVariant } from "@/components/ui/Badge";
import type { Column } from "@/components/ui/DataTable";
import { usePermissions } from "@/hooks/usePermissions";
import { useSocietyStore } from "@/store/societyStore";
import { useAuthStore } from "@/store/authStore";
import { resolveTaskSociety } from "@/lib/taskSociety";
import api from "@/lib/api";
import { eventService } from "@/services/events";
import { projectService } from "@/services/projects";
import { reportService } from "@/services/reports";
import type { Event, Project } from "@/types/models";

interface TaskRow {
  id: string;
  title: string;
  completed?: boolean;
  status: string;
  dueDate?: string;
  priority?: string;
}

interface SectionState<T> {
  items: T[];
  total: number;
  loading: boolean;
  error: string | null;
}

function statusBadgeVariant(status: string): BadgeVariant {
  const s = status.toUpperCase();
  if (
    s === "COMPLETED" ||
    s === "PUBLISHED" ||
    s === "APPROVED" ||
    s === "AWARDED"
  ) {
    return "success";
  }
  if (
    s === "IN_PROGRESS" ||
    s === "ONGOING" ||
    s === "REGISTRATION_OPEN" ||
    s === "ACTIVE"
  ) {
    return "primary";
  }
  if (
    s === "ON_HOLD" ||
    s === "PROPOSED" ||
    s === "DRAFT" ||
    s === "PLANNING"
  ) {
    return "warning";
  }
  if (s === "CANCELLED") {
    return "danger";
  }
  return "neutral";
}

function formatStatus(status: string): string {
  return status.toLowerCase().replace(/_/g, " ");
}

function formatDate(value?: string): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { hasAccess, isSuperAdmin } = usePermissions();
  const { activeSocietyId, societies } = useSocietyStore();
  const user = useAuthStore((state) => state.user);

  const canReadEvents = hasAccess("events", "read");
  const canReadProjects = hasAccess("projects", "read");
  const canReadReports = hasAccess("reports", "read");
  const canCreateEvent = hasAccess("events", "create");

  const taskSociety = resolveTaskSociety({
    user,
    isSuperAdmin,
    activeSocietyId,
    societies,
  });
  const taskSocietyId =
    taskSociety.status === "ready" ? taskSociety.societyId : null;

  const [tasksState, setTasksState] = useState<SectionState<TaskRow>>({
    items: [],
    total: 0,
    loading: true,
    error: null,
  });

  const [eventsState, setEventsState] = useState<SectionState<Event>>({
    items: [],
    total: 0,
    loading: canReadEvents,
    error: null,
  });

  const [projectsState, setProjectsState] = useState<SectionState<Project>>({
    items: [],
    total: 0,
    loading: canReadProjects,
    error: null,
  });

  const [reportCount, setReportCount] = useState<number>(0);

  const fetchTasks = useCallback(async () => {
    if (!taskSocietyId) {
      setTasksState({
        items: [],
        total: 0,
        loading: taskSociety.status === "loading",
        error: null,
      });
      return;
    }
    setTasksState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const res = await api.get("/tasks", {
        params: { societyId: taskSocietyId },
      });
      const list: TaskRow[] = res.data?.data || [];
      const openTasks = list.filter(
        (t) => !t.completed && t.status !== "COMPLETED",
      );
      setTasksState({
        items: openTasks.slice(0, 6),
        total: openTasks.length,
        loading: false,
        error: null,
      });
    } catch {
      setTasksState({
        items: [],
        total: 0,
        loading: false,
        error: "Failed to load tasks.",
      });
    }
  }, [taskSocietyId, taskSociety.status]);

  const fetchEvents = useCallback(async () => {
    if (!canReadEvents) {
      setEventsState({ items: [], total: 0, loading: false, error: null });
      return;
    }
    setEventsState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const res = await eventService.getEvents(1, 6);
      const list = res.data?.data || [];
      const total = res.data?.meta?.totalItems ?? list.length;
      setEventsState({
        items: list,
        total,
        loading: false,
        error: null,
      });
    } catch {
      setEventsState({
        items: [],
        total: 0,
        loading: false,
        error: "Failed to load events.",
      });
    }
  }, [canReadEvents]);

  const fetchProjects = useCallback(async () => {
    if (!canReadProjects) {
      setProjectsState({ items: [], total: 0, loading: false, error: null });
      return;
    }
    setProjectsState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const res = await projectService.getProjects(1, 5);
      const list = res.data?.data || [];
      const total = res.data?.meta?.totalItems ?? list.length;
      setProjectsState({
        items: list,
        total,
        loading: false,
        error: null,
      });
    } catch {
      setProjectsState({
        items: [],
        total: 0,
        loading: false,
        error: "Failed to load projects.",
      });
    }
  }, [canReadProjects]);

  const fetchReportCount = useCallback(async () => {
    if (!canReadReports) return;
    try {
      const res = await reportService.getReports(1, 1);
      const total = res.data?.meta?.totalItems ?? res.data?.data?.length ?? 0;
      setReportCount(total);
    } catch {
      setReportCount(0);
    }
  }, [canReadReports]);

  useEffect(() => {
    void fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    void fetchEvents();
    void fetchProjects();
    void fetchReportCount();
  }, [fetchEvents, fetchProjects, fetchReportCount]);

  const projectColumns: Column[] = [
    {
      key: "title",
      header: "Project",
      render: (p: Project) => (
        <span className="font-medium text-ink">{p.title}</span>
      ),
    },
    {
      key: "category",
      header: "Category",
      hideOnMobile: true,
      render: (p: Project) => (
        <span className="text-ink-secondary capitalize">
          {p.category ? formatStatus(p.category) : "—"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (p: Project) => (
        <Badge variant={statusBadgeVariant(p.status)}>
          <span className="capitalize">{formatStatus(p.status)}</span>
        </Badge>
      ),
    },
    {
      key: "startDate",
      header: "Started",
      hideOnMobile: true,
      render: (p: Project) => (
        <span className="text-ink-muted tabular-nums">
          {formatDate(p.startDate || p.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <PageHeader
        title="Dashboard"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate("/tasks")}
            >
              <CheckSquare size={14} />
              <span>My tasks</span>
            </Button>
            {canCreateEvent && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate("/events/new")}
              >
                <Plus size={14} />
                <span>New event</span>
              </Button>
            )}
          </div>
        }
      />

      {/* Four stat tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <StatTile
          className="h-[74px] px-3.5 py-2.5"
          label="Open tasks"
          value={tasksState.loading ? "—" : tasksState.total}
          icon={<CheckSquare size={16} />}
          onClick={() => navigate("/tasks")}
        />
        <StatTile
          className="h-[74px] px-3.5 py-2.5"
          label="Events"
          value={eventsState.loading ? "—" : eventsState.total}
          icon={<Calendar size={16} />}
          onClick={canReadEvents ? () => navigate("/events") : undefined}
        />
        <StatTile
          className="h-[74px] px-3.5 py-2.5"
          label="Projects"
          value={projectsState.loading ? "—" : projectsState.total}
          icon={<FolderKanban size={16} />}
          onClick={canReadProjects ? () => navigate("/projects") : undefined}
        />
        <StatTile
          className="h-[74px] px-3.5 py-2.5"
          label="Reports"
          value={canReadReports ? reportCount : "—"}
          icon={<FileText size={16} />}
          onClick={canReadReports ? () => navigate("/reports") : undefined}
        />
      </div>

      {/* Two columns: My tasks & Upcoming events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* My tasks */}
        <section className="flex flex-col gap-2 min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-section text-ink">My tasks</h2>
            <button
              type="button"
              onClick={() => navigate("/tasks")}
              className="text-caption font-medium text-primary hover:underline"
            >
              View all
            </button>
          </div>

          {tasksState.loading ? (
            <div className="border border-hairline rounded-md bg-surface px-3 py-6 text-center text-body-sm text-ink-muted">
              Loading tasks...
            </div>
          ) : tasksState.error ? (
            <div className="border border-hairline rounded-md bg-surface p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-body-sm text-red-600">
                <AlertCircle size={15} />
                <span>{tasksState.error}</span>
              </div>
              <Button variant="secondary" size="sm" onClick={fetchTasks}>
                Retry
              </Button>
            </div>
          ) : tasksState.items.length === 0 ? (
            <EmptyState
              className="py-6"
              icon={<CheckSquare size={20} />}
              title="No open tasks"
              description={
                taskSociety.status === "missing"
                  ? "Select a society workspace in the sidebar to view tasks."
                  : "You have no open tasks right now."
              }
              action={
                taskSociety.status !== "missing" ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate("/tasks")}
                  >
                    Open tasks
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="border border-hairline rounded-md bg-surface divide-y divide-hairline">
              {tasksState.items.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => navigate("/tasks")}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-surface-hover"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm font-medium text-ink truncate">
                      {task.title}
                    </p>
                    {task.dueDate && (
                      <p className="text-caption text-ink-muted">
                        Due {formatDate(task.dueDate)}
                      </p>
                    )}
                  </div>
                  <Badge variant={statusBadgeVariant(task.status)}>
                    <span className="capitalize">
                      {formatStatus(task.status)}
                    </span>
                  </Badge>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Upcoming events */}
        <section className="flex flex-col gap-2 min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-section text-ink">Upcoming events</h2>
            {canReadEvents && (
              <button
                type="button"
                onClick={() => navigate("/events")}
                className="text-caption font-medium text-primary hover:underline"
              >
                View all
              </button>
            )}
          </div>

          {eventsState.loading ? (
            <div className="border border-hairline rounded-md bg-surface px-3 py-6 text-center text-body-sm text-ink-muted">
              Loading events...
            </div>
          ) : eventsState.error ? (
            <div className="border border-hairline rounded-md bg-surface p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-body-sm text-red-600">
                <AlertCircle size={15} />
                <span>{eventsState.error}</span>
              </div>
              <Button variant="secondary" size="sm" onClick={fetchEvents}>
                Retry
              </Button>
            </div>
          ) : eventsState.items.length === 0 ? (
            <EmptyState
              className="py-6"
              icon={<Calendar size={20} />}
              title="No upcoming events"
              description="Scheduled events for your branch will appear here."
              action={
                canReadEvents ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate("/events")}
                  >
                    Browse events
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="border border-hairline rounded-md bg-surface divide-y divide-hairline">
              {eventsState.items.map((event) => (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => navigate(`/events/${event.id}`)}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-surface-hover"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm font-medium text-ink truncate">
                      {event.title}
                    </p>
                    <p className="text-caption text-ink-muted truncate">
                      {formatDate(event.date)}
                      {event.venue || event.location
                        ? ` · ${event.venue || event.location}`
                        : ""}
                    </p>
                  </div>
                  <Badge variant={statusBadgeVariant(event.status)}>
                    <span className="capitalize">
                      {formatStatus(event.status)}
                    </span>
                  </Badge>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent projects */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-section text-ink">Recent projects</h2>
          {canReadProjects && (
            <button
              type="button"
              onClick={() => navigate("/projects")}
              className="text-caption font-medium text-primary hover:underline"
            >
              View all
            </button>
          )}
        </div>

        {projectsState.error ? (
          <div className="border border-hairline rounded-md bg-surface p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-body-sm text-red-600">
              <AlertCircle size={15} />
              <span>{projectsState.error}</span>
            </div>
            <Button variant="secondary" size="sm" onClick={fetchProjects}>
              Retry
            </Button>
          </div>
        ) : (
          <DataTable
            columns={projectColumns}
            data={projectsState.items}
            loading={projectsState.loading}
            onRowClick={(p: Project) => navigate(`/projects/${p.id}`)}
            emptyState={
              <EmptyState
                className="border-0 py-6"
                icon={<FolderKanban size={20} />}
                title="No recent projects"
                description="Active branch and society projects will appear here."
                action={
                  canReadProjects ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => navigate("/projects")}
                    >
                      View projects
                    </Button>
                  ) : undefined
                }
              />
            }
          />
        )}
      </section>
    </div>
  );
}
