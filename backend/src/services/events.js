"use strict";

const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { startOfToday } = require("../utils/branchDay");
const { parseTerm, termRange } = require("../utils/term");
const { logAudit } = require("./auditLogger");
const { onEventCompleted } = require("./tasks/automation");
const { lockUnit } = require("./tasks/shared");
const { toInt, toDate } = require("../db/coerce");
const { toApi } = require("../db/serialize");
const { parseLimit } = require("../utils/pagination");
const {
  societyFilter,
  canSeeSociety,
  NO_SOCIETY,
} = require("../utils/societyScope");
const { ServiceError, invalidId } = require("./serviceError");
const { lockEvent } = require("../db/locks");
const { notify, quoted, withAccess } = require("./notifications");

const EVENT_INCLUDE = {
  society: { select: { id: true, name: true, shortName: true } },
  speakers: { orderBy: [{ position: "asc" }, { id: "asc" }] },
  images: { orderBy: [{ position: "asc" }, { id: "asc" }] },
};

const SPEAKER_FIELDS = [
  "name",
  "designation",
  "organization",
  "presentationTitle",
  "profileText",
];

/** One speaker row as the API shows it: { id, ...fields } (no ordering columns). */
function speakerToApi(row) {
  const out = { id: row.id };
  for (const field of SPEAKER_FIELDS) out[field] = row[field];
  return out;
}

/** A speaker as stored from a request body: only the known fields. */
function speakerInput(src, position) {
  const out = { position };
  for (const field of SPEAKER_FIELDS) {
    if (src && src[field] !== undefined) out[field] = src[field];
  }
  return out;
}

/**
 * An event row (loaded with EVENT_INCLUDE) as the API has always returned it:
 * `societyId` populated, `type` mirroring `eventType`, `images` a list of URLs,
 * `speakers` a list of { id, ... }.
 */
function eventToApi(row) {
  const { society, speakers, images, societyId, ...rest } = row;
  const out = toApi(rest);
  out.societyId = society || societyId;
  if (out.eventType) out.type = out.eventType;
  out.images = (images || []).map((i) => i.url);
  out.speakers = (speakers || []).map(speakerToApi);
  return out;
}

// ---------------------------------------------------------------------------
// Rules and database work. Routes call these and only translate to HTTP.
// ---------------------------------------------------------------------------

const eventNotFound = () => new ServiceError(404, "Event not found");

// Scalar columns a request may set on an event (images and speakers are lists, handled apart).
const SCALAR_FIELDS = [
  "title",
  "date",
  "time",
  "venue",
  "eventType",
  "participants",
  "description",
  "outcome",
  "participantType",
  "highlights",
  "takeaways",
  "followUpPlan",
  "organizerName",
  "organizerDesignation",
  "collaboration",
];

/** Request values coerced the way the old schema casts did. */
function scalarData(body) {
  const data = {};
  for (const field of SCALAR_FIELDS) {
    if (body[field] === undefined) continue;
    let value = body[field];
    if (field === "participants") value = toInt(value);
    if (field === "date") value = toDate(value);
    data[field] = value;
  }
  return data;
}

function assertLists(body) {
  if (body.images !== undefined && !Array.isArray(body.images))
    throw new ServiceError(400, "images must be a list");
  if (
    body.images !== undefined &&
    body.images.some((u) => typeof u !== "string")
  )
    throw new ServiceError(400, "images must be a list of URLs");
  if (body.speakers !== undefined && !Array.isArray(body.speakers))
    throw new ServiceError(400, "speakers must be a list");
}

const loadEvent = (id) =>
  isValidId(id)
    ? prisma.event.findUnique({ where: { id }, include: EVENT_INCLUDE })
    : null;

function emptyMeta(page, limit) {
  return {
    page: parseInt(page, 10) || 1,
    limit: parseLimit(limit),
    totalItems: 0,
    totalPages: 1,
  };
}

/**
 * Events the caller may see, filtered and paged. Returns { rows, meta }.
 * Newest date first; with `upcoming=true` only what is still to come, soonest first.
 */
