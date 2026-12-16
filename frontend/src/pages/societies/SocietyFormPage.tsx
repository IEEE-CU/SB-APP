import { useEffect, useState } from "react";
import { useParams, useNavigate, Navigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { societyService } from "@/services/societies";
import { Button, LoadingSpinner } from "@/components/ui";
import { usePermissions } from "@/hooks/usePermissions";
import { slugify } from "@/utils/slug";
import type { SocietyType } from "@/types/models";
import toast from "react-hot-toast";

const SOCIETY_TYPES: { value: SocietyType; label: string }[] = [
  { value: "SOCIETY", label: "Society" },
  { value: "COUNCIL", label: "Council" },
  { value: "CHAPTER", label: "Chapter" },
  { value: "AFFINITY_GROUP", label: "Affinity Group" },
  { value: "BRANCH", label: "Branch" },
];

const schema = z.object({
  name: z.string().min(1, "Society name is required"),
  shortName: z.string().optional(),
  type: z.enum(["SOCIETY", "COUNCIL", "CHAPTER", "AFFINITY_GROUP", "BRANCH"]),
  budget: z.coerce.number().min(0, "Budget must be a positive number"),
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
  const [societyId, setSocietyId] = useState<string | null>(null);
  const navigate = useNavigate();

  const { isSuperAdmin } = usePermissions();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormInput, any, Form>({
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
      .catch((err) => {
        toast.error(
          err?.response?.data?.message || "Failed to load society parameters",
        );
      })
      .finally(() => setLoading(false));
  }, [targetIdentifier, reset]);

  if (!isSuperAdmin) return <Navigate to="/societies" replace />;

  const onSubmit = async (data: Form) => {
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
        toast.success("Society parameters updated successfully!");
      } else {
        await societyService.createSociety(payload);
        toast.success("New IEEE Society registered!");
      }
      window.dispatchEvent(new Event("societies-updated"));
      navigate("/societies");
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          err?.response?.data?.error?.message ||
          "Failed to save society details",
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="max-w-2xl">
      <h1 className="text-heading-1 font-bold text-ink mb-6">
        {isEdit
          ? "Edit Society Configuration"
          : "Register New IEEE Society / Chapter"}
      </h1>
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="bg-surface rounded-2xl border border-hairline p-6 shadow-sm space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
              Society Name *
            </label>
            <input
              {...register("name")}
              placeholder="e.g. IEEE Computer Society"
              className="w-full px-3.5 py-2.5 bg-surface border border-hairline rounded-lg text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 font-medium"
            />
            {errors.name && (
              <p className="text-caption text-red-500 mt-1">
                {errors.name.message}
              </p>
            )}
          </div>

          <div>
            <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
              Short Code / Abbr
            </label>
            <input
              {...register("shortName")}
              placeholder="e.g. CS"
              disabled={isEdit}
              className="w-full px-3.5 py-2.5 bg-surface border border-hairline rounded-lg text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 font-bold uppercase disabled:opacity-60"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
              Type
            </label>
            <select
              {...register("type")}
              className="w-full px-3.5 py-2.5 bg-surface border border-hairline rounded-lg text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {SOCIETY_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
              Allocated Annual Budget (₹)
            </label>
            <input
              type="number"
              {...register("budget")}
              placeholder="0"
              className="w-full px-3.5 py-2.5 bg-surface border border-hairline rounded-lg text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 font-semibold"
            />
            {errors.budget && (
              <p className="text-caption text-red-500 mt-1">
                {errors.budget.message}
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-body-sm font-medium text-ink-secondary mb-1.5">
            Society Overview & Mission
          </label>
          <textarea
            {...register("description")}
            rows={5}
            placeholder="Describe the goals, flagship activities, domain focus, and benefits of joining this chapter..."
            className="w-full px-3.5 py-2.5 bg-surface border border-hairline rounded-lg text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 leading-relaxed"
          />
        </div>

        <div className="flex gap-3 pt-2">
          <Button type="submit" loading={submitting}>
            {isEdit ? "Save Changes" : "Create Society"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => navigate("/societies")}
          >
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
