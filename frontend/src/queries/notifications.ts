import { useEffect, useRef } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { keepWithinScope, queryKey, staleTimeFor } from "@/lib/queryClient";
import { connectSocket, getSocket } from "@/lib/socket";
import { refreshOnReconnect } from "@/lib/socketRejoin";
import {
  notificationService,
  type BulkAction,
  type BulkTarget,
  type NotificationFilter,
} from "@/services/notifications";
import { useScope } from "./useScope";
import { useWrite } from "./useWrite";
import {
  patchNotifications,
  withNotification,
  withRead,
  type NotificationItem,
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
    ({ action, target }: { action: BulkAction; target: BulkTarget }) =>
      notificationService.bulk(action, target).then((res) => res.data.data),
  );
}

/** The notifications page, when it is open; the bell is patched instead of read again. */
const rereadPages = (client: QueryClient) =>
  client.invalidateQueries({
    predicate: ({ queryKey: key }) =>
      key[0] === "notifications" && key.length > 2,
  });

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
    onSuccess: () => rereadPages(client),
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
    onSuccess: () => rereadPages(client),
    onError: () => reread(client),
  });
}

/**
 * Marks the notification about something as read while that thing is on screen (an open direct
 * conversation), both when it is opened and when a message arrives in it.
 */
export function useMarkReadWhileOpen(link: string | null) {
  const { data } = useNotifications();
  const { mutate } = useMarkNotificationRead();
  const asked = useRef("");
  const unread = link
    ? data?.data.find((n) => !n.isRead && n.link === link)
    : undefined;
  const id = unread?.id;
  const at = unread?.createdAt;
  useEffect(() => {
    if (!id) return;
    const markIfSeen = () => {
      if (document.visibilityState !== "visible") return;
      // Asked once per message, so a refused request is not repeated endlessly.
      if (asked.current === `${id}|${at}`) return;
      asked.current = `${id}|${at}`;
      mutate(id);
    };
    markIfSeen();
    document.addEventListener("visibilitychange", markIfSeen);
    return () => document.removeEventListener("visibilitychange", markIfSeen);
  }, [id, at, mutate]);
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
      patchNotifications(client, key, (body) => withNotification(body, item));
      void rereadPages(client);
    };
    const onRead = ({ id }: { id: string | null }) => {
      patchNotifications(client, key, (body) => withRead(body, id));
      void rereadPages(client);
    };
    const onChanged = () => void reread(client);
    socket.on("notification:new", onNew);
    socket.on("notification:read", onRead);
    socket.on("notification:changed", onChanged);
    // Events sent while the connection was down are not replayed.
    const stopRefresh = refreshOnReconnect(socket, () => void reread(client));
    return () => {
      socket.off("notification:new", onNew);
      socket.off("notification:read", onRead);
      socket.off("notification:changed", onChanged);
      stopRefresh();
    };
  }, [client, scope, enabled]);
}
