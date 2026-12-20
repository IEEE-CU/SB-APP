import { classifyLoadError } from "../lib/format.ts";

type LoadStatus = "ready" | "not-found" | "forbidden" | "error";

interface ListLike<T> {
  data?: { data?: T[] };
  isLoading: boolean;
  error: unknown;
  isError: boolean;
  refetch: () => unknown;
}

interface DetailLike<T> {
  data?: { data?: T | null };
  isLoading: boolean;
  error: unknown;
  isError: boolean;
  refetch: () => unknown;
}

/**
 * Detail pages are addressed by a slug (id, slugified title or stored slug).
 * The id is looked up in the shared list query; when the list has no match the slug is used
 * as the id, so a direct id link still works. Returns null until that is known, which keeps
 * the detail query disabled and avoids fetching a wrong id first.
 * A failed list read gives null too: the page then shows that error.
 * `cached` is a row found in another list already in the cache; it skips the wait.
 */
export function resolveTargetId<T extends { id: string }>(
  slug: string | undefined,
  list: ListLike<T>,
  match: (row: T, slug: string) => boolean,
  cached?: { id: string },
): string | null {
  if (!slug) return null;
  // A row already in the cache names the record: no need to wait for the list.
  if (cached) return cached.id;
  if (list.isLoading || list.isError) return null;
  const found = list.data?.data?.find((row) => match(row, slug));
  return found ? found.id : slug;
}

/** Shape list + detail queries the way detail pages render them. */
export function detailView<T>(
  slug: string | undefined,
  list: ListLike<T & { id: string }>,
  detail: DetailLike<T>,
  errorFallback: string,
  { listNeeded = true }: { listNeeded?: boolean } = {},
) {
  let status: LoadStatus = "ready";
  let error: string | null = null;
  // When a cached row already named the record the list is not read (or not needed), so its
  // state must not decide what the page shows.
  const listFailed = listNeeded && list.isError;
  const listLoading = listNeeded && list.isLoading;
  const failure = listFailed
    ? list.error
    : detail.isError
      ? detail.error
      : null;
  if (!slug) {
    status = "not-found";
  } else if (listFailed || detail.isError) {
    const classified = classifyLoadError(failure, errorFallback);
    status = classified.status;
    error = classified.message;
  }
  const item = status === "ready" ? (detail.data?.data ?? null) : null;
  // Detail query is disabled (not loading) while the list loads, so include the list.
  const loading = !!slug && (listLoading || detail.isLoading);
  if (status === "ready" && !loading && !item && detail.data) {
    status = "not-found";
  }
  return {
    item,
    loading,
    status,
    error,
    reload: () => {
      if (listNeeded) void list.refetch();
      // A failed list leaves the detail query disabled: refetching it would request a null id.
      if (!listFailed && !listLoading) void detail.refetch();
    },
  };
}
