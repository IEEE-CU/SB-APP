import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Building2, Plus } from "lucide-react";
import toast from "react-hot-toast";
import { societyService } from "@/services/societies";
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
import { extractServerError, formatDate, formatStatus } from "@/lib/format";
import type { Society } from "@/types/models";
import type { PaginationMeta } from "@/types/api";

function getMemberCount(s: Society): number {
  const withMembers = s as Society & { members?: unknown[] };
  return withMembers.members?.length ?? s.memberIds?.length ?? 0;
}

function getShortName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("power electronics")) return "PELS";
  if (lower.includes("women")) return "WiE";
  if (lower.includes("sight")) return "SIGHT";
  const stripped = name.replace(/^IEEE\s+/i, "");
  const words = stripped.replace(/[^a-zA-Z ]/g, "").split(" ");
  const acronym = words
    .filter(
      (w) =>
        w.length > 0 &&
        w[0] === w[0].toUpperCase() &&
        !["And", "Of", "The"].includes(w),
    )
    .map((w) => w[0])
    .join("");
  return acronym || stripped.substring(0, 3).toUpperCase();
}

export default function SocietyListPage() {
  const [data, setData] = useState<Society[]>([]);
  const [allData, setAllData] = useState<Society[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    totalItems: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<string>("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [busyId, setBusyId] = useState<string | null>(null);

  const { page, limit, goToPage } = usePagination();
  const navigate = useNavigate();
  const { isSuperAdmin } = usePermissions();

  const sortData = useCallback(
    (list: Society[], key: string, dir: "asc" | "desc") => {
      return [...list].sort((a, b) => {
        let valA: string | number = "";
        let valB: string | number = "";

        if (key === "members") {
          valA = getMemberCount(a);
          valB = getMemberCount(b);
        } else if (key === "createdAt") {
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

  const loadSocieties = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await societyService.getSocieties(page, limit, isSuperAdmin);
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
      setError(extractServerError(err, "Failed to load societies."));
    } finally {
      setLoading(false);
    }
  }, [page, limit, isSuperAdmin]);

  useEffect(() => {
    loadSocieties();
  }, [loadSocieties]);

  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? allData.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            (s.shortName || "").toLowerCase().includes(q) ||
            (s.description || "").toLowerCase().includes(q),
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

  const handleToggleActive = async (e: React.MouseEvent, item: Society) => {
    e.stopPropagation();
    const isCurrentlyActive = item.isActive !== false;
    setBusyId(item.id);
    try {
      if (isCurrentlyActive) {
        await societyService.retireSociety(item.id);
        toast.success(`${item.name} retired`);
      } else {
        await societyService.restoreSociety(item.id);
        toast.success(`${item.name} restored`);
      }
      window.dispatchEvent(new Event("societies-updated"));
      loadSocieties();
    } catch (err) {
      toast.error(extractServerError(err, "Failed to update society status"));
    } finally {
      setBusyId(null);
    }
  };

  const columns: Column[] = [
    {
      key: "shortName",
      header: "Code",
      render: (item: Society) => (
        <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-sm bg-primary-soft text-primary text-caption font-semibold">
          {item.shortName || getShortName(item.name)}
        </span>
      ),
    },
    {
      key: "name",
      header: "Name",
      sortable: true,
      render: (item: Society) => (
        <span className="font-medium text-ink">{item.name}</span>
      ),
    },
    {
      key: "type",
      header: "Type",
      sortable: true,
      render: (item: Society) => (
        <span className="text-ink-secondary capitalize">
          {formatStatus(item.type || "SOCIETY")}
        </span>
      ),
    },
    {
      key: "members",
      header: "Members",
      sortable: true,
      render: (item: Society) => (
        <span className="text-ink tabular-nums">{getMemberCount(item)}</span>
      ),
    },
    ...(isSuperAdmin
      ? [
          {
            key: "isActive",
            header: "Status",
            sortable: true,
            render: (item: Society) => (
              <Badge variant={item.isActive !== false ? "success" : "danger"}>
                {item.isActive !== false ? "Active" : "Retired"}
              </Badge>
            ),
          },
          {
            key: "actions",
            header: "Actions",
            render: (item: Society) => (
              <div
                className="flex items-center gap-1.5"
                onClick={(e) => e.stopPropagation()}
              >
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => navigate(`/societies/${item.id}/edit`)}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busyId === item.id}
                  onClick={(e) => handleToggleActive(e, item)}
                >
                  {item.isActive !== false ? "Retire" : "Restore"}
                </Button>
              </div>
            ),
          },
        ]
      : []),
    {
      key: "createdAt",
      header: "Created",
      sortable: true,
      render: (item: Society) => (
        <span className="text-ink-muted tabular-nums">
          {formatDate(item.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Societies"
        count={loading ? undefined : meta.totalItems}
        actions={
          <div className="flex items-center gap-2">
            <div className="w-48 sm:w-64">
              <SearchInput
                onSearch={setSearchQuery}
                placeholder="Search societies..."
              />
            </div>
            <PermissionGate requireSuperAdmin>
              <Button size="sm" onClick={() => navigate("/societies/new")}>
                <Plus size={14} />
                <span>New society</span>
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
          <Button variant="secondary" size="sm" onClick={loadSocieties}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={data}
          loading={loading}
          onRowClick={(item: Society) =>
            navigate(`/societies/${slugify(item.shortName || item.name)}`)
          }
          sortKey={sortKey}
          sortDirection={sortDirection}
          onSort={handleSort}
          emptyState={
            <EmptyState
              className="border-0 py-8"
              icon={<Building2 size={20} />}
              title={
                searchQuery
                  ? "No societies match your search"
                  : "No societies yet"
              }
              description={
                searchQuery
                  ? "Try clearing your search query."
                  : "Student branch societies and chapters will appear here."
              }
              action={
                !searchQuery && isSuperAdmin ? (
                  <Button size="sm" onClick={() => navigate("/societies/new")}>
                    New society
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
