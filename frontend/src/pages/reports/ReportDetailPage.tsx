import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import DOMPurify from "dompurify";
import { Building2, Calendar, FileText, Printer } from "lucide-react";
import toast from "react-hot-toast";
import { reportService } from "@/services/reports";
import { Badge, Button, ConfirmModal } from "@/components/ui";
import {
  DetailPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
import PermissionGate from "@/components/PermissionGate";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { slugify } from "@/utils/slug";
import {
  extractServerError,
  extractSocietyName,
  formatDate,
  formatStatus,
  statusBadgeVariant,
} from "@/lib/format";
import type { PopulatedSocietyRef, Report } from "@/types/models";

export default function ReportDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadStatus, setLoadStatus] = useState<
    "ready" | "not-found" | "forbidden" | "error"
  >("ready");
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useBreadcrumbLabel(slug, report?.title, "Report");

  const loadReport = useCallback(async () => {
    if (!slug) {
      setLoadStatus("not-found");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setLoadStatus("ready");
    try {
      const listRes = await reportService.getReports(1, 100);
      const found = listRes.data.data.find(
        (r) => r.id === slug || slugify(r.title) === slug || r.slug === slug,
      );
      const targetId = found ? found.id : slug;
      const res = await reportService.getReport(targetId);
      if (!res.data.data) {
        setReport(null);
        setLoadStatus("not-found");
        return;
      }
      setReport(res.data.data);
    } catch (err) {
      const classified = classifyLoadError(err, "Failed to load report.");
      setLoadStatus(classified.status);
      setError(classified.message);
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleDelete = async () => {
    if (!report) return;
    setDeleting(true);
    try {
      await reportService.deleteReport(report.id);
      toast.success("Report deleted");
      setConfirmDeleteOpen(false);
      void navigate("/reports");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to delete report"));
    } finally {
      setDeleting(false);
    }
  };

  const societyLabel = report
    ? extractSocietyName(
        report.societyId as PopulatedSocietyRef,
        report.societyName,
      )
    : "";
  const bodyContent = report
    ? report.content ||
      (report as unknown as { description?: string }).description
    : "";

  return (
    <>
      <DetailPageLayout
        backTo="/reports"
        backLabel="Back to reports"
        printHiddenBack
        title={report?.title || "Report"}
        fallbackTitle="Report"
        loading={loading}
        forbidden={loadStatus === "forbidden"}
        notFound={loadStatus === "not-found" || (!loading && !error && !report)}
        notFoundTitle="Report not found"
        notFoundMessage="This report does not exist or is not accessible in your unit."
        error={loadStatus === "error" ? error : null}
        onRetry={loadReport}
        actions={
          report && (
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => window.print()}
              >
                <Printer size={14} />
                <span>Print</span>
              </Button>
              <PermissionGate module="reports" action="write">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    navigate(
                      `/reports/${report.slug || slugify(report.title)}/edit`,
                    )
                  }
                >
                  Edit
                </Button>
              </PermissionGate>
              <PermissionGate module="reports" action="delete">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  Delete
                </Button>
              </PermissionGate>
            </div>
          )
        }
        sidePanel={
          report && (
            <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-3">
              <h2 className="text-section text-ink">Metadata</h2>
              <dl className="flex flex-col gap-2 text-body-sm">
                <div className="flex justify-between items-center gap-2">
                  <dt className="text-ink-muted">Type</dt>
                  <dd>
                    <Badge variant="neutral">
                      <span className="capitalize">
                        {report.type || "general"}
                      </span>
                    </Badge>
                  </dd>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <dt className="text-ink-muted">Status</dt>
                  <dd>
                    <Badge
                      variant={statusBadgeVariant(report.status || "DRAFT")}
                    >
                      <span className="capitalize">
                        {formatStatus(report.status || "DRAFT")}
                      </span>
                    </Badge>
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Society</dt>
                  <dd className="text-ink font-medium text-right">
                    {societyLabel || "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Submitted</dt>
                  <dd className="text-ink-secondary tabular-nums text-right">
                    {formatDate(report.createdAt)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Reference</dt>
                  <dd className="text-ink-muted font-mono text-caption text-right">
                    {report.id.slice(0, 8)}
                  </dd>
                </div>
              </dl>
            </section>
          )
        }
      >
        {report && (
          <>
            <div className="flex flex-wrap items-center gap-4 border border-hairline rounded-md bg-surface px-4 py-3 text-caption text-ink-muted">
              <div className="flex items-center gap-1.5">
                <Badge variant="neutral">
                  <span className="capitalize">{report.type || "general"}</span>
                </Badge>
                <Badge variant={statusBadgeVariant(report.status || "DRAFT")}>
                  <span className="capitalize">
                    {formatStatus(report.status || "DRAFT")}
                  </span>
                </Badge>
              </div>

              <span className="inline-flex items-center gap-1.5">
                <Calendar size={14} />
                <span>Submitted {formatDate(report.createdAt)}</span>
              </span>

              {societyLabel && (
                <span className="inline-flex items-center gap-1.5">
                  <Building2 size={14} />
                  <span>{societyLabel}</span>
                </span>
              )}

              <span className="inline-flex items-center gap-1.5 font-mono">
                <FileText size={14} />
                <span>{report.id.slice(0, 8)}</span>
              </span>
            </div>

            <section className="border border-hairline rounded-md bg-surface p-5 sm:p-6">
              <div
                className="text-body-sm text-ink leading-relaxed prose prose-sm max-w-none dark:prose-invert"
                dangerouslySetInnerHTML={{
                  __html: DOMPurify.sanitize(
                    bodyContent ||
                      "<p>No content provided for this report.</p>",
                  ),
                }}
              />
            </section>
          </>
        )}
      </DetailPageLayout>

      {report && (
        <ConfirmModal
          isOpen={confirmDeleteOpen}
          onClose={() => setConfirmDeleteOpen(false)}
          onConfirm={handleDelete}
          title="Delete report"
          description={`Delete "${report.title}"? This action cannot be undone.`}
          confirmLabel="Delete"
          loading={deleting}
        />
      )}
    </>
  );
}
