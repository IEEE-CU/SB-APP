import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { projectService } from "@/services/projects";
import { societyService } from "@/services/societies";
import {
  Button,
  Input,
  LoadingSpinner,
  PageHeader,
  Select,
  Textarea,
} from "@/components/ui";
import { usePermissions } from "@/hooks/usePermissions";
import { slugify } from "@/utils/slug";
import {
  extractServerError,
  extractSocietyId,
  toDateInputValue,
} from "@/lib/format";
import type {
  CreateProjectPayload,
  ProjectCategory,
  ProjectStatus,
  Society,
} from "@/types/models";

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
  } = useForm<ProjectFormInput, unknown, ProjectForm>({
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
      .then((res) => setSocieties(res.data.data || []))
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

  if (!isAuthorized) return <Navigate to="/projects" replace />;
  if (loading) return <LoadingSpinner />;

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

  return (
    <div className="flex flex-col gap-5 max-w-3xl">
      <button
        type="button"
        onClick={() => navigate("/projects")}
        className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
      >
        <ArrowLeft size={15} />
        <span>Back to projects</span>
      </button>

      <PageHeader
        title={isEdit ? "Edit project" : "New project"}
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigate("/projects")}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="project-form"
              size="sm"
              loading={submitting}
            >
              {isEdit ? "Save changes" : "Create project"}
            </Button>
          </div>
        }
      />

      <form
        id="project-form"
        onSubmit={handleSubmit(onSubmit)}
        className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4"
      >
        {serverError && (
          <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-body-sm text-red-600 dark:text-red-400">
            {serverError}
          </div>
        )}

        <Input
          label="Title *"
          placeholder="e.g. Smart Campus Energy Monitor"
          error={errors.title?.message}
          {...register("title")}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Select label="Society" {...register("societyId")}>
            <option value="">Select a society</option>
            {societies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.shortName || s.name.substring(0, 4)})
              </option>
            ))}
          </Select>

          <Select
            label="Category *"
            error={errors.category?.message}
            {...register("category")}
          >
            <option value="TECHNICAL_PROJECT">Technical Project</option>
            <option value="TRAVEL_GRANT">Travel Grant</option>
            <option value="SCHOLARSHIP">Scholarship</option>
            <option value="AWARD">Award</option>
          </Select>

          <Select
            label="Status *"
            error={errors.status?.message}
            {...register("status")}
          >
            <option value="PROPOSED">Proposed</option>
            <option value="ONGOING">Ongoing</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="ANNOUNCED">Announced</option>
            <option value="AWARDED">Awarded</option>
          </Select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input
            label="Sanctioning body *"
            placeholder="e.g. IEEE Region 10"
            error={errors.sanctioningBody?.message}
            {...register("sanctioningBody")}
          />
          <Input
            type="number"
            min={0}
            step="any"
            label="Amount sanctioned (₹) *"
            error={errors.amountSanctioned?.message}
            {...register("amountSanctioned")}
          />
          <Input
            type="date"
            label="Start date *"
            error={errors.startDate?.message}
            {...register("startDate")}
          />
        </div>

        <Textarea
          label="Description *"
          rows={5}
          placeholder="Overview of project goals and outcomes..."
          error={errors.description?.message}
          {...register("description")}
        />
      </form>
    </div>
  );
}
