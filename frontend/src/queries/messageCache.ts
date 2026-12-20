import type { QueryClient } from "@tanstack/react-query";
import { queryKey } from "../lib/queryClient.ts";

// Pure helpers that write live socket events into the cached message list of a channel.
// The cached value is the response body shape: { data: Message[] }.

interface WithId {
  id: string;
}

export interface MessagesBody<M extends WithId = WithId> {
  data?: M[];
}

/** Same key the useChannelMessages hook reads (see queries/channels.ts). */
export const channelMessagesKey = (scope: string, channelId: string) =>
  queryKey("channel-messages", scope, channelId);

/** Append a message unless it is already there (the server echoes your own sends too). */
export function withMessage<M extends WithId>(list: M[], msg: M): M[] {
  return list.some((m) => m.id === msg.id) ? list : [...list, msg];
}

export function withReplyCount<M extends WithId & { replyCount?: number }>(
  list: M[],
  parentId: string,
  replyCount: number,
): M[] {
  return list.map((m) => (m.id === parentId ? { ...m, replyCount } : m));
}

/**
 * Apply `change` to the cached messages of a channel. When nothing is cached yet (the first
 * load is still in flight, so its response may predate this event) the read is restarted
 * instead, so the event is never lost.
 */
export function patchMessages<M extends WithId>(
  client: QueryClient,
  key: unknown[],
  change: (list: M[]) => M[],
): void {
  const filters = { queryKey: key, exact: true } as const;
  const current = client.getQueryData<MessagesBody<M>>(key);
  if (current?.data === undefined) {
    // Cancel first: an invalidation alone would reuse the pending request, whose response may
    // predate this event. Cancelling drops it and the invalidation then starts a new one.
    void client
      .cancelQueries(filters)
      .then(() => client.invalidateQueries(filters));
    return;
  }
  const next = change(current.data);
  if (next !== current.data) {
    client.setQueryData<MessagesBody<M>>(key, { ...current, data: next });
  }
  // A refresh already in flight (after a reconnect) may have been answered before this event;
  // restart it so its result cannot replace the patched list with an older one.
  if (client.isFetching(filters) > 0) {
    void client.refetchQueries(filters, { cancelRefetch: true });
  }
}
