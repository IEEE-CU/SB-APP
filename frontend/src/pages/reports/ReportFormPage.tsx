import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import DOMPurify from "dompurify";
import toast from "react-hot-toast";
import { reportService } from "@/services/reports";
import { Input, Select, Textarea } from "@/components/ui";
import {
  FormPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
import { usePermissions } from "@/hooks/usePermissions";
import { useHeldSocieties } from "@/hooks/useHeldSocieties";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { slugify } from "@/utils/slug";
import { extractServerError, extractSocietyId } from "@/lib/format";
import type { PopulatedSocietyRef } from "@/types/models";

const reportSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  content: z.string().trim().min(1, "Report content is required"),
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
  const [serverError, setServerError] = useState<string | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [reportTitle, setReportTitle] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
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
      const res = await reportService.getReports(1, 100);
      const found = res.data.data.find(
        (r) =>
          r.id === targetIdentifier ||
          slugify(r.title) === targetIdentifier ||
          r.slug === targetIdentifier,
      );
      const resolvedId = found ? found.id : targetIdentifier;
      setReportId(resolvedId);

      const resp = await reportService.getReport(resolvedId);
      const r = resp.data.data;
      if (!r) {
        setLoadStatus("not-found");
        return;
      }
      setReportTitle(r.title);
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
    loadReport();
  }, [loadReport]);

  const onSubmit = async (data: ReportForm) => {
    setServerError(null);
    setSubmitting(true);
    const formattedData = {
      title: data.title,
      content: data.content,
      type: data.type === "" ? undefined : data.type,
      societyId: data.societyId,
    };
    try {
      if (isEdit && reportId) {
        await reportService.updateReport(reportId, formattedData as never);
        toast.success("Report updated");
      } else {
        await reportService.createReport(formattedData as never);
        toast.success("Report created");
      }
      navigate("/reports");
    } catch (err) {
      const msg = extractServerError(err, "Failed to save report");
      setServerError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormPageLayout
      backTo="/reports"
      backLabel="Back to reports"
      title={isEdit ? "Edit report" : "New report"}
      fallbackTitle={isEdit ? "Edit report" : "New report"}
      formId="report-form"
      onSubmit={handleSubmit(onSubmit)}
      submitLabel={isEdit ? "Save changes" : "Submit report"}
      submitting={submitting}
      serverError={serverError}
      loading={loading}
      forbidden={!isAuthorized || loadStatus === "forbidden"}
      forbiddenMessage="You do not have permission to create or edit reports."
      notFound={loadStatus === "not-found"}
      notFoundTitle="Report not found"
      notFoundMessage="The requested report could not be found."
      error={loadStatus === "error" ? loadError : null}
      onRetry={loadReport}
      sidePanel={
        <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4">
          <h2 className="text-section text-ink">Classification</h2>
          <Select
            id="report-society"
            label="Society *"
            disabled={isEdit || (!seesAll && societies.length <= 1)}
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

          <Select
            id="report-type"
            label="Category"
            error={errors.type?.message}
            {...register("type")}
          >
            <option value="general">General</option>
            <option value="financial">Financial</option>
            <option value="activity">Activity</option>
          </Select>
        </section>
      }
    >
      <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4">
        <h2 className="text-section text-ink">Report document</h2>
        <Input
          id="report-title"
          label="Title *"
          placeholder="e.g. Q3 Financial Audit & Expenditure Log"
          error={errors.title?.message}
          {...register("title")}
        />

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-caption font-medium text-ink-secondary">
              Document body (HTML or text) *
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
                className="p-4 bg-canvas-soft border border-hairline rounded-md text-body-sm text-ink min-h-[200px] prose prose-sm max-w-none dark:prose-invert"
                dangerouslySetInnerHTML={{
                  __html: DOMPurify.sanitize(
                    contentValue || "<i>No preview content available</i>",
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
              id="report-content"
              rows={12}
              placeholder="Provide report details, financial line items, or executive summary..."
              className="font-mono text-caption"
              error={errors.content?.message}
              {...register("content")}
            />
          )}
        </div>
      </section>
    </FormPageLayout>
  );
}
