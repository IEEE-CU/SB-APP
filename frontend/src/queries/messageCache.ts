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
  const current = client.getQueryData<MessagesBody<M>>(key);
  if (current?.data === undefined) {
    void client.invalidateQueries({ queryKey: key });
    return;
  }
  const next = change(current.data);
  if (next !== current.data) {
    client.setQueryData<MessagesBody<M>>(key, { ...current, data: next });
  }
}
