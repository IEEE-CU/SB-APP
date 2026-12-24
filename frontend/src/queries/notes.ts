import { useQuery } from "@tanstack/react-query";
import { queryKey, staleTimeFor } from "@/lib/queryClient";
import { notesService } from "@/services/notes";
import { useScope } from "./useScope";

/** Notes of one society the caller may read. `societyId` null means no unit is picked. */
export function useNotes(societyId: string | null | undefined) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("notes", scope, "list", societyId),
    queryFn: ({ signal }) =>
      notesService.list(societyId!, signal).then((r) => r.data?.data ?? []),
    enabled: enabled && !!societyId,
    staleTime: staleTimeFor("notes"),
  });
}
