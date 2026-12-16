import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { eventService } from "@/services/events";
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
import {
  extractServerError,
  extractSocietyId,
  toDateInputValue,
} from "@/lib/format";
import type {
  CreateEventPayload,
  EventStatus,
  EventType,
  Society,
} from "@/types/models";

const EVENT_TYPES: readonly EventType[] = [
  "Workshop",
  "Seminar",
  "Conference",
  "Competition",
  "Field Trip",
  "Outreach",
  "Social Event",
  "Other",
];

const EVENT_STATUSES: readonly EventStatus[] = [
  "DRAFT",
  "PROPOSED",
  "APPROVED",
  "PUBLISHED",
  "REGISTRATION_OPEN",
  "ONGOING",
  "COMPLETED",
  "ARCHIVED",
  "CANCELLED",
];

const eventSchema = z.object({
  title: z.string().trim().min(1, "Event title is required"),
  description: z.string().trim().min(1, "Event description is required"),
  eventType: z.enum([
    "Workshop",
    "Seminar",
    "Conference",
    "Competition",
    "Field Trip",
    "Outreach",
    "Social Event",
    "Other",
  ]),
  date: z.string().min(1, "Event date is required"),
  time: z.string().optional(),
  venue: z.string().trim().min(1, "Venue is required"),
  participants: z.coerce.number().min(0, "Participants must be 0 or greater"),
  societyId: z.string().optional(),
  status: z.enum([
    "DRAFT",
    "PROPOSED",
    "APPROVED",
    "PUBLISHED",
    "REGISTRATION_OPEN",
    "ONGOING",
    "COMPLETED",
    "ARCHIVED",
    "CANCELLED",
  ]),
});

type EventFormInput = z.input<typeof eventSchema>;
type EventForm = z.output<typeof eventSchema>;

interface SpeakerField {
  name: string;
  designation: string;
  organization: string;
  presentationTitle: string;
}

