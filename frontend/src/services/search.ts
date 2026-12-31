import api from "@/lib/api";
import type { ApiResponse } from "@/types/api";

export type SearchKind =
  "events" | "projects" | "tasks" | "messages" | "people" | "documents";

export interface SearchResults {
  events: {
    id: string;
    title: string;
    date: string;
    unit: string;
    match: string;
  }[];
  projects: {
    id: string;
    title: string;
    status: string;
    unit: string;
    match: string;
  }[];
  messages: {
    id: string;
    channelId: string | null;
    conversationId: string | null;
    societyId: string;
    /** "#channel", or the other person's name. */
    place: string;
    author: string;
    date: string;
    match: string;
  }[];
  /** Kinds with more matches than were returned. */
  more: Partial<Record<SearchKind, boolean>>;
  tasks: {
    match: string;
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
    match: string;
  }[];
}

export interface SocietyOverview {
  data: SocietyOverviewRow[];
  meta: { term: number | null; terms: number[] };
}

export interface SocietyOverviewRow {
  id: string;
  name: string;
  shortName: string;
  eventsHeld: number;
  /** null: not the caller's to see. */
  reportsPending: number | null;
  overdueTasks: number | null;
  budget: number | null;
  spent: number | null;
}

export const searchService = {
  search: (
    params: { q: string; type?: SearchKind; limit?: number },
    signal?: AbortSignal,
  ) => api.get<ApiResponse<SearchResults>>("/search", { params, signal }),
  /** `term`: "current", "all" or a starting year. */
  societyOverview: (term: string, signal?: AbortSignal) =>
    api.get<SocietyOverview>("/dashboard/societies", {
      params: { term },
      signal,
    }),
};
