import { useQueryClient } from "@tanstack/react-query";
import { useScope } from "./useScope";
import { findCachedRow, prefetchDetail } from "./seed";

/**
 * The row for a detail page's slug if some list in the cache already has it (this scope only).
 * Read during render: the detail page then asks for the full record at once and shows the row
 * meanwhile, instead of first waiting for its own 100-row list.
 */
export function useCachedRow<T extends { id: string }>(
  resource: string,
  match: (row: T) => boolean,
  slug: string | undefined,
): T | undefined {
  const client = useQueryClient();
  const { scope, enabled } = useScope();
  if (!slug || !enabled) return undefined;
  return findCachedRow<T>(client, resource, scope, match);
}

/** Returns a handler for a list row's hover/focus that warms its detail record. */
export function usePrefetchDetail<T>(
  resource: string,
  fetchDetail: (id: string, signal?: AbortSignal) => Promise<T>,
) {
  const client = useQueryClient();
  const { scope, enabled } = useScope();
  return (id: string | undefined) => {
    if (!enabled) return;
    void prefetchDetail(client, resource, scope, id, fetchDetail);
  };
}
