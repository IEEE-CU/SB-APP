import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import DOMPurify from "dompurify";
import { Calendar, Users } from "lucide-react";
import toast from "react-hot-toast";
import { announcementService } from "@/services/announcements";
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
import type { Announcement } from "@/types/models";

export default function AnnouncementDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadStatus, setLoadStatus] = useState<
    "ready" | "not-found" | "forbidden" | "error"
  >("ready");
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useBreadcrumbLabel(slug, announcement?.title, "Announcement");

  const loadAnnouncement = useCallback(async () => {
    if (!slug) {
      setLoadStatus("not-found");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setLoadStatus("ready");
    try {
      const listRes = await announcementService.getAnnouncements(1, 100);
      const found = listRes.data.data.find(
        (a) => a.id === slug || slugify(a.title) === slug,
      );
      const targetId = found ? found.id : slug;
      const res = await announcementService.getAnnouncement(targetId);
      if (!res.data.data) {
        setAnnouncement(null);
        setLoadStatus("not-found");
        return;
      }
      setAnnouncement(res.data.data);
    } catch (err) {
      const classified = classifyLoadError(err, "Failed to load announcement.");
      setLoadStatus(classified.status);
      setError(classified.message);
      setAnnouncement(null);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadAnnouncement();
  }, [loadAnnouncement]);

  const handleDelete = async () => {
    if (!announcement) return;
    setDeleting(true);
    try {
      await announcementService.deleteAnnouncement(announcement.id);
      toast.success("Announcement deleted");
      setConfirmDeleteOpen(false);
      void navigate("/announcements");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to delete announcement"));
    } finally {
      setDeleting(false);
    }
  };

  const societyLabel = announcement
    ? extractSocietyName(announcement.societyId)
    : "";
  const senderName = (
    announcement as (Announcement & { senderName?: string }) | null
  )?.senderName;
  const bodyContent = announcement
    ? announcement.content ||
      (announcement as unknown as { message?: string }).message
    : "";

  return (
    <>
      <DetailPageLayout
        backTo="/announcements"
        backLabel="Back to announcements"
        title={announcement?.title || "Announcement"}
        fallbackTitle="Announcement"
        loading={loading}
        forbidden={loadStatus === "forbidden"}
        notFound={
          loadStatus === "not-found" || (!loading && !error && !announcement)
        }
        notFoundTitle="Announcement not found"
        notFoundMessage="This announcement does not exist or is not visible to your account."
        error={loadStatus === "error" ? error : null}
        onRetry={loadAnnouncement}
        actions={
          announcement && (
            <div className="flex flex-wrap items-center gap-2">
              <PermissionGate module="announcements" action="write">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    navigate(
                      `/announcements/${slugify(announcement.title)}/edit`,
                    )
                  }
                >
                  Edit
                </Button>
              </PermissionGate>
              <PermissionGate module="announcements" action="delete">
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
          announcement && (
            <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-3">
              <h2 className="text-section text-ink">Details</h2>
              <dl className="flex flex-col gap-2 text-body-sm">
                <div className="flex justify-between items-center gap-2">
                  <dt className="text-ink-muted">Audience</dt>
                  <dd className="text-ink font-medium capitalize text-right">
                    {formatStatus(announcement.targetAudience || "ALL")}
                  </dd>
                </div>
                {societyLabel && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">Society</dt>
                    <dd className="text-ink font-medium text-right">
                      {societyLabel}
                    </dd>
                  </div>
                )}
                {senderName && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">Posted by</dt>
                    <dd className="text-ink text-right">{senderName}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Posted</dt>
                  <dd className="text-ink-secondary tabular-nums text-right">
                    {formatDate(announcement.createdAt)}
                  </dd>
                </div>
              </dl>
            </section>
          )
        }
      >
        {announcement && (
          <>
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

            <section className="border border-hairline rounded-md bg-surface p-5 sm:p-6">
              <div
                className="text-body-sm text-ink leading-relaxed prose prose-sm max-w-none dark:prose-invert"
                dangerouslySetInnerHTML={{
                  __html: DOMPurify.sanitize(
                    bodyContent || "<p>No content provided.</p>",
                  ),
                }}
              />
            </section>
          </>
        )}
      </DetailPageLayout>

      {announcement && (
        <ConfirmModal
          isOpen={confirmDeleteOpen}
          onClose={() => setConfirmDeleteOpen(false)}
          onConfirm={handleDelete}
          title="Delete announcement"
          description={`Delete "${announcement.title}"? This action cannot be undone.`}
          confirmLabel="Delete"
          loading={deleting}
        />
      )}
    </>
  );
}
