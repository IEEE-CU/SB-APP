import { extractServerError } from "../lib/format.ts";
import { isTransientFailure } from "../lib/queryErrors.ts";
import type { PaginationMeta } from "@/types/api";

interface ListQueryLike<T> {
  data?: { data?: T[]; meta?: PaginationMeta };
  isLoading: boolean;
  isPlaceholderData?: boolean;
  error: unknown;
  isError: boolean;
  refetch: () => unknown;
}

/**
 * Shape a paginated list query the way the list pages render it:
 * rows, pagination meta (a single-page fallback when the server sent none), loading, error text.
 * A page or filter change keeps the previous rows on screen (`stale` is true) until the new ones
 * arrive. A society or account change never does (see keepWithinScope): that shows loading.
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
    stale: query.isPlaceholderData === true,
    // A refresh that fails for a transient reason keeps the rows (a toast explains, see
    // queryErrors). A first load, or a failure that says the rows are wrong, shows the error.
    error:
      query.isError && !(rows.length > 0 && isTransientFailure(query.error))
        ? extractServerError(query.error, errorFallback)
        : null,
    reload: () => void query.refetch(),
  };
}
