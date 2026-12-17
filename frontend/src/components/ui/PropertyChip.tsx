import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Check, ChevronDown } from "lucide-react";
import Portal from "./Portal";

export interface PropertyChipProps {
  label: string;
  value?: string;
  placeholder?: string;
  icon?: ReactNode;
  disabled?: boolean;
  error?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  popoverWidth?: number;
  children: (close: () => void) => ReactNode;
}

export function PropertyChip({
  label,
  value,
  placeholder,
  icon,
  disabled = false,
  error,
  open: controlledOpen,
  onOpenChange,
  popoverWidth = 260,
  children,
}: PropertyChipProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    maxWidth: number;
  }>({
    top: 0,
    left: 0,
    maxWidth: popoverWidth,
  });

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const width = Math.min(popoverWidth, vw - margin * 2);

    let left = rect.left;
    if (left + width > vw - margin) {
      left = vw - width - margin;
    }
    if (left < margin) left = margin;

    const estHeight = popoverRef.current?.offsetHeight || 260;
    const spaceBelow = vh - rect.bottom - margin;
    const top =
      spaceBelow < estHeight && rect.top > estHeight + margin
        ? Math.max(margin, rect.top - estHeight - 4)
        : Math.min(vh - margin - 40, rect.bottom + 4);

    setCoords({ top, left, maxWidth: width });
  }, [popoverWidth]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const onResizeOrScroll = () => updatePosition();
    window.addEventListener("resize", onResizeOrScroll);
    window.addEventListener("scroll", onResizeOrScroll, true);
    return () => {
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, true);
    };
  }, [isOpen, updatePosition]);

  const wasOpenRef = useRef(false);
  const closedByPointerRef = useRef(false);

  const close = useCallback(() => {
    setOpen(false);
  }, [setOpen]);

  // Give focus back to the chip when the popover closes, unless the user
  // clicked somewhere else on purpose.
  useEffect(() => {
    if (wasOpenRef.current && !isOpen && !closedByPointerRef.current) {
      triggerRef.current?.focus();
    }
    if (!isOpen) closedByPointerRef.current = false;
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      closedByPointerRef.current = true;
      setOpen(false);
    };

    document.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [isOpen, close, setOpen]);

  const hasValue = Boolean(value && value.trim().length > 0);
  const displayText = hasValue ? value : placeholder || label;

  return (
    <div className="inline-flex flex-col">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoverId : undefined}
        aria-label={`${label}: ${displayText}`}
        title={error || `${label}: ${displayText}`}
        onClick={() => {
          if (!disabled) setOpen(!isOpen);
        }}
        className={`h-7 px-2.5 rounded-md border text-caption font-medium inline-flex items-center gap-1.5 max-w-full outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
          error
            ? "border-red-500 bg-surface text-red-600 dark:text-red-400"
            : isOpen
              ? "border-primary bg-primary-soft text-primary"
              : hasValue
                ? "border-hairline bg-surface text-ink hover:bg-surface-hover"
                : "border-hairline bg-canvas-soft text-ink-muted hover:text-ink hover:bg-surface-hover"
        } disabled:opacity-60 disabled:cursor-not-allowed`}
      >
        {icon && <span className="flex-shrink-0 text-ink-muted">{icon}</span>}
        <span className="truncate">{displayText}</span>
        {!disabled && (
          <ChevronDown
            size={12}
            className="flex-shrink-0 text-ink-faint ml-0.5"
          />
        )}
      </button>

      {isOpen && (
        <Portal>
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-label={label}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.maxWidth,
            }}
            className="z-[60] rounded-md border border-hairline bg-surface shadow-modal p-1.5 text-body-sm text-ink"
          >
            {children(close)}
          </div>
        </Portal>
      )}
    </div>
  );
}

export interface SelectChipOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface SelectChipProps {
  label: string;
  value: string;
  options: SelectChipOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  icon?: ReactNode;
  disabled?: boolean;
  error?: string;
  searchable?: boolean;
}

export function SelectChip({
  label,
  value,
  options,
  onChange,
  placeholder,
  icon,
  disabled = false,
  error,
  searchable,
}: SelectChipProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = options.find((o) => o.value === value);
  const showSearch = searchable ?? options.length > 7;

  const filtered = query.trim()
    ? options.filter((o) =>
        `${o.label} ${o.description || ""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      )
    : options;

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    requestAnimationFrame(() => {
      if (showSearch && searchRef.current) {
        searchRef.current.focus();
      } else {
        const activeBtn =
          listRef.current?.querySelector<HTMLButtonElement>(
            '[data-selected="true"]',
          ) ||
          listRef.current?.querySelector<HTMLButtonElement>(
            "button:not(:disabled)",
          );
        activeBtn?.focus();
      }
    });
  }, [open, showSearch]);

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)",
      ) || [],
    );
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = idx < 0 ? 0 : (idx + 1) % items.length;
      items[next]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = idx <= 0 ? items.length - 1 : idx - 1;
      items[prev]?.focus();
    }
  };

  return (
    <PropertyChip
      label={label}
      value={selected?.label}
      placeholder={placeholder || label}
      icon={icon}
      disabled={disabled}
      error={error}
      open={open}
      onOpenChange={setOpen}
    >
      {(close) => (
        <div className="flex flex-col gap-1" onKeyDown={handleListKeyDown}>
          <div className="px-2 py-1 text-caption font-medium text-ink-muted border-b border-hairline">
            {label}
          </div>
          {showSearch && (
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Filter ${label.toLowerCase()}...`}
              className="w-full h-7 px-2 rounded border border-hairline bg-canvas-soft text-caption text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
            />
          )}
          <div
            ref={listRef}
            role="listbox"
            aria-label={label}
            className="max-h-56 overflow-y-auto flex flex-col gap-0.5 py-0.5"
          >
            {filtered.length === 0 ? (
              <div className="px-2 py-2 text-caption text-ink-muted text-center">
                No options
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-selected={isSelected ? "true" : undefined}
                    disabled={opt.disabled}
                    onClick={() => {
                      onChange(opt.value);
                      close();
                    }}
                    className={`w-full text-left px-2 py-1.5 rounded flex items-center justify-between gap-2 text-body-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                      isSelected
                        ? "bg-primary-soft text-primary font-medium"
                        : "text-ink hover:bg-surface-hover"
                    } disabled:opacity-40 disabled:cursor-not-allowed`}
                  >
                    <span className="flex flex-col min-w-0">
                      <span className="truncate">{opt.label}</span>
                      {opt.description && (
                        <span className="text-caption text-ink-muted truncate">
                          {opt.description}
                        </span>
                      )}
                    </span>
                    {isSelected && (
                      <Check size={14} className="flex-shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </PropertyChip>
  );
}

export default PropertyChip;
