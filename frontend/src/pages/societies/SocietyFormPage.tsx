import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { societyService } from "@/services/societies";
import { Input, Select, Textarea } from "@/components/ui";
import {
  FormPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
import { usePermissions } from "@/hooks/usePermissions";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { slugify } from "@/utils/slug";
import { extractServerError } from "@/lib/format";
import type { SocietyType } from "@/types/models";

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

export default function SocietyFormPage() {
  const { slug, id } = useParams<{ slug?: string; id?: string }>();
  const targetIdentifier = slug || id;
  const isEdit = !!targetIdentifier;

  const [loading, setLoading] = useState(isEdit);
  const [loadStatus, setLoadStatus] = useState<
    "ready" | "not-found" | "forbidden" | "error"
  >("ready");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [societyId, setSocietyId] = useState<string | null>(null);
  const [societyName, setSocietyName] = useState<string | null>(null);
  const navigate = useNavigate();

  const { isSuperAdmin } = usePermissions();

  useBreadcrumbLabel(
    targetIdentifier,
    societyName,
    isEdit ? "Society" : undefined,
  );

  const {
    register,
    handleSubmit,
    reset,
    watch,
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

  const loadSociety = useCallback(async () => {
    if (!targetIdentifier || !isSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    setLoadStatus("ready");
    try {
      const res = await societyService.getSocieties(1, 100, true);
      const found = res.data.data.find(
        (s) =>
          s.id === targetIdentifier ||
          slugify(s.shortName || s.name) === targetIdentifier ||
          slugify(s.name) === targetIdentifier,
      );
      const resolvedId = found ? found.id : targetIdentifier;
      setSocietyId(resolvedId);

      const detailRes = await societyService.getSociety(resolvedId);
      const s = detailRes.data.data;
      if (!s) {
        setLoadStatus("not-found");
        return;
      }
      setSocietyName(s.name);
      reset({
        name: s.name,
        shortName: s.shortName || "",
        type: s.type || "SOCIETY",
        budget: s.budget ?? 0,
        description: s.description || "",
      });
    } catch (err) {
      const classified = classifyLoadError(err, "Failed to load society.");
      setLoadStatus(classified.status);
      setLoadError(classified.message);
    } finally {
      setLoading(false);
    }
  }, [targetIdentifier, isSuperAdmin, reset]);

  useEffect(() => {
    loadSociety();
  }, [loadSociety]);

  const onSubmit = async (data: Form) => {
    setServerError(null);
    setSubmitting(true);
    try {
      if (isEdit && societyId) {
        await societyService.updateSociety(societyId, {
          name: data.name,
          type: data.type,
          budget: data.budget,
          description: data.description || "",
        });
        toast.success("Society updated");
      } else {
        await societyService.createSociety({
          name: data.name,
          shortName: data.shortName?.trim() || undefined,
          type: data.type,
          budget: data.budget,
          description: data.description || "",
        });
        toast.success("Society created");
      }
      window.dispatchEvent(new Event("societies-updated"));
      navigate("/societies");
    } catch (err) {
      const msg = extractServerError(err, "Failed to save society");
      setServerError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormPageLayout
      backTo="/societies"
      backLabel="Back to societies"
      title={isEdit ? "Edit society" : "New society"}
      fallbackTitle={isEdit ? "Edit society" : "New society"}
      formId="society-form"
      onSubmit={handleSubmit(onSubmit)}
      submitLabel={isEdit ? "Save changes" : "Create society"}
      submitting={submitting}
      serverError={serverError}
      loading={loading}
      forbidden={!isSuperAdmin || loadStatus === "forbidden"}
      forbiddenMessage="Only administrators can create or edit societies."
      notFound={loadStatus === "not-found"}
      notFoundTitle="Society not found"
      notFoundMessage="The requested society could not be found."
      error={loadStatus === "error" ? loadError : null}
      onRetry={loadSociety}
      sidePanel={
        <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4">
          <h2 className="text-section text-ink">Classification & budget</h2>
          <Select
            label="Type"
            error={errors.type?.message}
            {...register("type")}
          >
            {SOCIETY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>

          <Input
            type="number"
            min={0}
            label="Allocated annual budget (₹)"
            error={errors.budget?.message}
            {...register("budget")}
          />

          <div className="pt-2 border-t border-hairline text-caption text-ink-muted flex flex-col gap-1">
            <span>
              Type:{" "}
              <strong className="text-ink font-medium">
                {SOCIETY_TYPES.find((t) => t.value === watchedType)?.label ||
                  watchedType}
              </strong>
            </span>
            <span>
              Annual allocation:{" "}
              <strong className="text-ink font-medium tabular-nums">
                ₹{Number(watchedBudget || 0).toLocaleString()}
              </strong>
            </span>
          </div>
        </section>
      }
    >
      <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4">
        <h2 className="text-section text-ink">General information</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <Input
              id="society-name"
              label="Society name *"
              placeholder="e.g. IEEE Computer Society"
              error={errors.name?.message}
              {...register("name")}
            />
          </div>
          <Input
            id="society-short-name"
            label="Short code"
            placeholder="e.g. CS"
            disabled={isEdit}
            className="uppercase"
            error={errors.shortName?.message}
            {...register("shortName")}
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
      </section>
    </FormPageLayout>
  );
}
