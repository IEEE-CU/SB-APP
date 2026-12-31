import { useQuery } from "@tanstack/react-query";
import { keepWithinScope, queryKey, staleTimeFor } from "@/lib/queryClient";
import { useScope } from "./useScope";
import { eventService } from "@/services/events";
import { projectService } from "@/services/projects";
import { reportService } from "@/services/reports";
import { announcementService } from "@/services/announcements";
import { societyService } from "@/services/societies";
import { userService } from "@/services/users";
import { appointmentService } from "@/services/appointments";
import { calendarService } from "@/services/calendar";
import { opportunityService } from "@/services/opportunities";
import type { ApiResponse } from "@/types/api";
import type { Announcement, Event, Project, Report } from "@/types/models";

/** Options every page can pass: `enabled: false` skips the request (permission not held). */
export interface QueryOpts {
  enabled?: boolean;
}

// Reads return the response body ({ data, meta }) so cached values are plain JSON.
const body = <T>(res: { data: T }) => res.data;

// The list row as a detail body, shown while the full record loads (same fields, see the API).
const seeded = <T>(seed: T | undefined): ApiResponse<T> | undefined =>
  seed ? { success: true, data: seed } : undefined;

// ----- events -----
export function useEventList(
  page = 1,
  limit = 20,
  opts: QueryOpts & {
    filters?: { societyId?: string; held?: boolean; term?: number };
  } = {},
) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey(
      "events",
      scope,
      "list",
      page,
      limit,
      opts.filters ?? {},
    ),
    queryFn: ({ signal }) =>
      eventService.getEvents(page, limit, signal, opts.filters).then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("events"),
    placeholderData: (previous, previousQuery) =>
      keepWithinScope(scope, previous, previousQuery),
  });
}
export function useUpcomingEvents(limit: number, opts: QueryOpts = {}) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("events", scope, "upcoming", limit),
    queryFn: ({ signal }) =>
      eventService.getUpcomingEvents(limit, signal).then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("events"),
  });
}
export function useEventDetail(id: string | null | undefined, seed?: Event) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("events", scope, "detail", id),
    queryFn: ({ signal }) => eventService.getEvent(id!, signal).then(body),
    enabled: enabled && !!id,
    staleTime: staleTimeFor("events"),
    // The list row stands in while the full record loads; an error still shows as an error.
    placeholderData: seeded(seed),
  });
}

// ----- projects -----
export function useProjectList(page = 1, limit = 20, opts: QueryOpts = {}) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("projects", scope, "list", page, limit),
    queryFn: ({ signal }) =>
      projectService.getProjects(page, limit, signal).then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("projects"),
    placeholderData: (previous, previousQuery) =>
      keepWithinScope(scope, previous, previousQuery),
  });
}
export function useProjectDetail(
  id: string | null | undefined,
  seed?: Project,
) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("projects", scope, "detail", id),
    queryFn: ({ signal }) => projectService.getProject(id!, signal).then(body),
    enabled: enabled && !!id,
    staleTime: staleTimeFor("projects"),
    // The list row stands in while the full record loads; an error still shows as an error.
    placeholderData: seeded(seed),
  });
}

// ----- reports -----
export function useReportList(
  page = 1,
  limit = 20,
  opts: QueryOpts & { filters?: { societyId?: string; status?: string } } = {},
) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey(
      "reports",
      scope,
      "list",
      page,
      limit,
      opts.filters ?? {},
    ),
    queryFn: ({ signal }) =>
      reportService.getReports(page, limit, signal, opts.filters).then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("reports"),
    placeholderData: (previous, previousQuery) =>
      keepWithinScope(scope, previous, previousQuery),
  });
}
export function useReportDetail(id: string | null | undefined, seed?: Report) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("reports", scope, "detail", id),
    queryFn: ({ signal }) => reportService.getReport(id!, signal).then(body),
    enabled: enabled && !!id,
    staleTime: staleTimeFor("reports"),
    // The list row stands in while the full record loads; an error still shows as an error.
    placeholderData: seeded(seed),
  });
}