export default function EventFormPage() {
  const { slug, id } = useParams<{ slug?: string; id?: string }>();
  const targetIdentifier = slug || id;
  const isEdit = !!targetIdentifier;

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [speakerError, setSpeakerError] = useState<string | null>(null);
  const [eventId, setEventId] = useState<string | null>(null);
  const [societies, setSocieties] = useState<Society[]>([]);
  const [speakers, setSpeakers] = useState<SpeakerField[]>([]);

  const navigate = useNavigate();
  const { hasAccess } = usePermissions();
  const canCreate = hasAccess("events", "create");
  const canEdit = hasAccess("events", "write");
  const isAuthorized = isEdit ? canEdit : canCreate;

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<EventFormInput, unknown, EventForm>({
    resolver: zodResolver(eventSchema),
    defaultValues: {
      status: "DRAFT",
      eventType: "Workshop",
      participants: 0,
      time: "",
      venue: "",
      description: "",
      date: "",
      societyId: "",
    },
  });

  const watchTitle = watch("title");
  const generatedSlug = slugify(watchTitle || "new-ieee-event");

  useEffect(() => {
    societyService
      .getSocieties(1, 100)
      .then((res) => setSocieties(res.data.data || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!targetIdentifier || !canEdit) {
      setLoading(false);
      return;
    }
    setLoading(true);
    eventService
      .getEvents(1, 100)
      .then((res) => {
        const found = res.data.data.find(
          (e) =>
            e.id === targetIdentifier ||
            slugify(e.title) === targetIdentifier ||
            e.slug === targetIdentifier,
        );
        const resolvedId = found ? found.id : targetIdentifier;
        setEventId(resolvedId);

        return eventService.getEvent(resolvedId).then((r) => {
          const e = r.data.data;
          const rawType = e.eventType || e.type;
          const normalizedType: EventType = EVENT_TYPES.includes(
            rawType as EventType,
          )
            ? (rawType as EventType)
            : "Workshop";
          const upperStatus = String(e.status || "").toUpperCase();
          const normalizedStatus: EventStatus = EVENT_STATUSES.includes(
            upperStatus as EventStatus,
          )
            ? (upperStatus as EventStatus)
            : "DRAFT";

          reset({
            title: e.title || "",
            description: e.description || "",
            eventType: normalizedType,
            date: toDateInputValue(e.date),
            time: e.time || "",
            venue: e.venue || e.location || "",
            participants: e.participants ?? e.capacity ?? 0,
            societyId: extractSocietyId(e.societyId),
            status: normalizedStatus,
          });
          if (e.speakers && e.speakers.length > 0) {
            setSpeakers(
              e.speakers.map((s) => ({
                name: s.name || "",
                designation: s.designation || s.role || "",
                organization: s.organization || "",
                presentationTitle: s.presentationTitle || "",
              })),
            );
          } else {
            setSpeakers([]);
          }
        });
      })
      .catch((err) =>
        toast.error(extractServerError(err, "Failed to load event")),
      )
      .finally(() => setLoading(false));
  }, [targetIdentifier, canEdit, reset]);

  if (!isAuthorized) return <Navigate to="/events" replace />;
  if (loading) return <LoadingSpinner />;

  const handleAddSpeaker = () => {
    setSpeakerError(null);
    setSpeakers((prev) => [
      ...prev,
      { name: "", designation: "", organization: "", presentationTitle: "" },
    ]);
  };

  const handleRemoveSpeaker = (index: number) => {
    setSpeakerError(null);
    setSpeakers((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSpeakerChange = (
    index: number,
    field: keyof SpeakerField,
    value: string,
  ) => {
    setSpeakerError(null);
    setSpeakers((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const onSubmit = async (data: EventForm) => {
    setServerError(null);
    setSpeakerError(null);

    const nonEmptySpeakers = speakers
      .map((s) => ({
        name: s.name.trim(),
        designation: s.designation.trim(),
        organization: s.organization.trim(),
        presentationTitle: s.presentationTitle.trim(),
      }))
      .filter(
        (s) =>
          s.name !== "" ||
          s.designation !== "" ||
          s.organization !== "" ||
          s.presentationTitle !== "",
      );

    const hasIncompleteSpeaker = nonEmptySpeakers.some(
      (s) =>
        !s.name || !s.designation || !s.organization || !s.presentationTitle,
    );
    if (hasIncompleteSpeaker) {
      const msg =
        "Each speaker requires name, designation, organization, and presentation title.";
      setSpeakerError(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    const payload: CreateEventPayload = {
      title: data.title,
      description: data.description,
      eventType: data.eventType,
      date: data.date,
      time: data.time || "",
      venue: data.venue,
      participants: Number(data.participants),
      status: data.status,
      ...(data.societyId ? { societyId: data.societyId } : {}),
      speakers: nonEmptySpeakers,
    };

    try {
      if (isEdit) {
        if (!eventId) {
          throw new Error("Cannot update event: Event ID is missing");
        }
        await eventService.updateEvent(eventId, payload);
        toast.success("Event updated");
      } else {
        await eventService.createEvent(payload);
        toast.success("Event created");
      }
      navigate(`/events/${generatedSlug}`);
    } catch (err) {
      const message = extractServerError(err, "Failed to save event");
      setServerError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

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
        title={isEdit ? "Edit event" : "New event"}
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigate("/events")}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="event-form"
              size="sm"
              loading={submitting}
            >
              {isEdit ? "Save changes" : "Create event"}
            </Button>
          </div>
        }
      />

      <form
        id="event-form"
        onSubmit={handleSubmit(onSubmit)}
        className="grid grid-cols-1 lg:grid-cols-3 gap-4"
      >
        {serverError && (
          <div className="lg:col-span-3 p-3 rounded-md bg-red-500/10 border border-red-500/30 text-body-sm text-red-600 dark:text-red-400">
            {serverError}
          </div>
        )}

        <div className="lg:col-span-2 flex flex-col gap-4">
          <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4">
            <h2 className="text-section text-ink">General information</h2>
            <Input
              label="Title *"
              placeholder="e.g. Annual IEEE Quantum Computing Summit"
              error={errors.title?.message}
              {...register("title")}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select label="Society" {...register("societyId")}>
                <option value="">Select a society</option>
                {societies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.shortName || s.name.substring(0, 4)})
                  </option>
                ))}
              </Select>
              <Select
                label="Event type *"
                error={errors.eventType?.message}
                {...register("eventType")}
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </div>
            <Textarea
              label="Description *"
              rows={5}
              placeholder="Session goals, agenda, and prerequisites..."
              error={errors.description?.message}
              {...register("description")}
            />
          </section>

          <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4">
            <h2 className="text-section text-ink">Schedule & venue</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                type="date"
                label="Date *"
                error={errors.date?.message}
                {...register("date")}
              />
              <Input type="time" label="Start time" {...register("time")} />
              <Input
                type="number"
                min={0}
                label="Expected participants *"
                error={errors.participants?.message}
                {...register("participants")}
              />
            </div>
            <Input
              label="Venue *"
              placeholder="e.g. Central Campus Auditorium"
              error={errors.venue?.message}
              {...register("venue")}
            />
          </section>

          <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-section text-ink">Speakers</h2>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddSpeaker}
              >
                <Plus size={14} />
                <span>Add speaker</span>
              </Button>
            </div>

            {speakerError && (
              <p className="text-caption text-red-600">{speakerError}</p>
            )}

            {speakers.length === 0 ? (
              <p className="text-caption text-ink-muted">
                No speakers added yet.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {speakers.map((sp, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-md border border-hairline bg-canvas-soft grid grid-cols-1 sm:grid-cols-2 gap-3"
                  >
                    <Input
                      placeholder="Speaker name *"
                      value={sp.name}
                      onChange={(e) =>
                        handleSpeakerChange(i, "name", e.target.value)
                      }
                    />
                    <Input
                      placeholder="Designation *"
                      value={sp.designation}
                      onChange={(e) =>
                        handleSpeakerChange(i, "designation", e.target.value)
                      }
                    />
                    <Input
                      placeholder="Organization *"
                      value={sp.organization}
                      onChange={(e) =>
                        handleSpeakerChange(i, "organization", e.target.value)
                      }
                    />
                    <div className="flex items-center gap-2">
                      <div className="flex-1">
                        <Input
                          placeholder="Presentation title *"
                          value={sp.presentationTitle}
                          onChange={(e) =>
                            handleSpeakerChange(
                              i,
                              "presentationTitle",
                              e.target.value,
                            )
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveSpeaker(i)}
                        aria-label="Remove speaker"
                      >
                        <Trash2 size={15} className="text-red-500" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-3">
            <h2 className="text-section text-ink">Status</h2>
            <Select label="Lifecycle status" {...register("status")}>
              {EVENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, " ")}
                </option>
              ))}
            </Select>
          </section>

          <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-2">
            <h2 className="text-section text-ink">URL preview</h2>
            <div className="p-2.5 rounded-md bg-canvas-soft border border-hairline text-caption font-mono text-ink break-all">
              <span className="text-ink-muted">/events/</span>
              <span className="text-primary font-medium">{generatedSlug}</span>
            </div>
          </section>
        </aside>
      </form>
    </div>
  );
}