async function listEvents(user, query) {
  const {
    societyId,
    eventType,
    startDate,
    endDate,
    limit = 100,
    page = 1,
  } = query;

  const where = await societyFilter(user, societyId);
  // The scope helper answers "no society" with the nil id; only a client-chosen society
  // can be malformed (administrators and branch-wide officers may choose one).
  if (
    where.societyId !== undefined &&
    where.societyId !== NO_SOCIETY &&
    !isValidId(String(where.societyId))
  ) {
    throw invalidId();
  }
  if (eventType) {
    if (typeof eventType !== "string") {
      return { rows: [], meta: emptyMeta(page, limit) };
    }
    where.eventType = eventType;
  }
  if (startDate || endDate) {
    where.date = {};
    for (const [key, value] of [
      ["gte", startDate],
      ["lte", endDate],
    ]) {
      if (!value) continue;
      const when = new Date(value);
      if (typeof value !== "string" || Number.isNaN(when.getTime())) {
        throw new ServiceError(400, "Invalid date.");
      }
      where.date[key] = when;
    }
  }

  // the events that took place, optionally in one term: what the dashboard counts
  if (query.held === "true") where.status = { in: ["COMPLETED", "ARCHIVED"] };
  const term = parseTerm(query.term);
  // beside a date range, not instead of it
  if (term !== null) where.AND = [{ date: termRange(term) }];

  const upcoming = query.upcoming === "true";
  if (upcoming) {
    where.AND = [
      ...(where.AND ?? []),
      { date: { gte: startOfToday() } },
      { status: { notIn: ["CANCELLED", "COMPLETED", "ARCHIVED"] } },
    ];
  }

  const parsedLimit = parseLimit(limit);
  const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
  const skip = (parsedPage - 1) * parsedLimit;
  const direction = upcoming ? "asc" : "desc";

  const [rows, totalItems] = await Promise.all([
    prisma.event.findMany({
      where,
      include: EVENT_INCLUDE,
      orderBy: [{ date: direction }, { id: direction }],
      skip,
      take: parsedLimit,
    }),
    prisma.event.count({ where }),
  ]);

  return {
    rows,
    meta: {
      page: parsedPage,
      limit: parsedLimit,
      totalItems,
      totalPages: Math.ceil(totalItems / parsedLimit) || 1,
    },
  };
}

/** One event the caller may see. Another society's record is reported as missing. */
async function getEvent(user, id) {
  if (!isValidId(id)) throw invalidId();
  const event = await loadEvent(id);
  if (!event || !(await canSeeSociety(user, event.societyId))) {
    throw eventNotFound();
  }
  return event;
}

/** Create an event (with images and speakers) in one transaction. */
async function createEvent(user, body) {
  assertLists(body);

  // For office bearers, use their society if not specified
  const targetSocietyId = body.societyId || user.societyId;
  if (!targetSocietyId) throw new ServiceError(400, "Society ID is required");
  if (typeof targetSocietyId !== "string" || !isValidId(targetSocietyId)) {
    throw invalidId();
  }

  const data = scalarData({
    ...body,
    eventType: body.eventType || body.type,
  });

  let created;
  try {
    created = await prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: { ...data, societyId: targetSocietyId },
      });
      const images = body.images || [];
      if (images.length) {
        await tx.eventImage.createMany({
          data: images.map((url, position) => ({
            eventId: event.id,
            url,
            position,
          })),
        });
      }
      const speakers = body.speakers || [];
      if (speakers.length) {
        await tx.eventSpeaker.createMany({
          data: speakers.map((s, position) => ({
            ...speakerInput(s, position),
            eventId: event.id,
          })),
        });
      }
      return event;
    });
  } catch (error) {
    // A society that does not exist is a foreign-key failure.
    if (error.code === "P2003")
      throw new ServiceError(404, "Society not found.");
    throw error;
  }
  return loadEvent(created.id);
}

