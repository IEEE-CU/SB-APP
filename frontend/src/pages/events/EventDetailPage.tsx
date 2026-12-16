import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle,
  MapPin,
  Tag,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import { eventService } from "@/services/events";
import {
  Badge,
  Button,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import PermissionGate from "@/components/PermissionGate";
import { slugify } from "@/utils/slug";
import {
  extractServerError,
  extractSocietyName,
  formatDate,
  formatStatus,
  statusBadgeVariant,
} from "@/lib/format";
import type { Event } from "@/types/models";

export default function EventDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);

  const loadEvent = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      const listRes = await eventService.getEvents(1, 100);
      const found = listRes.data.data.find(
        (e) => e.id === slug || slugify(e.title) === slug || e.slug === slug,
      );
      const targetId = found ? found.id : slug;
      const res = await eventService.getEvent(targetId);
      setEvent(res.data.data);
    } catch (err) {
      setError(extractServerError(err, "Failed to load event."));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadEvent();
  }, [loadEvent]);

  const handleRegister = async () => {
    if (!event || isRegistered) return;
    setRegistering(true);
    try {
      await eventService.registerEvent(event.id);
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
    } finally {
      setRegistering(false);
    }
  };

  const handleDelete = async () => {
    if (!event) return;
    try {
      await eventService.deleteEvent(event.id);
      toast.success("Event deleted");
      navigate("/events");
    } catch (err) {
      toast.error(extractServerError(err, "Failed to delete event"));
    }
  };

  if (loading) return <LoadingSpinner />;

  if (error || !event) {
    return (
      <div className="flex flex-col gap-4 max-w-4xl">
        <button
          type="button"
          onClick={() => navigate("/events")}
          className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
        >
          <ArrowLeft size={15} />
          <span>Back to events</span>
        </button>
        <div className="border border-hairline rounded-md bg-surface p-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-body-sm text-red-600">
            <AlertCircle size={16} />
            <span>{error || "Event not found."}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={loadEvent}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const societyLabel = extractSocietyName(event.societyId, event.societyName);
  const venueLabel = event.venue || event.location;
  const typeLabel = event.eventType || event.type;
  const participantCount = event.participants ?? event.capacity;

  return (
    <div className="flex flex-col gap-5 max-w-5xl">
      <button
        type="button"
        onClick={() => navigate("/events")}
        className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
      >
        <ArrowLeft size={15} />
        <span>Back to events</span>
      </button>

      <PageHeader
        title={event.title}
        actions={
          <div className="flex items-center gap-2">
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
            <PermissionGate module="events" action="write">
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  navigate(`/events/${event.slug || slugify(event.title)}/edit`)
                }
              >
                Edit
              </Button>
            </PermissionGate>
            <PermissionGate module="events" action="delete">
              <Button variant="danger" size="sm" onClick={handleDelete}>
                Delete
              </Button>
            </PermissionGate>
          </div>
        }
      />

      {/* Metadata strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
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
            <p className="text-caption text-ink-muted">Expected participants</p>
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
                <span className="capitalize">{formatStatus(event.status)}</span>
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

      {/* Main content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 flex flex-col gap-4">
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
        </div>

        <aside className="flex flex-col gap-4">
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
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Created</dt>
                <dd className="text-ink-secondary text-right tabular-nums">
                  {formatDate(event.createdAt)}
                </dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
