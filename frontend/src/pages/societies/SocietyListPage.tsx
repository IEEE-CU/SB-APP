import { useRef, useState, useEffect } from "react";
import { useSocietyList } from "@/queries/lists";
import { useWrite } from "@/queries/useWrite";
import { societyService } from "@/services/societies";
import { listView } from "@/queries/listView";
import { useNavigate } from "react-router-dom";
import {
  Archive,
  Building2,
  MoreHorizontal,
  Plus,
  RotateCcw,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  Pagination,
  SearchInput,
} from "@/components/ui";
import Portal from "@/components/ui/Portal";
import { fieldText, useListTable } from "@/hooks/useListTable";
import ListError from "@/components/ui/ListError";
import type { Column } from "@/components/ui/DataTable";
import PermissionGate from "@/components/PermissionGate";
import { usePermissions } from "@/hooks/usePermissions";
import { usePagination } from "@/hooks/usePagination";
import { slugify } from "@/utils/slug";
import { extractServerError, formatDate, formatStatus } from "@/lib/format";
import type { Society } from "@/types/models";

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

function sortValue(s: Society, key: string): string | number {
  if (key === "members") return getMemberCount(s);
  if (key === "createdAt") return new Date(s.createdAt || 0).getTime();
  return fieldText(s, key);
}

const matches = (s: Society, q: string) =>
  s.name.toLowerCase().includes(q) ||
  (s.shortName || "").toLowerCase().includes(q) ||
  (s.description || "").toLowerCase().includes(q);

export default function SocietyListPage() {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<{
    id: string;
    top: number;
    left: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    const handleScroll = () => setOpenMenu(null);
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [openMenu]);

  const { page, limit, goToPage } = usePagination();
  const navigate = useNavigate();
  const { isSuperAdmin } = usePermissions();

  const listQuery = useSocietyList(page, limit, isSuperAdmin);
  const {
    rows: allData,
    meta,
    loading,
    stale,
    error,
    reload,
  } = listView(listQuery, page, limit, "Failed to load societies.");

  const {
    data,
    searchQuery,
    setSearchQuery,
    sortKey,
    sortDirection,
    handleSort,
  } = useListTable(allData, {
    initialKey: "name",
    initialDirection: "asc",
    sortValue,
    matches,
  });

  const toggleActive = useWrite(
    "societies",
    ({ id, retire }: { id: string; retire: boolean }) =>
      retire
        ? societyService.retireSociety(id)
        : societyService.restoreSociety(id),
  );

  const handleToggleActive = async (e: React.MouseEvent, item: Society) => {
    e.stopPropagation();
    const isCurrentlyActive = item.isActive !== false;
    setBusyId(item.id);
    try {
      if (isCurrentlyActive) {
        await toggleActive.mutateAsync({ id: item.id, retire: true });
        toast.success(`${item.name} retired`);
      } else {
        await toggleActive.mutateAsync({ id: item.id, retire: false });
        toast.success(`${item.name} restored`);
      }
      window.dispatchEvent(new Event("societies-updated"));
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
      hideOnMobile: true,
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
      hideOnMobile: true,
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
                role="presentation"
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
                <button
                  type="button"
                  aria-label={`More actions for ${item.name}`}
                  aria-haspopup="menu"
                  aria-expanded={openMenu?.id === item.id}
                  disabled={busyId === item.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (openMenu?.id === item.id) {
                      setOpenMenu(null);
                      return;
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    const menuWidth = 148;
                    const left = Math.max(
                      8,
                      Math.min(
                        rect.right - menuWidth,
                        window.innerWidth - menuWidth - 8,
                      ),
                    );
                    setOpenMenu({
                      id: item.id,
                      top: rect.bottom + 4,
                      left,
                    });
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-hairline bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink disabled:opacity-50"
                >
                  <MoreHorizontal size={15} />
                </button>
              </div>
            ),
          },
        ]
      : []),
    {
      key: "createdAt",
      header: "Created",
      sortable: true,
      hideOnMobile: true,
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
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-40 sm:w-64">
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
        <ListError message={error} onRetry={reload} />
      ) : (
        <DataTable
          columns={columns}
          data={data}
          loading={loading}
          stale={stale}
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
            />
          }
        />
      )}

      <Pagination meta={meta} onPageChange={goToPage} />

      {openMenu &&
        (() => {
          const target = data.find((s) => s.id === openMenu.id);
          if (!target) return null;
          const isActive = target.isActive !== false;
          return (
            <Portal>
              <div
                ref={menuRef}
                role="menu"
                style={{ top: openMenu.top, left: openMenu.left }}
                className="fixed z-50 w-[148px] rounded-md border border-hairline bg-surface p-1 shadow-popover"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={busyId === target.id}
                  onClick={(e) => {
                    setOpenMenu(null);
                    void handleToggleActive(e, target);
                  }}
                  className="flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-body-sm text-ink hover:bg-surface-hover disabled:opacity-50"
                >
                  {isActive ? (
                    <>
                      <Archive size={14} className="text-ink-muted" />
                      <span>Retire</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw size={14} className="text-ink-muted" />
                      <span>Restore</span>
                    </>
                  )}
                </button>
              </div>
            </Portal>
          );
        })()}
    </div>
  );
}
