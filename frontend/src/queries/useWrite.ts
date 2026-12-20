import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateAfterWrite } from "@/lib/queryClient";

/**
 * A write (create, update, delete, register...) that refreshes the cached reads it can change.
 *
 * Invalidation runs on success AND on failure (onSettled): a failed write may still have
 * changed server state (a timeout after the server applied it), so cached reads are not trusted.
 * It is awaited, so by the time `mutateAsync` resolves, active reads have been refetched and
 * the page shows fresh data after navigating.
 *
 * `leavesPage`: the page unmounts when the write succeeds (delete from a detail page). Reads are
 * then only marked stale, so the deleted record is not refetched into a 404. A failed write still
 * refetches, because the page stays.
 */
export function useWrite<TVars, TData>(
  resource: string,
  fn: (vars: TVars) => Promise<TData>,
  opts: { leavesPage?: boolean } = {},
) {
  const client = useQueryClient();
  return useMutation<TData, unknown, TVars>({
    mutationFn: fn,
    onSettled: (_data, error) =>
      invalidateAfterWrite(client, resource, {
        refetchActive: !(opts.leavesPage && !error),
      }),
  });
}
