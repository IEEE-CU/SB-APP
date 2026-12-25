import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Building2,
  CalendarDays,
  Clock,
  MapPin,
  Plus,
  Tag,
  Trash2,
  Users,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { eventService } from "@/services/events";
import { useWrite } from "@/queries/useWrite";
import {
  Button,
  CreateLayout,
  DatePicker,
  DocumentTextarea,
  Input,
  Property,
  PropertyInput,
  PropertyList,
  Section,
  SelectChip,
} from "@/components/ui";
import { usePermissions } from "@/hooks/usePermissions";
import { useHeldSocieties } from "@/hooks/useHeldSocieties";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { slugify } from "@/utils/slug";
import { extractSocietyId, toDateInputValue } from "@/lib/format";
import type { CreateEventPayload, EventType, Event } from "@/types/models";
import { useEditRecord } from "@/hooks/useEditRecord";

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
  societyId: z.string().min(1, "Society is required"),
});

type EventFormInput = z.input<typeof eventSchema>;
type EventForm = z.output<typeof eventSchema>;

interface SpeakerField {
  name: string;
  designation: string;
  organization: string;
  presentationTitle: string;
}

const fetchList = (signal: AbortSignal) =>
  eventService.getEvents(1, 100, signal).then((r) => r.data);
const fetchDetail = (id: string, signal: AbortSignal) =>
  eventService.getEvent(id, signal).then((r) => r.data);
const match = (e: Event, slug: string) =>
  e.id === slug || slugify(e.title) === slug || e.slug === slug;
const titleOf = (e: Event) => e.title;

