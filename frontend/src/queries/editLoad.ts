import type { QueryClient } from "@tanstack/react-query";
import { queryKey, staleTimeFor } from "../lib/queryClient.ts";

interface Body<T> {
  data?: T;
}

/**
 * Edit pages are addressed by a slug (id, slugified title or stored slug). Resolve it against
 * the shared list read, then read the record. Both reads go through the query cache so
 * StrictMode's double mount and a second page asking at the same moment share one request.
 *
 * The record is always read fresh (staleTime 0): a form prefilled from a minute-old copy could
 * silently overwrite someone else's change on save. The list may come from the cache, since it
 * only maps a slug to an id.
 */
export async function loadRecordForEdit<T extends { id: string }>(opts: {
  client: QueryClient;
  resource: string;
  scope: string;
  slug: string;
  listPage?: number;
  listLimit: number;
  listExtra?: unknown[];
  fetchList: (signal: AbortSignal) => Promise<Body<T[]>>;
  fetchDetail: (id: string, signal: AbortSignal) => Promise<Body<T | null>>;
  match: (row: T, slug: string) => boolean;
}): Promise<{ id: string; record: T | null }> {
  const { client, resource, scope, slug } = opts;
  const list = await client.fetchQuery({
    queryKey: queryKey(
      resource,
      scope,
      "list",
      opts.listPage ?? 1,
      opts.listLimit,
      ...(opts.listExtra ?? []),
    ),
    queryFn: ({ signal }) => opts.fetchList(signal),
    staleTime: staleTimeFor(resource),
  });
  const found = list.data?.find((row) => opts.match(row, slug));
  const id = found ? found.id : slug;
  const detail = await client.fetchQuery({
    queryKey: queryKey(resource, scope, "detail", id),
    queryFn: ({ signal }) => opts.fetchDetail(id, signal),
    staleTime: 0,
  });
  return { id, record: detail.data ?? null };
}
