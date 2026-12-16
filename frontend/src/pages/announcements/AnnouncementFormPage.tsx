import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import DOMPurify from "dompurify";
import toast from "react-hot-toast";
import { announcementService } from "@/services/announcements";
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
import { useAuthStore } from "@/store/authStore";
import { slugify } from "@/utils/slug";
import { extractServerError, extractSocietyId } from "@/lib/format";
import type { Society } from "@/types/models";

const schema = z
  .object({
    title: z.string().trim().min(1, "Announcement title is required"),
    content: z.string().trim().min(1, "Content is required"),
    priority: z.enum(["low", "medium", "high"]),
    targetAudience: z.enum(["ALL", "SOCIETY", "LEADERSHIP"]),
    societyId: z.string().optional(),
  })
  .refine((v) => v.targetAudience !== "SOCIETY" || !!v.societyId, {
    message: "Choose the society this announcement is for",
    path: ["societyId"],
  });

type Form = z.infer<typeof schema>;

export default function AnnouncementFormPage() {
  const { slug, id } = useParams<{ slug?: string; id?: string }>();
  const targetIdentifier = slug || id;
  const isEdit = !!targetIdentifier;

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [announcementId, setAnnouncementId] = useState<string | null>(null);
  const [societies, setSocieties] = useState<Society[]>([]);
  const [previewMode, setPreviewMode] = useState(false);
  const navigate = useNavigate();

  const user = useAuthStore((s) => s.user) as {
    role?: string;
    societyId?: string;
  } | null;
  const isAdmin = user?.role === "ADMIN";
  const ownSocietyId = user?.societyId || "";

  const { hasAccess } = usePermissions();
  const canCreate = hasAccess("announcements", "create");
  const canEdit = hasAccess("announcements", "write");
  const isAuthorized = isEdit ? canEdit : canCreate;

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      priority: "medium",
      targetAudience: isAdmin ? "ALL" : "SOCIETY",
      societyId: isAdmin ? "" : ownSocietyId,
    },
  });

  const targetAudience = watch("targetAudience");
  const contentValue = watch("content");

  useEffect(() => {
    societyService
      .getSocieties(1, 100)
      .then((res) => setSocieties(res.data.data || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!targetIdentifier || !canEdit) {
      setLoading(false);
      return;
    }
    setLoading(true);
    announcementService
      .getAnnouncements(1, 100)
      .then((res) => {
        const found = res.data.data.find(
          (a) =>
            a.id === targetIdentifier || slugify(a.title) === targetIdentifier,
        );
        const resolvedId = found ? found.id : targetIdentifier;
        setAnnouncementId(resolvedId);

        return announcementService.getAnnouncement(resolvedId).then((r) => {
          const a = r.data.data;
          reset({
            title: a.title,
            content:
              a.content || (a as unknown as { message?: string }).message || "",
            priority: a.priority || "medium",
            targetAudience: a.targetAudience ?? "SOCIETY",
            societyId: extractSocietyId(a.societyId),
          });
        });
      })
      .catch((err) =>
        toast.error(extractServerError(err, "Failed to load announcement")),
      )
      .finally(() => setLoading(false));
  }, [targetIdentifier, canEdit, reset]);

  if (!isAuthorized) return <Navigate to="/announcements" replace />;
  if (loading) return <LoadingSpinner />;

  const onSubmit = async (data: Form) => {
    setServerError(null);
    setSubmitting(true);
    try {
      const payload = {
        title: data.title,
        content: data.content,
        priority: data.priority,
        targetAudience: data.targetAudience,
        ...(data.targetAudience === "SOCIETY"
          ? { societyId: data.societyId }
          : {}),
      };
      if (isEdit && announcementId) {
        await announcementService.updateAnnouncement(announcementId, payload);
        toast.success("Announcement updated");
      } else {
        await announcementService.createAnnouncement(payload);
        toast.success("Announcement published");
      }
      navigate("/announcements");
    } catch (err) {
      const msg = extractServerError(err, "Failed to save announcement");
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
        onClick={() => navigate("/announcements")}
        className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
      >
        <ArrowLeft size={15} />
        <span>Back to announcements</span>
      </button>

      <PageHeader
        title={isEdit ? "Edit announcement" : "New announcement"}
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigate("/announcements")}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="announcement-form"
              size="sm"
              loading={submitting}
            >
              {isEdit ? "Save changes" : "Publish"}
            </Button>
          </div>
        }
      />

      <form
        id="announcement-form"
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
          placeholder="e.g. Call for Papers — IEEE Student Research Symposium"
          error={errors.title?.message}
          {...register("title")}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select label="Priority" {...register("priority")}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </Select>

          <Select
            id="announcement-audience"
            label="Audience"
            {...register("targetAudience")}
          >
            {isAdmin && <option value="ALL">All members</option>}
            <option value="SOCIETY">
              {isAdmin ? "A specific society" : "My society"}
            </option>
            {isAdmin && <option value="LEADERSHIP">Leadership</option>}
          </Select>
        </div>

        {targetAudience === "SOCIETY" && isAdmin && (
          <Select
            id="announcement-society"
            label="Society *"
            error={errors.societyId?.message}
            {...register("societyId")}
          >
            <option value="">Select a society</option>
            {societies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.shortName || s.name.substring(0, 4)})
              </option>
            ))}
          </Select>
        )}

        {targetAudience === "SOCIETY" && !isAdmin && !ownSocietyId && (
          <p className="text-caption text-red-600">
            Your account is not linked to a society, so you cannot publish an
            announcement.
          </p>
        )}

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-caption font-medium text-ink-secondary">
              Content *
            </span>
            <button
              type="button"
              onClick={() => setPreviewMode((p) => !p)}
              className="text-caption font-medium text-primary hover:underline"
            >
              {previewMode ? "Edit" : "Preview"}
            </button>
          </div>

          {previewMode ? (
            <div
              className="p-4 bg-canvas-soft border border-hairline rounded-md text-body-sm text-ink min-h-[180px] prose prose-sm max-w-none dark:prose-invert"
              dangerouslySetInnerHTML={{
                __html: DOMPurify.sanitize(
                  contentValue || "<i>No content to preview</i>",
                ),
              }}
            />
          ) : (
            <Textarea
              rows={8}
              placeholder="Write announcement details..."
              error={errors.content?.message}
              {...register("content")}
            />
          )}
        </div>
      </form>
    </div>
  );
}
