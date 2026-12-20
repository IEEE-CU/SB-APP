"use strict";

// The write rules the Mongoose schemas enforced on every save (trim, lowercase,
// required, maxlength, safe URLs), kept in ONE table and enforced in the Prisma
// client extension (config/prisma.js) so no route can skip them. Column types,
// enums, NOT NULL, UNIQUE and the CHECK constraints in the migration are the
// second line of defence; this layer exists so a bad request is a clean 400
// with the same message the API always gave, not a database error.

const { isSafeAssetUrl, isSafeWebUrl } = require("../utils/urlSafety");

const ASSET_URL_MESSAGE =
  "must be an http(s) URL, a site path, or an image data URL";

class ValidationError extends Error {
  constructor(messages) {
    super("Validation Error");
    this.name = "ValidationError";
    this.statusCode = 400;
    this.errors = messages;
  }
}

// Keys are Prisma model names. Every list is optional.
//   trim / lower       normalised before saving
//   required           must be a non-empty string after trimming
//   max                { field: maxLength }
//   assetUrl / webUrl  must pass utils/urlSafety
//   oneOf              { field: [allowed values] } for text columns that are not enums
const RULES = {
  User: {
    trim: ["name", "email"],
    lower: ["email"],
    required: ["name", "email"],
    assetUrl: ["avatarUrl"],
  },
  Society: {
    trim: ["name", "shortName"],
    required: ["name", "shortName"],
    assetUrl: ["logoUrl", "advisorSignatureUrl"],
  },
  OfficeBearer: { required: ["name", "position", "email"] },
  SocietyMember: { required: ["ieeeId", "name", "email", "grade"] },
  SocietyTerm: { trim: ["academicYear"], required: ["academicYear"] },
  Role: {
    trim: ["name", "displayName", "description"],
    lower: ["name"],
    required: ["name", "displayName"],
  },
  Permission: { trim: ["description"] },
  Announcement: {
    trim: ["title", "senderName"],
    required: ["title", "message", "senderName"],
  },
  Channel: {
    trim: ["name", "categoryName"],
    lower: ["name", "categoryName"],
    required: ["name"],
  },
  CommunityMessage: { required: ["content"] },
  Event: {
    trim: ["title"],
    required: ["title", "description", "eventType"],
    oneOf: {
      eventType: [
        "Workshop",
        "Seminar",
        "Conference",
        "Competition",
        "Field Trip",
        "Outreach",
        "Social Event",
        "Other",
      ],
    },
  },
  EventSpeaker: {
    required: ["name", "designation", "organization", "presentationTitle"],
  },
  CalendarEvent: { trim: ["title"], required: ["title", "description"] },
  Message: {
    required: ["body", "plainText"],
    max: { body: 10000, plainText: 10000 },
    assetUrl: ["imageUrl"],
  },
  PollOption: { required: ["text"] },
  Reaction: { required: ["value"] },
  Milestone: { trim: ["title"], required: ["title"] },
  Sprint: { trim: ["name"], required: ["name"] },
  Note: { trim: ["title"] },
  Notification: { trim: ["title"], required: ["title", "message"] },
  Opportunity: {
    trim: ["title", "link", "sourceUrl"],
    required: ["title", "link", "sourceUrl"],
    webUrl: ["link", "sourceUrl"],
  },
  Project: {
    trim: ["title", "sanctioningBody"],
    required: ["title", "sanctioningBody", "description"],
  },
  ProjectReport: {
    trim: ["title"],
    required: ["title", "description"],
  },
  ReportSnapshot: { required: ["title", "academicYear"] },
  Task: { trim: ["title"], required: ["title"] },
  BoardCard: { trim: ["title"], required: ["title"] },
  Transaction: {
    trim: ["category", "description", "notes"],
    required: ["category", "description"],
  },
  AuditLog: { trim: ["action", "module"], required: ["action", "module"] },
  File: {
    required: ["filename", "originalName", "mimeType", "url"],
  },
};

const KEBAB = /^[a-z0-9-]+$/;

/**
 * Applies the rules to one `data` object (a create or an update payload).
 * Returns a normalised copy; throws ValidationError listing every problem.
 * `isCreate` makes required fields mandatory; on an update only the fields
 * actually being written are checked.
 */
function normalizeWrite(model, data, { isCreate }) {
  const rules = RULES[model];
  if (!rules || !data || typeof data !== "object") return data;

  const out = { ...data };
  const problems = [];

  const plain = (v) => (v && typeof v === "object" && "set" in v ? v.set : v);
  const put = (field, value) => {
    if (out[field] && typeof out[field] === "object" && "set" in out[field]) {
      out[field] = { ...out[field], set: value };
    } else {
      out[field] = value;
    }
  };

  for (const field of rules.trim || []) {
    const v = plain(out[field]);
    if (typeof v === "string") put(field, v.trim());
  }
  for (const field of rules.lower || []) {
    const v = plain(out[field]);
    if (typeof v === "string") put(field, v.toLowerCase());
  }

  for (const field of rules.required || []) {
    if (!isCreate && !(field in out)) continue;
    const v = plain(out[field]);
    if (typeof v !== "string" || v.trim() === "") {
      problems.push(`Path \`${field}\` is required.`);
    }
  }

  for (const [field, max] of Object.entries(rules.max || {})) {
    const v = plain(out[field]);
    if (typeof v === "string" && v.length > max) {
      problems.push(
        `Path \`${field}\` (length ${v.length}) is longer than the maximum allowed length (${max}).`,
      );
    }
  }

  for (const [field, allowed] of Object.entries(rules.oneOf || {})) {
    const v = plain(out[field]);
    if (
      v !== undefined &&
      typeof v === "string" &&
      v !== "" &&
      !allowed.includes(v)
    ) {
      problems.push(
        `\`${v}\` is not a valid enum value for path \`${field}\`.`,
      );
    }
  }

  for (const field of rules.assetUrl || []) {
    const v = plain(out[field]);
    if (v !== undefined && !isSafeAssetUrl(v)) {
      problems.push(ASSET_URL_MESSAGE);
    }
  }
  for (const field of rules.webUrl || []) {
    const v = plain(out[field]);
    if (v !== undefined && !isSafeWebUrl(v)) {
      problems.push(`${field} must be an http(s) URL without credentials`);
    }
  }

  if (model === "Channel") {
    const v = plain(out.name);
    if (typeof v === "string" && v !== "" && !KEBAB.test(v)) {
      problems.push("Channel name must be kebab-case (a-z, 0-9, -)");
    }
  }

  if (problems.length) throw new ValidationError(problems);
  return out;
}

module.exports = { RULES, ValidationError, normalizeWrite };
