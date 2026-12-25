import { showsLoadError } from "@/lib/queryErrors";
import { useMemo, useState } from "react";
import { AlertCircle, Plus } from "lucide-react";
import { useCalendarEvents } from "@/queries/lists";
import { useSocietyStore } from "@/store/societyStore";
import { useAuthStore } from "@/store/authStore";
import { usePermissions } from "@/hooks/usePermissions";
import {
  ConfirmModal,
  Button,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { extractServerError, toLocalDateKey } from "@/lib/format";
import { type UnifiedCalendarEvent } from "@/types/models";
import { SOURCE_META } from "@/components/calendar/constants";
import { CalendarControls } from "@/components/calendar/CalendarControls";
import { MonthView } from "@/components/calendar/MonthView";
import { AgendaList } from "@/components/calendar/AgendaList";
import { EventDetailsModal } from "@/components/calendar/EventDetailsModal";
import { EventFormModal } from "@/components/calendar/EventFormModal";
import { useCalendarForm } from "@/components/calendar/useCalendarForm";

export default function CalendarPage() {
  const { activeSocietyId } = useSocietyStore();
  const { user, userScope } = useAuthStore();
  const { hasAccess, isSuperAdmin } = usePermissions();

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

  const form = useCalendarForm(targetSocietyId, () => setSelectedEvent(null));
  const { deleting, setDeleting } = form;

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
  /** Only calendar entries of your own unit (any unit for administrators). */
  const may = (action: string, ev: UnifiedCalendarEvent) =>
    ev.source === "CalendarEvent" &&
    hasAccess("events", action) &&
    (isSuperAdmin ||
      (ev.society as { id?: string } | undefined)?.id === ownSocietyId);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const toggleSourceFilter = (source: string) => {
    setSelectedSources((prev) =>
      prev.includes(source)
        ? prev.filter((s) => s !== source)
        : [...prev, source],
    );
  };

  const openCreate = (dayKey?: string) => {
    if (!canCreate) return;
    if (dayKey) form.setNewDate(dayKey);
    form.setShowCreateModal(true);
  };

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

  return (
    <div className="space-y-4">
      <PageHeader
        title="Calendar"
        count={filteredEvents.length}
        actions={
          <div className="flex items-center gap-2">
            {canCreate && (
              <Button size="sm" onClick={() => openCreate()}>
                <Plus size={14} />
                Add event
              </Button>
            )}
          </div>
        }
      />

      <CalendarControls
        year={year}
        month={month}
        setCurrentDate={setCurrentDate}
        viewMode={viewMode}
        setViewMode={setViewMode}
        setSearchQuery={setSearchQuery}
        events={events}
        selectedSources={selectedSources}
        toggleSourceFilter={toggleSourceFilter}
      />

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
        <MonthView
          year={year}
          month={month}
          events={filteredEvents}
          selectedDayKey={selectedDayKey}
          setSelectedDayKey={setSelectedDayKey}
          canCreate={canCreate}
          onAdd={openCreate}
          setSelectedEvent={setSelectedEvent}
        />
      ) : (
        <AgendaList
          events={filteredEvents}
          canCreate={canCreate}
          onAdd={() => openCreate()}
          setSelectedEvent={setSelectedEvent}
        />
      )}

      <EventDetailsModal
        selectedEvent={selectedEvent}
        setSelectedEvent={setSelectedEvent}
        may={may}
        onEdit={form.openEdit}
        onDelete={(event) => {
          setDeleting(event);
          setSelectedEvent(null);
        }}
      />

      <EventFormModal form={form} />

      <ConfirmModal
        isOpen={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={form.handleDelete}
        loading={form.deletePending}
        title="Delete calendar entry"
        description={`Delete "${deleting?.title ?? ""}"? This cannot be undone.`}
        confirmLabel="Delete"
      />
    </div>
  );
}
