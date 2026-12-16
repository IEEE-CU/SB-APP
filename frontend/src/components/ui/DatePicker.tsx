import { useEffect, useMemo, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { PropertyChip } from "./PropertyChip";

export interface DatePickerProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  error?: string;
  clearable?: boolean;
  variant?: "chip" | "field";
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = [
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

function parseYMD(
  value: string,
): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, month, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month ||
    d.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function toYMD(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

function formatDisplayDate(value: string): string {
  const parsed = parseYMD(value);
  if (!parsed) return "";
  const d = new Date(parsed.year, parsed.month, parsed.day);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function CalendarPanel({
  value,
  onChange,
  clearable,
  close,
}: {
  value: string;
  onChange: (value: string) => void;
  clearable: boolean;
  close: () => void;
}) {
  const today = useMemo(() => new Date(), []);
  const parsed = useMemo(() => parseYMD(value), [value]);

  const [viewYear, setViewYear] = useState(parsed?.year ?? today.getFullYear());
  const [viewMonth, setViewMonth] = useState(parsed?.month ?? today.getMonth());

  useEffect(() => {
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }, [parsed]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const todayYMD = toYMD(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="p-1.5 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={prevMonth}
          aria-label="Previous month"
          className="h-7 w-7 rounded flex items-center justify-center text-ink-secondary hover:bg-surface-hover hover:text-ink outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <ChevronLeft size={14} />
        </button>
        <span className="text-caption font-semibold text-ink">
          {MONTHS[viewMonth]} {viewYear}
        </span>
        <button
          type="button"
          onClick={nextMonth}
          aria-label="Next month"
          className="h-7 w-7 rounded flex items-center justify-center text-ink-secondary hover:bg-surface-hover hover:text-ink outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <ChevronRight size={14} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center">
        {WEEKDAYS.map((w) => (
          <div
            key={w}
            className="h-6 flex items-center justify-center text-[11px] font-medium text-ink-muted"
          >
            {w}
          </div>
        ))}
        {cells.map((day, idx) => {
          if (day === null) {
            return <div key={`empty-${idx}`} className="h-7" />;
          }
          const ymd = toYMD(viewYear, viewMonth, day);
          const isSelected = ymd === value;
          const isToday = ymd === todayYMD;
          return (
            <button
              key={ymd}
              type="button"
              onClick={() => {
                onChange(ymd);
                close();
              }}
              aria-label={formatDisplayDate(ymd)}
              aria-pressed={isSelected}
              className={`h-7 w-full rounded text-caption tabular-nums flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                isSelected
                  ? "bg-primary text-white font-semibold"
                  : isToday
                    ? "border border-primary text-primary font-medium hover:bg-primary-soft"
                    : "text-ink hover:bg-surface-hover"
              }`}
            >
              {day}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between pt-1.5 border-t border-hairline">
        <button
          type="button"
          onClick={() => {
            onChange(todayYMD);
            close();
          }}
          className="text-caption font-medium text-primary hover:underline px-1 py-0.5 rounded outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          Today
        </button>
        {clearable && value && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              close();
            }}
            className="text-caption text-ink-muted hover:text-ink px-1 py-0.5 rounded outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

export function DatePicker({
  id,
  label = "Date",
  value,
  onChange,
  placeholder,
  disabled = false,
  error,
  clearable = true,
  variant = "chip",
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const displayValue = formatDisplayDate(value);

  if (variant === "field") {
    return (
      <div className="flex flex-col gap-1">
        {label && (
          <label
            htmlFor={id}
            className="text-caption font-medium text-ink-secondary"
          >
            {label}
          </label>
        )}
        <div className="flex items-center">
          <PropertyChip
            label={label}
            value={displayValue}
            placeholder={placeholder || "Select date"}
            icon={<Calendar size={13} />}
            disabled={disabled}
            error={error}
            open={open}
            onOpenChange={setOpen}
            popoverWidth={272}
          >
            {(close) => (
              <CalendarPanel
                value={value}
                onChange={onChange}
                clearable={clearable}
                close={close}
              />
            )}
          </PropertyChip>
        </div>
        {error && <span className="text-caption text-red-600">{error}</span>}
      </div>
    );
  }

  return (
    <PropertyChip
      label={label}
      value={displayValue}
      placeholder={placeholder || label}
      icon={<Calendar size={13} />}
      disabled={disabled}
      error={error}
      open={open}
      onOpenChange={setOpen}
      popoverWidth={272}
    >
      {(close) => (
        <CalendarPanel
          value={value}
          onChange={onChange}
          clearable={clearable}
          close={close}
        />
      )}
    </PropertyChip>
  );
}

export default DatePicker;
