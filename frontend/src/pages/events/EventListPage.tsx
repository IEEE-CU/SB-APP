import { useEventList } from "@/queries/lists";
import { eventService } from "@/services/events";
import { usePrefetchDetail } from "@/queries/useSeed";
import { listView } from "@/queries/listView";
import { useNavigate, useSearchParams } from "react-router-dom";
import FilterNote from "@/components/ui/FilterNote";
import { useOnUnitChange } from "@/hooks/useOnUnitChange";
import { parseTerm, termLabel } from "@/lib/term";
import { useSocietyStore } from "@/store/societyStore";
import { Calendar, Plus } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  Pagination,
  SearchInput,
} from "@/components/ui";
import { fieldText, useListTable } from "@/hooks/useListTable";
import ListError from "@/components/ui/ListError";
import type { Column } from "@/components/ui/DataTable";
import PermissionGate from "@/components/PermissionGate";
import { usePagination } from "@/hooks/usePagination";
import { slugify } from "@/utils/slug";
import { formatDate, formatStatus, statusBadgeVariant } from "@/lib/format";
import type { Event } from "@/types/models";

function sortValue(e: Event, key: string): string | number {
  if (key === "date") return new Date(e.date || 0).getTime();
  if (key === "venue") return e.venue || e.location || "";
  if (key === "eventType") return e.eventType || e.type || "";
  return fieldText(e, key);
}

const matches = (e: Event, q: string) =>
  e.title.toLowerCase().includes(q) ||
  (e.venue || e.location || "").toLowerCase().includes(q) ||
  (e.eventType || e.type || "").toLowerCase().includes(q);

export default function EventListPage() {
  const { page, limit, goToPage } = usePagination();
  const navigate = useNavigate();

  // set by the dashboard's figures
  const [params, setParams] = useSearchParams();
  const held = params.get("held") === "1";
  const term = parseTerm(params.get("term"));
  const unit = params.get("unit");
  const societies = useSocietyStore((s) => s.societies);
  const filters = {
    ...(held && { held }),
    ...(term !== null && { term }),
    ...(unit && { societyId: unit }),
  };
  const narrowed = held || term !== null || !!unit;

  const showAll = () => {
    goToPage(1);
    setParams({});
  };
  useOnUnitChange(() => narrowed && showAll());

  const listQuery = useEventList(page, limit, { filters });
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

  const {
    data,
    searchQuery,
    setSearchQuery,
    sortKey,
    sortDirection,
    handleSort,
  } = useListTable(allData, {
    initialKey: "date",
    initialDirection: "desc",
    sortValue,
    matches,
  });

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

      {narrowed && (
        <FilterNote onClear={showAll}>
          {[
            held ? "Events held" : "Events",
            societies.find((s) => s.id === unit)?.shortName,
            term !== null && termLabel(term),
          ]
            .filter(Boolean)
            .join(" · ")}
        </FilterNote>
      )}

      {error ? (
        <ListError message={error} onRetry={reload} />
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
