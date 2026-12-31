import { useQuery } from "@tanstack/react-query";
import { queryKey, staleTimeFor } from "@/lib/queryClient";
import { searchService, type SearchKind } from "@/services/search";
import { useScope } from "./useScope";

export const MIN_SEARCH = 2;

export function useSearch(term: string, type?: SearchKind, limit?: number) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("search", scope, term, type ?? null, limit ?? null),
    queryFn: ({ signal }) =>
      searchService
        .search({ q: term, type, limit }, signal)
        .then((r) => r.data.data),
    enabled: enabled && term.length >= MIN_SEARCH,
    // a search is asked again each time: what was just written must be found
    staleTime: 0,
  });
}

export function useSocietyOverview(term: string) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("overview", scope, term),
    queryFn: ({ signal }) =>
      searchService.societyOverview(term, signal).then((r) => r.data),
    enabled: enabled,
    staleTime: staleTimeFor("overview"),
  });
}
