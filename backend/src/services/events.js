"use strict";

const { toApi } = require("../db/serialize");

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

module.exports = {
  EVENT_INCLUDE,
  SPEAKER_FIELDS,
  speakerInput,
  speakerToApi,
  eventToApi,
};
