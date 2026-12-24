import { useQuery } from "@tanstack/react-query";
import { queryKey, staleTimeFor } from "@/lib/queryClient";
import { roadmapService, type RoadmapKind } from "@/services/roadmap";
import { useScope } from "./useScope";

/** Sprints or milestones of one society. `societyId` null means no unit is picked. */
export function useRoadmap<T>(
  societyId: string | null | undefined,
  kind: RoadmapKind,
) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("roadmap", scope, kind, societyId),
    queryFn: ({ signal }) =>
      roadmapService
        .list<T>(societyId!, kind, signal)
        .then((r) => r.data?.data ?? []),
    enabled: enabled && !!societyId,
    staleTime: staleTimeFor("roadmap"),
  });
}
