import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Bell } from "lucide-react";
import toast from "react-hot-toast";
import {
  Button,
  ConfirmModal,
  EmptyState,
  LoadingSpinner,
  PageHeader,
  Pagination,
} from "@/components/ui";
import { useOpenNotification } from "@/hooks/useOpenNotification";
import { usePagination } from "@/hooks/usePagination";
import { extractServerError, timeAgo } from "@/lib/format";
import { listView } from "@/queries/listView";
import {
  useMarkNotifications,
  useNotificationPage,
} from "@/queries/notifications";
import {
  notificationService,
  type BulkAction,
  type NotificationFilter,
} from "@/services/notifications";

const STATUSES = [
  { value: undefined, label: "All" },
  { value: "unread", label: "Unread" },
  { value: "read", label: "Read" },
] as const;

const TYPES: Record<string, string> = {
  announcement: "Announcements",
  event: "Events",
  reminder: "Reminders",
  message: "Direct messages",
  reply: "Replies",
  assignment: "Assigned cards",
  report: "Reports",
  appointment: "Positions",
  finance: "Finance",
};

const DONE: Record<BulkAction, string> = {
  read: "marked as read",
  unread: "marked as unread",
  delete: "deleted",
};

const plural = (n: number) => `${n} notification${n === 1 ? "" : "s"}`;

