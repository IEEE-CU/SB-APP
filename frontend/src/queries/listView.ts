import { extractServerError } from "../lib/format.ts";
import type { PaginationMeta } from "@/types/api";

interface ListQueryLike<T> {
  data?: { data?: T[]; meta?: PaginationMeta };
  isLoading: boolean;
  error: unknown;
  isError: boolean;
  refetch: () => unknown;
}

/**
 * Shape a paginated list query the way the list pages render it:
 * rows, pagination meta (a single-page fallback when the server sent none), loading, error text.
 * A page or society change is a different key, so it shows loading rather than stale rows.
 */
export function listView<T>(
  query: ListQueryLike<T>,
  page: number,
  limit: number,
  errorFallback: string,
) {
  const rows: T[] = query.data?.data ?? [];
  const meta: PaginationMeta = query.data?.meta ?? {
    page,
    limit,
    totalItems: rows.length,
    totalPages: 1,
  };
  return {
    rows,
    meta,
    loading: query.isLoading,
    error: query.isError
      ? extractServerError(query.error, errorFallback)
      : null,
    reload: () => void query.refetch(),
  };
}
