import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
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
  shortName: z.string().optional(),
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
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [societyId, setSocietyId] = useState<string | null>(null);
  const navigate = useNavigate();

  const { isSuperAdmin } = usePermissions();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormInput, unknown, Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: "SOCIETY",
      budget: 0,
    },
  });

  useEffect(() => {
    if (!targetIdentifier) return;
    setLoading(true);
    societyService
      .getSocieties(1, 100, true)
      .then((res) => {
        const found = res.data.data.find(
          (s) =>
            s.id === targetIdentifier ||
            slugify(s.shortName || s.name) === targetIdentifier ||
            slugify(s.name) === targetIdentifier,
        );
        const resolvedId = found ? found.id : targetIdentifier;
        setSocietyId(resolvedId);

        return societyService.getSociety(resolvedId).then((r) => {
          const s = r.data.data;
          reset({
            name: s.name,
            shortName: s.shortName || "",
            type: s.type || "SOCIETY",
            budget: s.budget ?? 0,
            description: s.description || "",
          });
        });
      })
      .catch((err) =>
        toast.error(extractServerError(err, "Failed to load society")),
      )
      .finally(() => setLoading(false));
  }, [targetIdentifier, reset]);

  if (!isSuperAdmin) return <Navigate to="/societies" replace />;
  if (loading) return <LoadingSpinner />;

  const onSubmit = async (data: Form) => {
    setServerError(null);
    setSubmitting(true);
    try {
      const payload = {
        name: data.name,
        shortName: data.shortName?.trim() || undefined,
        type: data.type,
        budget: data.budget,
        description: data.description || "",
      };

      if (isEdit && societyId) {
        await societyService.updateSociety(societyId, payload);
        toast.success("Society updated");
      } else {
        await societyService.createSociety(payload);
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
    <div className="flex flex-col gap-5 max-w-3xl">
      <button
        type="button"
        onClick={() => navigate("/societies")}
        className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
      >
        <ArrowLeft size={15} />
        <span>Back to societies</span>
      </button>

      <PageHeader
        title={isEdit ? "Edit society" : "New society"}
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigate("/societies")}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="society-form"
              size="sm"
              loading={submitting}
            >
              {isEdit ? "Save changes" : "Create society"}
            </Button>
          </div>
        }
      />

      <form
        id="society-form"
        onSubmit={handleSubmit(onSubmit)}
        className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4"
      >
        {serverError && (
          <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-body-sm text-red-600 dark:text-red-400">
            {serverError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <Input
              label="Society name *"
              placeholder="e.g. IEEE Computer Society"
              error={errors.name?.message}
              {...register("name")}
            />
          </div>
          <Input
            label="Short code"
            placeholder="e.g. CS"
            disabled={isEdit}
            className="uppercase"
            {...register("shortName")}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select label="Type" {...register("type")}>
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
        </div>

        <Textarea
          label="Description"
          rows={5}
          placeholder="Overview of the society's focus and activities..."
          {...register("description")}
        />
      </form>
    </div>
  );
}
