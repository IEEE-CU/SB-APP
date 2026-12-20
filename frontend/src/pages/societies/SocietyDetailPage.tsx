import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Calendar,
  FileText,
  FolderKanban,
  Globe,
  IndianRupee,
  Users,
  Wallet,
} from "lucide-react";
import toast from "react-hot-toast";
import { societyService } from "@/services/societies";
import {
  useEventList,
  useProjectList,
  useReportList,
  useSocietyDetail,
  useSocietyList,
} from "@/queries/lists";
import { detailView, resolveTargetId } from "@/queries/detailView";
import { useWrite } from "@/queries/useWrite";
import {
  Badge,
  Button,
  ConfirmModal,
  DataTable,
  EmptyState,
  StatTile,
} from "@/components/ui";
import type { Column } from "@/components/ui/DataTable";
import { DetailPageLayout } from "@/components/layout/PageLayouts";
import PermissionGate from "@/components/PermissionGate";
import { usePermissions } from "@/hooks/usePermissions";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { slugify } from "@/utils/slug";
import {
  extractServerError,
  extractSocietyId,
  extractSocietyName,
  formatDate,
  formatStatus,
  statusBadgeVariant,
} from "@/lib/format";
import { safeExternalUrl } from "@/lib/safeUrl";
import type {
  Event,
  PopulatedSocietyRef,
  Project,
  Report,
  Society,
} from "@/types/models";

type TabKey = "overview" | "events" | "projects" | "reports" | "bearings";

function matchesSociety(
  itemSocietyId: PopulatedSocietyRef | undefined,
  itemSocietyName: string | undefined,
  society: Society,
): boolean {
  const extractedId = extractSocietyId(itemSocietyId);
  if (extractedId && extractedId === society.id) return true;
  const extractedName = extractSocietyName(itemSocietyId, itemSocietyName);
  return (
    !!extractedName &&
    extractedName.toLowerCase() === society.name.toLowerCase()
  );
}

