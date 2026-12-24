import { showsLoadError } from "@/lib/queryErrors";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  MapPin,
  Plus,
} from "lucide-react";
import { calendarService } from "@/services/calendar";
import { useCalendarEvents } from "@/queries/lists";
import { useWrite } from "@/queries/useWrite";
import { useSocietyStore } from "@/store/societyStore";
import { useAuthStore } from "@/store/authStore";
import { usePermissions } from "@/hooks/usePermissions";
import {
  ConfirmModal,
  Badge,
  Button,
  DatePicker,
  EmptyState,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  SearchInput,
  Textarea,
} from "@/components/ui";
import { extractServerError, formatDate, toLocalDateKey } from "@/lib/format";
import type { UnifiedCalendarEvent } from "@/types/models";
import { slugify } from "@/utils/slug";
import toast from "react-hot-toast";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SOURCE_META: Record<
  string,
  { label: string; badgeVariant: "primary" | "success" | "warning" | "neutral" }
> = {
  CalendarEvent: { label: "Calendar", badgeVariant: "success" },
  Event: { label: "Events", badgeVariant: "primary" },
  BoardCard: { label: "Board cards", badgeVariant: "warning" },
  Task: { label: "Tasks", badgeVariant: "neutral" },
  Message: { label: "Sessions", badgeVariant: "neutral" },
};

