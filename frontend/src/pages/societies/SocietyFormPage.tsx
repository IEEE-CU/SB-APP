import { useCallback, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Tag } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { societyService, type SaveSocietyPayload } from "@/services/societies";
import { useWrite } from "@/queries/useWrite";
import { CreateLayout, Input, SelectChip, Textarea } from "@/components/ui";
import { usePermissions } from "@/hooks/usePermissions";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { slugify } from "@/utils/slug";
import type { SocietyType, Society } from "@/types/models";
import { useEditRecord } from "@/hooks/useEditRecord";

const SOCIETY_TYPES: { value: SocietyType; label: string }[] = [
  { value: "SOCIETY", label: "Society" },
  { value: "COUNCIL", label: "Council" },
  { value: "CHAPTER", label: "Chapter" },
  { value: "AFFINITY_GROUP", label: "Affinity Group" },
  { value: "BRANCH", label: "Branch" },
];

const schema = z.object({
  name: z.string().trim().min(1, "Society name is required"),
  shortName: z.string().trim().optional(),
  type: z.enum(["SOCIETY", "COUNCIL", "CHAPTER", "AFFINITY_GROUP", "BRANCH"]),
  budget: z.coerce.number().min(0, "Budget must be 0 or greater"),
  description: z.string().optional(),
});

type FormInput = z.input<typeof schema>;
type Form = z.output<typeof schema>;

const fetchList = (signal: AbortSignal) =>
  societyService.getSocieties(1, 100, true, signal).then((r) => r.data);
const fetchDetail = (id: string, signal: AbortSignal) =>
  societyService.getSociety(id, signal).then((r) => r.data);
const match = (s: Society, slug: string) =>
  s.id === slug ||
  slugify(s.shortName || s.name) === slug ||
  slugify(s.name) === slug;
const titleOf = (s: Society) => s.name;
const LIST_EXTRA = [true];

export default function SocietyFormPage() {
  const { slug, id } = useParams<{ slug?: string; id?: string }>();
  const targetIdentifier = slug || id;
  const isEdit = !!targetIdentifier;

  const [submitting, setSubmitting] = useState(false);
  const saveSociety = useWrite(
    "societies",
    async (v: { id?: string; body: SaveSocietyPayload }) => {
      if (v.id) return societyService.updateSociety(v.id, v.body);
      return societyService.createSociety(v.body);
    },
  );
  const navigate = useNavigate();

  const { isSuperAdmin } = usePermissions();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FormInput, unknown, Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      shortName: "",
      type: "SOCIETY",
      budget: 0,
      description: "",
    },
  });

  const watchedType = watch("type");
  const watchedBudget = watch("budget");

  const fill = useCallback(
    (s: Society) => {
      reset({
        name: s.name,
        shortName: s.shortName || "",
        type: s.type || "SOCIETY",
        budget: s.budget ?? 0,
        description: s.description || "",
      });
    },
    [reset],
  );

  const {
    recordId: societyId,
    recordTitle: societyName,
    serverError,
    setServerError,
    saveFailed,
    gate,
  } = useEditRecord({
    slug: targetIdentifier,
    canEdit: isSuperAdmin,
    resource: "societies",
    failureMessage: "Failed to load society.",
    listExtra: LIST_EXTRA,
    fetchList,
    fetchDetail,
    match,
    titleOf,
    fill,
  });

  useBreadcrumbLabel(
    targetIdentifier,
    societyName,
    isEdit ? "Society" : undefined,
  );

  const onSubmit = async (data: Form) => {
    setServerError(null);
    setSubmitting(true);
    try {
      if (isEdit && societyId) {
        await saveSociety.mutateAsync({
          id: societyId,
          body: {
            name: data.name,
            type: data.type,
            budget: data.budget,
            description: data.description || "",
          },
        });
        toast.success("Society updated");
      } else {
        await saveSociety.mutateAsync({
          body: {
            name: data.name,
            shortName: data.shortName?.trim() || undefined,
            type: data.type,
            budget: data.budget,
            description: data.description || "",
          },
        });
        toast.success("Society created");
      }
      window.dispatchEvent(new Event("societies-updated"));
      void navigate("/societies");
    } catch (err) {
      saveFailed(err, "Failed to save society");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CreateLayout
      backTo="/societies"
      backLabel="Societies"
      contextLabel={isEdit ? "Edit society" : "New society"}
      fallbackTitle={isEdit ? "Edit society" : "New society"}
      formId="society-form"
      onSubmit={handleSubmit(onSubmit)}
      submitLabel={isEdit ? "Save changes" : "Create society"}
      submitting={submitting}
      serverError={serverError}
      {...gate(isSuperAdmin)}
      forbiddenMessage="Only administrators can create or edit societies."
      notFoundTitle="Society not found"
      notFoundMessage="The requested society could not be found."
      titleInputProps={{
        id: "society-name",
        placeholder: "Society name",
        "aria-label": "Society name",
        ...register("name"),
      }}
      titleError={errors.name?.message}
      footerLeft={
        <span className="text-caption text-ink-muted tabular-nums">
          Annual allocation: ₹{Number(watchedBudget || 0).toLocaleString()}
        </span>
      }
      chips={
        <SelectChip
          label="Type"
          icon={<Tag size={13} />}
          value={watchedType || "SOCIETY"}
          options={SOCIETY_TYPES}
          error={errors.type?.message}
          onChange={(val) =>
            setValue("type", val as SocietyType, { shouldValidate: true })
          }
        />
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          id="society-short-name"
          label="Short code"
          placeholder="e.g. CS"
          disabled={isEdit}
          className="uppercase"
          error={errors.shortName?.message}
          {...register("shortName")}
        />
        <Input
          id="society-budget"
          type="number"
          min={0}
          label="Allocated annual budget (₹)"
          error={errors.budget?.message}
          {...register("budget")}
        />
      </div>

      <Textarea
        id="society-description"
        label="Description"
        rows={6}
        placeholder="Overview of the society's focus and activities..."
        error={errors.description?.message}
        {...register("description")}
      />
    </CreateLayout>
  );
}
