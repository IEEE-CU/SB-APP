import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import DOMPurify from "dompurify";
import { AlertCircle, ArrowLeft, Calendar, Users } from "lucide-react";
import toast from "react-hot-toast";
import { announcementService } from "@/services/announcements";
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
import type { Announcement } from "@/types/models";

export default function AnnouncementDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnnouncement = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      const listRes = await announcementService.getAnnouncements(1, 100);
      const found = listRes.data.data.find(
        (a) => a.id === slug || slugify(a.title) === slug,
      );
      const targetId = found ? found.id : slug;
      const res = await announcementService.getAnnouncement(targetId);
      setAnnouncement(res.data.data);
    } catch (err) {
      setError(extractServerError(err, "Failed to load announcement."));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadAnnouncement();
  }, [loadAnnouncement]);

  const handleDelete = async () => {
    if (!announcement) return;
    try {
      await announcementService.deleteAnnouncement(announcement.id);
      toast.success("Announcement deleted");
      navigate("/announcements");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to delete announcement"));
    }
  };

  if (loading) return <LoadingSpinner />;

  if (error || !announcement) {
    return (
      <div className="flex flex-col gap-4 max-w-4xl">
        <button
          type="button"
          onClick={() => navigate("/announcements")}
          className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
        >
          <ArrowLeft size={15} />
          <span>Back to announcements</span>
        </button>
        <div className="border border-hairline rounded-md bg-surface p-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-body-sm text-red-600">
            <AlertCircle size={16} />
            <span>{error || "Announcement not found."}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={loadAnnouncement}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const societyLabel = extractSocietyName(announcement.societyId);
  const senderName = (announcement as unknown as { senderName?: string })
    .senderName;
  const bodyContent =
    announcement.content ||
    (announcement as unknown as { message?: string }).message;

  return (
    <div className="flex flex-col gap-5 max-w-4xl">
      <button
        type="button"
        onClick={() => navigate("/announcements")}
        className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
      >
        <ArrowLeft size={15} />
        <span>Back to announcements</span>
      </button>

      <PageHeader
        title={announcement.title}
        actions={
          <div className="flex items-center gap-2">
            <PermissionGate module="announcements" action="write">
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  navigate(`/announcements/${slugify(announcement.title)}/edit`)
                }
              >
                Edit
              </Button>
            </PermissionGate>
            <PermissionGate module="announcements" action="delete">
              <Button variant="danger" size="sm" onClick={handleDelete}>
                Delete
              </Button>
            </PermissionGate>
          </div>
        }
      />

      {/* Metadata strip */}
      <div className="flex flex-wrap items-center gap-4 border border-hairline rounded-md bg-surface px-4 py-3 text-caption text-ink-muted">
        {announcement.priority && (
          <Badge variant={statusBadgeVariant(announcement.priority)}>
            <span className="capitalize">{announcement.priority}</span>
          </Badge>
        )}

        <span className="inline-flex items-center gap-1.5">
          <Users size={14} />
          <span className="capitalize">
            {formatStatus(announcement.targetAudience || "ALL")}
          </span>
          {societyLabel ? ` · ${societyLabel}` : ""}
        </span>

        <span className="inline-flex items-center gap-1.5">
          <Calendar size={14} />
          <span>Posted {formatDate(announcement.createdAt)}</span>
        </span>

        {senderName && <span>By {senderName}</span>}
      </div>

      {/* Body */}
      <section className="border border-hairline rounded-md bg-surface p-6">
        <div
          className="text-body-sm text-ink leading-relaxed prose prose-sm max-w-none dark:prose-invert"
          dangerouslySetInnerHTML={{
            __html: DOMPurify.sanitize(
              bodyContent || "<p>No content provided.</p>",
            ),
          }}
        />
      </section>
    </div>
  );
}
