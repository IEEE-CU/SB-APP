import { useQuery } from "@tanstack/react-query";
import { queryKey, staleTimeFor } from "@/lib/queryClient";
import { useScope } from "./useScope";
import { channelsService } from "@/services/channels";
import { normalizeMessages } from "@/lib/messageContract";
import type { QueryOpts } from "./lists";

const body = <T>(res: { data: T }) => res.data;

/** Channels and boards of the active society. Created/changed channels invalidate this. */
export function useChannels(societyId?: string | null, opts: QueryOpts = {}) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("channels", scope, societyId ?? ""),
    queryFn: ({ signal }) =>
      channelsService.getChannels(societyId || undefined, signal).then(body),
    enabled: enabled && (opts.enabled ?? true),
    staleTime: staleTimeFor("channels"),
  });
}

/**
 * Top-level messages of a channel. Always refetched when a channel is opened (staleTime 0) but
 * the cached messages show at once; live socket events are written into this cache (see
 * messageCache.ts), which is why the key must stay in step with channelMessagesKey.
 */
export function useChannelMessages(channelId: string | null | undefined) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("channel-messages", scope, channelId ?? ""),
    queryFn: ({ signal }) =>
      channelsService
        .getChannelMessages(channelId as string, signal)
        .then((res) => ({ data: normalizeMessages(res.data?.data) })),
    enabled: enabled && !!channelId,
    staleTime: 0,
  });
}
