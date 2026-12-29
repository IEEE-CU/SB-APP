import api from "@/lib/api";
import type { ApiResponse } from "@/types/api";

export interface SearchResults {
  events: { id: string; title: string; date: string; unit: string }[];
  tasks: {
    id: string;
    title: string;
    societyId: string;
    isPrivate: boolean;
    status: string;
    unit: string;
  }[];
  people: { id: string; name: string; detail: string }[];
  documents: {
    id: string;
    kind: "report" | "note" | "announcement";
    title: string;
    societyId: string | null;
    unit: string;
  }[];
}

export interface SocietyOverviewRow {
  id: string;
  name: string;
  shortName: string;
  eventsHeld: number;
  /** null: not the caller's to see. */
  reportsPending: number | null;
  budget: number | null;
  spent: number | null;
}

export const searchService = {
  search: (q: string, signal?: AbortSignal) =>
    api.get<ApiResponse<SearchResults>>("/search", { params: { q }, signal }),
  societyOverview: (signal?: AbortSignal) =>
    api.get<ApiResponse<SocietyOverviewRow[]>>("/dashboard/societies", {
      signal,
    }),
};
