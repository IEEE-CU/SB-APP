import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { societyService } from "@/services/societies";
import {
  DataTable,
  Pagination,
  SearchInput,
  Button,
  LoadingSpinner,
} from "@/components/ui";
import PermissionGate from "@/components/PermissionGate";
import { usePermissions } from "@/hooks/usePermissions";
import { usePagination } from "@/hooks/usePagination";
import { slugify } from "@/utils/slug";
import type { Society } from "@/types/models";
import type { PaginationMeta } from "@/types/api";
import {
  PageTransition,
  AnimatedBadge,
} from "@/components/ui/WatermelonMotion";
import toast from "react-hot-toast";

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

  // Sorting state
  const [sortKey, setSortKey] = useState<string>("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  const { page, limit, goToPage } = usePagination();
  const navigate = useNavigate();
  const { isSuperAdmin } = usePermissions();
  const [busyId, setBusyId] = useState<string | null>(null);

  // Helper to extract acronyms (e.g. "Aerospace and Electronic Systems Society" -> "AESS")
  const getShortName = (name: string) => {
    // Exact overrides for known names
    const lower = name.toLowerCase();
    if (lower.includes("power electronics")) return "PELS";
    if (lower.includes("women")) return "WiE";
    if (lower.includes("sight")) return "SIGHT";

    // Remove "IEEE" from the start to prevent "I" prefix
    const strippedName = name.replace(/^IEEE\s+/i, "");

    // Basic heuristic: take first letter of capitalized words, ignoring 'and', 'of', etc.
    const words = strippedName.replace(/[^a-zA-Z ]/g, "").split(" ");
    const acronym = words
      .filter(
        (w) =>
          w.length > 0 &&
          w[0] === w[0].toUpperCase() &&
          !["And", "Of", "The"].includes(w),
      )
      .map((w) => w[0])
      .join("");
    return acronym || strippedName.substring(0, 3).toUpperCase();
  };

  const sortData = (list: Society[], key: string, dir: "asc" | "desc") => {
    return [...list].sort((a: any, b: any) => {
      let valA = a[key];
      let valB = b[key];

      if (key === "members") {
        valA = a.memberIds?.length || 0;
        valB = b.memberIds?.length || 0;
      }

      if (typeof valA === "string") {
        return dir === "asc"
          ? valA.localeCompare(valB)
          : valB.localeCompare(valA);
      }
      return dir === "asc" ? (valA > valB ? 1 : -1) : valA < valB ? 1 : -1;
    });
  };

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  };

  const loadSocieties = () => {
    setLoading(true);
    societyService
      .getSocieties(page, limit, isSuperAdmin)
      .then((res) => {
        const sorted = sortData(res.data.data, sortKey, sortDirection);
        setData(sorted);
        setAllData(res.data.data);
        setMeta(res.data.meta);
      })
      .catch((err) => {
        toast.error(err?.response?.data?.message || "Failed to load societies");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadSocieties();
  }, [page, limit, isSuperAdmin]);

  useEffect(() => {
    setData((prev) => sortData(prev, sortKey, sortDirection));
  }, [sortKey, sortDirection]);

  const handleSearch = (query: string) => {
    if (!query.trim()) {
      setData(sortData(allData, sortKey, sortDirection));
      return;
    }
    const q = query.toLowerCase();
    const filtered = allData.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.description?.toLowerCase().includes(q),
    );
    setData(sortData(filtered, sortKey, sortDirection));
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
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || "Failed to update society status",
      );
    } finally {
      setBusyId(null);
    }
  };

  const columns = [
    {
      key: "shortName",
      header: "",
      sortable: false,
      render: (item: Society) => (
        <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center font-bold text-sm text-primary tracking-tight shadow-sm">
          {item.shortName || getShortName(item.name)}
        </div>
      ),
    },
    { key: "name", header: "Name", sortable: true },
    {
      key: "type",
      header: "Type",
      sortable: true,
      render: (item: Society) => (
        <span className="text-xs font-semibold capitalize text-ink-secondary">
          {(item.type || "SOCIETY").toLowerCase().replace(/_/g, " ")}
        </span>
      ),
    },
    {
      key: "description",
      header: "Description",
      sortable: true,
      render: (item: Society) => item.description || "—",
    },
    {
      key: "members",
      header: "Members",
      sortable: true,
      render: (item: Society) => String(item.memberIds?.length || 0),
    },
    ...(isSuperAdmin
      ? [
          {
            key: "isActive",
            header: "Status",
            sortable: true,
            render: (item: Society) => (
              <AnimatedBadge
                variant={item.isActive !== false ? "success" : "danger"}
              >
                {item.isActive !== false ? "Active" : "Retired"}
              </AnimatedBadge>
            ),
          },
          {
            key: "actions",
            header: "Actions",
            sortable: false,
            render: (item: Society) => (
              <div
                className="flex items-center gap-2"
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
      render: (item: Society) =>
        new Date(item.createdAt).toLocaleDateString(undefined, {
          dateStyle: "medium",
        }),
    },
  ];

  if (loading) return <LoadingSpinner />;

  return (
    <PageTransition className="max-w-7xl mx-auto flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-2">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink mb-1">
            Societies
          </h1>
          <p className="text-ink-muted text-sm font-medium">
            Manage student branches and technical chapters
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="w-full sm:w-72">
            <SearchInput
              onSearch={handleSearch}
              placeholder="Search societies..."
            />
          </div>
          <PermissionGate requireSuperAdmin>
            <Button
              onClick={() => navigate("/societies/new")}
              className="shadow-soft-1"
            >
              New Society
            </Button>
          </PermissionGate>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={data}
        onRowClick={(item) =>
          navigate(`/societies/${slugify(item.shortName || item.name)}`)
        }
        sortKey={sortKey}
        sortDirection={sortDirection}
        onSort={handleSort}
      />
      <Pagination meta={meta} onPageChange={goToPage} />
    </PageTransition>
  );
}
