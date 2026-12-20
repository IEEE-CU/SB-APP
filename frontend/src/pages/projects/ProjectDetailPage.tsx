import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Building2,
  Calendar,
  ExternalLink,
  FolderKanban,
  Github,
  IndianRupee,
} from "lucide-react";
import toast from "react-hot-toast";
import { projectService } from "@/services/projects";
import { useProjectList, useProjectDetail } from "@/queries/lists";
import { detailView, resolveTargetId } from "@/queries/detailView";
import { useCachedRow } from "@/queries/useSeed";
import { useWrite } from "@/queries/useWrite";
import type { Project } from "@/types/models";
import { Badge, Button, ConfirmModal } from "@/components/ui";
import { DetailPageLayout } from "@/components/layout/PageLayouts";
import PermissionGate from "@/components/PermissionGate";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { slugify } from "@/utils/slug";
import {
  extractServerError,
  extractSocietyName,
  formatDate,
  formatStatus,
  statusBadgeVariant,
} from "@/lib/format";
import { safeExternalUrl } from "@/lib/safeUrl";

export default function ProjectDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const matches = (p: Project, s: string) =>
    p.id === s || slugify(p.title) === s || p.slug === s;
  // A row in any cached list (the one the user just clicked in) skips the wait for the 100-row list.
  const cached = useCachedRow<Project>(
    "projects",
    (p) => !!slug && matches(p, slug),
    slug,
  );
  const list = useProjectList(1, 100, { enabled: !cached });
  const detail = useProjectDetail(
    resolveTargetId(slug, list, matches, cached),
    cached,
  );
  const {
    item: project,
    loading,
    status: loadStatus,
    error,
    reload: loadProject,
  } = detailView(slug, list, detail, "Failed to load project.", {
    listNeeded: !cached,
  });
  useBreadcrumbLabel(slug, project?.title, "Project");
  const remove = useWrite(
    "projects",
    (id: string) => projectService.deleteProject(id),
    { leavesPage: true },
  );

  const handleDelete = async () => {
    if (!project) return;
    setDeleting(true);
    try {
      await remove.mutateAsync(project.id);
      toast.success("Project deleted");
      setConfirmDeleteOpen(false);
      void navigate("/projects");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to delete project"));
    } finally {
      setDeleting(false);
    }
  };

  const societyLabel = project
    ? extractSocietyName(project.societyId, project.societyName)
    : "";
  const safeGithubUrl = project?.githubUrl
    ? safeExternalUrl(project.githubUrl)
    : null;
  const safeDemoUrl = project?.demoUrl
    ? safeExternalUrl(project.demoUrl)
    : null;

  return (
    <>
      <DetailPageLayout
        backTo="/projects"
        backLabel="Back to projects"
        title={project?.title || "Project"}
        fallbackTitle="Project"
        loading={loading}
        forbidden={loadStatus === "forbidden"}
        notFound={
          loadStatus === "not-found" || (!loading && !error && !project)
        }
        notFoundTitle="Project not found"
        notFoundMessage="This project does not exist or is not accessible in your unit."
        error={loadStatus === "error" ? error : null}
        onRetry={loadProject}
        actions={
          project && (
            <div className="flex flex-wrap items-center gap-2">
              <PermissionGate module="projects" action="write">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    navigate(
                      `/projects/${project.slug || slugify(project.title)}/edit`,
                    )
                  }
                >
                  Edit
                </Button>
              </PermissionGate>
              <PermissionGate module="projects" action="delete">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  Delete
                </Button>
              </PermissionGate>
            </div>
          )
        }
        sidePanel={
          project && (
            <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-3">
              <h2 className="text-section text-ink">Details</h2>
              <dl className="flex flex-col gap-2 text-body-sm">
                <div className="flex justify-between items-center gap-2">
                  <dt className="text-ink-muted">Status</dt>
                  <dd>
                    <Badge variant={statusBadgeVariant(project.status)}>
                      <span className="capitalize">
                        {formatStatus(project.status)}
                      </span>
                    </Badge>
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Society</dt>
                  <dd className="text-ink font-medium text-right">
                    {societyLabel || "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Created</dt>
                  <dd className="text-ink-secondary text-right tabular-nums">
                    {formatDate(project.createdAt)}
                  </dd>
                </div>
              </dl>

              {(safeGithubUrl || safeDemoUrl) && (
                <div className="pt-3 border-t border-hairline flex flex-col gap-2">
                  {safeGithubUrl && (
                    <a
                      href={safeGithubUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md border border-hairline bg-surface hover:bg-surface-hover text-body-sm font-medium text-ink"
                    >
                      <Github size={14} />
                      <span>Repository</span>
                    </a>
                  )}
                  {safeDemoUrl && (
                    <a
                      href={safeDemoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md bg-primary text-white hover:bg-primary-active text-body-sm font-medium"
                    >
                      <ExternalLink size={14} />
                      <span>Live demo</span>
                    </a>
                  )}
                </div>
              )}
            </section>
          )
        }
      >
        {project && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="border border-hairline rounded-md bg-surface p-3.5 flex items-start gap-2.5">
                <FolderKanban
                  size={16}
                  className="text-primary mt-0.5 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-caption text-ink-muted">Category</p>
                  <p className="text-body-sm font-medium text-ink capitalize truncate">
                    {formatStatus(project.category)}
                  </p>
                </div>
              </div>

              <div className="border border-hairline rounded-md bg-surface p-3.5 flex items-start gap-2.5">
                <Building2 size={16} className="text-primary mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-caption text-ink-muted">
                    Sanctioning body
                  </p>
                  <p className="text-body-sm font-medium text-ink truncate">
                    {project.sanctioningBody || "—"}
                  </p>
                </div>
              </div>

              <div className="border border-hairline rounded-md bg-surface p-3.5 flex items-start gap-2.5">
                <IndianRupee
                  size={16}
                  className="text-primary mt-0.5 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-caption text-ink-muted">
                    Amount sanctioned
                  </p>
                  <p className="text-body-sm font-medium text-ink tabular-nums">
                    {project.amountSanctioned !== undefined
                      ? `₹${Number(project.amountSanctioned).toLocaleString()}`
                      : "—"}
                  </p>
                </div>
              </div>

              <div className="border border-hairline rounded-md bg-surface p-3.5 flex items-start gap-2.5">
                <Calendar size={16} className="text-primary mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-caption text-ink-muted">Start date</p>
                  <p className="text-body-sm font-medium text-ink tabular-nums">
                    {formatDate(project.startDate || project.createdAt)}
                  </p>
                </div>
              </div>
            </div>

            <section className="border border-hairline rounded-md bg-surface p-5">
              <h2 className="text-section text-ink mb-2">Description</h2>
              <p className="text-body-sm text-ink-secondary leading-relaxed whitespace-pre-line">
                {project.description || "No description provided."}
              </p>
            </section>
          </>
        )}
      </DetailPageLayout>

      {project && (
        <ConfirmModal
          isOpen={confirmDeleteOpen}
          onClose={() => setConfirmDeleteOpen(false)}
          onConfirm={handleDelete}
          title="Delete project"
          description={`Delete "${project.title}"? This action cannot be undone.`}
          confirmLabel="Delete"
          loading={deleting}
        />
      )}
    </>
  );
}
