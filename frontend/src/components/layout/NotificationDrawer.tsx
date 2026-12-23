import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import {
  useLiveNotifications,
  useMarkAllNotificationsRead,
  useNotifications,
} from "@/queries/notifications";
import {
  notificationPath,
  type NotificationItem,
} from "@/queries/notificationCache";
import { useOpenNotification } from "@/hooks/useOpenNotification";
import { timeAgo } from "@/lib/format";

/** The bell in the header: unread badge, the list, and the live connection behind both. */
export default function NotificationDrawer() {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const openNotification = useOpenNotification();
  const { data, isError, refetch } = useNotifications();
  const markAllRead = useMarkAllNotificationsRead();
  useLiveNotifications();

  useEffect(() => {
    if (!isOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setIsOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [isOpen]);

  const notifications = data?.data ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  const open = (n: NotificationItem) => {
    if (notificationPath(n.link)) setIsOpen(false);
    void openNotification(n);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative p-1.5 rounded-md hover:bg-surface-hover text-ink-secondary"
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : "Notifications"
        }
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
      >
        <Bell size={16} />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-red-600 text-[10px] font-semibold leading-none text-white"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <section
          id={panelId}
          aria-label="Notifications"
          className="fixed inset-x-2 top-12 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-1.5 sm:w-96 bg-surface border border-hairline rounded-md shadow-popover z-50 overflow-hidden"
        >
          <div className="flex items-center justify-between px-3 py-2 border-b border-hairline">
            <h2 className="text-body-sm font-medium text-ink">Notifications</h2>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllRead.mutate()}
                className="text-caption text-primary hover:underline"
              >
                Mark all as read
              </button>
            )}
          </div>

          {data ? (
            notifications.length === 0 ? (
              <p className="px-3 py-6 text-center text-body-sm text-ink-muted">
                You have no notifications.
              </p>
            ) : (
              <ul className="max-h-[60vh] sm:max-h-96 overflow-y-auto divide-y divide-hairline">
                {notifications.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => open(n)}
                      className="w-full flex gap-2.5 px-3 py-2.5 text-left hover:bg-surface-hover"
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-2 w-2 rounded-full flex-shrink-0 ${
                          n.isRead ? "" : "bg-primary"
                        }`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span
                            className={`text-body-sm truncate text-ink ${
                              n.isRead ? "" : "font-medium"
                            }`}
                          >
                            {!n.isRead && (
                              <span className="sr-only">Unread: </span>
                            )}
                            {n.title}
                          </span>
                          <time
                            dateTime={n.createdAt}
                            title={new Date(n.createdAt).toLocaleString()}
                            className="text-caption text-ink-muted flex-shrink-0"
                          >
                            {timeAgo(n.createdAt)}
                          </time>
                        </span>
                        <span className="block text-caption text-ink-secondary line-clamp-2 break-words">
                          {n.message}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : isError ? (
            <div className="px-3 py-6 text-center text-body-sm text-ink-muted">
              <p>Could not load notifications.</p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="mt-1 text-primary hover:underline"
              >
                Try again
              </button>
            </div>
          ) : (
            <p className="px-3 py-6 text-center text-body-sm text-ink-muted">
              Loading...
            </p>
          )}
          <Link
            to="/notifications"
            onClick={() => setIsOpen(false)}
            className="block px-3 py-2 text-center text-body-sm text-primary border-t border-hairline hover:bg-surface-hover"
          >
            See all notifications
          </Link>
        </section>
      )}
    </div>
  );
}