// 404 for a missing event, 403 for another society's (non-administrators), else the event.
async function loadForWrite(user, id) {
  if (!isValidId(id)) throw invalidId();
  const event = await loadEvent(id);
  if (!event) throw eventNotFound();

  if (!user.isSuperAdmin) {
    const userSocietyId = user.societyId ? String(user.societyId) : null;
    if (event.societyId !== userSocietyId) {
      throw new ServiceError(403, "Access restricted to your own society");
    }
  }
  return event;
}

/** People registered for an event who may still see it. Call with the event row locked. */
async function registrantsOf(tx, eventId, societyId) {
  const rows = await tx.eventRegistration.findMany({
    where: { eventId, status: "REGISTERED" },
    select: { userId: true },
  });
  return withAccess(
    tx,
    rows.map((r) => r.userId),
    societyId,
  );
}

/** Tells registered people that the date, time or venue of an upcoming event changed. */
async function notifyRescheduled(tx, user, before, after) {
  const changed = [
    before.date.getTime() !== after.date.getTime() && "date",
    before.time !== after.time && "time",
    before.venue !== after.venue && "venue",
  ].filter(Boolean);
  const upcoming =
    before.date >= startOfToday() || after.date >= startOfToday();
  if (!changed.length || !upcoming) return [];
  return notify(tx, {
    recipients: await registrantsOf(tx, after.id, after.societyId),
    actorId: user.id,
    type: "event",
    title: "Event updated",
    message: `${quoted(after.title)} has a new ${changed.join(", ")}`,
    link: `/events/${after.id}`,
    societyId: after.societyId,
  });
}

/**
 * PUT and PATCH share this: the fields sent are written, lists are replaced.
 * `deliver` pushes the notifications once the change is committed.
 */
async function updateEvent(user, id, body, deliver) {
  const event = await loadForWrite(user, id);
  assertLists(body);

  const data = scalarData(body);
  // Map 'type' to 'eventType' if present
  if (body.type) data.eventType = body.type;

  const notifications = await prisma.$transaction(async (tx) => {
    // Compared with the row as it is now, so overlapping edits each report their own change.
    await lockEvent(tx, event.id);
    const before = await tx.event.findUnique({ where: { id: event.id } });
    if (!before) throw eventNotFound();
    // The scalar columns, the image list and the speaker list change together.
    const after = await tx.event.update({ where: { id: event.id }, data });
    if (body.images !== undefined) {
      await tx.eventImage.deleteMany({ where: { eventId: event.id } });
      if (body.images.length) {
        await tx.eventImage.createMany({
          data: body.images.map((url, position) => ({
            eventId: event.id,
            url,
            position,
          })),
        });
      }
    }
    if (body.speakers !== undefined) {
      await tx.eventSpeaker.deleteMany({ where: { eventId: event.id } });
      if (body.speakers.length) {
        await tx.eventSpeaker.createMany({
          data: body.speakers.map((s, position) => ({
            ...speakerInput(s, position),
            eventId: event.id,
          })),
        });
      }
    }
    return notifyRescheduled(tx, user, before, after);
  });
  deliver?.(notifications);

  return loadEvent(event.id);
}

/**
 * Records that the event took place, which gives the unit's secretary a report task.
 * Marking a completed event again changes nothing.
 */
async function completeEvent(user, id, deliver) {
  const event = await loadForWrite(user, id);
  const notifications = await prisma.$transaction(async (tx) => {
    // Unit before event, the order list creation takes them in; the other way deadlocks.
    await lockUnit(tx, event.societyId);
    await lockEvent(tx, event.id);
    const current = await tx.event.findUnique({ where: { id: event.id } });
    if (!current) throw eventNotFound();
    if (current.status === "COMPLETED") return [];
    if (["CANCELLED", "ARCHIVED"].includes(current.status)) {
      throw new ServiceError(
        400,
        "A cancelled or archived event cannot be completed.",
      );
    }
    if (current.date >= new Date(startOfToday().getTime() + 24 * 3600 * 1000)) {
      throw new ServiceError(400, "This event has not happened yet.");
    }
    const after = await tx.event.update({
      where: { id: event.id },
      data: { status: "COMPLETED" },
    });
    await logAudit({
      tx,
      user: String(user.id),
      action: "event_completed",
      module: "events",
      route: `/events/${event.id}/complete`,
      method: "POST",
      result: "allowed",
    });
    return onEventCompleted(tx, String(user.id), after);
  });
  deliver?.(notifications);
  return loadEvent(event.id);
}

