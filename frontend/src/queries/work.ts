import { useQuery } from "@tanstack/react-query";
import { queryKey, staleTimeFor } from "@/lib/queryClient";
import { boardService, taskService } from "@/services/tasks";
import { useScope } from "./useScope";

/** Tasks of one society. `societyId` null means "not resolved yet": no request is made. */
export function useTasks<T>(societyId: string | null | undefined) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("tasks", scope, "list", societyId),
    queryFn: ({ signal }) =>
      taskService.list<T>(societyId!, signal).then((r) => r.data?.data ?? []),
    enabled: enabled && !!societyId,
    staleTime: staleTimeFor("tasks"),
  });
}

/** Cards of one board channel. */
export function useBoardCards<T>(channelId: string | null | undefined) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("boards", scope, "cards", channelId),
    queryFn: ({ signal }) =>
      boardService.cards<T>(channelId!, signal).then((r) => r.data?.data ?? []),
    enabled: enabled && !!channelId,
    staleTime: staleTimeFor("boards"),
  });
}
