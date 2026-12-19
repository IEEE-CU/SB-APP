import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateAfterWrite } from "@/lib/queryClient";

/**
 * A write (create, update, delete, register...) that refreshes the cached reads it can change.
 *
 * Invalidation runs on success AND on failure (onSettled): a failed write may still have
 * changed server state (a timeout after the server applied it), so cached reads are not trusted.
 * It is awaited, so by the time `mutateAsync` resolves, active reads have been refetched and
 * the page shows fresh data after navigating.
 */
export function useWrite<TVars, TData>(
  resource: string,
  fn: (vars: TVars) => Promise<TData>,
) {
  const client = useQueryClient();
  return useMutation<TData, unknown, TVars>({
    mutationFn: fn,
    onSettled: () => invalidateAfterWrite(client, resource),
  });
}
