import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Bell, Plus } from "lucide-react";
import { announcementService } from "@/services/announcements";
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
import type { Announcement } from "@/types/models";
import type { PaginationMeta } from "@/types/api";

const PRIORITIES = [
  { value: "all", label: "All" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
] as const;

export default function AnnouncementListPage() {
  const [data, setData] = useState<Announcement[]>([]);
  const [allData, setAllData] = useState<Announcement[]>([]);
  const [selectedPriority, setSelectedPriority] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    totalItems: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { page, limit, goToPage } = usePagination();
  const navigate = useNavigate();
  const { hasAccess } = usePermissions();
  const canCreate =
    hasAccess("announcements", "create") || hasAccess("announcements", "write");

  const loadAnnouncements = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await announcementService.getAnnouncements(page, limit);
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
      setError(extractServerError(err, "Failed to load announcements."));
    } finally {
      setLoading(false);
    }
  }, [page, limit]);

  useEffect(() => {
    loadAnnouncements();
  }, [loadAnnouncements]);

  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allData.filter((a) => {
      const matchesPriority =
        selectedPriority === "all" || a.priority === selectedPriority;
      if (!matchesPriority) return false;
      if (!q) return true;
      const body =
        a.content || (a as unknown as { message?: string }).message || "";
      return (
        a.title.toLowerCase().includes(q) || body.toLowerCase().includes(q)
      );
    });
    setData(filtered);
  }, [allData, selectedPriority, searchQuery]);

  const columns: Column[] = [
    {
      key: "title",
      header: "Title",
      render: (item: Announcement) => (
        <span className="font-medium text-ink">{item.title}</span>
      ),
    },
    {
      key: "targetAudience",
      header: "Audience",
      render: (item: Announcement) => (
        <span className="text-ink-secondary capitalize">
          {formatStatus(item.targetAudience || "ALL")}
        </span>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      render: (item: Announcement) =>
        item.priority ? (
          <Badge variant={statusBadgeVariant(item.priority)}>
            <span className="capitalize">{item.priority}</span>
          </Badge>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    {
      key: "createdAt",
      header: "Posted",
      render: (item: Announcement) => (
        <span className="text-ink-muted tabular-nums">
          {formatDate(item.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Announcements"
        count={loading ? undefined : meta.totalItems}
        actions={
          <PermissionGate module="announcements" action="write">
            <Button size="sm" onClick={() => navigate("/announcements/new")}>
              <Plus size={14} />
              <span>New announcement</span>
            </Button>
          </PermissionGate>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {PRIORITIES.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => setSelectedPriority(p.value)}
              className={`h-8 px-3 rounded-md text-body-sm font-medium border whitespace-nowrap ${
                selectedPriority === p.value
                  ? "bg-primary text-white border-primary"
                  : "bg-surface text-ink-secondary border-hairline hover:bg-surface-hover hover:text-ink"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="w-full sm:w-64">
          <SearchInput
            onSearch={setSearchQuery}
            placeholder="Search announcements..."
          />
        </div>
      </div>

      {error ? (
        <div className="border border-hairline rounded-md bg-surface p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-body-sm text-red-600">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={loadAnnouncements}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={data}
          loading={loading}
          onRowClick={(item: Announcement) =>
            navigate(`/announcements/${slugify(item.title)}`)
          }
          emptyState={
            <EmptyState
              className="border-0 py-8"
              icon={<Bell size={20} />}
              title={
                searchQuery || selectedPriority !== "all"
                  ? "No announcements match your filters"
                  : "No announcements yet"
              }
              description={
                searchQuery || selectedPriority !== "all"
                  ? "Try clearing your search or filter."
                  : "Branch and society notices will appear here."
              }
              action={
                !searchQuery && selectedPriority === "all" && canCreate ? (
                  <Button
                    size="sm"
                    onClick={() => navigate("/announcements/new")}
                  >
                    New announcement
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
