import api from "@/lib/api";

// Task and board-card shapes are owned by the pages that render them, so the generic
// parameter is supplied by the caller.
export const taskService = {
  list: <T>(societyId: string, signal?: AbortSignal) =>
    api.get<{ data: T[] }>("/tasks", { params: { societyId }, signal }),
  create: <T>(data: Record<string, unknown>) =>
    api.post<{ data?: T }>("/tasks", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.put(`/tasks/${id}`, data),
  remove: (id: string) => api.delete(`/tasks/${id}`),
};

export const boardService = {
  cards: <T>(channelId: string, signal?: AbortSignal) =>
    api.get<{ data: T[] }>(`/boards/${channelId}/cards`, { signal }),
  createCard: <T>(channelId: string, data: Record<string, unknown>) =>
    api.post<{ data?: T }>(`/boards/${channelId}/cards`, data),
  updateCard: (cardId: string, data: Record<string, unknown>) =>
    api.put(`/boards/cards/${cardId}`, data),
};
