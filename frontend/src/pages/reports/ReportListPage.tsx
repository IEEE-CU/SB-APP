import { useState, useMemo } from "react";
import { useReportList } from "@/queries/lists";
import { reportService } from "@/services/reports";
import { usePrefetchDetail } from "@/queries/useSeed";
import { listView } from "@/queries/listView";
import { useNavigate, useSearchParams } from "react-router-dom";
import FilterNote from "@/components/ui/FilterNote";
import { useOnUnitChange } from "@/hooks/useOnUnitChange";
import { useSocietyStore } from "@/store/societyStore";
import { FileText, Plus, Sparkles } from "lucide-react";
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
import {
  extractSocietyName,
  formatDate,
  formatStatus,
  statusBadgeVariant,
} from "@/lib/format";
import type { PopulatedSocietyRef, Report } from "@/types/models";

const REPORT_TYPES = [
  { value: "all", label: "All" },
  { value: "financial", label: "Financial" },
  { value: "activity", label: "Activity" },
  { value: "general", label: "General" },
] as const;

function sortValue(r: Report, key: string): string | number {
  if (key === "createdAt") return new Date(r.createdAt || 0).getTime();
  return fieldText(r, key);
}

const matches = (r: Report, q: string) =>
  r.title.toLowerCase().includes(q) ||
  (r.type || "").toLowerCase().includes(q) ||
  extractSocietyName(r.societyId as PopulatedSocietyRef, r.societyName)
    .toLowerCase()
    .includes(q);

export default function ReportListPage() {
  const [selectedType, setSelectedType] = useState<string>("all");

  const { page, limit, goToPage } = usePagination();
  const navigate = useNavigate();

  // set by the dashboard's figures
  const [params, setParams] = useSearchParams();
  const status = params.get("status") === "SUBMITTED" ? "SUBMITTED" : "";
  const unit = params.get("unit");
  const societies = useSocietyStore((s) => s.societies);
  const filters = {
    ...(status && { status }),
    ...(unit && { societyId: unit }),
  };

  const showAll = () => {
    goToPage(1);
    setParams({});
  };
  useOnUnitChange(() => (status || unit) && showAll());

  const listQuery = useReportList(page, limit, { filters });
  const warm = usePrefetchDetail("reports", (id, signal) =>
    reportService.getReport(id, signal).then((res) => res.data),
  );
  const {
    rows: allData,
    meta,
    loading,
    stale,
    error,
    reload,
  } = listView(listQuery, page, limit, "Failed to load reports.");

  const typedData = useMemo(
    () =>
      selectedType === "all"
        ? allData
        : allData.filter((r) => r.type === selectedType),
    [allData, selectedType],
  );
  const {
    data,
    searchQuery,
    setSearchQuery,
    sortKey,
    sortDirection,
    handleSort,
  } = useListTable(typedData, {
    initialKey: "createdAt",
    initialDirection: "desc",
    sortValue,
    matches,
  });

  const columns: Column[] = [
    {
      key: "title",
      header: "Title",
      sortable: true,
      render: (item: Report) => {
        const socName = extractSocietyName(
          item.societyId as PopulatedSocietyRef,
          item.societyName,
        );
        return (
          <div className="min-w-0">
            <span className="font-medium text-ink block truncate">
              {item.title}
            </span>
            {socName && (
              <span className="text-caption text-ink-muted block truncate">
                {socName}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: "type",
      header: "Type",
      sortable: true,
      render: (item: Report) => (
        <Badge variant="neutral">
          <span className="capitalize">{item.type || "general"}</span>
        </Badge>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (item: Report) => (
        <Badge variant={statusBadgeVariant(item.status || "DRAFT")}>
          <span className="capitalize">
            {formatStatus(item.status || "DRAFT")}
          </span>
        </Badge>
      ),
    },
    {
      key: "createdAt",
      header: "Submitted",
      sortable: true,
      render: (item: Report) => (
        <span className="text-ink-muted tabular-nums">
          {formatDate(item.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Reports"
        count={loading ? undefined : meta.totalItems}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-48 sm:w-64">
              <SearchInput
                onSearch={setSearchQuery}
                placeholder="Search reports..."
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate("/reports/ai-audit")}
            >
              <Sparkles size={14} />
              <span>AI audit</span>
            </Button>
            <PermissionGate module="reports" action="write">
              <Button size="sm" onClick={() => navigate("/reports/new")}>
                <Plus size={14} />
                <span>New report</span>
              </Button>
            </PermissionGate>
          </div>
        }
      />

      {/* Compact filter bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {REPORT_TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setSelectedType(t.value)}
            className={`h-8 px-3 rounded-md text-body-sm font-medium border whitespace-nowrap ${
              selectedType === t.value
                ? "bg-primary text-white border-primary"
                : "bg-surface text-ink-secondary border-hairline hover:bg-surface-hover hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {(status || unit) && (
        <FilterNote onClear={showAll}>
          {[
            status ? "Reports waiting for approval" : "Reports",
            societies.find((s) => s.id === unit)?.shortName,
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
          onRowClick={(item: Report) =>
            navigate(`/reports/${item.slug || slugify(item.title)}`)
          }
          sortKey={sortKey}
          sortDirection={sortDirection}
          onSort={handleSort}
          emptyState={
            <EmptyState
              className="border-0 py-8"
              icon={<FileText size={20} />}
              title={
                searchQuery || selectedType !== "all"
                  ? "No reports match your filters"
                  : "No reports submitted"
              }
              description={
                searchQuery || selectedType !== "all"
                  ? "Try clearing your search or filter."
                  : "Financial, activity, and general reports will appear here."
              }
            />
          }
        />
      )}

      <Pagination meta={meta} onPageChange={goToPage} />
    </div>
  );
}
