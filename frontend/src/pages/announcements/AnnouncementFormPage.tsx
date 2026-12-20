import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Building2, Users } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import {
  announcementService,
  type AnnouncementPayload,
} from "@/services/announcements";
import { useWrite } from "@/queries/useWrite";
import { loadRecordForEdit } from "@/queries/editLoad";
import { currentScope } from "@/queries/useScope";
import { queryClient } from "@/lib/queryClient";
import { CreateLayout, RichTextEditor, SelectChip } from "@/components/ui";
import { classifyLoadError } from "@/components/layout/PageLayouts";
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
  const createAnnouncement = useWrite(
    "announcements",
    (p: AnnouncementPayload) => announcementService.createAnnouncement(p),
  );
  const updateAnnouncement = useWrite(
    "announcements",
    ({ id, payload }: { id: string; payload: AnnouncementPayload }) =>
      announcementService.updateAnnouncement(id, payload),
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [announcementId, setAnnouncementId] = useState<string | null>(null);
  const [announcementTitle, setAnnouncementTitle] = useState<string | null>(
    null,
  );
  const navigate = useNavigate();

  const user = useAuthStore((s) => s.user) as {
    societyId?: string;
  } | null;
  const ownSocietyId = user?.societyId || "";

  const { hasAccess, isSuperAdmin } = usePermissions();
  const isAdmin = isSuperAdmin;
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
      const { id: resolvedId, record: a } = await loadRecordForEdit({
        client: queryClient,
        resource: "announcements",
        scope: currentScope(),
        slug: targetIdentifier,
        listLimit: 100,
        fetchList: (signal) =>
          announcementService
            .getAnnouncements(1, 100, signal)
            .then((r) => r.data),
        fetchDetail: (id, signal) =>
          announcementService.getAnnouncement(id, signal).then((r) => r.data),
        match: (a, slug) => a.id === slug || slugify(a.title) === slug,
      });
      setAnnouncementId(resolvedId);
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
    void loadAnnouncement();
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
        await updateAnnouncement.mutateAsync({ id: announcementId, payload });
        toast.success("Announcement updated");
      } else {
        await createAnnouncement.mutateAsync(payload);
        toast.success("Announcement published");
      }
      void navigate("/announcements");
    } catch (err) {
      const msg = extractServerError(err, "Failed to save announcement");
      setServerError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const audienceOptions = [
    ...(isAdmin ? [{ value: "ALL", label: "All members" }] : []),
    {
      value: "SOCIETY",
      label: isAdmin ? "A specific society" : "My society",
    },
    ...(isAdmin ? [{ value: "LEADERSHIP", label: "Leadership" }] : []),
  ];

  const societyOptions = societies.map((s) => ({
    value: s.id,
    label: s.shortName || s.name,
    description: s.name,
  }));

  return (
    <CreateLayout
      backTo="/announcements"
      backLabel="Announcements"
      contextLabel={isEdit ? "Edit announcement" : "New announcement"}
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
      titleInputProps={{
        id: "announcement-title",
        placeholder: "Announcement title",
        "aria-label": "Announcement title",
        ...register("title"),
      }}
      titleError={errors.title?.message}
      chips={
        <>
          <SelectChip
            label="Audience"
            icon={<Users size={13} />}
            value={targetAudience}
            options={audienceOptions}
            error={errors.targetAudience?.message}
            onChange={(val) =>
              setValue(
                "targetAudience",
                val as "ALL" | "SOCIETY" | "LEADERSHIP",
                { shouldValidate: true },
              )
            }
          />
          {targetAudience === "SOCIETY" && (
            <SelectChip
              label="Unit"
              placeholder="Select unit"
              icon={<Building2 size={13} />}
              value={watchSocietyId || ""}
              options={societyOptions}
              disabled={!seesAll && societies.length <= 1}
              error={errors.societyId?.message}
              onChange={(val) =>
                setValue("societyId", val, { shouldValidate: true })
              }
            />
          )}
        </>
      }
    >
      {targetAudience === "SOCIETY" && !isAdmin && !ownSocietyId && (
        <p className="text-caption text-red-600">
          Your account is not linked to a society, so you cannot publish an
          announcement.
        </p>
      )}

      <RichTextEditor
        id="announcement-content"
        label="Content *"
        value={contentValue || ""}
        onChange={(html) => setValue("content", html, { shouldValidate: true })}
        placeholder="Write announcement details..."
        error={errors.content?.message}
        minHeight={240}
      />
    </CreateLayout>
  );
}
