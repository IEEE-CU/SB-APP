import api from "@/lib/api";
import type { NotificationsBody } from "@/queries/notificationCache";
import type { PaginationMeta } from "@/types/api";

export interface NotificationFilter {
  status?: "read" | "unread";
  type?: string;
}

export interface NotificationPage extends NotificationsBody {
  meta: PaginationMeta;
  /** When the server answered; "all matching" actions stop there. */
  asOf: string;
}

/** Chosen notifications, or everything matching a filter up to a moment. */
export type BulkTarget =
  | { ids: string[] }
  | (NotificationFilter & { all: true; upTo: string; max: number });
export type BulkAction = "read" | "unread" | "delete";

export const notificationService = {
  list: (signal?: AbortSignal) =>
    api.get<NotificationsBody>("/notifications", { signal }),
  page: (
    page: number,
    limit: number,
    filter: NotificationFilter,
    signal?: AbortSignal,
  ) =>
    api.get<NotificationPage>("/notifications", {
      params: { page, limit, ...filter },
      signal,
    }),
  bulk: (action: BulkAction, target: BulkTarget) =>
    api.post<{ data: { count: number } }>("/notifications/bulk", {
      action,
      ...target,
    }),
  /** What is at `link` has been seen up to `upTo`. */
  markLinkRead: (link: string, upTo: string) =>
    api.patch("/notifications/read-link", { link, upTo }),
  markRead: (id: string) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch("/notifications/read-all"),
};
