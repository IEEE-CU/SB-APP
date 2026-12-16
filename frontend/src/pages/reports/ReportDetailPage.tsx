import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import DOMPurify from "dompurify";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  FileText,
  Printer,
} from "lucide-react";
import toast from "react-hot-toast";
import { reportService } from "@/services/reports";
import { Badge, Button, LoadingSpinner, PageHeader } from "@/components/ui";
import PermissionGate from "@/components/PermissionGate";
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
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      const listRes = await reportService.getReports(1, 100);
      const found = listRes.data.data.find(
        (r) => r.id === slug || slugify(r.title) === slug || r.slug === slug,
      );
      const targetId = found ? found.id : slug;
      const res = await reportService.getReport(targetId);
      setReport(res.data.data);
    } catch (err) {
      setError(extractServerError(err, "Failed to load report."));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleDelete = async () => {
    if (!report) return;
    try {
      await reportService.deleteReport(report.id);
      toast.success("Report deleted");
      navigate("/reports");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to delete report"));
    }
  };

  if (loading) return <LoadingSpinner />;

  if (error || !report) {
    return (
      <div className="flex flex-col gap-4 max-w-4xl">
        <button
          type="button"
          onClick={() => navigate("/reports")}
          className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit print:hidden"
        >
          <ArrowLeft size={15} />
          <span>Back to reports</span>
        </button>
        <div className="border border-hairline rounded-md bg-surface p-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-body-sm text-red-600">
            <AlertCircle size={16} />
            <span>{error || "Report not found."}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={loadReport}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const societyLabel = extractSocietyName(
    report.societyId as PopulatedSocietyRef,
    report.societyName,
  );
  const bodyContent =
    report.content ||
    (report as unknown as { description?: string }).description;

  return (
    <div className="flex flex-col gap-5 max-w-4xl">
      <button
        type="button"
        onClick={() => navigate("/reports")}
        className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit print:hidden"
      >
        <ArrowLeft size={15} />
        <span>Back to reports</span>
      </button>

      <PageHeader
        title={report.title}
        actions={
          <div className="flex items-center gap-2 print:hidden">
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
              <Button variant="danger" size="sm" onClick={handleDelete}>
                Delete
              </Button>
            </PermissionGate>
          </div>
        }
      />

      {/* Metadata strip */}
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

      {/* Document body */}
      <section className="border border-hairline rounded-md bg-surface p-6">
        <div
          className="text-body-sm text-ink leading-relaxed prose prose-sm max-w-none dark:prose-invert"
          dangerouslySetInnerHTML={{
            __html: DOMPurify.sanitize(
              bodyContent || "<p>No content provided for this report.</p>",
            ),
          }}
        />
      </section>
    </div>
  );
}
