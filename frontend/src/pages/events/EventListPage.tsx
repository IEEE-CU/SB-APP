import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Calendar, Plus } from "lucide-react";
import { eventService } from "@/services/events";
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
import { usePermissions } from "@/hooks/usePermissions";
import { usePagination } from "@/hooks/usePagination";
import { slugify } from "@/utils/slug";
import {
  extractServerError,
  formatDate,
  formatStatus,
  statusBadgeVariant,
} from "@/lib/format";
import type { Event } from "@/types/models";
import type { PaginationMeta } from "@/types/api";

export default function EventListPage() {
  const [data, setData] = useState<Event[]>([]);
  const [allData, setAllData] = useState<Event[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    totalItems: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<string>("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const { page, limit, goToPage } = usePagination();
  const navigate = useNavigate();
  const { hasAccess } = usePermissions();
  const canCreate =
    hasAccess("events", "create") || hasAccess("events", "write");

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

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await eventService.getEvents(page, limit);
      const list = res.data.data || [];
      setAllData(list);
      setMeta(
        res.data.meta ?? {
          page,
          limit,
          totalItems: list.length,
          totalPages: 1,
        },
      );
    } catch (err) {
      setError(extractServerError(err, "Failed to load events."));
    } finally {
      setLoading(false);
    }
  }, [page, limit]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? allData.filter(
          (e) =>
            e.title.toLowerCase().includes(q) ||
            (e.venue || e.location || "").toLowerCase().includes(q) ||
            (e.eventType || e.type || "").toLowerCase().includes(q),
        )
      : allData;
    setData(sortData(filtered, sortKey, sortDirection));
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
          <Button variant="secondary" size="sm" onClick={loadEvents}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={data}
          loading={loading}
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
              action={
                !searchQuery && canCreate ? (
                  <Button size="sm" onClick={() => navigate("/events/new")}>
                    New event
                  </Button>
                ) : undefined
              }
            />
          }
        />
      )}

      <Pagination meta={meta} onPageChange={goToPage} />
    </div>
  );
}
