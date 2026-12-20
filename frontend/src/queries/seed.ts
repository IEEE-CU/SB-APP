import type { QueryClient } from "@tanstack/react-query";
import { queryKey, staleTimeFor } from "../lib/queryClient.ts";

interface ListBody<T> {
  data?: T[];
}

/**
 * Find a row in any list already in the cache for this scope (any page size, any page).
 * Only the cache is read, nothing is requested. A row from another society or another login is
 * never returned, because the scope is part of the key being matched.
 */
export function findCachedRow<T extends { id: string }>(
  client: QueryClient,
  resource: string,
  scope: string,
  match: (row: T) => boolean,
): T | undefined {
  const lists = client.getQueriesData<ListBody<T>>({
    queryKey: [resource, scope, "list"],
  });
  for (const [, body] of lists) {
    const found = body?.data?.find(match);
    if (found) return found;
  }
  return undefined;
}

/** A detail body ({ data }) built from a list row, to show while the full record loads. */
export function seedBody<T>(row: T | undefined): { data: T } | undefined {
  return row ? { data: row } : undefined;
}

/**
 * Warm the detail record when the pointer rests on a row, so the click that follows finds it
 * cached. Failures are swallowed: this is a hint, the detail page asks again and shows errors.
 */
export function prefetchDetail<T>(
  client: QueryClient,
  resource: string,
  scope: string,
  id: string | undefined,
  fetchDetail: (id: string, signal?: AbortSignal) => Promise<T>,
): Promise<void> {
  if (!id) return Promise.resolve();
  return client
    .prefetchQuery({
      queryKey: queryKey(resource, scope, "detail", id),
      queryFn: ({ signal }) => fetchDetail(id, signal),
      staleTime: staleTimeFor(resource),
      retry: false,
    })
    .catch(() => undefined);
}
