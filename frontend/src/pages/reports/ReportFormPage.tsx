import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import DOMPurify from "dompurify";
import toast from "react-hot-toast";
import { reportService } from "@/services/reports";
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
import { extractServerError, extractSocietyId } from "@/lib/format";
import type { PopulatedSocietyRef, Society } from "@/types/models";

const reportSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  content: z.string().optional(),
  type: z
    .union([z.enum(["financial", "activity", "general"]), z.literal("")])
    .optional(),
  societyId: z.string().optional(),
});

type ReportForm = z.infer<typeof reportSchema>;

export default function ReportFormPage() {
  const { slug, id } = useParams<{ slug?: string; id?: string }>();
  const targetIdentifier = slug || id;
  const isEdit = !!targetIdentifier;

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [societies, setSocieties] = useState<Society[]>([]);
  const [previewMode, setPreviewMode] = useState(false);
  const navigate = useNavigate();

  const { hasAccess } = usePermissions();
  const canEdit = hasAccess("reports", "write");
  const canCreate = hasAccess("reports", "create");
  const isAuthorized = isEdit ? canEdit : canCreate;

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<ReportForm>({
    resolver: zodResolver(reportSchema),
  });

  const contentValue = watch("content");

  useEffect(() => {
    societyService
      .getSocieties(1, 100)
      .then((res) => setSocieties(res.data.data || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!targetIdentifier) return;
    setLoading(true);
    reportService
      .getReports(1, 100)
      .then((res) => {
        const found = res.data.data.find(
          (r) =>
            r.id === targetIdentifier ||
            slugify(r.title) === targetIdentifier ||
            r.slug === targetIdentifier,
        );
        const resolvedId = found ? found.id : targetIdentifier;
        setReportId(resolvedId);

        return reportService.getReport(resolvedId).then((resp) => {
          const r = resp.data.data;
          reset({
            title: r.title,
            content:
              r.content ||
              (r as unknown as { description?: string }).description ||
              "",
            type: r.type,
            societyId: extractSocietyId(r.societyId as PopulatedSocietyRef),
          });
        });
      })
      .catch((err) =>
        toast.error(extractServerError(err, "Failed to load report")),
      )
      .finally(() => setLoading(false));
  }, [targetIdentifier, reset]);

  if (!isAuthorized) return <Navigate to="/reports" replace />;
  if (loading) return <LoadingSpinner />;

  const onSubmit = async (data: ReportForm) => {
    setServerError(null);
    setSubmitting(true);
    const formattedData = {
      ...data,
      type: data.type === "" ? undefined : data.type,
      societyId: data.societyId === "" ? undefined : data.societyId,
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
    <div className="flex flex-col gap-5 max-w-3xl">
      <button
        type="button"
        onClick={() => navigate("/reports")}
        className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
      >
        <ArrowLeft size={15} />
        <span>Back to reports</span>
      </button>

      <PageHeader
        title={isEdit ? "Edit report" : "New report"}
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigate("/reports")}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="report-form"
              size="sm"
              loading={submitting}
            >
              {isEdit ? "Save changes" : "Submit report"}
            </Button>
          </div>
        }
      />

      <form
        id="report-form"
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
          placeholder="e.g. Q3 Financial Audit & Expenditure Log"
          error={errors.title?.message}
          {...register("title")}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            label="Category"
            error={errors.type?.message}
            {...register("type")}
          >
            <option value="">Select type</option>
            <option value="financial">Financial</option>
            <option value="activity">Activity</option>
            <option value="general">General</option>
          </Select>

          <Select label="Society" {...register("societyId")}>
            <option value="">Select a society</option>
            {societies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.shortName || s.name.substring(0, 4)})
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-caption font-medium text-ink-secondary">
              Document body (HTML or text)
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
              className="p-4 bg-canvas-soft border border-hairline rounded-md text-body-sm text-ink min-h-[200px] prose prose-sm max-w-none dark:prose-invert"
              dangerouslySetInnerHTML={{
                __html: DOMPurify.sanitize(
                  contentValue || "<i>No preview content available</i>",
                ),
              }}
            />
          ) : (
            <Textarea
              rows={10}
              placeholder="Provide report details, financial line items, or executive summary..."
              className="font-mono text-caption"
              {...register("content")}
            />
          )}
        </div>
      </form>
    </div>
  );
}