export default function NotificationsPage() {
  const [status, setStatus] = useState<NotificationFilter["status"]>();
  const [type, setType] = useState("");
  const filter = useMemo<NotificationFilter>(
    () => ({ status, type: type || undefined }),
    [status, type],
  );
  const { page, limit, goToPage, reset } = usePagination();
  const query = useNotificationPage(page, limit, filter);
  const { rows, meta, loading, stale, error, reload } = listView(
    query,
    page,
    limit,
    "Failed to load notifications.",
  );
  const bulk = useMarkNotifications();
  const openNotification = useOpenNotification();

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // Everything matching the filter, not only the rows on this page: the ids as they were when
  // it was chosen. What arrives or changes to match afterwards is not part of it.
  const [all, setAll] = useState<{
    ids: ReadonlySet<string>;
    upTo: string;
  } | null>(null);
  // Counts the person's own changes to the selection, so a late "select all" is dropped.
  const choice = useRef(0);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Only rows on screen can be selected: one that was deleted or filtered out is dropped.
  const chosen = rows.filter((n) => selected.has(n.id));
  const pageSelected = rows.length > 0 && chosen.length === rows.length;
  const count = all ? all.ids.size : chosen.length;
  const isSelected = (n: { id: string }) => (all?.ids ?? selected).has(n.id);

  const clearSelection = () => {
    choice.current += 1;
    setSelected(new Set());
    setAll(null);
  };
  const changeFilter = (change: () => void) => {
    change();
    reset();
    clearSelection();
  };
  const changePage = (next: number) => {
    goToPage(next);
    clearSelection();
  };

  // Deleting the last rows of the last page leaves nothing there.
  useEffect(() => {
    if (!stale && !loading && page > meta.totalPages) goToPage(meta.totalPages);
  }, [stale, loading, page, meta.totalPages, goToPage]);

  const toggle = (id: string) => {
    choice.current += 1;
    // From "all", unticking one leaves the others on this page ticked.
    const from = all ? new Set(rows.filter(isSelected).map((n) => n.id)) : null;
    setAll(null);
    setSelected((prev) => {
      const next = new Set(from ?? prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };
  const togglePage = () => {
    choice.current += 1;
    setAll(null);
    setSelected(
      all || pageSelected ? new Set() : new Set(rows.map((n) => n.id)),
    );
  };

  const selectAll = async (upTo: string) => {
    const asked = ++choice.current;
    try {
      const res = await notificationService.ids(filter, upTo);
      if (asked === choice.current)
        setAll({ ids: new Set(res.data.data), upTo });
    } catch (err) {
      toast.error(extractServerError(err, "That did not work. Try again."));
    }
  };

  const run = async (action: BulkAction) => {
    if (!count) return;
    const ids = all ? [...all.ids] : chosen.map((n) => n.id);
    const upTo = all ? all.upTo : query.data?.asOf;
    try {
      const result = await bulk.mutateAsync({ action, ids, upTo });
      toast.success(`${plural(result.count)} ${DONE[action]}`);
      clearSelection();
    } catch (err) {
      toast.error(extractServerError(err, "That did not work. Try again."));
    } finally {
      setConfirmDelete(false);
    }
  };

  const filtered = Boolean(status || type);
  const busy = bulk.isPending || stale;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Notifications"
        count={loading ? undefined : meta.totalItems}
      />

      <div className="flex flex-wrap items-center gap-1.5">
        {STATUSES.map((s) => (
          <button
            key={s.label}
            type="button"
            aria-pressed={status === s.value}
            onClick={() => changeFilter(() => setStatus(s.value))}
            className={`h-8 px-3 rounded-md text-body-sm font-medium border ${
              status === s.value
                ? "bg-primary text-white border-primary"
                : "bg-surface text-ink-secondary border-hairline hover:bg-surface-hover hover:text-ink"
            }`}
          >
            {s.label}
          </button>
        ))}
        <select
          aria-label="Type"
          value={type}
          onChange={(e) => changeFilter(() => setType(e.target.value))}
          className="h-8 px-2 rounded-md text-body-sm bg-surface text-ink border border-hairline"
        >
          <option value="">All types</option>
          {Object.entries(TYPES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <div className="border border-hairline rounded-md bg-surface p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-body-sm text-red-600">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={reload}>
            Retry
          </Button>
        </div>
      ) : loading ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Bell size={20} />}
          title={
            filtered
              ? "No notifications match your filters"
              : "You have no notifications"
          }
          description={
            filtered
              ? "Try another status or type."
              : "Announcements, messages, reminders and approvals will appear here."
          }
        />
      ) : (
        <div className="border border-hairline rounded-md bg-surface overflow-hidden">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-h-12 px-3 py-2 border-b border-hairline">
            <label className="flex items-center gap-2.5 text-body-sm text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(all) || pageSelected}
                ref={(el) => {
                  if (el)
                    el.indeterminate =
                      !all && chosen.length > 0 && !pageSelected;
                }}
                onChange={togglePage}
                className="h-4 w-4 accent-primary"
              />
              {count ? `${count} selected` : "Select all"}
            </label>
            {pageSelected &&
              !all &&
              query.data &&
              meta.totalItems > rows.length && (
                <button
                  type="button"
                  onClick={() => void selectAll(query.data!.asOf)}
                  className="text-body-sm text-primary hover:underline"
                >
                  Select all {meta.totalItems}
                </button>
              )}
            {count > 0 && (
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void run("read")}
                >
                  Mark as read
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void run("unread")}
                >
                  Mark as unread
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete
                </Button>
              </div>
            )}
          </div>

          <ul
            aria-label="Notifications"
            className={`divide-y divide-hairline ${stale ? "opacity-60" : ""}`}
          >
            {rows.map((n) => (
              <li
                key={n.id}
                className={`flex items-start gap-2.5 px-3 hover:bg-surface-hover ${
                  isSelected(n) ? "bg-primary-soft" : ""
                }`}
              >
                <input
                  type="checkbox"
                  aria-label={`Select ${n.title}: ${n.message}`}
                  checked={isSelected(n)}
                  onChange={() => toggle(n.id)}
                  className="mt-3.5 h-4 w-4 flex-shrink-0 accent-primary"
                />
                <button
                  type="button"
                  onClick={() => void openNotification(n)}
                  className="flex-1 min-w-0 flex items-start gap-3 py-3 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-body-sm text-ink ${
                        n.isRead ? "" : "font-semibold"
                      }`}
                    >
                      {!n.isRead && <span className="sr-only">Unread: </span>}
                      {n.title}
                    </span>
                    <span className="block text-body-sm text-ink-secondary break-words">
                      {n.message}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 flex-shrink-0 pt-0.5">
                    <time
                      dateTime={n.createdAt}
                      title={new Date(n.createdAt).toLocaleString()}
                      className="text-caption text-ink-muted tabular-nums"
                    >
                      {timeAgo(n.createdAt)}
                    </time>
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-full ${n.isRead ? "" : "bg-primary"}`}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Pagination meta={meta} onPageChange={changePage} />

      <ConfirmModal
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => run("delete")}
        title={`Delete ${plural(count)}?`}
        description="They are removed for good. What they are about is not affected."
        confirmLabel="Delete"
        loading={bulk.isPending}
      />
    </div>
  );
}