export default function SocietyDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { isSuperAdmin } = usePermissions();

  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const list = useSocietyList(1, 100, isSuperAdmin);
  const detail = useSocietyDetail(
    resolveTargetId(
      slug,
      list,
      (s, key) =>
        s.id === key ||
        slugify(s.shortName || s.name) === key ||
        slugify(s.name) === key,
    ),
  );
  const {
    item: society,
    loading,
    status: loadStatus,
    error,
    reload: loadSociety,
  } = detailView(slug, list, detail, "Failed to load society.");
  useBreadcrumbLabel(slug, society?.name, "Society");

  // Related records are read from the shared list queries; a failed list just shows none.
  const eventsRead = useEventList(1, 100);
  const projectsRead = useProjectList(1, 100);
  const reportsRead = useReportList(1, 100);
  const eventRows = eventsRead.data?.data;
  const projectRows = projectsRead.data?.data;
  const reportRows = reportsRead.data?.data;
  // Until a read answers, its table shows loading and its count is not shown as zero.
  const eventsLoading = eventsRead.isLoading;
  const projectsLoading = projectsRead.isLoading;
  const reportsLoading = reportsRead.isLoading;
  const countLabel = (name: string, n: number, pending: boolean) =>
    pending ? name : `${name} (${n})`;
  const events = useMemo(
    () =>
      society
        ? (eventRows ?? []).filter((e) =>
            matchesSociety(e.societyId, e.societyName, society),
          )
        : [],
    [eventRows, society],
  );
  const projects = useMemo(
    () =>
      society
        ? (projectRows ?? []).filter((p) =>
            matchesSociety(p.societyId, p.societyName, society),
          )
        : [],
    [projectRows, society],
  );
  const reports = useMemo(
    () =>
      society
        ? (reportRows ?? []).filter((r) =>
            matchesSociety(
              r.societyId as PopulatedSocietyRef,
              r.societyName,
              society,
            ),
          )
        : [],
    [reportRows, society],
  );
  const toggleStatus = useWrite(
    "societies",
    ({ id, retire }: { id: string; retire: boolean }) =>
      retire
        ? societyService.retireSociety(id)
        : societyService.restoreSociety(id),
  );

  const handleToggleStatus = async () => {
    if (!society) return;
    setTogglingStatus(true);
    try {
      const isCurrentlyActive = society.isActive !== false;
      await toggleStatus.mutateAsync({
        id: society.id,
        retire: isCurrentlyActive,
      });
      window.dispatchEvent(new Event("societies-updated"));
      toast.success(
        isCurrentlyActive
          ? `${society.name} retired`
          : `${society.name} restored`,
      );
      setConfirmOpen(false);
    } catch (err) {
      toast.error(extractServerError(err, "Failed to update society status"));
    } finally {
      setTogglingStatus(false);
    }
  };

  const memberCount =
    (society as (Society & { members?: unknown[] }) | null)?.members?.length ??
    society?.memberIds?.length ??
    0;
  const allocatedBudget = society?.budget ?? 0;
  const currentBalance = society?.balance ?? society?.budget ?? 0;
  const safeWebsiteUrl = society?.websiteUrl
    ? safeExternalUrl(society.websiteUrl)
    : null;
  const isCurrentlyActive = society?.isActive !== false;

  const eventColumns: Column[] = [
    {
      key: "title",
      header: "Event",
      render: (e: Event) => (
        <span className="font-medium text-ink">{e.title}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (e: Event) => (
        <Badge variant={statusBadgeVariant(e.status)}>
          <span className="capitalize">{formatStatus(e.status)}</span>
        </Badge>
      ),
    },
    {
      key: "date",
      header: "Date",
      render: (e: Event) => (
        <span className="text-ink-muted tabular-nums">
          {formatDate(e.date)}
        </span>
      ),
    },
    {
      key: "venue",
      header: "Location",
      render: (e: Event) => (
        <span className="text-ink-secondary">
          {e.venue || e.location || "—"}
        </span>
      ),
    },
  ];

  const projectColumns: Column[] = [
    {
      key: "title",
      header: "Project",
      render: (p: Project) => (
        <span className="font-medium text-ink">{p.title}</span>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (p: Project) => (
        <span className="text-ink-secondary capitalize">
          {formatStatus(p.category)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (p: Project) => (
        <Badge variant={statusBadgeVariant(p.status)}>
          <span className="capitalize">{formatStatus(p.status)}</span>
        </Badge>
      ),
    },
    {
      key: "startDate",
      header: "Started",
      render: (p: Project) => (
        <span className="text-ink-muted tabular-nums">
          {formatDate(p.startDate || p.createdAt)}
        </span>
      ),
    },
  ];

  const reportColumns: Column[] = [
    {
      key: "title",
      header: "Report",
      render: (r: Report) => (
        <span className="font-medium text-ink">{r.title}</span>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (r: Report) => (
        <Badge variant="neutral">
          <span className="capitalize">{r.type || "general"}</span>
        </Badge>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r: Report) => (
        <Badge variant={statusBadgeVariant(r.status || "DRAFT")}>
          <span className="capitalize">
            {formatStatus(r.status || "DRAFT")}
          </span>
        </Badge>
      ),
    },
    {
      key: "createdAt",
      header: "Submitted",
      render: (r: Report) => (
        <span className="text-ink-muted tabular-nums">
          {formatDate(r.createdAt)}
        </span>
      ),
    },
  ];

  const tabs: { key: TabKey; label: string }[] = [
    { key: "overview", label: "Overview" },
    {
      key: "events",
      label: countLabel("Events", events.length, eventsLoading),
    },
    {
      key: "projects",
      label: countLabel("Projects", projects.length, projectsLoading),
    },
    {
      key: "reports",
      label: countLabel("Reports", reports.length, reportsLoading),
    },
    {
      key: "bearings",
      label: `Office bearers (${society?.officeBearers?.length ?? 0})`,
    },
  ];

  return (
    <>
      <DetailPageLayout
        backTo="/societies"
        backLabel="Back to societies"
        title={society?.name || "Society"}
        fallbackTitle="Society"
        subtitle={
          society
            ? society.shortName
              ? `${society.shortName} · ${formatStatus(society.type || "SOCIETY")}`
              : formatStatus(society.type || "SOCIETY")
            : undefined
        }
        loading={loading}
        forbidden={loadStatus === "forbidden"}
        notFound={
          loadStatus === "not-found" || (!loading && !error && !society)
        }
        notFoundTitle="Society not found"
        notFoundMessage="This society does not exist or may have been retired."
        error={loadStatus === "error" ? error : null}
        onRetry={loadSociety}
        actions={
          society && (
            <div className="flex flex-wrap items-center gap-2">
              {society.isActive === false && (
                <Badge variant="danger">Retired</Badge>
              )}
              {safeWebsiteUrl && (
                <a
                  href={safeWebsiteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-hairline bg-surface hover:bg-surface-hover text-caption font-medium text-ink"
                >
                  <Globe size={13} />
                  <span>Website</span>
                </a>
              )}
              <PermissionGate requireSuperAdmin>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => navigate(`/societies/${society.id}/edit`)}
                >
                  Edit
                </Button>
                <Button
                  variant={isCurrentlyActive ? "danger" : "secondary"}
                  size="sm"
                  onClick={() => setConfirmOpen(true)}
                >
                  {isCurrentlyActive ? "Retire" : "Restore"}
                </Button>
              </PermissionGate>
            </div>
          )
        }
        sidePanel={
          society && (
            <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-3">
              <h2 className="text-section text-ink">Summary</h2>
              <dl className="flex flex-col gap-2 text-body-sm">
                <div className="flex justify-between items-center gap-2">
                  <dt className="text-ink-muted">Status</dt>
                  <dd>
                    <Badge variant={isCurrentlyActive ? "success" : "danger"}>
                      {isCurrentlyActive ? "Active" : "Retired"}
                    </Badge>
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Short code</dt>
                  <dd className="text-ink font-medium text-right">
                    {society.shortName || "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Type</dt>
                  <dd className="text-ink capitalize text-right">
                    {formatStatus(society.type || "SOCIETY")}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Created</dt>
                  <dd className="text-ink-secondary tabular-nums text-right">
                    {formatDate(society.createdAt)}
                  </dd>
                </div>
              </dl>
            </section>
          )
        }
      >
        {society && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatTile
                label="Members"
                value={memberCount}
                icon={<Users size={16} />}
              />
              <StatTile
                label="Allocated budget"
                value={`₹${allocatedBudget.toLocaleString()}`}
                icon={<IndianRupee size={16} />}
              />
              <StatTile
                label="Current balance"
                value={`₹${currentBalance.toLocaleString()}`}
                icon={<Wallet size={16} />}
              />
              <StatTile
                label="Linked activities"
                value={
                  eventsLoading || projectsLoading || reportsLoading
                    ? "…"
                    : events.length + projects.length + reports.length
                }
                icon={<Calendar size={16} />}
              />
            </div>

            <div className="flex items-center gap-1 border-b border-hairline overflow-x-auto no-scrollbar">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`px-3 py-2 text-body-sm font-medium border-b-2 whitespace-nowrap -mb-px ${
                    activeTab === tab.key
                      ? "border-primary text-primary"
                      : "border-transparent text-ink-muted hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab === "overview" && (
              <section className="border border-hairline rounded-md bg-surface p-5">
                <h2 className="text-section text-ink mb-2">About</h2>
                <p className="text-body-sm text-ink-secondary leading-relaxed whitespace-pre-line">
                  {society.description || "No description provided."}
                </p>
              </section>
            )}

            {activeTab === "events" && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-section text-ink">Events</h2>
                  <PermissionGate module="events" action="write">
                    <Button size="sm" onClick={() => navigate("/events/new")}>
                      New event
                    </Button>
                  </PermissionGate>
                </div>
                <DataTable
                  columns={eventColumns}
                  data={events}
                  loading={eventsLoading}
                  onRowClick={(e: Event) =>
                    navigate(`/events/${e.slug || slugify(e.title)}`)
                  }
                  emptyState={
                    <EmptyState
                      className="border-0 py-8"
                      icon={<Calendar size={20} />}
                      title="No events for this society"
                      description="Events associated with this society will appear here."
                    />
                  }
                />
              </div>
            )}

            {activeTab === "projects" && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-section text-ink">Projects</h2>
                  <PermissionGate module="projects" action="write">
                    <Button size="sm" onClick={() => navigate("/projects/new")}>
                      New project
                    </Button>
                  </PermissionGate>
                </div>
                <DataTable
                  columns={projectColumns}
                  data={projects}
                  loading={projectsLoading}
                  onRowClick={(p: Project) =>
                    navigate(`/projects/${p.slug || slugify(p.title)}`)
                  }
                  emptyState={
                    <EmptyState
                      className="border-0 py-8"
                      icon={<FolderKanban size={20} />}
                      title="No projects for this society"
                      description="Projects associated with this society will appear here."
                    />
                  }
                />
              </div>
            )}

            {activeTab === "reports" && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-section text-ink">Reports</h2>
                  <PermissionGate module="reports" action="write">
                    <Button size="sm" onClick={() => navigate("/reports/new")}>
                      New report
                    </Button>
                  </PermissionGate>
                </div>
                <DataTable
                  columns={reportColumns}
                  data={reports}
                  loading={reportsLoading}
                  onRowClick={(r: Report) =>
                    navigate(`/reports/${r.slug || slugify(r.title)}`)
                  }
                  emptyState={
                    <EmptyState
                      className="border-0 py-8"
                      icon={<FileText size={20} />}
                      title="No reports for this society"
                      description="Reports submitted for this society will appear here."
                    />
                  }
                />
              </div>
            )}

            {activeTab === "bearings" && (
              <section className="border border-hairline rounded-md bg-surface p-5">
                <h2 className="text-section text-ink mb-3">Office bearers</h2>
                {society.officeBearers && society.officeBearers.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {society.officeBearers.map((ob, i) => (
                      <div
                        key={i}
                        className="p-3.5 rounded-md border border-hairline bg-canvas-soft flex items-start gap-3"
                      >
                        <div className="w-8 h-8 rounded-md bg-primary-soft text-primary font-semibold text-body-sm flex items-center justify-center shrink-0">
                          {ob.name?.[0] || "O"}
                        </div>
                        <div className="min-w-0">
                          <p className="text-body-sm font-medium text-ink truncate">
                            {ob.name}
                          </p>
                          <p className="text-caption text-primary truncate">
                            {ob.position}
                          </p>
                          {ob.email && (
                            <p className="text-caption text-ink-muted truncate mt-0.5">
                              {ob.email}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    className="border-0 py-6"
                    icon={<Users size={20} />}
                    title="No office bearers listed"
                    description="Office bearers for this society have not been added yet."
                  />
                )}
              </section>
            )}
          </>
        )}
      </DetailPageLayout>

      {society && (
        <ConfirmModal
          isOpen={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={handleToggleStatus}
          title={isCurrentlyActive ? "Retire society" : "Restore society"}
          description={
            isCurrentlyActive
              ? `Retire ${society.name}? It will be hidden from active unit lists until restored.`
              : `Restore ${society.name} to active unit lists?`
          }
          confirmLabel={isCurrentlyActive ? "Retire" : "Restore"}
          variant={isCurrentlyActive ? "danger" : "primary"}
          loading={togglingStatus}
        />
      )}
    </>
  );
}