export default function EventFormPage() {
  const { slug, id } = useParams<{ slug?: string; id?: string }>();
  const targetIdentifier = slug || id;
  const isEdit = !!targetIdentifier;

  const [submitting, setSubmitting] = useState(false);
  const createEvent = useWrite("events", (p: CreateEventPayload) =>
    eventService.createEvent(p),
  );
  const updateEvent = useWrite(
    "events",
    ({ id, payload }: { id: string; payload: CreateEventPayload }) =>
      eventService.updateEvent(id, payload),
  );
  const [speakerError, setSpeakerError] = useState<string | null>(null);
  const [speakers, setSpeakers] = useState<SpeakerField[]>([]);

  const navigate = useNavigate();
  const { hasAccess } = usePermissions();
  const canCreate = hasAccess("events", "create");
  const canEdit = hasAccess("events", "write");
  const isAuthorized = isEdit ? canEdit : canCreate;

  const { societies, defaultSocietyId, seesAll } = useHeldSocieties();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<EventFormInput, unknown, EventForm>({
    resolver: zodResolver(eventSchema),
    defaultValues: {
      title: "",
      eventType: "Workshop",
      participants: 0,
      time: "",
      venue: "",
      description: "",
      date: "",
      societyId: defaultSocietyId,
    },
  });

  const watchTitle = watch("title");
  const watchSocietyId = watch("societyId");
  const watchEventType = watch("eventType");
  const watchDate = watch("date");
  const generatedSlug = slugify(watchTitle || "new-ieee-event");

  // Preselect active unit from societyStore on create when units finish loading.
  useEffect(() => {
    if (!isEdit && defaultSocietyId && !watchSocietyId) {
      setValue("societyId", defaultSocietyId);
    }
  }, [isEdit, defaultSocietyId, watchSocietyId, setValue]);

  const fill = useCallback(
    (e: Event) => {
      const rawType = e.eventType || e.type;
      const normalizedType: EventType = EVENT_TYPES.includes(
        rawType as EventType,
      )
        ? (rawType as EventType)
        : "Workshop";

      reset({
        title: e.title || "",
        description: e.description || "",
        eventType: normalizedType,
        date: toDateInputValue(e.date),
        time: e.time || "",
        venue: e.venue || e.location || "",
        participants: e.participants ?? e.capacity ?? 0,
        societyId: extractSocietyId(e.societyId) || defaultSocietyId,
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
    },
    [defaultSocietyId, reset],
  );

  const {
    recordId: eventId,
    recordTitle: eventTitle,
    serverError,
    setServerError,
    saveFailed,
    gate,
  } = useEditRecord({
    slug: targetIdentifier,
    canEdit: canEdit,
    resource: "events",
    failureMessage: "Failed to load event.",
    fetchList,
    fetchDetail,
    match,
    titleOf,
    fill,
  });

  useBreadcrumbLabel(
    targetIdentifier,
    eventTitle,
    isEdit ? "Event" : undefined,
  );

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
      societyId: data.societyId,
      speakers: nonEmptySpeakers,
    };

    try {
      if (isEdit) {
        if (!eventId) {
          throw new Error("Cannot update event: Event ID is missing");
        }
        await updateEvent.mutateAsync({ id: eventId, payload });
        toast.success("Event updated");
      } else {
        await createEvent.mutateAsync(payload);
        toast.success("Event created");
      }
      void navigate(`/events/${generatedSlug}`);
    } catch (err) {
      saveFailed(err, "Failed to save event");
    } finally {
      setSubmitting(false);
    }
  };

  const societyOptions = societies.map((s) => ({
    value: s.id,
    label: s.shortName || s.name,
    description: s.name,
  }));

  const eventTypeOptions = EVENT_TYPES.map((t) => ({
    value: t,
    label: t,
  }));

  return (
    <CreateLayout
      backTo="/events"
      backLabel="Events"
      contextLabel={isEdit ? "Edit event" : "New event"}
      fallbackTitle={isEdit ? "Edit event" : "New event"}
      formId="event-form"
      onSubmit={handleSubmit(onSubmit)}
      submitLabel={isEdit ? "Save changes" : "Create event"}
      submitting={submitting}
      serverError={serverError}
      {...gate(isAuthorized)}
      forbiddenMessage="You do not have permission to create or edit events."
      notFoundTitle="Event not found"
      notFoundMessage="The requested event could not be found."
      titleInputProps={{
        id: "event-title",
        placeholder: "Event title",
        "aria-label": "Event title",
        ...register("title"),
      }}
      titleError={errors.title?.message}
      properties={
        <PropertyList>
          <Property label="Unit" icon={<Building2 size={14} />}>
            <SelectChip
              label="Unit"
              placeholder="Select unit"
              icon={<Building2 size={13} />}
              value={watchSocietyId || ""}
              options={societyOptions}
              disabled={isEdit || (!seesAll && societies.length <= 1)}
              error={errors.societyId?.message}
              onChange={(val) =>
                setValue("societyId", val, { shouldValidate: true })
              }
            />
          </Property>
          <Property label="Type" icon={<Tag size={14} />}>
            <SelectChip
              label="Type"
              icon={<Tag size={13} />}
              value={watchEventType || "Workshop"}
              options={eventTypeOptions}
              error={errors.eventType?.message}
              onChange={(val) =>
                setValue("eventType", val as EventType, {
                  shouldValidate: true,
                })
              }
            />
          </Property>
          <Property label="Date" icon={<CalendarDays size={14} />}>
            <DatePicker
              id="event-date"
              label="Date"
              placeholder="Pick date"
              value={watchDate || ""}
              clearable={false}
              error={errors.date?.message}
              onChange={(val) =>
                setValue("date", val, { shouldValidate: true })
              }
            />
          </Property>
          <Property
            label="Start time"
            icon={<Clock size={14} />}
            htmlFor="event-time"
          >
            <PropertyInput id="event-time" type="time" {...register("time")} />
          </Property>
          <Property
            label="Venue *"
            icon={<MapPin size={14} />}
            htmlFor="event-venue"
            error={errors.venue?.message}
          >
            <PropertyInput
              id="event-venue"
              placeholder="Add a venue"
              {...register("venue")}
            />
          </Property>
          <Property
            label="Participants *"
            icon={<Users size={14} />}
            htmlFor="event-participants"
            error={errors.participants?.message}
          >
            <PropertyInput
              id="event-participants"
              type="number"
              min={0}
              {...register("participants")}
            />
          </Property>
        </PropertyList>
      }
    >
      <Section title="About this event">
        <DocumentTextarea
          id="event-description"
          aria-label="Description"
          placeholder="What is the session about? Add goals, agenda and prerequisites."
          error={errors.description?.message}
          {...register("description")}
        />
      </Section>

      <Section
        title="Speakers"
        action={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleAddSpeaker}
          >
            <Plus size={14} />
            <span>Add speaker</span>
          </Button>
        }
      >
        {speakerError && (
          <p className="text-caption text-red-600">{speakerError}</p>
        )}

        {speakers.length === 0 ? (
          <p className="rounded-md border border-dashed border-hairline px-4 py-3 text-caption text-ink-muted">
            Optional. Add anyone presenting at this event.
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
      </Section>
    </CreateLayout>
  );
}
