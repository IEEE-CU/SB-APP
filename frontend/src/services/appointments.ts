import api from "@/lib/api";
import type { ApiResponse } from "@/types/api";

export interface AppointmentUser {
  id: string;
  name: string;
  email: string;
}

export interface Appointment {
  id: string;
  user: AppointmentUser | string;
  role: string;
  roleKey: string;
  societyId: string | null;
  societyName: string | null;
  termStart: string;
  termEnd: string | null;
  status: "pending" | "approved" | "ended";
}

export interface ProposeAppointmentPayload {
  userId: string;
  role: string;
  societyId?: string | null;
  termStart?: string;
  termEnd?: string | null;
}

export const appointmentService = {
  list: (societyId?: string | null, signal?: AbortSignal) =>
    api.get<ApiResponse<Appointment[]>>("/appointments", {
      params: societyId ? { societyId } : undefined,
      signal,
    }),
  propose: (data: ProposeAppointmentPayload) =>
    api.post<ApiResponse<{ id: string; status: string }>>(
      "/appointments",
      data,
    ),
  approve: (id: string) =>
    api.post<ApiResponse<{ id: string; status: string }>>(
      `/appointments/${id}/approve`,
    ),
  end: (id: string) =>
    api.post<ApiResponse<{ id: string; status: string }>>(
      `/appointments/${id}/end`,
    ),
};
