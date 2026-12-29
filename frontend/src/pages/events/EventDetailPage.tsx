import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Calendar, CheckCircle, MapPin, Tag, Users } from "lucide-react";
import toast from "react-hot-toast";
import { eventService } from "@/services/events";
import { useEventList, useEventDetail } from "@/queries/lists";
import { detailView, resolveTargetId } from "@/queries/detailView";
import { useCachedRow } from "@/queries/useSeed";
import { useWrite } from "@/queries/useWrite";
import type { Event } from "@/types/models";
import { Badge, Button, ConfirmModal, EmptyState } from "@/components/ui";
import { DetailPageLayout } from "@/components/layout/PageLayouts";
import PermissionGate from "@/components/PermissionGate";
import Attendees from "@/components/events/Attendees";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuthStore } from "@/store/authStore";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { slugify } from "@/utils/slug";
import { branchDay } from "@/pages/tasks/taskDates";
import {
  extractServerError,
  extractSocietyId,
  extractSocietyName,
  formatDate,
  formatStatus,
  statusBadgeVariant,
} from "@/lib/format";

export default function EventDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const [isRegistered, setIsRegistered] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const matches = (e: Event, s: string) =>
    e.id === s || slugify(e.title) === s || e.slug === s;
  // A row in any cached list (the one the user just clicked in) skips the wait for the 100-row list.
  const cached = useCachedRow<Event>(
    "events",
    (e) => !!slug && matches(e, slug),
    slug,
  );
  const list = useEventList(1, 100, { enabled: !cached });
  const detail = useEventDetail(
    resolveTargetId(slug, list, matches, cached),
    cached,
  );
  const {
    item: event,
    loading,
    status: loadStatus,
    error,
    reload: loadEvent,
  } = detailView(slug, list, detail, "Failed to load event.", {
    listNeeded: !cached,
  });
  useBreadcrumbLabel(slug, event?.title, "Event");
  const { isSuperAdmin, hasAccess } = usePermissions();
  const ownSocietyId = useAuthStore((s) => s.userScope?.societyId);
  const seesAttendees =
    isSuperAdmin ||
    (hasAccess("events", "edit") &&
      !!ownSocietyId &&
      extractSocietyId(event?.societyId) === ownSocietyId);
  const register = useWrite("events", (id: string) =>
    eventService.registerEvent(id),
  );
  const registering = register.isPending;
  const complete = useWrite("events", (id: string) =>
    eventService.completeEvent(id),
  );
  const state = String(event?.status ?? "").toUpperCase();
  const canComplete =
    !!event &&
    !["COMPLETED", "CANCELLED", "ARCHIVED"].includes(state) &&
    String(event.date).slice(0, 10) <= branchDay();
  const remove = useWrite(
    "events",
    (id: string) => eventService.deleteEvent(id),
    { leavesPage: true },
  );

  const handleRegister = async () => {
    if (!event || isRegistered) return;
    try {
      await register.mutateAsync(event.id);
      setIsRegistered(true);
      toast.success("Registered for event");
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { status?: number; data?: { message?: string } };
      };
      const msg = extractServerError(err, "Failed to register for event");
      if (
        axiosErr?.response?.status === 400 &&
        msg.toLowerCase().includes("already registered")
      ) {
        setIsRegistered(true);
        toast.success("You are already registered for this event");
      } else {
        toast.error(msg);
      }
    }
  };

  const handleComplete = async () => {
    if (!event) return;
    try {
      await complete.mutateAsync(event.id);
      toast.success("Marked as completed. The secretary has a report task.");
      setConfirmCompleteOpen(false);
    } catch (err) {
      toast.error(extractServerError(err, "Failed to complete the event"));
    }
  };

  const handleDelete = async () => {
    if (!event) return;
    setDeleting(true);
    try {
      await remove.mutateAsync(event.id);
      toast.success("Event deleted");
      setConfirmDeleteOpen(false);
      void navigate("/events");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to delete event"));
    } finally {
      setDeleting(false);
    }
  };

  const societyLabel = event
    ? extractSocietyName(event.societyId, event.societyName)
    : "";
  const venueLabel = event?.venue || event?.location;
  const typeLabel = event?.eventType || event?.type;
  const participantCount = event?.participants ?? event?.capacity;

  return (
    <>
      <DetailPageLayout
        backTo="/events"
        backLabel="Back to events"
        title={event?.title || "Event"}
        fallbackTitle="Event"
        loading={loading}
        forbidden={loadStatus === "forbidden"}
        notFound={loadStatus === "not-found" || (!loading && !error && !event)}
        notFoundTitle="Event not found"
        notFoundMessage="This event does not exist or is not accessible in your unit."
        error={loadStatus === "error" ? error : null}
        onRetry={loadEvent}
        actions={
          event && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={isRegistered ? "secondary" : "primary"}
                size="sm"
                loading={registering}
                disabled={isRegistered}
                onClick={handleRegister}
              >
                {isRegistered ? (
                  <>
                    <CheckCircle size={14} />
                    <span>Registered</span>
                  </>
                ) : (
                  <span>Register</span>
                )}
              </Button>
              {canComplete && (
                <PermissionGate module="events" action="edit">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setConfirmCompleteOpen(true)}
                  >
                    Mark completed
                  </Button>
                </PermissionGate>
              )}
              <PermissionGate module="events" action="write">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    navigate(
                      `/events/${event.slug || slugify(event.title)}/edit`,
                    )
                  }
                >
                  Edit
                </Button>
              </PermissionGate>
              <PermissionGate module="events" action="delete">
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
          event && (
            <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-3">
              <h2 className="text-section text-ink">Details</h2>
              <dl className="flex flex-col gap-2 text-body-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Society</dt>
                  <dd className="text-ink font-medium text-right">
                    {societyLabel || "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Type</dt>
                  <dd className="text-ink font-medium text-right">
                    {typeLabel || "—"}
                  </dd>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <dt className="text-ink-muted">Status</dt>
                  <dd>
                    <Badge variant={statusBadgeVariant(event.status)}>
                      <span className="capitalize">
                        {formatStatus(event.status)}
                      </span>
                    </Badge>
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Created</dt>
                  <dd className="text-ink-secondary text-right tabular-nums">
                    {formatDate(event.createdAt)}
                  </dd>
                </div>
              </dl>
            </section>
          )
        }
      >
        {event && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="border border-hairline rounded-md bg-surface p-3.5 flex items-start gap-2.5">
                <Calendar size={16} className="text-primary mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-caption text-ink-muted">Date & time</p>
                  <p className="text-body-sm font-medium text-ink truncate">
                    {formatDate(event.date)}
                    {event.time ? ` · ${event.time}` : ""}
                  </p>
                </div>
              </div>

              <div className="border border-hairline rounded-md bg-surface p-3.5 flex items-start gap-2.5">
                <MapPin size={16} className="text-primary mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-caption text-ink-muted">Location</p>
                  <p className="text-body-sm font-medium text-ink truncate">
                    {venueLabel || "—"}
                  </p>
                </div>
              </div>

              <div className="border border-hairline rounded-md bg-surface p-3.5 flex items-start gap-2.5">
                <Users size={16} className="text-primary mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-caption text-ink-muted">
                    Expected participants
                  </p>
                  <p className="text-body-sm font-medium text-ink tabular-nums">
                    {participantCount !== undefined ? participantCount : "—"}
                  </p>
                </div>
              </div>

              <div className="border border-hairline rounded-md bg-surface p-3.5 flex items-start gap-2.5">
                <Tag size={16} className="text-primary mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-caption text-ink-muted">Status & type</p>
                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                    <Badge variant={statusBadgeVariant(event.status)}>
                      <span className="capitalize">
                        {formatStatus(event.status)}
                      </span>
                    </Badge>
                    {typeLabel && (
                      <span className="text-caption text-ink-secondary">
                        {typeLabel}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <section className="border border-hairline rounded-md bg-surface p-5">
              <h2 className="text-section text-ink mb-2">About this event</h2>
              <p className="text-body-sm text-ink-secondary leading-relaxed whitespace-pre-line">
                {event.description || "No description provided."}
              </p>
            </section>

            <section className="border border-hairline rounded-md bg-surface p-5">
              <h2 className="text-section text-ink mb-3">Speakers</h2>
              {event.speakers && event.speakers.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {event.speakers.map((sp, idx) => (
                    <div
                      key={sp.id || idx}
                      className="p-3 rounded-md border border-hairline bg-canvas-soft flex items-start gap-3"
                    >
                      <div className="w-8 h-8 rounded-md bg-primary-soft text-primary font-semibold text-body-sm flex items-center justify-center shrink-0">
                        {sp.name?.[0] || "S"}
                      </div>
                      <div className="min-w-0">
                        <p className="text-body-sm font-medium text-ink truncate">
                          {sp.name}
                        </p>
                        {(sp.designation || sp.role) && (
                          <p className="text-caption text-primary truncate">
                            {sp.designation || sp.role}
                          </p>
                        )}
                        {sp.organization && (
                          <p className="text-caption text-ink-muted truncate">
                            {sp.organization}
                          </p>
                        )}
                        {sp.presentationTitle && (
                          <p className="text-caption text-ink-secondary mt-1">
                            {sp.presentationTitle}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  className="border-0 py-6"
                  title="No speakers listed"
                  description="Speakers added to this event will appear here."
                />
              )}
            </section>

            {seesAttendees && <Attendees eventId={event.id} />}
          </>
        )}
      </DetailPageLayout>

      {event && (
        <ConfirmModal
          isOpen={confirmCompleteOpen}
          onClose={() => setConfirmCompleteOpen(false)}
          onConfirm={handleComplete}
          title="Mark event completed"
          description={`"${event.title}" took place? The secretary gets a task to write its report, due in 7 days.`}
          confirmLabel="Mark completed"
          variant="primary"
          loading={complete.isPending}
        />
      )}
      {event && (
        <ConfirmModal
          isOpen={confirmDeleteOpen}
          onClose={() => setConfirmDeleteOpen(false)}
          onConfirm={handleDelete}
          title="Delete event"
          description={`Delete "${event.title}"? This action cannot be undone.`}
          confirmLabel="Delete"
          loading={deleting}
        />
      )}
    </>
  );
}
