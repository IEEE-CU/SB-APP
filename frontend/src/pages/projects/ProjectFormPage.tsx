import { useEffect, useState } from "react";
import { useParams, useNavigate, Navigate } from "react-router-dom";
import { usePermissions } from "@/hooks/usePermissions";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { projectService } from "@/services/projects";
import { societyService } from "@/services/societies";
import { Button, LoadingSpinner } from "@/components/ui";
import { PageTransition, AnimatedCard } from "@/components/ui/WatermelonMotion";
import type {
  CreateProjectPayload,
  PopulatedSocietyRef,
  ProjectCategory,
  ProjectStatus,
  Society,
} from "@/types/models";
import { slugify } from "@/utils/slug";
import toast from "react-hot-toast";

const PROJECT_CATEGORIES: readonly ProjectCategory[] = [
  "TECHNICAL_PROJECT",
  "TRAVEL_GRANT",
  "SCHOLARSHIP",
  "AWARD",
];

const PROJECT_STATUSES: readonly ProjectStatus[] = [
  "PROPOSED",
  "ONGOING",
  "COMPLETED",
  "CANCELLED",
  "ANNOUNCED",
  "AWARDED",
];

const projectSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  description: z.string().trim().min(1, "Description is required"),
  societyId: z.string().optional(),
  category: z.enum([
    "TECHNICAL_PROJECT",
    "TRAVEL_GRANT",
    "SCHOLARSHIP",
    "AWARD",
  ]),
  sanctioningBody: z.string().trim().min(1, "Sanctioning body is required"),
  amountSanctioned: z.coerce
    .number()
    .min(0, "Amount sanctioned must be 0 or greater"),
  startDate: z.string().min(1, "Start date is required"),
  status: z.enum([
    "PROPOSED",
    "ONGOING",
    "COMPLETED",
    "CANCELLED",
    "ANNOUNCED",
    "AWARDED",
  ]),
});

type ProjectFormInput = z.input<typeof projectSchema>;
type ProjectForm = z.output<typeof projectSchema>;

function toDateInputValue(value?: string): string {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? ""
    : parsed.toISOString().slice(0, 10);
}

function extractSocietyId(ref?: PopulatedSocietyRef): string {
  if (!ref) return "";
  if (typeof ref === "string") return ref;
  return ref.id || ref._id || "";
}

function extractServerError(err: unknown, fallback: string): string {
  const axiosErr = err as {
    message?: string;
    response?: {
      data?: {
        message?: string;
        errors?: string[];
        error?: { message?: string };
      };
    };
  };
  const data = axiosErr?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors.join(", ");
  }
  return data?.error?.message || data?.message || axiosErr?.message || fallback;
}

