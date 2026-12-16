import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, FolderKanban, Plus } from "lucide-react";
import { projectService } from "@/services/projects";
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
import type { Project } from "@/types/models";
import type { PaginationMeta } from "@/types/api";

export default function ProjectListPage() {
  const [data, setData] = useState<Project[]>([]);
  const [allData, setAllData] = useState<Project[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    totalItems: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<string>("startDate");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const { page, limit, goToPage } = usePagination();
  const navigate = useNavigate();
  const { hasAccess } = usePermissions();
  const canCreate =
    hasAccess("projects", "create") || hasAccess("projects", "write");

  const sortData = useCallback(
    (list: Project[], key: string, dir: "asc" | "desc") => {
      return [...list].sort((a, b) => {
        let valA: string | number = "";
        let valB: string | number = "";

        if (key === "startDate") {
          valA = new Date(a.startDate || a.createdAt || 0).getTime();
          valB = new Date(b.startDate || b.createdAt || 0).getTime();
        } else if (key === "amountSanctioned") {
          valA = Number(a.amountSanctioned || 0);
          valB = Number(b.amountSanctioned || 0);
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

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await projectService.getProjects(page, limit);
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
      setError(extractServerError(err, "Failed to load projects."));
    } finally {
      setLoading(false);
    }
  }, [page, limit]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? allData.filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            (p.description || "").toLowerCase().includes(q) ||
            (p.sanctioningBody || "").toLowerCase().includes(q) ||
            (p.category || "").toLowerCase().includes(q),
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
      render: (item: Project) => (
        <span className="font-medium text-ink">{item.title}</span>
      ),
    },
    {
      key: "category",
      header: "Category",
      sortable: true,
      render: (item: Project) => (
        <span className="text-ink-secondary capitalize">
          {formatStatus(item.category)}
        </span>
      ),
    },
    {
      key: "sanctioningBody",
      header: "Sanctioning body",
      sortable: true,
      render: (item: Project) => (
        <span className="text-ink-secondary">
          {item.sanctioningBody || "—"}
        </span>
      ),
    },
    {
      key: "amountSanctioned",
      header: "Amount",
      sortable: true,
      render: (item: Project) => (
        <span className="text-ink tabular-nums">
          {item.amountSanctioned !== undefined
            ? `₹${Number(item.amountSanctioned).toLocaleString()}`
            : "—"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (item: Project) => (
        <Badge variant={statusBadgeVariant(item.status)}>
          <span className="capitalize">{formatStatus(item.status)}</span>
        </Badge>
      ),
    },
    {
      key: "startDate",
      header: "Start date",
      sortable: true,
      render: (item: Project) => (
        <span className="text-ink-muted tabular-nums">
          {formatDate(item.startDate || item.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Projects"
        count={loading ? undefined : meta.totalItems}
        actions={
          <div className="flex items-center gap-2">
            <div className="w-48 sm:w-64">
              <SearchInput
                onSearch={setSearchQuery}
                placeholder="Search projects..."
              />
            </div>
            <PermissionGate module="projects" action="write">
              <Button size="sm" onClick={() => navigate("/projects/new")}>
                <Plus size={14} />
                <span>New project</span>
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
          <Button variant="secondary" size="sm" onClick={loadProjects}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={data}
          loading={loading}
          onRowClick={(item: Project) =>
            navigate(`/projects/${item.slug || slugify(item.title)}`)
          }
          sortKey={sortKey}
          sortDirection={sortDirection}
          onSort={handleSort}
          emptyState={
            <EmptyState
              className="border-0 py-8"
              icon={<FolderKanban size={20} />}
              title={
                searchQuery
                  ? "No projects match your search"
                  : "No projects yet"
              }
              description={
                searchQuery
                  ? "Try clearing your search query."
                  : "Technical projects, grants, and awards will appear here."
              }
              action={
                !searchQuery && canCreate ? (
                  <Button size="sm" onClick={() => navigate("/projects/new")}>
                    New project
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
