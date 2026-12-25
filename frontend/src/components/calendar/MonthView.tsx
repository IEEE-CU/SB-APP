import { Plus } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { formatDate, toLocalDateKey } from "@/lib/format";
import { type UnifiedCalendarEvent } from "@/types/models";
import { SOURCE_META } from "@/components/calendar/constants";

interface Props {
  year: number;
  month: number;
  events: UnifiedCalendarEvent[];
  selectedDayKey: string;
  setSelectedDayKey: (key: string) => void;
  canCreate: boolean;
  /** Opens the form for this day (YYYY-MM-DD). */
  onAdd: (dayKey: string) => void;
  setSelectedEvent: (event: UnifiedCalendarEvent) => void;
}

export function MonthView({
  year,
  month,
  events,
  selectedDayKey,
  setSelectedDayKey,
  canCreate,
  onAdd,
  setSelectedEvent,
}: Props) {
  const firstDayIndex = new Date(year, month, 1).getDay();
  const totalDays = new Date(year, month + 1, 0).getDate();
  const totalDaysPrev = new Date(year, month, 0).getDate();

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

  // Group events by local YYYY-MM-DD so cells match local timezone (e.g. IST)
  const eventsByDate: Record<string, UnifiedCalendarEvent[]> = {};
  for (const ev of events) {
    const dateKey = toLocalDateKey(ev.date);
    if (!dateKey) continue;
    if (!eventsByDate[dateKey]) {
      eventsByDate[dateKey] = [];
    }
    eventsByDate[dateKey].push(ev);
  }

  const todayKey = toLocalDateKey(new Date());

  return (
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
                        onAdd(cellDateKey);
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
              onClick={() => onAdd(selectedDayKey)}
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
  );
}
