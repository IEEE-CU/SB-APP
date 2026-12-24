import { useQuery } from "@tanstack/react-query";
import { EmptyState, LoadingSpinner } from "@/components/ui";
import { extractServerError, formatDate } from "@/lib/format";
import { queryKey } from "@/lib/queryClient";
import { useScope } from "@/queries/useScope";
import { eventService } from "@/services/events";

/** Who has registered. The server limits this to the event's own society and administrators. */
export default function Attendees({ eventId }: { eventId: string }) {
  const { scope, enabled } = useScope();
  const query = useQuery({
    queryKey: queryKey("events", scope, "registrations", eventId),
    queryFn: ({ signal }) =>
      eventService
        .getRegistrations(eventId, signal)
        .then((r) => r.data?.data ?? []),
    enabled: enabled,
  });
  const rows = query.data ?? [];

  return (
    <section className="border border-hairline rounded-md bg-surface p-5">
      <h2 className="text-section text-ink mb-3">
        Registrations{query.data ? ` (${rows.length})` : ""}
      </h2>
      {query.isLoading ? (
        <LoadingSpinner />
      ) : query.isError ? (
        <EmptyState
          className="border-0 py-6"
          title="Could not load registrations"
          description={extractServerError(query.error, "Please try again.")}
        />
      ) : !rows.length ? (
        <EmptyState className="border-0 py-6" title="No one has registered" />
      ) : (
        <ul className="divide-y divide-hairline">
          {rows.map((r) => (
            <li
              key={r.id}
              className="py-2 flex flex-wrap justify-between gap-x-3"
            >
              <span className="min-w-0">
                <span className="block text-body-sm text-ink truncate">
                  {r.user?.name ?? "Removed account"}
                </span>
                <span className="block text-caption text-ink-muted break-all">
                  {r.user?.email}
                </span>
              </span>
              <span className="text-caption text-ink-muted tabular-nums">
                {formatDate(r.registeredAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
