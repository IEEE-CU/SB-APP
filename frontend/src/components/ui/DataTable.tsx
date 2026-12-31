import { ReactNode, useEffect, useRef, useState } from "react";
import { ChevronUp, ChevronDown } from "lucide-react";

export interface Column {
  key: string;
  header: ReactNode;
  render?: (item: any) => ReactNode;
  sortable?: boolean;
  hideOnMobile?: boolean;
}

interface DataTableProps {
  columns: Column[];
  data: any[];
  onRowClick?: (item: any) => void;
  /** Pointer rests on a row: used to warm the record the click will open. */
  onRowHover?: (item: any) => void;
  sortKey?: string;
  sortDirection?: "asc" | "desc";
  onSort?: (key: string) => void;
  loading?: boolean;
  /** Rows shown are from the previous page or filter while the new one loads. */
  stale?: boolean;
  emptyState?: ReactNode;
  /** A totals row: one entry per column key. */
  footer?: Record<string, ReactNode>;
  /** Many narrow columns: less space between them on a phone. */
  compact?: boolean;
}

/** A sortable column's heading is a button, so a keyboard can reach it. */
function SortControl({
  onSort,
  className,
  children,
}: {
  onSort?: () => void;
  className: string;
  children: ReactNode;
}) {
  return onSort ? (
    <button
      type="button"
      onClick={onSort}
      className={`${className} cursor-pointer hover:text-ink`}
    >
      {children}
    </button>
  ) : (
    <div className={className}>{children}</div>
  );
}

export default function DataTable({
  columns,
  data,
  onRowClick,
  onRowHover,
  sortKey,
  sortDirection,
  onSort,
  loading = false,
  stale = false,
  emptyState,
  footer,
  compact = false,
}: DataTableProps) {
  const sides = compact ? "px-1.5 sm:px-3" : "px-3";
  const scrollRef = useRef<HTMLDivElement>(null);
  const [showRightFade, setShowRightFade] = useState(false);

  const updateScrollFade = () => {
    const el = scrollRef.current;
    if (!el) return;
    setShowRightFade(el.scrollWidth - el.clientWidth - el.scrollLeft > 2);
  };

  useEffect(() => {
    updateScrollFade();
    window.addEventListener("resize", updateScrollFade);
    return () => window.removeEventListener("resize", updateScrollFade);
  }, [data, columns, loading]);

  return (
    <div
      aria-busy={stale || undefined}
      className={`relative bg-surface rounded-md border border-hairline overflow-hidden transition-opacity ${stale ? "opacity-60" : ""}`}
    >
      <div
        ref={scrollRef}
        onScroll={updateScrollFade}
        className="overflow-x-auto"
      >
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-hairline bg-canvas-soft">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`${sides} py-2 text-caption font-medium text-ink-muted whitespace-nowrap select-none ${col.hideOnMobile ? "hidden sm:table-cell" : ""}`}
                  aria-sort={
                    col.sortable && sortKey === col.key
                      ? sortDirection === "asc"
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  <SortControl
                    onSort={
                      col.sortable && onSort ? () => onSort(col.key) : undefined
                    }
                    className={`flex items-center ${compact ? "gap-0.5 sm:gap-1.5" : "gap-1.5"}`}
                  >
                    <span>{col.header}</span>
                    {col.sortable && (
                      <span
                        className={`flex-col text-ink-faint ${
                          // on a phone only the column sorted by is marked
                          compact && sortKey !== col.key
                            ? "hidden sm:flex"
                            : "flex"
                        }`}
                      >
                        {sortKey === col.key ? (
                          sortDirection === "asc" ? (
                            <ChevronUp size={13} className="text-primary" />
                          ) : (
                            <ChevronDown size={13} className="text-primary" />
                          )
                        ) : (
                          <span className="flex flex-col leading-none">
                            <ChevronUp
                              size={10}
                              className="translate-y-[2px]"
                            />
                            <ChevronDown
                              size={10}
                              className="-translate-y-[2px]"
                            />
                          </span>
                        )}
                      </span>
                    )}
                  </SortControl>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-3 py-8 text-center text-body-sm text-ink-muted"
                >
                  Loading...
                </td>
              </tr>
            ) : data.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-3 py-8 text-center text-body-sm text-ink-muted"
                >
                  {emptyState ?? "No data available"}
                </td>
              </tr>
            ) : (
              data.map((item, i) => (
                <tr
                  key={item.id || i}
                  onClick={() => onRowClick?.(item)}
                  onPointerEnter={() => onRowHover?.(item)}
                  className={`border-b border-hairline last:border-b-0 ${
                    onRowClick ? "cursor-pointer hover:bg-surface-hover" : ""
                  }`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`${sides} py-2.5 text-body-sm text-ink whitespace-nowrap ${
                        col.hideOnMobile ? "hidden sm:table-cell" : ""
                      }`}
                    >
                      {col.render
                        ? col.render(item)
                        : String(item[col.key] ?? "")}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
          {footer && !loading && data.length > 0 && (
            <tfoot>
              <tr className="border-t border-hairline bg-canvas-soft font-medium">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`${sides} py-2.5 text-body-sm text-ink whitespace-nowrap ${
                      col.hideOnMobile ? "hidden sm:table-cell" : ""
                    }`}
                  >
                    {footer[col.key]}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {showRightFade && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-surface to-transparent"
        />
      )}
    </div>
  );
}
