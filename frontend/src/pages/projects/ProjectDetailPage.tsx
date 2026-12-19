import { useCallback, useEffect, useState } from "react";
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
import { Badge, Button, ConfirmModal } from "@/components/ui";
import {
  DetailPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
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
import type { Project } from "@/types/models";

export default function ProjectDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadStatus, setLoadStatus] = useState<
    "ready" | "not-found" | "forbidden" | "error"
  >("ready");
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useBreadcrumbLabel(slug, project?.title, "Project");

  const loadProject = useCallback(async () => {
    if (!slug) {
      setLoadStatus("not-found");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setLoadStatus("ready");
    try {
      const listRes = await projectService.getProjects(1, 100);
      const found = listRes.data.data.find(
        (p) => p.id === slug || slugify(p.title) === slug || p.slug === slug,
      );
      const targetId = found ? found.id : slug;
      const res = await projectService.getProject(targetId);
      if (!res.data.data) {
        setProject(null);
        setLoadStatus("not-found");
        return;
      }
      setProject(res.data.data);
    } catch (err) {
      const classified = classifyLoadError(err, "Failed to load project.");
      setLoadStatus(classified.status);
      setError(classified.message);
      setProject(null);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  const handleDelete = async () => {
    if (!project) return;
    setDeleting(true);
    try {
      await projectService.deleteProject(project.id);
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