async function deleteEvent(user, id, deliver) {
  const event = await loadForWrite(user, id);
  const notifications = await prisma.$transaction(async (tx) => {
    // The lock makes a registration in progress finish first, so its owner is told too.
    await lockEvent(tx, event.id);
    // As it is now: it may have been moved or renamed since it was looked up.
    const current = await tx.event.findUnique({ where: { id: event.id } });
    if (!current) return [];
    const registered =
      current.date >= startOfToday()
        ? await registrantsOf(tx, current.id, current.societyId)
        : [];
    // Speakers, images and registrations belong to the event and go with it (cascade).
    const { count } = await tx.event.deleteMany({ where: { id: event.id } });
    if (count === 0) return [];
    return notify(tx, {
      recipients: registered,
      actorId: user.id,
      type: "event",
      title: "Event cancelled",
      message: `${quoted(current.title)} was cancelled`,
      link: "/events",
      societyId: current.societyId,
    });
  });
  deliver?.(notifications);
}

/** Append a speaker; returns the event's full speaker list. */
async function addSpeaker(user, id, body) {
  const event = await loadForWrite(user, id);
  await prisma.eventSpeaker.create({
    data: {
      ...speakerInput(body, event.speakers.length),
      eventId: event.id,
    },
  });
  return prisma.eventSpeaker.findMany({
    where: { eventId: event.id },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
}

/**
 * Register the caller for an event they can see. The unique (event, user) index is what
 * makes two concurrent registrations safe: one wins, the other gets the duplicate answer.
 * The registration and its audit entry commit together.
 */
async function registerForEvent(user, id) {
  // AUD-020: the event must exist before a registration is created. The
  // registrant is always the authenticated user; nothing in the body is used.
  if (!isValidId(id)) throw invalidId();
  // An event the caller may not see is reported as missing, the same as getEvent.
  const target = await prisma.event.findUnique({
    where: { id },
    select: { societyId: true },
  });
  if (!target || !(await canSeeSociety(user, target.societyId))) {
    throw eventNotFound();
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.eventRegistration.create({
        data: { eventId: id, userId: user.id, status: "REGISTERED" },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "EVENT_REGISTER",
          module: "events",
          details: { eventId: id, registrationId: row.id },
        },
      });
      return row;
    });
  } catch (error) {
    if (error.code === "P2002") {
      throw new ServiceError(400, "User already registered for this event");
    }
    throw error;
  }
}

/** Registrations of an event: administrators, or the office bearers of its own society. */
async function listRegistrations(user, id) {
  // AUD-020: the society is taken from the stored event, never from the
  // client. Non-admins must belong to it; a missing society never matches.
  if (!isValidId(id)) throw invalidId();
  const event = await prisma.event.findUnique({
    where: { id },
    select: { societyId: true },
  });
  if (!event) throw eventNotFound();
  if (!user.isSuperAdmin) {
    const userSocietyId = user.societyId ? String(user.societyId) : null;
    if (!userSocietyId || event.societyId !== userSocietyId) {
      throw new ServiceError(403, "Access restricted to your own society");
    }
  }

  return prisma.eventRegistration.findMany({
    where: { eventId: id },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: [{ registeredAt: "desc" }, { id: "desc" }],
  });
}

module.exports = {
  listEvents,
  getEvent,
  createEvent,
  updateEvent,
  completeEvent,
  deleteEvent,
  addSpeaker,
  registerForEvent,
  listRegistrations,
  EVENT_INCLUDE,
  SPEAKER_FIELDS,
  speakerInput,
  speakerToApi,
  eventToApi,
};
