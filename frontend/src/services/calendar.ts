import api from "@/lib/api";
import type { ApiResponse } from "@/types/api";
import type { UnifiedCalendarEvent } from "@/types/models";
import { activeSocietyId } from "@/lib/backendPayload";

export const calendarService = {
  getUnifiedEvents: (
    start?: string,
    end?: string,
    societyId?: string,
    signal?: AbortSignal,
  ) =>
    api.get<ApiResponse<UnifiedCalendarEvent[]>>("/calendar/unified", {
      params: {
        start,
        end,
        societyId,
      },
      signal,
    }),

  updateEvent: (
    id: string,
    data: {
      title: string;
      description: string;
      date?: string;
      time?: string;
      venue: string;
    },
  ) => api.put(`/calendar/${id}`, data),

  deleteEvent: (id: string) => api.delete(`/calendar/${id}`),

  createEvent: (data: {
    title: string;
    description?: string;
    date: string;
    endDate?: string;
    time?: string;
    venue?: string;
    societyId?: string;
  }) =>
    api.post<ApiResponse<UnifiedCalendarEvent>>("/calendar", {
      title: data.title,
      description: data.description || data.title,
      date: data.date,
      time: data.time,
      venue: data.venue,
      societyId: data.societyId || activeSocietyId(),
    }),
};
