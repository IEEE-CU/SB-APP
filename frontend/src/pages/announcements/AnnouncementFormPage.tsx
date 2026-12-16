import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import DOMPurify from "dompurify";
import toast from "react-hot-toast";
import { announcementService } from "@/services/announcements";
import { Input, Select, Textarea } from "@/components/ui";
import {
  FormPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
import { usePermissions } from "@/hooks/usePermissions";
import { useHeldSocieties } from "@/hooks/useHeldSocieties";
import { useAuthStore } from "@/store/authStore";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { slugify } from "@/utils/slug";
import { extractServerError, extractSocietyId } from "@/lib/format";

const schema = z
  .object({
    title: z.string().trim().min(1, "Announcement title is required"),
    content: z.string().trim().min(1, "Content is required"),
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
  const [loadStatus, setLoadStatus] = useState<
    "ready" | "not-found" | "forbidden" | "error"
  >("ready");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [announcementId, setAnnouncementId] = useState<string | null>(null);
  const [announcementTitle, setAnnouncementTitle] = useState<string | null>(
    null,
  );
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

  const { societies, defaultSocietyId, seesAll } = useHeldSocieties();

  useBreadcrumbLabel(
    targetIdentifier,
    announcementTitle,
    isEdit ? "Announcement" : undefined,
  );

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: "",
      content: "",
      targetAudience: isAdmin ? "ALL" : "SOCIETY",
      societyId: defaultSocietyId || ownSocietyId || "",
    },
  });

  const targetAudience = watch("targetAudience");
  const contentValue = watch("content");
  const watchSocietyId = watch("societyId");

  useEffect(() => {
    if (!isEdit && defaultSocietyId && !watchSocietyId) {
      setValue("societyId", defaultSocietyId);
    }
  }, [isEdit, defaultSocietyId, watchSocietyId, setValue]);

  const loadAnnouncement = useCallback(async () => {
    if (!targetIdentifier || !canEdit) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    setLoadStatus("ready");
    try {
      const res = await announcementService.getAnnouncements(1, 100);
      const found = res.data.data.find(
        (a) =>
          a.id === targetIdentifier || slugify(a.title) === targetIdentifier,
      );
      const resolvedId = found ? found.id : targetIdentifier;
      setAnnouncementId(resolvedId);

      const detailRes = await announcementService.getAnnouncement(resolvedId);
      const a = detailRes.data.data;
      if (!a) {
        setLoadStatus("not-found");
        return;
      }
      setAnnouncementTitle(a.title);
      reset({
        title: a.title,
        content:
          a.content || (a as unknown as { message?: string }).message || "",
        targetAudience: a.targetAudience ?? "SOCIETY",
        societyId: extractSocietyId(a.societyId) || defaultSocietyId,
      });
    } catch (err) {
      const classified = classifyLoadError(err, "Failed to load announcement.");
      setLoadStatus(classified.status);
      setLoadError(classified.message);
    } finally {
      setLoading(false);
    }
  }, [targetIdentifier, canEdit, defaultSocietyId, reset]);

  useEffect(() => {
    loadAnnouncement();
  }, [loadAnnouncement]);

  const onSubmit = async (data: Form) => {
    setServerError(null);
    setSubmitting(true);
    try {
      const payload = {
        title: data.title,
        content: data.content,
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
    <FormPageLayout
      backTo="/announcements"
      backLabel="Back to announcements"
      title={isEdit ? "Edit announcement" : "New announcement"}
      fallbackTitle={isEdit ? "Edit announcement" : "New announcement"}
      formId="announcement-form"
      onSubmit={handleSubmit(onSubmit)}
      submitLabel={isEdit ? "Save changes" : "Publish"}
      submitting={submitting}
      serverError={serverError}
      loading={loading}
      forbidden={!isAuthorized || loadStatus === "forbidden"}
      forbiddenMessage="You do not have permission to create or edit announcements."
      notFound={loadStatus === "not-found"}
      notFoundTitle="Announcement not found"
      notFoundMessage="The requested announcement could not be found."
      error={loadStatus === "error" ? loadError : null}
      onRetry={loadAnnouncement}
      sidePanel={
        <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4">
          <h2 className="text-section text-ink">Audience</h2>
          <Select
            id="announcement-audience"
            label="Target audience"
            error={errors.targetAudience?.message}
            {...register("targetAudience")}
          >
            {isAdmin && <option value="ALL">All members</option>}
            <option value="SOCIETY">
              {isAdmin ? "A specific society" : "My society"}
            </option>
            {isAdmin && <option value="LEADERSHIP">Leadership</option>}
          </Select>

          {targetAudience === "SOCIETY" && (
            <Select
              id="announcement-society"
              label="Society *"
              disabled={!seesAll && societies.length <= 1}
              error={errors.societyId?.message}
              {...register("societyId")}
            >
              {(seesAll || societies.length !== 1) && (
                <option value="">Select a society</option>
              )}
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
        </section>
      }
    >
      <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4">
        <h2 className="text-section text-ink">Announcement content</h2>
        <Input
          id="announcement-title"
          label="Title *"
          placeholder="e.g. Call for Papers — IEEE Student Research Symposium"
          error={errors.title?.message}
          {...register("title")}
        />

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
            <div className="flex flex-col gap-1">
              <div
                className="p-4 bg-canvas-soft border border-hairline rounded-md text-body-sm text-ink min-h-[180px] prose prose-sm max-w-none dark:prose-invert"
                dangerouslySetInnerHTML={{
                  __html: DOMPurify.sanitize(
                    contentValue || "<i>No content to preview</i>",
                  ),
                }}
              />
              {errors.content?.message && (
                <span className="text-caption text-red-600">
                  {errors.content.message}
                </span>
              )}
            </div>
          ) : (
            <Textarea
              id="announcement-content"
              rows={9}
              placeholder="Write announcement details..."
              error={errors.content?.message}
              {...register("content")}
            />
          )}
        </div>
      </section>
    </FormPageLayout>
  );
}
