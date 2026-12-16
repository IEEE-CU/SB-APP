import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, FileText, Plus, Sparkles } from "lucide-react";
import { reportService } from "@/services/reports";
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
  extractSocietyName,
  formatDate,
  formatStatus,
  statusBadgeVariant,
} from "@/lib/format";
import type { PopulatedSocietyRef, Report } from "@/types/models";
import type { PaginationMeta } from "@/types/api";

const REPORT_TYPES = [
  { value: "all", label: "All" },
  { value: "financial", label: "Financial" },
  { value: "activity", label: "Activity" },
  { value: "general", label: "General" },
] as const;

export default function ReportListPage() {
  const [data, setData] = useState<Report[]>([]);
  const [allData, setAllData] = useState<Report[]>([]);
  const [selectedType, setSelectedType] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    totalItems: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<string>("createdAt");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const { page, limit, goToPage } = usePagination();
  const navigate = useNavigate();
  const { hasAccess } = usePermissions();
  const canCreate =
    hasAccess("reports", "create") || hasAccess("reports", "write");

  const sortData = useCallback(
    (list: Report[], key: string, dir: "asc" | "desc") => {
      return [...list].sort((a, b) => {
        let valA: string | number = "";
        let valB: string | number = "";

        if (key === "createdAt") {
          valA = new Date(a.createdAt || 0).getTime();
          valB = new Date(b.createdAt || 0).getTime();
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

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await reportService.getReports(page, limit);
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
      setError(extractServerError(err, "Failed to load reports."));
    } finally {
      setLoading(false);
    }
  }, [page, limit]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allData.filter((r) => {
      const matchesType = selectedType === "all" || r.type === selectedType;
      if (!matchesType) return false;
      if (!q) return true;
      const socName = extractSocietyName(
        r.societyId as PopulatedSocietyRef,
        r.societyName,
      );
      return (
        r.title.toLowerCase().includes(q) ||
        (r.type || "").toLowerCase().includes(q) ||
        socName.toLowerCase().includes(q)
      );
    });
    setData(sortData(filtered, sortKey, sortDirection));
  }, [allData, selectedType, searchQuery, sortKey, sortDirection, sortData]);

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
          <div className="flex items-center gap-2">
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

      {/* Compact filter & search bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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

        <div className="w-full sm:w-64">
          <SearchInput
            onSearch={setSearchQuery}
            placeholder="Search reports..."
          />
        </div>
      </div>

      {error ? (
        <div className="border border-hairline rounded-md bg-surface p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-body-sm text-red-600">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={loadReports}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={data}
          loading={loading}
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
              action={
                !searchQuery && selectedType === "all" && canCreate ? (
                  <Button size="sm" onClick={() => navigate("/reports/new")}>
                    New report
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
