import { useEffect } from "react";
import { connectSocket, getSocket } from "@/lib/socket";
import { useAuthStore } from "@/store/authStore";
import { usePresenceStore, type UserStatus } from "@/store/presenceStore";

interface Presence {
  userId: string;
  status: UserStatus;
}

/**
 * Keeps the presence store current while signed in. Connecting here, not only on the chat
 * pages, is what makes someone show as online wherever they are in the app.
 */
export function usePresence() {
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    if (!token) return undefined;
    const { setStatus, replaceStatuses } = usePresenceStore.getState();
    connectSocket();
    const socket = getSocket();

    const ask = () =>
      socket.emit("presence:list", {}, (res?: { users?: Presence[] }) => {
        if (res?.users)
          replaceStatuses(
            Object.fromEntries(res.users.map((u) => [u.userId, u.status])),
          );
      });
    const update = (p: Presence) => setStatus(p.userId, p.status);
    // nothing is heard while disconnected, so nothing can be claimed
    const drop = () => replaceStatuses({});

    socket.on("connect", ask);
    socket.on("presence:update", update);
    socket.on("presence:stale", ask);
    socket.on("disconnect", drop);
    if (socket.connected) ask();

    return () => {
      socket.off("connect", ask);
      socket.off("presence:update", update);
      socket.off("presence:stale", ask);
      socket.off("disconnect", drop);
      replaceStatuses({});
    };
  }, [token]);
}
