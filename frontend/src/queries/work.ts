import { useQuery } from "@tanstack/react-query";
import { keepWithinScope, queryKey, staleTimeFor } from "@/lib/queryClient";
import { taskService, type TaskFilter } from "@/services/tasks";
import { useScope } from "./useScope";

/** Units, statuses, lists, and with a unit its members, projects and events. */
export function useTaskMeta(societyId: string | undefined, wanted = true) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("tasks", scope, "meta", societyId ?? ""),
    queryFn: ({ signal }) => taskService.meta(societyId, signal),
    enabled: enabled && wanted,
    staleTime: staleTimeFor("tasks"),
  });
}

/** The tasks the caller may see, narrowed by `filter`. */
export function useTaskList(filter: TaskFilter) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("tasks", scope, "list", filter),
    queryFn: ({ signal }) => taskService.list(filter, signal),
    placeholderData: (previous, previousQuery) =>
      keepWithinScope(scope, previous, previousQuery),
    enabled: enabled,
    staleTime: staleTimeFor("tasks"),
  });
}

/** The caller's own unfinished work across their units. */
export function useMyTasks() {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("tasks", scope, "mine"),
    queryFn: ({ signal }) => taskService.mine(signal),
    enabled: enabled,
    staleTime: staleTimeFor("tasks"),
  });
}

/** One task with everything on it. */
export function useTask(id: string | null) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("tasks", scope, "detail", id),
    queryFn: ({ signal }) => taskService.get(id!, signal),
    enabled: enabled && !!id,
    staleTime: staleTimeFor("tasks"),
  });
}
