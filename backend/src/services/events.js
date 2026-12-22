"use strict";

const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { toInt, toDate } = require("../db/coerce");
const { toApi } = require("../db/serialize");
const { parseLimit } = require("../utils/pagination");
const {
  societyFilter,
  canSeeSociety,
  NO_SOCIETY,
} = require("../utils/societyScope");
const { ServiceError } = require("./serviceError");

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

const invalidId = () => new ServiceError(400, "Invalid ID format.");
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

/** Events the caller may see, filtered and paged. Returns { rows, meta }. */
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

  const parsedLimit = parseLimit(limit);
  const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
  const skip = (parsedPage - 1) * parsedLimit;

  const [rows, totalItems] = await Promise.all([
    prisma.event.findMany({
      where,
      include: EVENT_INCLUDE,
      orderBy: [{ date: "desc" }, { id: "desc" }],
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

/** PUT and PATCH share this: the fields sent are written, lists are replaced. */
async function updateEvent(user, id, body) {
  const event = await loadForWrite(user, id);
  assertLists(body);

  const data = scalarData(body);
  // Map 'type' to 'eventType' if present
  if (body.type) data.eventType = body.type;

  await prisma.$transaction(async (tx) => {
    // The scalar columns, the image list and the speaker list change together.
    await tx.event.update({ where: { id: event.id }, data });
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
  });

  return loadEvent(event.id);
}

async function deleteEvent(user, id) {
  const event = await loadForWrite(user, id);
  // Speakers, images and registrations belong to the event and go with it (cascade).
  await prisma.event.deleteMany({ where: { id: event.id } });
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
