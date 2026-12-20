import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Building2, CircleDot, Tag } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { reportService, type SaveReportPayload } from "@/services/reports";
import { useWrite } from "@/queries/useWrite";
import { loadRecordForEdit } from "@/queries/editLoad";
import { currentScope } from "@/queries/useScope";
import { queryClient } from "@/lib/queryClient";
import { CreateLayout, RichTextEditor, SelectChip } from "@/components/ui";
import { Property, PropertyList, Section } from "@/components/ui";
import { classifyLoadError } from "@/components/layout/PageLayouts";
import { usePermissions } from "@/hooks/usePermissions";
import { useHeldSocieties } from "@/hooks/useHeldSocieties";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { slugify } from "@/utils/slug";
import { extractServerError, extractSocietyId } from "@/lib/format";
import type { PopulatedSocietyRef } from "@/types/models";

const reportSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  content: z.string().trim().min(1, "Report body is required"),
  type: z
    .union([z.enum(["financial", "activity", "general"]), z.literal("")])
    .optional(),
  societyId: z.string().min(1, "Society is required"),
});

type ReportForm = z.infer<typeof reportSchema>;

export default function ReportFormPage() {
  const { slug, id } = useParams<{ slug?: string; id?: string }>();
  const targetIdentifier = slug || id;
  const isEdit = !!targetIdentifier;

  const [loading, setLoading] = useState(isEdit);
  const [loadStatus, setLoadStatus] = useState<
    "ready" | "not-found" | "forbidden" | "error"
  >("ready");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  // One write for the whole save, so cached reports refresh once, after the final request.
  const saveReport = useWrite(
    "reports",
    async (v: { id?: string; data: SaveReportPayload; draft: boolean }) => {
      if (v.id) return reportService.updateReport(v.id, v.data);
      const res = await reportService.createReport(v.data);
      const created = res.data?.data;
      if (
        v.draft &&
        created?.id &&
        String(created.status || "").toUpperCase() !== "DRAFT"
      ) {
        await reportService.updateReport(created.id, { status: "DRAFT" });
      }
      return res;
    },
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [reportTitle, setReportTitle] = useState<string | null>(null);
  const [reportStatus, setReportStatus] = useState<"DRAFT" | "SUBMITTED">(
    "SUBMITTED",
  );
  const navigate = useNavigate();

  const { hasAccess } = usePermissions();
  const canEdit = hasAccess("reports", "write");
  const canCreate = hasAccess("reports", "create");
  const isAuthorized = isEdit ? canEdit : canCreate;

  const { societies, defaultSocietyId, seesAll } = useHeldSocieties();

  useBreadcrumbLabel(
    targetIdentifier,
    reportTitle,
    isEdit ? "Report" : undefined,
  );

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<ReportForm>({
    resolver: zodResolver(reportSchema),
    defaultValues: {
      title: "",
      content: "",
      type: "general",
      societyId: defaultSocietyId,
    },
  });

  const contentValue = watch("content");
  const watchSocietyId = watch("societyId");
  const watchType = watch("type");

  useEffect(() => {
    if (!isEdit && defaultSocietyId && !watchSocietyId) {
      setValue("societyId", defaultSocietyId);
    }
  }, [isEdit, defaultSocietyId, watchSocietyId, setValue]);

  const loadReport = useCallback(async () => {
    if (!targetIdentifier || !canEdit) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    setLoadStatus("ready");
    try {
      const { id: resolvedId, record: r } = await loadRecordForEdit({
        client: queryClient,
        resource: "reports",
        scope: currentScope(),
        slug: targetIdentifier,
        listLimit: 100,
        fetchList: (signal) =>
          reportService.getReports(1, 100, signal).then((r) => r.data),
        fetchDetail: (id, signal) =>
          reportService.getReport(id, signal).then((r) => r.data),
        match: (r, slug) =>
          r.id === slug || slugify(r.title) === slug || r.slug === slug,
      });
      setReportId(resolvedId);
      if (!r) {
        setLoadStatus("not-found");
        return;
      }
      setReportTitle(r.title);
      const upperStatus = String(r.status || "").toUpperCase();
      setReportStatus(upperStatus === "DRAFT" ? "DRAFT" : "SUBMITTED");
      reset({
        title: r.title,
        content:
          r.content ||
          (r as unknown as { description?: string }).description ||
          "",
        type: r.type || "general",
        societyId:
          extractSocietyId(r.societyId as PopulatedSocietyRef) ||
          defaultSocietyId,
      });
    } catch (err) {
      const classified = classifyLoadError(err, "Failed to load report.");
      setLoadStatus(classified.status);
      setLoadError(classified.message);
    } finally {
      setLoading(false);
    }
  }, [targetIdentifier, canEdit, defaultSocietyId, reset]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const saveWithStatus = async (
    data: ReportForm,
    targetStatus: "DRAFT" | "SUBMITTED",
  ) => {
    setServerError(null);
    const isDraft = targetStatus === "DRAFT";
    if (isDraft) setSavingDraft(true);
    else setSubmitting(true);

    const formattedData = {
      title: data.title,
      content: data.content,
      type: data.type === "" ? undefined : data.type,
      societyId: data.societyId,
      status: targetStatus,
    };

    try {
      if (isEdit && reportId) {
        await saveReport.mutateAsync({
          id: reportId,
          data: formattedData,
          draft: isDraft,
        });
        toast.success(isDraft ? "Draft saved" : "Report updated");
      } else {
        await saveReport.mutateAsync({ data: formattedData, draft: isDraft });
        toast.success(isDraft ? "Draft saved" : "Report submitted");
      }
      void navigate("/reports");
    } catch (err) {
      const msg = extractServerError(err, "Failed to save report");
      setServerError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
      setSavingDraft(false);
    }
  };

  const societyOptions = societies.map((s) => ({
    value: s.id,
    label: s.shortName || s.name,
    description: s.name,
  }));

  const typeOptions = [
    { value: "general", label: "General" },
    { value: "financial", label: "Financial" },
    { value: "activity", label: "Activity" },
  ];

  const statusOptions = [
    { value: "DRAFT", label: "Draft" },
    { value: "SUBMITTED", label: "Submitted" },
  ];

  return (
    <CreateLayout
      backTo="/reports"
      backLabel="Reports"
      contextLabel={isEdit ? "Edit report" : "New report"}
      fallbackTitle={isEdit ? "Edit report" : "New report"}
      formId="report-form"
      onSubmit={handleSubmit((data) =>
        saveWithStatus(data, isEdit ? reportStatus : "SUBMITTED"),
      )}
      onSaveDraft={handleSubmit((data) => saveWithStatus(data, "DRAFT"))}
      submitLabel={isEdit ? "Save changes" : "Submit report"}
      submitting={submitting}
      savingDraft={savingDraft}
      serverError={serverError}
      loading={loading}
      forbidden={!isAuthorized || loadStatus === "forbidden"}
      forbiddenMessage="You do not have permission to create or edit reports."
      notFound={loadStatus === "not-found"}
      notFoundTitle="Report not found"
      notFoundMessage="The requested report could not be found."
      error={loadStatus === "error" ? loadError : null}
      onRetry={loadReport}
      titleInputProps={{
        id: "report-title",
        placeholder: "Report title",
        "aria-label": "Report title",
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
          <Property label="Category" icon={<Tag size={14} />}>
            <SelectChip
              label="Category"
              icon={<Tag size={13} />}
              value={watchType || "general"}
              options={typeOptions}
              error={errors.type?.message}
              onChange={(val) =>
                setValue("type", val as "general" | "financial" | "activity", {
                  shouldValidate: true,
                })
              }
            />
          </Property>
          {isEdit && (
            <Property label="Status" icon={<CircleDot size={14} />}>
              <SelectChip
                label="Status"
                icon={<CircleDot size={13} />}
                value={reportStatus}
                options={statusOptions}
                onChange={(val) =>
                  setReportStatus(val === "DRAFT" ? "DRAFT" : "SUBMITTED")
                }
              />
            </Property>
          )}
        </PropertyList>
      }
    >
      <Section title="Report">
        <RichTextEditor
          id="report-content"
          value={contentValue || ""}
          onChange={(html) =>
            setValue("content", html, { shouldValidate: true })
          }
          placeholder="Write report details, financial line items, or executive summary..."
          error={errors.content?.message}
          minHeight={360}
        />
      </Section>
    </CreateLayout>
  );
}