// ----- announcements -----
export function useAnnouncementList(
  page = 1,
  limit = 20,
  opts: QueryOpts = {},
) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("announcements", scope, "list", page, limit),
    queryFn: ({ signal }) =>
      announcementService.getAnnouncements(page, limit, signal).then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("announcements"),
    placeholderData: (previous, previousQuery) =>
      keepWithinScope(scope, previous, previousQuery),
  });
}
export function useAnnouncementDetail(
  id: string | null | undefined,
  seed?: Announcement,
) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("announcements", scope, "detail", id),
    queryFn: ({ signal }) =>
      announcementService.getAnnouncement(id!, signal).then(body),
    enabled: enabled && !!id,
    staleTime: staleTimeFor("announcements"),
    // The list row stands in while the full record loads; an error still shows as an error.
    placeholderData: seeded(seed),
  });
}

// ----- societies -----
export function useSocietyList(
  page = 1,
  limit = 20,
  includeInactive = false,
  opts: QueryOpts = {},
) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey(
      "societies",
      scope,
      "list",
      page,
      limit,
      includeInactive,
    ),
    queryFn: ({ signal }) =>
      societyService
        .getSocieties(page, limit, includeInactive, signal)
        .then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("societies"),
    placeholderData: (previous, previousQuery) =>
      keepWithinScope(scope, previous, previousQuery),
  });
}
export function useSocietyDetail(id: string | null | undefined) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("societies", scope, "detail", id),
    queryFn: ({ signal }) => societyService.getSociety(id!, signal).then(body),
    enabled: enabled && !!id,
    staleTime: staleTimeFor("societies"),
  });
}
export function useHandover(id: string) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("societies", scope, "handover", id),
    queryFn: ({ signal }) => societyService.getHandover(id, signal).then(body),
    enabled: enabled && !!id,
    // who holds what must be current before anything is ended
    staleTime: 0,
  });
}
export function useSocietyTerms(id: string | null | undefined) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("societies", scope, "terms", id),
    queryFn: ({ signal }) =>
      societyService.getSocietyTerms(id!, signal).then(body),
    enabled: enabled && !!id,
    staleTime: staleTimeFor("societies"),
  });
}

// ----- users, roles, appointments -----
export function useUserList(page = 1, limit = 20, opts: QueryOpts = {}) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("users", scope, "list", page, limit),
    queryFn: ({ signal }) =>
      userService.getUsers(page, limit, signal).then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("users"),
    placeholderData: (previous, previousQuery) =>
      keepWithinScope(scope, previous, previousQuery),
  });
}
export function useUserDetail(id: string | null | undefined) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("users", scope, "detail", id),
    queryFn: ({ signal }) => userService.getUser(id!, signal).then(body),
    enabled: enabled && !!id,
    staleTime: staleTimeFor("users"),
  });
}
export function useUserRoles(opts: QueryOpts = {}) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("users", scope, "roles-assigned"),
    queryFn: ({ signal }) => userService.getUserRoles(signal).then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("users"),
  });
}
export function useRoleDefinitions(limit = 100, opts: QueryOpts = {}) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("roles", scope, "list", limit),
    queryFn: ({ signal }) => userService.getRoles(limit, signal).then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("roles"),
  });
}
export function useAppointments(
  societyId?: string | null,
  opts: QueryOpts = {},
) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("appointments", scope, "list", societyId ?? null),
    queryFn: ({ signal }) =>
      appointmentService.list(societyId, signal).then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("appointments"),
  });
}

// ----- calendar, opportunities -----
export function useCalendarEvents(
  start?: string,
  end?: string,
  societyId?: string,
  opts: QueryOpts = {},
) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("calendar", scope, "unified", start, end, societyId),
    queryFn: ({ signal }) =>
      calendarService
        .getUnifiedEvents(start, end, societyId, signal)
        .then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("calendar"),
    placeholderData: (previous, previousQuery) =>
      keepWithinScope(scope, previous, previousQuery),
  });
}
export function useOpportunitySocieties() {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("opportunities", scope, "societies"),
    queryFn: ({ signal }) => opportunityService.getSocieties(signal).then(body),
    enabled: enabled,
    staleTime: staleTimeFor("opportunities"),
  });
}
export function useOpportunities(society: string | null | undefined) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("opportunities", scope, "list", society),
    queryFn: ({ signal }) =>
      opportunityService.getOpportunities(society!, signal).then(body),
    enabled: enabled && !!society,
    staleTime: staleTimeFor("opportunities"),
  });
}
