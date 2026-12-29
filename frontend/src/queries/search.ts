import { useQuery } from "@tanstack/react-query";
import { queryKey, staleTimeFor } from "@/lib/queryClient";
import { searchService } from "@/services/search";
import { useScope } from "./useScope";

export const MIN_SEARCH = 2;

export function useSearch(term: string) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("search", scope, term),
    queryFn: ({ signal }) =>
      searchService.search(term, signal).then((r) => r.data.data),
    enabled: enabled && term.length >= MIN_SEARCH,
    // a search is asked again each time: what was just written must be found
    staleTime: 0,
  });
}

export function useSocietyOverview() {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("overview", scope),
    queryFn: ({ signal }) =>
      searchService.societyOverview(signal).then((r) => r.data.data),
    enabled: enabled,
    staleTime: staleTimeFor("overview"),
  });
}
