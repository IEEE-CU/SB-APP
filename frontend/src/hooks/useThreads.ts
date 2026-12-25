import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { extractServerError } from "@/lib/format";
import { normalizeMessage, normalizeMessages } from "@/lib/messageContract";
import { channelsService } from "@/services/channels";
import type { Message } from "@/types/models";

async function fetchReplies(parentId: string) {
  const res = await channelsService.getMessageReplies(parentId);
  return normalizeMessages(res.data?.data);
}

/**
 * The reply threads under the messages of a channel: which are open and what they hold.
 *
 * The reply count on a parent is not kept here. The server sends it, and the screens show
 * the higher of that and the replies loaded, so nothing adds one to it on this side.
 */
export function useThreads() {
  const [threadReplies, setThreadReplies] = useState<Record<string, Message[]>>(
    {},
  );
  const [expandedThreads, setExpandedThreads] = useState<
    Record<string, boolean>
  >({});
  const [loadingThreads, setLoadingThreads] = useState<Record<string, boolean>>(
    {},
  );
  // the threads whose replies are loaded, for the refresh after a reconnect
  const loadedRef = useRef<string[]>([]);
  useEffect(() => {
    loadedRef.current = Object.keys(threadReplies);
  }, [threadReplies]);

  const resetThreads = useCallback(() => {
    setThreadReplies({});
    setExpandedThreads({});
  }, []);

  // The same reply can arrive as the answer to sending it and as a socket event.
  const addReply = useCallback((parentId: string, raw: unknown) => {
    const reply = normalizeMessage(raw);
    if (!reply) return;
    setThreadReplies((prev) => {
      const existing = prev[parentId] || [];
      if (existing.some((r) => r.id === reply.id)) return prev;
      return { ...prev, [parentId]: [...existing, reply] };
    });
  }, []);

  /** Replies sent while the connection was down are never replayed: read them again. */
  const refreshThreads = useCallback((isClosed: () => boolean) => {
    for (const parentId of loadedRef.current) {
      fetchReplies(parentId)
        .then((list) => {
          if (isClosed()) return;
          setThreadReplies((prev) => ({ ...prev, [parentId]: list }));
        })
        .catch(() => {
          // the reply count on the parent still shows that replies exist; reopening retries
        });
    }
  }, []);

  /**
   * After sending a reply: read the whole thread again. The socket event that carries the
   * parent's new count is lost if the connection is down, and nothing replays it.
   */
  const syncThread = useCallback(async (parentId: string) => {
    try {
      const list = await fetchReplies(parentId);
      setThreadReplies((prev) => {
        // a reply that arrived while the list was on its way is kept
        const newer = (prev[parentId] || []).filter(
          (r) => !list.some((l) => l.id === r.id),
        );
        return { ...prev, [parentId]: [...list, ...newer] };
      });
    } catch {
      // the reply was sent; reopening the thread reads it again
    }
  }, []);

  const loadReplies = async (messageId: string) => {
    if (loadingThreads[messageId]) return;
    setLoadingThreads((prev) => ({ ...prev, [messageId]: true }));
    try {
      const list = await fetchReplies(messageId);
      setThreadReplies((prev) => ({ ...prev, [messageId]: list }));
    } catch (err) {
      toast.error(extractServerError(err, "Failed to load replies"));
    } finally {
      setLoadingThreads((prev) => ({ ...prev, [messageId]: false }));
    }
  };

  const expandThread = useCallback((messageId: string) => {
    setExpandedThreads((prev) => ({ ...prev, [messageId]: true }));
  }, []);

  const toggleThread = async (msg: { id: string }) => {
    const nextOpen = !expandedThreads[msg.id];
    setExpandedThreads((prev) => ({ ...prev, [msg.id]: nextOpen }));
    if (nextOpen && !threadReplies[msg.id]) await loadReplies(msg.id);
  };

  const openThread = async (msg: { id: string }) => {
    if (expandedThreads[msg.id]) return;
    expandThread(msg.id);
    if (!threadReplies[msg.id]) await loadReplies(msg.id);
  };

  return {
    threadReplies,
    expandedThreads,
    loadingThreads,
    resetThreads,
    addReply,
    syncThread,
    refreshThreads,
    expandThread,
    toggleThread,
    openThread,
  };
}
