import { Calendar as CalendarIcon, MapPin, Plus } from "lucide-react";
import { Badge, Button, EmptyState } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { type UnifiedCalendarEvent } from "@/types/models";
import { SOURCE_META } from "@/components/calendar/constants";

interface Props {
  events: UnifiedCalendarEvent[];
  canCreate: boolean;
  onAdd: () => void;
  setSelectedEvent: (event: UnifiedCalendarEvent) => void;
}

export function AgendaList({
  events,
  canCreate,
  onAdd,
  setSelectedEvent,
}: Props) {
  if (events.length === 0)
    return (
      <EmptyState
        icon={<CalendarIcon size={20} />}
        title="No scheduled items"
        description="No events, tasks, or deadlines match the current filters for this month."
        action={
          canCreate ? (
            <Button size="sm" onClick={onAdd}>
              <Plus size={14} />
              Add event
            </Button>
          ) : undefined
        }
      />
    );
  return (
    <div className="bg-surface border border-hairline rounded-md divide-y divide-hairline">
      {events.map((evt) => {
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
  );
}
