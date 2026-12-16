import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  ExternalLink,
  FolderKanban,
  Github,
  IndianRupee,
} from "lucide-react";
import toast from "react-hot-toast";
import { projectService } from "@/services/projects";
import { Badge, Button, LoadingSpinner, PageHeader } from "@/components/ui";
import PermissionGate from "@/components/PermissionGate";
import { slugify } from "@/utils/slug";
import {
  extractServerError,
  extractSocietyName,
  formatDate,
  formatStatus,
  statusBadgeVariant,
} from "@/lib/format";
import type { Project } from "@/types/models";

export default function ProjectDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProject = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      const listRes = await projectService.getProjects(1, 100);
      const found = listRes.data.data.find(
        (p) => p.id === slug || slugify(p.title) === slug || p.slug === slug,
      );
      const targetId = found ? found.id : slug;
      const res = await projectService.getProject(targetId);
      setProject(res.data.data);
    } catch (err) {
      setError(extractServerError(err, "Failed to load project."));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadProject();
  }, [loadProject]);

  const handleDelete = async () => {
    if (!project) return;
    try {
      await projectService.deleteProject(project.id);
      toast.success("Project deleted");
      navigate("/projects");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to delete project"));
    }
  };

  if (loading) return <LoadingSpinner />;

  if (error || !project) {
    return (
      <div className="flex flex-col gap-4 max-w-4xl">
        <button
          type="button"
          onClick={() => navigate("/projects")}
          className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
        >
          <ArrowLeft size={15} />
          <span>Back to projects</span>
        </button>
        <div className="border border-hairline rounded-md bg-surface p-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-body-sm text-red-600">
            <AlertCircle size={16} />
            <span>{error || "Project not found."}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={loadProject}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const societyLabel = extractSocietyName(
    project.societyId,
    project.societyName,
  );

  return (
    <div className="flex flex-col gap-5 max-w-5xl">
      <button
        type="button"
        onClick={() => navigate("/projects")}
        className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
      >
        <ArrowLeft size={15} />
        <span>Back to projects</span>
      </button>

      <PageHeader
        title={project.title}
        actions={
          <div className="flex items-center gap-2">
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
              <Button variant="danger" size="sm" onClick={handleDelete}>
                Delete
              </Button>
            </PermissionGate>
          </div>
        }
      />

      {/* Metadata strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="border border-hairline rounded-md bg-surface p-3.5 flex items-start gap-2.5">
          <FolderKanban size={16} className="text-primary mt-0.5 shrink-0" />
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
            <p className="text-caption text-ink-muted">Sanctioning body</p>
            <p className="text-body-sm font-medium text-ink truncate">
              {project.sanctioningBody || "—"}
            </p>
          </div>
        </div>

        <div className="border border-hairline rounded-md bg-surface p-3.5 flex items-start gap-2.5">
          <IndianRupee size={16} className="text-primary mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-caption text-ink-muted">Amount sanctioned</p>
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

      {/* Main content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 flex flex-col gap-4">
          <section className="border border-hairline rounded-md bg-surface p-5">
            <h2 className="text-section text-ink mb-2">Description</h2>
            <p className="text-body-sm text-ink-secondary leading-relaxed whitespace-pre-line">
              {project.description || "No description provided."}
            </p>
          </section>
        </div>

        <aside className="flex flex-col gap-4">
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

            {(project.githubUrl || project.demoUrl) && (
              <div className="pt-3 border-t border-hairline flex flex-col gap-2">
                {project.githubUrl && (
                  <a
                    href={project.githubUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md border border-hairline bg-surface hover:bg-surface-hover text-body-sm font-medium text-ink"
                  >
                    <Github size={14} />
                    <span>Repository</span>
                  </a>
                )}
                {project.demoUrl && (
                  <a
                    href={project.demoUrl}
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
        </aside>
      </div>
    </div>
  );
}