export default function ProjectFormPage() {
  const { slug, id } = useParams<{ slug?: string; id?: string }>();
  const targetIdentifier = slug || id;
  const isEdit = !!targetIdentifier;

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [societies, setSocieties] = useState<Society[]>([]);
  const navigate = useNavigate();

  const { hasAccess } = usePermissions();
  const canEdit = hasAccess("projects", "write");
  const canCreate = hasAccess("projects", "create");
  const isAuthorized = isEdit ? canEdit : canCreate;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProjectFormInput, any, ProjectForm>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      status: "PROPOSED",
      category: "TECHNICAL_PROJECT",
      amountSanctioned: 0,
      sanctioningBody: "",
      startDate: "",
      description: "",
      societyId: "",
    },
  });

  useEffect(() => {
    societyService
      .getSocieties(1, 100)
      .then((res) => setSocieties(res.data.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!targetIdentifier) return;
    setLoading(true);
    projectService
      .getProjects(1, 100)
      .then((res) => {
        const found = res.data.data.find(
          (p) =>
            p.id === targetIdentifier ||
            slugify(p.title) === targetIdentifier ||
            p.slug === targetIdentifier,
        );
        const resolvedId = found ? found.id : targetIdentifier;
        setProjectId(resolvedId);

        return projectService.getProject(resolvedId).then((r) => {
          const p = r.data.data;
          const normalizedCategory: ProjectCategory =
            PROJECT_CATEGORIES.includes(p.category as ProjectCategory)
              ? (p.category as ProjectCategory)
              : "TECHNICAL_PROJECT";
          const upperStatus = String(p.status || "").toUpperCase();
          const normalizedStatus: ProjectStatus = PROJECT_STATUSES.includes(
            upperStatus as ProjectStatus,
          )
            ? (upperStatus as ProjectStatus)
            : "PROPOSED";

          reset({
            title: p.title || "",
            description: p.description || "",
            societyId: extractSocietyId(p.societyId),
            category: normalizedCategory,
            sanctioningBody: p.sanctioningBody || "",
            amountSanctioned: p.amountSanctioned ?? 0,
            startDate: toDateInputValue(p.startDate),
            status: normalizedStatus,
          });
        });
      })
      .catch((err) =>
        toast.error(extractServerError(err, "Failed to load project")),
      )
      .finally(() => setLoading(false));
  }, [targetIdentifier, reset]);

  const onSubmit = async (data: ProjectForm) => {
    setServerError(null);
    setSubmitting(true);
    const payload: CreateProjectPayload = {
      title: data.title,
      description: data.description,
      ...(data.societyId ? { societyId: data.societyId } : {}),
      category: data.category,
      sanctioningBody: data.sanctioningBody,
      amountSanctioned: Number(data.amountSanctioned),
      startDate: data.startDate,
      status: data.status,
    };

    try {
      if (isEdit && projectId) {
        await projectService.updateProject(projectId, payload);
        toast.success("Project updated");
      } else {
        await projectService.createProject(payload);
        toast.success("Project created");
      }
      navigate("/projects");
    } catch (err) {
      const message = extractServerError(err, "Failed to save project");
      setServerError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAuthorized) return <Navigate to="/projects" replace />;
  if (loading) return <LoadingSpinner />;

  return (
    <PageTransition>
      <div className="max-w-xl">
        <h1 className="text-heading-1 font-bold text-ink mb-6">
          {isEdit ? "Edit Project" : "Create New Project"}
        </h1>
        <AnimatedCard className="bg-surface/60 backdrop-blur-xl border border-white/20 dark:border-white/5 rounded-xl p-6 space-y-4 shadow-sm">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {serverError && (
              <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-body-sm text-red-600 dark:text-red-400">
                {serverError}
              </div>
            )}

            <div>
              <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
                Project Title *
              </label>
              <input
                {...register("title")}
                placeholder="e.g. AI-Powered Smart Campus Portal"
                className="w-full px-3 py-2 bg-surface/50 border border-white/20 dark:border-white/5 rounded-md text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              {errors.title && (
                <p className="text-caption text-red-500 mt-1">
                  {errors.title.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
                Society
              </label>
              <select
                {...register("societyId")}
                className="w-full px-3 py-2 bg-surface/50 border border-white/20 dark:border-white/5 rounded-md text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              >
                <option value="">Select a society</option>
                {societies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.shortName || s.name.substring(0, 4)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
                  Category *
                </label>
                <select
                  {...register("category")}
                  className="w-full px-3 py-2 bg-surface/50 border border-white/20 dark:border-white/5 rounded-md text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                >
                  <option value="TECHNICAL_PROJECT">Technical Project</option>
                  <option value="TRAVEL_GRANT">Travel Grant</option>
                  <option value="SCHOLARSHIP">Scholarship</option>
                  <option value="AWARD">Award</option>
                </select>
                {errors.category && (
                  <p className="text-caption text-red-500 mt-1">
                    {errors.category.message}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
                  Status *
                </label>
                <select
                  {...register("status")}
                  className="w-full px-3 py-2 bg-surface/50 border border-white/20 dark:border-white/5 rounded-md text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                >
                  <option value="PROPOSED">Proposed</option>
                  <option value="ONGOING">Ongoing</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                  <option value="ANNOUNCED">Announced</option>
                  <option value="AWARDED">Awarded</option>
                </select>
                {errors.status && (
                  <p className="text-caption text-red-500 mt-1">
                    {errors.status.message}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
                Sanctioning Body *
              </label>
              <input
                {...register("sanctioningBody")}
                placeholder="e.g. IEEE Region 10 / IEEE Bangalore Section"
                className="w-full px-3 py-2 bg-surface/50 border border-white/20 dark:border-white/5 rounded-md text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              {errors.sanctioningBody && (
                <p className="text-caption text-red-500 mt-1">
                  {errors.sanctioningBody.message}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
                  Amount Sanctioned *
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  {...register("amountSanctioned")}
                  placeholder="0"
                  className="w-full px-3 py-2 bg-surface/50 border border-white/20 dark:border-white/5 rounded-md text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
                {errors.amountSanctioned && (
                  <p className="text-caption text-red-500 mt-1">
                    {errors.amountSanctioned.message}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
                  Start Date *
                </label>
                <input
                  type="date"
                  {...register("startDate")}
                  className="w-full px-3 py-2 bg-surface/50 border border-white/20 dark:border-white/5 rounded-md text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
                {errors.startDate && (
                  <p className="text-caption text-red-500 mt-1">
                    {errors.startDate.message}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
                Description *
              </label>
              <textarea
                {...register("description")}
                rows={4}
                placeholder="Overview of project goals, features, and target outcomes..."
                className="w-full px-3 py-2 bg-surface/50 border border-white/20 dark:border-white/5 rounded-md text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              {errors.description && (
                <p className="text-caption text-red-500 mt-1">
                  {errors.description.message}
                </p>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              <Button type="submit" loading={submitting}>
                {isEdit ? "Update Project" : "Save Project"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => navigate("/projects")}
              >
                Cancel
              </Button>
            </div>
          </form>
        </AnimatedCard>
      </div>
    </PageTransition>
  );
}