export default function CalendarPage() {
  const { activeSocietyId } = useSocietyStore();
  const { user, userScope } = useAuthStore();
  const { hasAccess, isSuperAdmin } = usePermissions();
  const navigate = useNavigate();

  const rawUserSociety = (user as { societyId?: unknown } | null)?.societyId;
  const ownSocietyId =
    userScope?.societyId ||
    (typeof rawUserSociety === "string"
      ? rawUserSociety
      : ((rawUserSociety as { id?: string; _id?: string } | null)?.id ??
        (rawUserSociety as { _id?: string } | null)?._id)) ||
    null;
  const targetSocietyId = activeSocietyId || ownSocietyId;
  const canCreate =
    (hasAccess("events", "create") || hasAccess("events", "write")) &&
    Boolean(targetSocietyId);

  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [viewMode, setViewMode] = useState<"month" | "agenda">("month");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSources, setSelectedSources] = useState<string[]>(
    Object.keys(SOURCE_META),
  );

  const [selectedEvent, setSelectedEvent] =
    useState<UnifiedCalendarEvent | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() =>
    toLocalDateKey(new Date()),
  );
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  /** The calendar entry being edited by the form, if it is not a new one. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<UnifiedCalendarEvent | null>(null);
  /** Date and time the edited entry opened with. */
  const [opened, setOpened] = useState({ date: "", time: "" });

  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState(() => toLocalDateKey(new Date()));
  const [newTime, setNewTime] = useState("14:00");
  const [newVenue, setNewVenue] = useState("");
  const [newDescription, setNewDescription] = useState("");

  const rangeYear = currentDate.getFullYear();
  const rangeMonth = currentDate.getMonth();
  const [rangeStart, rangeEnd] = useMemo(
    () => [
      new Date(rangeYear, rangeMonth, 1).toISOString(),
      new Date(rangeYear, rangeMonth + 1, 0, 23, 59, 59).toISOString(),
    ],
    [rangeYear, rangeMonth],
  );
  const eventsQuery = useCalendarEvents(
    rangeStart,
    rangeEnd,
    activeSocietyId || undefined,
  );
  const events = useMemo<UnifiedCalendarEvent[]>(
    () => (Array.isArray(eventsQuery.data?.data) ? eventsQuery.data.data : []),
    [eventsQuery.data],
  );
  // Placeholder data is the previous month: show loading, not that month's heading over it.
  const loading = eventsQuery.isLoading || eventsQuery.isPlaceholderData;
  const error = showsLoadError(eventsQuery)
    ? extractServerError(eventsQuery.error, "Failed to load calendar events.")
    : null;
  const fetchEvents = () => void eventsQuery.refetch();
  const createCalendarEvent = useWrite(
    "calendar",
    (data: Parameters<typeof calendarService.createEvent>[0]) =>
      calendarService.createEvent(data),
  );

  const updateCalendarEvent = useWrite(
    "calendar",
    (data: Parameters<typeof calendarService.updateEvent>[1]) =>
      calendarService.updateEvent(editingId!, data),
  );
  const deleteCalendarEvent = useWrite("calendar", (id: string) =>
    calendarService.deleteEvent(id),
  );
  /** Only calendar entries of your own unit (any unit for administrators). */
  const may = (action: string, ev: UnifiedCalendarEvent) =>
    ev.source === "CalendarEvent" &&
    hasAccess("events", action) &&
    (isSuperAdmin ||
      (ev.society as { id?: string } | undefined)?.id === ownSocietyId);

  const closeForm = () => {
    setShowCreateModal(false);
    if (!editingId) return;
    setEditingId(null);
    setNewTitle("");
    setNewVenue("");
    setNewDescription("");
  };

  const openEdit = (ev: UnifiedCalendarEvent) => {
    setEditingId(ev.id);
    setNewTitle(ev.title);
    setNewDate(toLocalDateKey(ev.date));
    setNewTime(ev.time || "00:00");
    setOpened({ date: toLocalDateKey(ev.date), time: ev.time || "00:00" });
    setNewVenue(ev.venue || "");
    setNewDescription(ev.description || "");
    setSelectedEvent(null);
    setShowCreateModal(true);
  };

  const handleDelete = async () => {
    try {
      await deleteCalendarEvent.mutateAsync(deleting!.id);
      toast.success("Calendar entry deleted");
    } catch (err) {
      toast.error(extractServerError(err, "Could not delete the entry"));
    } finally {
      setDeleting(null);
    }
  };

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDayIndex = new Date(year, month, 1).getDay();
  const totalDays = new Date(year, month + 1, 0).getDate();
  const totalDaysPrev = new Date(year, month, 0).getDate();

  const toggleSourceFilter = (source: string) => {
    setSelectedSources((prev) =>
      prev.includes(source)
        ? prev.filter((s) => s !== source)
        : [...prev, source],
    );
  };

  const openCreateModalForDate = (dateVal: Date) => {
    if (!canCreate) return;
    setNewDate(toLocalDateKey(dateVal));
    setShowCreateModal(true);
  };

  const handleCreateCustomEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || (!editingId && !targetSocietyId)) return;

    setCreating(true);
    try {
      const localDateTime = new Date(`${newDate}T${newTime || "00:00"}:00`);
      if (editingId) {
        await updateCalendarEvent.mutateAsync({
          title: newTitle.trim(),
          description: newDescription.trim(),
          // left alone, the stored moment stays: it may come from another time zone
          ...((newDate !== opened.date || newTime !== opened.time) && {
            date: localDateTime.toISOString(),
            time: newTime,
          }),
          venue: newVenue.trim(),
        });
        toast.success("Calendar entry updated");
        closeForm();
        return;
      }
      await createCalendarEvent.mutateAsync({
        title: newTitle.trim(),
        description: newDescription.trim() || undefined,
        date: localDateTime.toISOString(),
        time: newTime,
        venue: newVenue.trim() || undefined,
        societyId: targetSocietyId ?? undefined,
      });
      toast.success("Calendar event added");
      setShowCreateModal(false);
      setNewTitle("");
      setNewVenue("");
      setNewDescription("");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to add calendar event"));
    } finally {
      setCreating(false);
    }
  };

  const calendarCells: { date: Date; isCurrentMonth: boolean }[] = [];
  for (let i = firstDayIndex - 1; i >= 0; i--) {
    calendarCells.push({
      date: new Date(year, month - 1, totalDaysPrev - i),
      isCurrentMonth: false,
    });
  }
  for (let i = 1; i <= totalDays; i++) {
    calendarCells.push({
      date: new Date(year, month, i),
      isCurrentMonth: true,
    });
  }
  const remainingCells = 42 - calendarCells.length;
  for (let i = 1; i <= remainingCells; i++) {
    calendarCells.push({
      date: new Date(year, month + 1, i),
      isCurrentMonth: false,
    });
  }

  const filteredEvents = events.filter((ev) => {
    const sourceKey = ev.source || "CalendarEvent";
    const matchesSource = selectedSources.includes(sourceKey);
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      ev.title.toLowerCase().includes(q) ||
      (ev.venue || "").toLowerCase().includes(q);
    return matchesSource && matchesQuery;
  });

  // Group events by local YYYY-MM-DD so cells match local timezone (e.g. IST)
  const eventsByDate: Record<string, UnifiedCalendarEvent[]> = {};
  for (const ev of filteredEvents) {
    const dateKey = toLocalDateKey(ev.date);
    if (!dateKey) continue;
    if (!eventsByDate[dateKey]) {
      eventsByDate[dateKey] = [];
    }
    eventsByDate[dateKey].push(ev);
  }

  const todayKey = toLocalDateKey(new Date());

  return (
    <div className="space-y-4">
      <PageHeader
        title="Calendar"
        count={filteredEvents.length}
        actions={
          <div className="flex items-center gap-2">
            {canCreate && (
              <Button size="sm" onClick={() => setShowCreateModal(true)}>
                <Plus size={14} />
                Add event
              </Button>
            )}
          </div>
        }
      />

      {/* Controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface border border-hairline rounded-md px-3 py-2">
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setCurrentDate(new Date())}
          >
            Today
          </Button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
              className="p-1.5 rounded-md hover:bg-surface-hover text-ink-secondary"
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="text-body-sm font-semibold text-ink min-w-[130px] text-center">
              {MONTH_NAMES[month]} {year}
            </span>
            <button
              type="button"
              onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
              className="p-1.5 rounded-md hover:bg-surface-hover text-ink-secondary"
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-48 sm:w-56">
            <SearchInput
              onSearch={setSearchQuery}
              placeholder="Search calendar..."
            />
          </div>

          <div className="flex items-center border border-hairline rounded-md overflow-hidden bg-canvas-soft p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("month")}
              className={`px-2.5 py-1 rounded-sm text-caption font-medium flex items-center gap-1 ${
                viewMode === "month"
                  ? "bg-surface text-primary"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <LayoutGrid size={13} />
              Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode("agenda")}
              className={`px-2.5 py-1 rounded-sm text-caption font-medium flex items-center gap-1 ${
                viewMode === "agenda"
                  ? "bg-surface text-primary"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <List size={13} />
              Agenda
            </button>
          </div>
        </div>
      </div>

      {/* Source filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        {Object.entries(SOURCE_META).map(([key, meta]) => {
          const isActive = selectedSources.includes(key);
          const count = events.filter(
            (e) => (e.source || "CalendarEvent") === key,
          ).length;
          return (
            <button
              key={key}
              type="button"
              onClick={() => toggleSourceFilter(key)}
              className={`px-2.5 py-1 rounded-md border text-caption font-medium flex items-center gap-1.5 ${
                isActive
                  ? "bg-primary-soft border-primary/30 text-primary"
                  : "bg-surface border-hairline text-ink-muted hover:text-ink"
              }`}
            >
              <span>{meta.label}</span>
              <span className="tabular-nums opacity-75">{count}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <EmptyState
          icon={<AlertCircle size={20} />}
          title="Could not load calendar"
          description={error}
          action={
            <Button size="sm" variant="secondary" onClick={fetchEvents}>
              Retry
            </Button>
          }
        />
      ) : viewMode === "month" ? (
        <div className="space-y-3">
          <div className="bg-surface border border-hairline rounded-md overflow-hidden">
            <div className="grid grid-cols-7 border-b border-hairline bg-canvas-soft text-center">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <div
                  key={day}
                  className="py-2 text-caption font-medium text-ink-muted"
                >
                  <span className="sm:hidden">{day.slice(0, 1)}</span>
                  <span className="hidden sm:inline">{day}</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-hairline">
              {calendarCells.map((cell, idx) => {
                const cellDateKey = toLocalDateKey(cell.date);
                const cellEvents = eventsByDate[cellDateKey] || [];
                const isToday = cellDateKey === todayKey;
                const isSelected = cellDateKey === selectedDayKey;

                return (
                  <div
                    key={idx}
                    onClick={() => setSelectedDayKey(cellDateKey)}
                    onKeyDown={(e) => {
                      if (
                        e.target === e.currentTarget &&
                        (e.key === "Enter" || e.key === " ")
                      ) {
                        e.preventDefault();
                        setSelectedDayKey(cellDateKey);
                      }
                    }}
                    tabIndex={0}
                    className={`min-h-[52px] sm:min-h-[96px] p-1 sm:p-1.5 flex flex-col group min-w-0 cursor-pointer sm:cursor-default ${
                      cell.isCurrentMonth ? "bg-surface" : "bg-canvas-soft/60"
                    } ${
                      isToday
                        ? "ring-1 ring-inset ring-primary/40 bg-primary-soft/30"
                        : isSelected
                          ? "ring-1 ring-inset ring-primary/50 sm:ring-0"
                          : ""
                    }`}
                  >
                    <div className="flex justify-between items-center mb-1">
                      <span
                        className={`text-caption font-medium w-5 h-5 flex items-center justify-center rounded-sm tabular-nums ${
                          isToday
                            ? "bg-primary text-on-primary"
                            : cell.isCurrentMonth
                              ? "text-ink"
                              : "text-ink-faint"
                        }`}
                      >
                        {cell.date.getDate()}
                      </span>

                      {canCreate && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCreateModalForDate(cell.date);
                          }}
                          className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 p-0.5 text-ink-muted hover:text-primary"
                          title="Add event on this date"
                          aria-label={`Add event on ${cellDateKey}`}
                        >
                          <Plus size={12} />
                        </button>
                      )}
                    </div>

                    {/* Mobile: dots + short count */}
                    {cellEvents.length > 0 && (
                      <div className="flex sm:hidden items-center gap-0.5 flex-wrap mt-auto pt-0.5">
                        {cellEvents.slice(0, 3).map((evt) => (
                          <span
                            key={`${evt.source}-${evt.id}`}
                            className="w-1.5 h-1.5 rounded-full bg-primary shrink-0"
                          />
                        ))}
                        {cellEvents.length > 3 && (
                          <span className="text-[10px] leading-none text-ink-muted tabular-nums">
                            +{cellEvents.length - 3}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Desktop: full event chips */}
                    <div className="hidden sm:block flex-1 space-y-1 overflow-y-auto max-h-[76px] no-scrollbar">
                      {cellEvents.map((evt) => (
                        <button
                          type="button"
                          key={`${evt.source}-${evt.id}`}
                          onClick={() => setSelectedEvent(evt)}
                          className="w-full text-left px-1.5 py-0.5 rounded-sm border border-hairline bg-canvas-soft hover:border-primary/40 text-caption"
                        >
                          <p className="truncate font-medium text-ink leading-tight">
                            {evt.title}
                          </p>
                          {evt.time && (
                            <p className="text-[10px] text-ink-muted truncate">
                              {evt.time}
                            </p>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mobile day agenda */}
          <div className="sm:hidden bg-surface border border-hairline rounded-md overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-hairline bg-canvas-soft">
              <div className="flex items-baseline gap-2">
                <span className="text-body-sm font-semibold text-ink">
                  {formatDate(selectedDayKey)}
                </span>
                <span className="text-caption text-ink-muted tabular-nums">
                  {(eventsByDate[selectedDayKey] || []).length}
                </span>
              </div>
              {canCreate && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setNewDate(selectedDayKey);
                    setShowCreateModal(true);
                  }}
                >
                  <Plus size={13} />
                  Add
                </Button>
              )}
            </div>
            {(eventsByDate[selectedDayKey] || []).length === 0 ? (
              <p className="px-3 py-4 text-center text-caption text-ink-muted">
                No scheduled items for this day.
              </p>
            ) : (
              <div className="divide-y divide-hairline">
                {(eventsByDate[selectedDayKey] || []).map((evt) => {
                  const sourceKey = evt.source || "CalendarEvent";
                  const meta = SOURCE_META[sourceKey] || {
                    label: sourceKey,
                    badgeVariant: "neutral" as const,
                  };
                  return (
                    <button
                      key={`${evt.source}-${evt.id}`}
                      type="button"
                      onClick={() => setSelectedEvent(evt)}
                      className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-surface-hover"
                    >
                      <div className="min-w-0">
                        <p className="text-body-sm font-medium text-ink truncate">
                          {evt.title}
                        </p>
                        {(evt.time || evt.venue) && (
                          <p className="text-caption text-ink-muted truncate">
                            {[evt.time, evt.venue].filter(Boolean).join(" · ")}
                          </p>
                        )}
                      </div>
                      <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : filteredEvents.length === 0 ? (
        <EmptyState
          icon={<CalendarIcon size={20} />}
          title="No scheduled items"
          description="No events, tasks, or deadlines match the current filters for this month."
          action={
            canCreate ? (
              <Button size="sm" onClick={() => setShowCreateModal(true)}>
                <Plus size={14} />
                Add event
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-surface border border-hairline rounded-md divide-y divide-hairline">
          {filteredEvents.map((evt) => {
            const sourceKey = evt.source || "CalendarEvent";
            const meta = SOURCE_META[sourceKey] || SOURCE_META.CalendarEvent;
            return (
              <button
                type="button"
                key={`${sourceKey}-${evt.id}`}
                onClick={() => setSelectedEvent(evt)}
                className="w-full text-left px-4 py-3 hover:bg-surface-hover flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
                    {evt.society?.name && (
                      <span className="text-caption text-ink-muted truncate">
                        {evt.society.name}
                      </span>
                    )}
                  </div>
                  <p className="text-body-sm font-medium text-ink truncate">
                    {evt.title}
                  </p>
                  {evt.description && (
                    <p className="text-caption text-ink-muted line-clamp-1">
                      {evt.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3 text-caption text-ink-secondary flex-shrink-0">
                  <span className="inline-flex items-center gap-1">
                    <CalendarIcon size={12} className="text-ink-muted" />
                    {formatDate(evt.date)}
                  </span>
                  {evt.venue && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={12} className="text-ink-muted" />
                      {evt.venue}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Event Details Modal */}
      <Modal
        isOpen={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent?.title || "Event details"}
      >
        {selectedEvent && (
          <div className="space-y-3 text-body-sm">
            <div>
              <Badge
                variant={
                  (
                    SOURCE_META[selectedEvent.source || "CalendarEvent"] ||
                    SOURCE_META.CalendarEvent
                  ).badgeVariant
                }
              >
                {
                  (
                    SOURCE_META[selectedEvent.source || "CalendarEvent"] ||
                    SOURCE_META.CalendarEvent
                  ).label
                }
              </Badge>
            </div>

            <div className="space-y-1.5 text-ink-secondary">
              <div className="flex items-center gap-2">
                <CalendarIcon size={14} className="text-ink-muted" />
                <span>{formatDate(selectedEvent.date)}</span>
                {selectedEvent.time && (
                  <span className="inline-flex items-center gap-1 text-ink-muted">
                    <Clock size={12} /> {selectedEvent.time}
                  </span>
                )}
              </div>
              {selectedEvent.venue && (
                <div className="flex items-center gap-2">
                  <MapPin size={14} className="text-ink-muted" />
                  <span>{selectedEvent.venue}</span>
                </div>
              )}
            </div>

            <p className="text-body-sm text-ink-secondary bg-canvas-soft border border-hairline rounded-md p-3">
              {selectedEvent.description || "No description provided."}
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedEvent(null)}
              >
                Close
              </Button>
              {may("delete", selectedEvent) && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setDeleting(selectedEvent);
                    setSelectedEvent(null);
                  }}
                >
                  Delete
                </Button>
              )}
              {may("edit", selectedEvent) && (
                <Button size="sm" onClick={() => openEdit(selectedEvent)}>
                  Edit
                </Button>
              )}
              {selectedEvent.source === "Event" && (
                <Button
                  size="sm"
                  onClick={() => {
                    const titleSlug = slugify(selectedEvent.title);
                    setSelectedEvent(null);
                    void navigate(`/events/${titleSlug}`);
                  }}
                >
                  View event
                </Button>
              )}
              {selectedEvent.source === "Task" && (
                <Button
                  size="sm"
                  onClick={() => {
                    setSelectedEvent(null);
                    void navigate("/tasks");
                  }}
                >
                  Open tasks
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Create Calendar Event Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => !creating && closeForm()}
        title={editingId ? "Edit calendar event" : "Add calendar event"}
      >
        <form
          onSubmit={handleCreateCustomEvent}
          inert={creating}
          className="space-y-3"
        >
          <Input
            id="cal-title"
            label="Event title *"
            required
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="e.g. Executive Committee Meet"
          />

          <div className="grid grid-cols-2 gap-3">
            <DatePicker
              id="cal-date"
              label="Date"
              variant="field"
              value={newDate}
              onChange={setNewDate}
              clearable={false}
            />
            <Input
              id="cal-time"
              label="Time"
              type="time"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
            />
          </div>

          <Input
            id="cal-venue"
            label="Venue"
            value={newVenue}
            onChange={(e) => setNewVenue(e.target.value)}
            placeholder="e.g. IEEE Conference Room"
          />

          <Textarea
            id="cal-desc"
            label="Description"
            rows={3}
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="Brief note or agenda..."
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={closeForm}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={creating}>
              Save event
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={handleDelete}
        loading={deleteCalendarEvent.isPending}
        title="Delete calendar entry"
        description={`Delete "${deleting?.title ?? ""}"? This cannot be undone.`}
        confirmLabel="Delete"
      />
    </div>
  );
}
