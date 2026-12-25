import { useProjectList } from "@/queries/lists";
import { projectService } from "@/services/projects";
import { usePrefetchDetail } from "@/queries/useSeed";
import { listView } from "@/queries/listView";
import { useNavigate } from "react-router-dom";
import { FolderKanban, Plus } from "lucide-react";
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
import type { Project } from "@/types/models";

function sortValue(p: Project, key: string): string | number {
  if (key === "startDate")
    return new Date(p.startDate || p.createdAt || 0).getTime();
  if (key === "amountSanctioned") return Number(p.amountSanctioned || 0);
  return fieldText(p, key);
}

const matches = (p: Project, q: string) =>
  p.title.toLowerCase().includes(q) ||
  (p.description || "").toLowerCase().includes(q) ||
  (p.sanctioningBody || "").toLowerCase().includes(q) ||
  (p.category || "").toLowerCase().includes(q);

export default function ProjectListPage() {
  const { page, limit, goToPage } = usePagination();
  const navigate = useNavigate();

  const listQuery = useProjectList(page, limit);
  const warm = usePrefetchDetail("projects", (id, signal) =>
    projectService.getProject(id, signal).then((res) => res.data),
  );
  const {
    rows: allData,
    meta,
    loading,
    stale,
    error,
    reload,
  } = listView(listQuery, page, limit, "Failed to load projects.");

  const {
    data,
    searchQuery,
    setSearchQuery,
    sortKey,
    sortDirection,
    handleSort,
  } = useListTable(allData, {
    initialKey: "startDate",
    initialDirection: "desc",
    sortValue,
    matches,
  });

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
      hideOnMobile: true,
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
      hideOnMobile: true,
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
        <ListError message={error} onRetry={reload} />
      ) : (
        <DataTable
          columns={columns}
          data={data}
          loading={loading}
          stale={stale}
          onRowHover={(item: { id: string }) => warm(item.id)}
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
            />
          }
        />
      )}

      <Pagination meta={meta} onPageChange={goToPage} />
    </div>
  );
}
