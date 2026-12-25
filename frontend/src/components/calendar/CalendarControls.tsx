import { ChevronLeft, ChevronRight, LayoutGrid, List } from "lucide-react";
import { Button, SearchInput } from "@/components/ui";
import { type UnifiedCalendarEvent } from "@/types/models";
import { MONTH_NAMES, SOURCE_META } from "@/components/calendar/constants";

interface Props {
  year: number;
  month: number;
  setCurrentDate: (date: Date) => void;
  viewMode: "month" | "agenda";
  setViewMode: (mode: "month" | "agenda") => void;
  setSearchQuery: (query: string) => void;
  events: UnifiedCalendarEvent[];
  selectedSources: string[];
  toggleSourceFilter: (source: string) => void;
}

export function CalendarControls({
  year,
  month,
  setCurrentDate,
  viewMode,
  setViewMode,
  setSearchQuery,
  events,
  selectedSources,
  toggleSourceFilter,
}: Props) {
  return (
    <>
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
    </>
  );
}
