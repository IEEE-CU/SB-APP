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
import { usePermissions } from "@/hooks/usePermissions";
import { useHeldSocieties } from "@/hooks/useHeldSocieties";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { slugify } from "@/utils/slug";
import { extractSocietyId, toDateInputValue } from "@/lib/format";
import type {
  CreateProjectPayload,
  ProjectCategory,
  ProjectStatus,
  Project,
} from "@/types/models";
import { useEditRecord } from "@/hooks/useEditRecord";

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

const fetchList = (signal: AbortSignal) =>
  projectService.getProjects(1, 100, signal).then((r) => r.data);
const fetchDetail = (id: string, signal: AbortSignal) =>
  projectService.getProject(id, signal).then((r) => r.data);
const match = (p: Project, slug: string) =>
  p.id === slug || slugify(p.title) === slug || p.slug === slug;
const titleOf = (p: Project) => p.title;

export default function ProjectFormPage() {
  const { slug, id } = useParams<{ slug?: string; id?: string }>();
  const targetIdentifier = slug || id;
  const isEdit = !!targetIdentifier;

  const [submitting, setSubmitting] = useState(false);
  const createProject = useWrite("projects", (p: CreateProjectPayload) =>
    projectService.createProject(p),
  );
  const updateProject = useWrite(
    "projects",
    ({ id, payload }: { id: string; payload: CreateProjectPayload }) =>
      projectService.updateProject(id, payload),
  );
  const navigate = useNavigate();

  const { hasAccess } = usePermissions();
  const canEdit = hasAccess("projects", "write");
  const canCreate = hasAccess("projects", "create");
  const isAuthorized = isEdit ? canEdit : canCreate;

  const { societies, defaultSocietyId, seesAll } = useHeldSocieties();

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

  const fill = useCallback(
    (p: Project) => {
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
    },
    [defaultSocietyId, reset],
  );

  const {
    recordId: projectId,
    recordTitle: projectTitle,
    serverError,
    setServerError,
    saveFailed,
    gate,
  } = useEditRecord({
    slug: targetIdentifier,
    canEdit: canEdit,
    resource: "projects",
    failureMessage: "Failed to load project.",
    fetchList,
    fetchDetail,
    match,
    titleOf,
    fill,
  });

  useBreadcrumbLabel(
    targetIdentifier,
    projectTitle,
    isEdit ? "Project" : undefined,
  );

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
      saveFailed(err, "Failed to save project");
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
      {...gate(isAuthorized)}
      forbiddenMessage="You do not have permission to create or edit projects."
      notFoundTitle="Project not found"
      notFoundMessage="The requested project could not be found."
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
