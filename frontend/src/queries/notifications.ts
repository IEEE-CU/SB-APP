import { useEffect } from "react";
import {
  hashKey,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { keepWithinScope, queryKey, staleTimeFor } from "@/lib/queryClient";
import { connectSocket, getSocket } from "@/lib/socket";
import {
  notificationService,
  type BulkAction,
  type NotificationFilter,
} from "@/services/notifications";
import { useScope } from "./useScope";
import { useWrite } from "./useWrite";
import {
  countUnsure,
  patchNotifications,
  withNotification,
  withRead,
  type NotificationItem,
  type NotificationsBody,
} from "./notificationCache";

/** The signed-in user's latest notifications and how many are unread. */
export function useNotifications() {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("notifications", scope),
    queryFn: ({ signal }) =>
      notificationService.list(signal).then((res) => res.data),
    enabled: enabled,
    staleTime: staleTimeFor("notifications"),
  });
}

/** One page of the notifications page. Its keys are longer than the bell's. */
export function useNotificationPage(
  page: number,
  limit: number,
  filter: NotificationFilter,
) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("notifications", scope, "list", page, limit, filter),
    queryFn: ({ signal }) =>
      notificationService
        .page(page, limit, filter, signal)
        .then((res) => res.data),
    enabled: enabled,
    staleTime: staleTimeFor("notifications"),
    placeholderData: (previous, previousQuery) =>
      keepWithinScope(scope, previous, previousQuery),
  });
}

/** Read, unread or delete many at once; the bell and the page are read again after it. */
export function useMarkNotifications() {
  return useWrite(
    "notifications",
    ({
      action,
      ids,
      upTo,
    }: {
      action: BulkAction;
      ids: string[];
      upTo?: string;
    }) =>
      notificationService.bulk(action, ids, upTo).then((res) => res.data.data),
  );
}

/**
 * Everything but the bell being patched: the notifications page, and the bell as cached under
 * other units (notifications are the same whichever unit is active).
 */
const rereadOthers = (client: QueryClient, key: unknown[]) => {
  const patched = hashKey(key);
  return client.invalidateQueries({
    predicate: (query) =>
      query.queryKey[0] === "notifications" && query.queryHash !== patched,
  });
};

/** Patches the bell for one notification, or reads it again when that would be a guess. */
const patchOne = (
  client: QueryClient,
  key: unknown[],
  id: string,
  change: (body: NotificationsBody) => NotificationsBody,
) => {
  const current = client.getQueryData<NotificationsBody>(key);
  patchNotifications(client, key, change);
  if (current && countUnsure(current, id))
    void client.invalidateQueries({ queryKey: key, exact: true });
};

const reread = (client: QueryClient) =>
  client.invalidateQueries({ queryKey: ["notifications"] });

// The mark-as-read hooks update the badge at once. If the server refuses, the list is read
// again so the screen shows what is really stored.

export function useMarkNotificationRead() {
  const client = useQueryClient();
  const { scope } = useScope();
  return useMutation({
    mutationFn: (id: string) => notificationService.markRead(id),
    onMutate: (id) =>
      patchNotifications(client, queryKey("notifications", scope), (body) =>
        withRead(body, id),
      ),
    onSuccess: (_, id) => {
      const key = queryKey("notifications", scope);
      const current = client.getQueryData<NotificationsBody>(key);
      if (current && countUnsure(current, id))
        void client.invalidateQueries({ queryKey: key, exact: true });
      return rereadOthers(client, key);
    },
    onError: () => reread(client),
  });
}

export function useMarkAllNotificationsRead() {
  const client = useQueryClient();
  const { scope } = useScope();
  return useMutation({
    mutationFn: () => notificationService.markAllRead(),
    onMutate: () =>
      patchNotifications(client, queryKey("notifications", scope), (body) =>
        withRead(body, null),
      ),
    onSuccess: () => rereadOthers(client, queryKey("notifications", scope)),
    onError: () => reread(client),
  });
}

/**
 * Tells the server that the page at `link` (an open direct conversation) has been seen up to
 * `shownUpTo`, the newest thing on screen. The server marks the notifications up to then as
 * read, so one for something not shown yet stays unread.
 */
export function useMarkReadWhileOpen(
  link: string | null,
  shownUpTo: string | null,
) {
  const client = useQueryClient();
  useEffect(() => {
    if (!link || !shownUpTo) return;
    let done = false;
    const markIfSeen = () => {
      if (done || document.visibilityState !== "visible") return;
      done = true;
      // Read the lists again: the live event is missed while the socket is down. A failure
      // leaves it unread, which is right.
      notificationService
        .markLinkRead(link, shownUpTo)
        .then(() => client.invalidateQueries({ queryKey: ["notifications"] }))
        .catch(() => {});
    };
    markIfSeen();
    document.addEventListener("visibilitychange", markIfSeen);
    return () => document.removeEventListener("visibilitychange", markIfSeen);
  }, [link, shownUpTo, client]);
}

/** Keeps the cached list live. Mounted once, with the bell. */
export function useLiveNotifications() {
  const client = useQueryClient();
  const { scope, enabled } = useScope();
  useEffect(() => {
    if (!enabled) return;
    const key = queryKey("notifications", scope);
    connectSocket();
    const socket = getSocket();
    const onNew = (item: NotificationItem) => {
      const change = (body: NotificationsBody) => withNotification(body, item);
      // Only a direct message updates an existing notification; others are new ones.
      const full =
        (client.getQueryData<NotificationsBody>(key)?.data.length ?? 0) >= 50;
      if (item.type === "message" && full)
        patchOne(client, key, item.id, change);
      else patchNotifications(client, key, change);
      void rereadOthers(client, key);
    };
    const onRead = ({ id }: { id: string | null }) => {
      if (id === null)
        patchNotifications(client, key, (body) => withRead(body, id));
      else patchOne(client, key, id, (body) => withRead(body, id));
      void rereadOthers(client, key);
    };
    const onChanged = () => void reread(client);
    socket.on("notification:new", onNew);
    socket.on("notification:read", onRead);
    socket.on("notification:changed", onChanged);
    // Events sent while there was no connection are not replayed, and that includes the time
    // before the first one: the list may have been read before the socket was there.
    const onConnect = () => void reread(client);
    socket.on("connect", onConnect);
    return () => {
      socket.off("notification:new", onNew);
      socket.off("notification:read", onRead);
      socket.off("notification:changed", onChanged);
      socket.off("connect", onConnect);
    };
  }, [client, scope, enabled]);
}
