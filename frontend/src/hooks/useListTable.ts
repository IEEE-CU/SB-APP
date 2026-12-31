import { useMemo, useState } from "react";

export type SortDirection = "asc" | "desc";

/** A row's plain field as text: how a column sorts unless it says otherwise. */
export function fieldText(item: unknown, key: string): string {
  return String((item as Record<string, unknown>)[key] ?? "");
}

interface ListTableOptions<T> {
  initialKey: string;
  initialDirection: SortDirection;
  // Both must be declared outside the component, so sorting is not redone on
  // every render.
  sortValue: (item: T, key: string) => string | number;
  matches: (item: T, query: string) => boolean;
}

/** Search box and column sorting over the rows of the current page. */
export function useListTable<T>(
  rows: T[],
  { initialKey, initialDirection, sortValue, matches }: ListTableOptions<T>,
) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState(initialKey);
  const [sortDirection, setSortDirection] =
    useState<SortDirection>(initialDirection);

  const data = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const found = q ? rows.filter((item) => matches(item, q)) : rows;
    return [...found].sort((a, b) => {
      const valA = sortValue(a, sortKey);
      const valB = sortValue(b, sortKey);
      if (typeof valA === "string" && typeof valB === "string") {
        return sortDirection === "asc"
          ? valA.localeCompare(valB)
          : valB.localeCompare(valA);
      }
      if (valA === valB) return 0;
      if (sortDirection === "asc") return valA > valB ? 1 : -1;
      return valA < valB ? 1 : -1;
    });
  }, [rows, searchQuery, sortKey, sortDirection, sortValue, matches]);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  };

  return {
    data,
    searchQuery,
    setSearchQuery,
    sortKey,
    sortDirection,
    handleSort,
  };
}
