import { useCallback, useState, useEffect } from "react";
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
import { eventService } from "@/services/events";
import { projectService } from "@/services/projects";
import { reportService } from "@/services/reports";
import {
  Badge,
  Button,
  ConfirmModal,
  DataTable,
  EmptyState,
  StatTile,
} from "@/components/ui";
import type { Column } from "@/components/ui/DataTable";
import {
  DetailPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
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

  const [society, setSociety] = useState<Society | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [loading, setLoading] = useState(true);
  const [loadStatus, setLoadStatus] = useState<
    "ready" | "not-found" | "forbidden" | "error"
  >("ready");
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);

  useBreadcrumbLabel(slug, society?.name, "Society");

  const loadSociety = useCallback(async () => {
    if (!slug) {
      setLoadStatus("not-found");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setLoadStatus("ready");
    try {
      const listRes = await societyService.getSocieties(1, 100, isSuperAdmin);
      const found = listRes.data.data.find(
        (s) =>
          s.id === slug ||
          slugify(s.shortName || s.name) === slug ||
          slugify(s.name) === slug,
      );
      const targetId = found ? found.id : slug;
      const res = await societyService.getSociety(targetId);
      const socData = res.data.data;
      if (!socData) {
        setSociety(null);
        setLoadStatus("not-found");
        return;
      }
      setSociety(socData);

      const [evRes, prRes, rpRes] = await Promise.allSettled([
        eventService.getEvents(1, 100),
        projectService.getProjects(1, 100),
        reportService.getReports(1, 100),
      ]);

      if (evRes.status === "fulfilled") {
        setEvents(
          (evRes.value.data.data || []).filter((e) =>
            matchesSociety(e.societyId, e.societyName, socData),
          ),
        );
      }
      if (prRes.status === "fulfilled") {
        setProjects(
          (prRes.value.data.data || []).filter((p) =>
            matchesSociety(p.societyId, p.societyName, socData),
          ),
        );
      }
      if (rpRes.status === "fulfilled") {
        setReports(
          (rpRes.value.data.data || []).filter((r) =>
            matchesSociety(
              r.societyId as PopulatedSocietyRef,
              r.societyName,
              socData,
            ),
          ),
        );
      }
    } catch (err) {
      const classified = classifyLoadError(err, "Failed to load society.");
      setLoadStatus(classified.status);
      setError(classified.message);
      setSociety(null);
    } finally {
      setLoading(false);
    }
  }, [slug, isSuperAdmin]);

  useEffect(() => {
    void loadSociety();
  }, [loadSociety]);

  const handleToggleStatus = async () => {
    if (!society) return;
    setTogglingStatus(true);
    try {
      const isCurrentlyActive = society.isActive !== false;
      const res = isCurrentlyActive
        ? await societyService.retireSociety(society.id)
        : await societyService.restoreSociety(society.id);
      setSociety(res.data.data);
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
    { key: "events", label: `Events (${events.length})` },
    { key: "projects", label: `Projects (${projects.length})` },
    { key: "reports", label: `Reports (${reports.length})` },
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
                value={events.length + projects.length + reports.length}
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
