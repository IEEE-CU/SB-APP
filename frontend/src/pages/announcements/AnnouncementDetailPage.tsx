import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { sanitizeHtml } from "@/components/ui/RichTextEditor";
import { Calendar, Users } from "lucide-react";
import toast from "react-hot-toast";
import { announcementService } from "@/services/announcements";
import { useAnnouncementList, useAnnouncementDetail } from "@/queries/lists";
import { detailView, resolveTargetId } from "@/queries/detailView";
import { useCachedRow } from "@/queries/useSeed";
import { useWrite } from "@/queries/useWrite";
import { Badge, Button, ConfirmModal } from "@/components/ui";
import { DetailPageLayout } from "@/components/layout/PageLayouts";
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

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const matches = (a: Announcement, s: string) =>
    a.id === s || slugify(a.title) === s;
  // A row in any cached list (the one the user just clicked in) skips the wait for the 100-row list.
  const cached = useCachedRow<Announcement>(
    "announcements",
    (a) => !!slug && matches(a, slug),
    slug,
  );
  const list = useAnnouncementList(1, 100, { enabled: !cached });
  const detail = useAnnouncementDetail(
    resolveTargetId(slug, list, matches, cached),
    cached,
  );
  const {
    item: announcement,
    loading,
    status: loadStatus,
    error,
    reload: loadAnnouncement,
  } = detailView(slug, list, detail, "Failed to load announcement.", {
    listNeeded: !cached,
  });
  useBreadcrumbLabel(slug, announcement?.title, "Announcement");
  const remove = useWrite(
    "announcements",
    (id: string) => announcementService.deleteAnnouncement(id),
    { leavesPage: true },
  );

  const handleDelete = async () => {
    if (!announcement) return;
    setDeleting(true);
    try {
      await remove.mutateAsync(announcement.id);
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
                  __html: sanitizeHtml(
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
