import { useQuery } from "@tanstack/react-query";
import { queryKey, staleTimeFor } from "@/lib/queryClient";
import { financeService } from "@/services/finance";
import { useScope } from "./useScope";

/** One society's transactions, newest first. `societyId` null means no unit is picked. */
export function useTransactions(
  societyId: string | null | undefined,
  opts: { enabled?: boolean } = {},
) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("finance", scope, "list", societyId),
    queryFn: ({ signal }) =>
      financeService.list(societyId!, signal).then((r) => r.data?.data ?? []),
    enabled: enabled && !!societyId && (opts.enabled ?? true),
    staleTime: staleTimeFor("finance"),
  });
}
