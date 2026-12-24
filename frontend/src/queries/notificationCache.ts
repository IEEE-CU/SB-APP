import type { QueryClient } from "@tanstack/react-query";

// Pure helpers that write live notification events into the cached list. The cached value is
// the response body of GET /notifications: the latest 50 and the total number of unread ones.

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  /** In-app path to open, when there is a page for it. */
  link?: string | null;
  /** The unit the link has to be opened under, when it belongs to one. */
  societyId?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationsBody {
  data: NotificationItem[];
  unreadCount: number;
}

const MAX_SHOWN = 50;

/**
 * The list holds only the latest ones, so for an id that is not in it the count cannot be
 * worked out here: it may be an older unread one that was just updated or read.
 */
export function countUnsure(body: NotificationsBody, id: string): boolean {
  return !body.data.some((n) => n.id === id);
}

/**
 * Put a notification on top. A repeated event changes nothing. An unread direct-message
 * notification is updated by the next message (same id, newer time): it moves to the top and is
 * still counted once.
 */
export function withNotification(
  body: NotificationsBody,
  item: NotificationItem,
): NotificationsBody {
  const known = body.data.find((n) => n.id === item.id);
  if (known && known.createdAt >= item.createdAt) return body;
  const added = !item.isRead && (!known || known.isRead) ? 1 : 0;
  return {
    ...body,
    data: [item, ...body.data.filter((n) => n.id !== item.id)].slice(
      0,
      MAX_SHOWN,
    ),
    unreadCount: body.unreadCount + added,
  };
}

/** Mark one notification (or, with null, all of them) as read; repeating it changes nothing. */
export function withRead(
  body: NotificationsBody,
  id: string | null,
): NotificationsBody {
  if (id === null) {
    if (body.unreadCount === 0 && body.data.every((n) => n.isRead)) return body;
    return {
      ...body,
      data: body.data.map((n) => (n.isRead ? n : { ...n, isRead: true })),
      unreadCount: 0,
    };
  }
  const found = body.data.find((n) => n.id === id);
  if (!found || found.isRead) return body;
  return {
    ...body,
    data: body.data.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    unreadCount: Math.max(0, body.unreadCount - 1),
  };
}

/**
 * Apply a live event to the cached list. A read that is on its way (or has not started) may
 * have been answered before the event, so it is restarted: the event is never lost.
 */
export function patchNotifications(
  client: QueryClient,
  key: unknown[],
  change: (body: NotificationsBody) => NotificationsBody,
): void {
  const filters = { queryKey: key, exact: true } as const;
  const fetching = client.isFetching(filters) > 0;
  const current = client.getQueryData<NotificationsBody>(key);
  if (current) client.setQueryData(key, change(current));
  if (fetching || !current) {
    void client
      .cancelQueries(filters)
      .then(() => client.invalidateQueries(filters));
  }
}

/** Only a path inside this app is followed; anything else opens nothing. */
export function notificationPath(link: unknown): string | null {
  return typeof link === "string" && /^\/(?![/\\])/.test(link) ? link : null;
}
