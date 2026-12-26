import { useNavigate } from "react-router-dom";
import { useMarkNotificationRead } from "@/queries/notifications";
import {
  notificationPath,
  type NotificationItem,
} from "@/queries/notificationCache";
import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";

/** Marks a notification as read and opens what it is about, under the unit it belongs to. */
export function useOpenNotification() {
  const navigate = useNavigate();
  const markRead = useMarkNotificationRead();

  return async (n: NotificationItem) => {
    if (!n.isRead) markRead.mutate(n.id);
    const path = notificationPath(n.link);
    if (!path) return;
    // Someone with positions in several units sees one unit at a time. People who see everything
    // only need to switch for pages that show a single unit: chat and tasks.
    const store = useSocietyStore.getState();
    const unit = store.societies.find((s) => s.id === n.societyId);
    const mustSwitch =
      !store.seesAll ||
      n.type === "message" ||
      path.startsWith("/tasks") ||
      path.startsWith("/boards/");
    if (mustSwitch && unit && unit.id !== store.activeSocietyId) {
      store.setActiveSociety(unit);
      await useAuthStore.getState().fetchPermissions();
    }
    navigate(path);
  };
}
