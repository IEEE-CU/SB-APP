import { useCallback, useState, useMemo } from "react";
import { useEventList } from "@/queries/lists";
import { eventService } from "@/services/events";
import { usePrefetchDetail } from "@/queries/useSeed";
import { listView } from "@/queries/listView";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Calendar, Plus } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  Pagination,
  SearchInput,
} from "@/components/ui";
import type { Column } from "@/components/ui/DataTable";
import PermissionGate from "@/components/PermissionGate";
import { usePagination } from "@/hooks/usePagination";
import { slugify } from "@/utils/slug";
import { formatDate, formatStatus, statusBadgeVariant } from "@/lib/format";
import type { Event } from "@/types/models";

export default function EventListPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<string>("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const { page, limit, goToPage } = usePagination();
  const navigate = useNavigate();

  const sortData = useCallback(
    (list: Event[], key: string, dir: "asc" | "desc") => {
      return [...list].sort((a, b) => {
        let valA: string | number = "";
        let valB: string | number = "";

        if (key === "date") {
          valA = new Date(a.date || 0).getTime();
          valB = new Date(b.date || 0).getTime();
        } else if (key === "venue") {
          valA = a.venue || a.location || "";
          valB = b.venue || b.location || "";
        } else if (key === "eventType") {
          valA = a.eventType || a.type || "";
          valB = b.eventType || b.type || "";
        } else {
          valA = String((a as unknown as Record<string, unknown>)[key] ?? "");
          valB = String((b as unknown as Record<string, unknown>)[key] ?? "");
        }

        if (typeof valA === "string" && typeof valB === "string") {
          return dir === "asc"
            ? valA.localeCompare(valB)
            : valB.localeCompare(valA);
        }
        return dir === "asc" ? (valA > valB ? 1 : -1) : valA < valB ? 1 : -1;
      });
    },
    [],
  );

  const listQuery = useEventList(page, limit);
  const warm = usePrefetchDetail("events", (id, signal) =>
    eventService.getEvent(id, signal).then((res) => res.data),
  );
  const {
    rows: allData,
    meta,
    loading,
    stale,
    error,
    reload,
  } = listView(listQuery, page, limit, "Failed to load events.");

  const data = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? allData.filter(
          (e) =>
            e.title.toLowerCase().includes(q) ||
            (e.venue || e.location || "").toLowerCase().includes(q) ||
            (e.eventType || e.type || "").toLowerCase().includes(q),
        )
      : allData;
    return sortData(filtered, sortKey, sortDirection);
  }, [allData, searchQuery, sortKey, sortDirection, sortData]);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  };

  const columns: Column[] = [
    {
      key: "title",
      header: "Title",
      sortable: true,
      render: (item: Event) => (
        <span className="font-medium text-ink">{item.title}</span>
      ),
    },
    {
      key: "eventType",
      header: "Type",
      sortable: true,
      hideOnMobile: true,
      render: (item: Event) => (
        <span className="text-ink-secondary">
          {item.eventType || item.type || "—"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (item: Event) => (
        <Badge variant={statusBadgeVariant(item.status)}>
          <span className="capitalize">{formatStatus(item.status)}</span>
        </Badge>
      ),
    },
    {
      key: "date",
      header: "Date",
      sortable: true,
      render: (item: Event) => (
        <span className="text-ink-muted tabular-nums">
          {formatDate(item.date)}
        </span>
      ),
    },
    {
      key: "venue",
      header: "Location",
      sortable: true,
      hideOnMobile: true,
      render: (item: Event) => (
        <span className="text-ink-secondary">
          {item.venue || item.location || "—"}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Events"
        count={loading ? undefined : meta.totalItems}
        actions={
          <div className="flex items-center gap-2">
            <div className="w-48 sm:w-64">
              <SearchInput
                onSearch={setSearchQuery}
                placeholder="Search events..."
              />
            </div>
            <PermissionGate module="events" action="write">
              <Button size="sm" onClick={() => navigate("/events/new")}>
                <Plus size={14} />
                <span>New event</span>
              </Button>
            </PermissionGate>
          </div>
        }
      />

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
      ) : (
        <DataTable
          columns={columns}
          data={data}
          loading={loading}
          stale={stale}
          onRowHover={(item: { id: string }) => warm(item.id)}
          onRowClick={(item: Event) =>
            navigate(`/events/${item.slug || slugify(item.title)}`)
          }
          sortKey={sortKey}
          sortDirection={sortDirection}
          onSort={handleSort}
          emptyState={
            <EmptyState
              className="border-0 py-8"
              icon={<Calendar size={20} />}
              title={
                searchQuery
                  ? "No events match your search"
                  : "No events scheduled"
              }
              description={
                searchQuery
                  ? "Try clearing your search query."
                  : "Branch and society events will appear here."
              }
            />
          }
        />
      )}

      <Pagination meta={meta} onPageChange={goToPage} />
    </div>
  );
}
