import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Building2,
  CalendarDays,
  CircleDot,
  FolderKanban,
  IndianRupee,
  Landmark,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { projectService } from "@/services/projects";
import { useWrite } from "@/queries/useWrite";
import { loadRecordForEdit } from "@/queries/editLoad";
import { currentScope } from "@/queries/useScope";
import { queryClient } from "@/lib/queryClient";
import {
  CreateLayout,
  DatePicker,
  SelectChip,
  DocumentTextarea,
  Property,
  PropertyInput,
  PropertyList,
  Section,
} from "@/components/ui";
import { classifyLoadError } from "@/components/layout/PageLayouts";
import { usePermissions } from "@/hooks/usePermissions";
import { useHeldSocieties } from "@/hooks/useHeldSocieties";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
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
  societyId: z.string().min(1, "Society is required"),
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
  const [loadStatus, setLoadStatus] = useState<
    "ready" | "not-found" | "forbidden" | "error"
  >("ready");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const createProject = useWrite("projects", (p: CreateProjectPayload) =>
    projectService.createProject(p),
  );
  const updateProject = useWrite(
    "projects",
    ({ id, payload }: { id: string; payload: CreateProjectPayload }) =>
      projectService.updateProject(id, payload),
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectTitle, setProjectTitle] = useState<string | null>(null);
  const navigate = useNavigate();

  const { hasAccess } = usePermissions();
  const canEdit = hasAccess("projects", "write");
  const canCreate = hasAccess("projects", "create");
  const isAuthorized = isEdit ? canEdit : canCreate;

  const { societies, defaultSocietyId, seesAll } = useHeldSocieties();

  useBreadcrumbLabel(
    targetIdentifier,
    projectTitle,
    isEdit ? "Project" : undefined,
  );

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<ProjectFormInput, unknown, ProjectForm>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      title: "",
      status: "PROPOSED",
      category: "TECHNICAL_PROJECT",
      amountSanctioned: 0,
      sanctioningBody: "",
      startDate: "",
      description: "",
      societyId: defaultSocietyId,
    },
  });

  const watchSocietyId = watch("societyId");
  const watchCategory = watch("category");
  const watchStatus = watch("status");
  const watchStartDate = watch("startDate");

  useEffect(() => {
    if (!isEdit && defaultSocietyId && !watchSocietyId) {
      setValue("societyId", defaultSocietyId);
    }
  }, [isEdit, defaultSocietyId, watchSocietyId, setValue]);

  const loadProject = useCallback(async () => {
    if (!targetIdentifier || !canEdit) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    setLoadStatus("ready");
    try {
      const { id: resolvedId, record: p } = await loadRecordForEdit({
        client: queryClient,
        resource: "projects",
        scope: currentScope(),
        slug: targetIdentifier,
        listLimit: 100,
        fetchList: (signal) =>
          projectService.getProjects(1, 100, signal).then((r) => r.data),
        fetchDetail: (id, signal) =>
          projectService.getProject(id, signal).then((r) => r.data),
        match: (p, slug) =>
          p.id === slug || slugify(p.title) === slug || p.slug === slug,
      });
      setProjectId(resolvedId);
      if (!p) {
        setLoadStatus("not-found");
        return;
      }
      setProjectTitle(p.title);
      const normalizedCategory: ProjectCategory = PROJECT_CATEGORIES.includes(
        p.category as ProjectCategory,
      )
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
        societyId: extractSocietyId(p.societyId) || defaultSocietyId,
        category: normalizedCategory,
        sanctioningBody: p.sanctioningBody || "",
        amountSanctioned: p.amountSanctioned ?? 0,
        startDate: toDateInputValue(p.startDate),
        status: normalizedStatus,
      });
    } catch (err) {
      const classified = classifyLoadError(err, "Failed to load project.");
      setLoadStatus(classified.status);
      setLoadError(classified.message);
    } finally {
      setLoading(false);
    }
  }, [targetIdentifier, canEdit, defaultSocietyId, reset]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  const onSubmit = async (data: ProjectForm) => {
    setServerError(null);
    setSubmitting(true);
    const payload: CreateProjectPayload = {
      title: data.title,
      description: data.description,
      societyId: data.societyId,
      category: data.category,
      sanctioningBody: data.sanctioningBody,
      amountSanctioned: Number(data.amountSanctioned),
      startDate: data.startDate,
      status: data.status,
    };

    try {
      if (isEdit && projectId) {
        await updateProject.mutateAsync({ id: projectId, payload });
        toast.success("Project updated");
      } else {
        await createProject.mutateAsync(payload);
        toast.success("Project created");
      }
      void navigate("/projects");
    } catch (err) {
      const message = extractServerError(err, "Failed to save project");
      setServerError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const societyOptions = societies.map((s) => ({
    value: s.id,
    label: s.shortName || s.name,
    description: s.name,
  }));

  const categoryOptions = [
    { value: "TECHNICAL_PROJECT", label: "Technical Project" },
    { value: "TRAVEL_GRANT", label: "Travel Grant" },
    { value: "SCHOLARSHIP", label: "Scholarship" },
    { value: "AWARD", label: "Award" },
  ];

  const statusOptions = [
    { value: "PROPOSED", label: "Proposed" },
    { value: "ONGOING", label: "Ongoing" },
    { value: "COMPLETED", label: "Completed" },
    { value: "CANCELLED", label: "Cancelled" },
    { value: "ANNOUNCED", label: "Announced" },
    { value: "AWARDED", label: "Awarded" },
  ];

  return (
    <CreateLayout
      backTo="/projects"
      backLabel="Projects"
      contextLabel={isEdit ? "Edit project" : "New project"}
      fallbackTitle={isEdit ? "Edit project" : "New project"}
      formId="project-form"
      onSubmit={handleSubmit(onSubmit)}
      submitLabel={isEdit ? "Save changes" : "Create project"}
      submitting={submitting}
      serverError={serverError}
      loading={loading}
      forbidden={!isAuthorized || loadStatus === "forbidden"}
      forbiddenMessage="You do not have permission to create or edit projects."
      notFound={loadStatus === "not-found"}
      notFoundTitle="Project not found"
      notFoundMessage="The requested project could not be found."
      error={loadStatus === "error" ? loadError : null}
      onRetry={loadProject}
      titleInputProps={{
        id: "project-title",
        placeholder: "Project title",
        "aria-label": "Project title",
        ...register("title"),
      }}
      titleError={errors.title?.message}
      properties={
        <PropertyList>
          <Property label="Unit" icon={<Building2 size={14} />}>
            <SelectChip
              label="Unit"
              placeholder="Select unit"
              icon={<Building2 size={13} />}
              value={watchSocietyId || ""}
              options={societyOptions}
              disabled={isEdit || (!seesAll && societies.length <= 1)}
              error={errors.societyId?.message}
              onChange={(val) =>
                setValue("societyId", val, { shouldValidate: true })
              }
            />
          </Property>
          <Property label="Category" icon={<FolderKanban size={14} />}>
            <SelectChip
              label="Category"
              icon={<FolderKanban size={13} />}
              value={watchCategory || "TECHNICAL_PROJECT"}
              options={categoryOptions}
              error={errors.category?.message}
              onChange={(val) =>
                setValue("category", val as ProjectCategory, {
                  shouldValidate: true,
                })
              }
            />
          </Property>
          <Property label="Start date *" icon={<CalendarDays size={14} />}>
            <DatePicker
              id="project-start-date"
              label="Start date"
              placeholder="Start date"
              value={watchStartDate || ""}
              clearable={false}
              error={errors.startDate?.message}
              onChange={(val) =>
                setValue("startDate", val, { shouldValidate: true })
              }
            />
          </Property>
          <Property label="Status" icon={<CircleDot size={14} />}>
            <SelectChip
              label="Status"
              icon={<CircleDot size={13} />}
              value={watchStatus || "PROPOSED"}
              options={statusOptions}
              error={errors.status?.message}
              onChange={(val) =>
                setValue("status", val as ProjectStatus, {
                  shouldValidate: true,
                })
              }
            />
          </Property>
          <Property
            label="Sanctioned by *"
            icon={<Landmark size={14} />}
            htmlFor="project-sanctioning-body"
            error={errors.sanctioningBody?.message}
          >
            <PropertyInput
              id="project-sanctioning-body"
              placeholder="e.g. IEEE Region 10"
              {...register("sanctioningBody")}
            />
          </Property>
          <Property
            label="Amount (₹) *"
            icon={<IndianRupee size={14} />}
            htmlFor="project-amount"
            error={errors.amountSanctioned?.message}
          >
            <PropertyInput
              id="project-amount"
              type="number"
              min={0}
              step="any"
              {...register("amountSanctioned")}
            />
          </Property>
        </PropertyList>
      }
    >
      <Section title="About this project">
        <DocumentTextarea
          id="project-description"
          aria-label="Description"
          placeholder="Goals, scope and expected outcomes."
          error={errors.description?.message}
          {...register("description")}
        />
      </Section>
    </CreateLayout>
  );
}
