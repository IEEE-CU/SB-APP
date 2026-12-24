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
  /** Everything matching the filter up to a moment, to select all of it. */
  ids: (filter: NotificationFilter, upTo: string, signal?: AbortSignal) =>
    api.get<{ data: string[] }>("/notifications/ids", {
      params: { ...filter, upTo },
      signal,
    }),
  bulk: (action: BulkAction, ids: string[], upTo?: string) =>
    api.post<{ data: { count: number } }>("/notifications/bulk", {
      action,
      ids,
      upTo,
    }),
  /** What is at `link` has been seen up to `upTo`. */
  markLinkRead: (link: string, upTo: string) =>
    api.patch("/notifications/read-link", { link, upTo }),
  markRead: (id: string) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch("/notifications/read-all"),
};
