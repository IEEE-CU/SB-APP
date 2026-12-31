import api from "@/lib/api";
import type { ApiResponse, PaginatedResponse } from "@/types/api";
import type {
  CreateEventPayload,
  Event,
  UpdateEventPayload,
} from "@/types/models";

export const eventService = {
  getEvents: (
    page = 1,
    limit = 20,
    signal?: AbortSignal,
    filters: { societyId?: string; held?: boolean; term?: number } = {},
  ) =>
    api.get<PaginatedResponse<Event>>("/events", {
      params: { ...filters, page, limit },
      signal,
    }),
  /** Today and later, soonest first, without cancelled or finished events. */
  getUpcomingEvents: (limit: number, signal?: AbortSignal) =>
    api.get<PaginatedResponse<Event>>("/events", {
      params: { upcoming: true, limit },
      signal,
    }),
  getEvent: (id: string, signal?: AbortSignal) =>
    api.get<ApiResponse<Event>>(`/events/${id}`, { signal }),
  createEvent: (data: CreateEventPayload) =>
    api.post<ApiResponse<Event>>("/events", data),
  updateEvent: (id: string, data: UpdateEventPayload) =>
    api.patch<ApiResponse<Event>>(`/events/${id}`, data),
  /** Records that it took place; the secretary gets a report task. */
  completeEvent: (id: string) =>
    api.post<ApiResponse<Event>>(`/events/${id}/complete`),
  deleteEvent: (id: string) => api.delete<ApiResponse<null>>(`/events/${id}`),
  getRegistrations: (id: string, signal?: AbortSignal) =>
    api.get<
      ApiResponse<
        {
          id: string;
          registeredAt: string;
          user: { name: string; email: string } | null;
        }[]
      >
    >(`/events/${id}/registrations`, { signal }),
  registerEvent: (id: string) =>
    api.post<ApiResponse<unknown>>(`/events/${id}/register`),
};
