"use strict";

const { toApi } = require("../db/serialize");
const { ValidationError } = require("../db/validation");
const { toDate } = require("../db/coerce");

const MAX_POLL_OPTIONS = 20;

const USER_BRIEF = { select: { id: true, name: true, email: true } };

const MESSAGE_INCLUDE = {
  author: USER_BRIEF,
  pollOptions: {
    orderBy: { position: "asc" },
    include: { votes: { select: { userId: true } } },
  },
};

const REACTION_INCLUDE = { user: USER_BRIEF };

/** A reaction row (with REACTION_INCLUDE) as the API has always returned it. */
function reactionToApi(row) {
  const { user, userId, ...rest } = row;
  return { ...toApi(rest), userId: user || userId };
}

/**
 * A message row (with MESSAGE_INCLUDE) as the API has always returned it: the author nested
 * under `authorId`, the calendar columns folded back into `calendarEvent`, and the poll rebuilt
 * from its option rows. `reactions` is added by the caller.
 */
function messageToApi(row, reactions = []) {
  const {
    author,
    authorId,
    calendarDate,
    calendarTime,
    pollQuestion,
    pollOptions,
    ...rest
  } = row;
  const out = { ...toApi(rest), authorId: author || authorId, reactions };
  if (calendarDate || calendarTime) {
    out.calendarEvent = { date: calendarDate, time: calendarTime };
  }
  if (pollQuestion) {
    out.poll = {
      question: pollQuestion,
      options: (pollOptions || []).map((option) => ({
        id: option.id,
        text: option.text,
        votes: (option.votes || []).map((vote) => vote.userId),
      })),
    };
  }
  return out;
}

/** Loads the reactions of many messages in one query, grouped by message id. */
async function reactionsByMessage(prisma, messageIds) {
  const map = new Map(messageIds.map((id) => [id, []]));
  if (!messageIds.length) return map;
  const rows = await prisma.reaction.findMany({
    where: { messageId: { in: messageIds } },
    include: REACTION_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
  for (const row of rows) map.get(row.messageId).push(reactionToApi(row));
  return map;
}

/**
 * Checks the free-form message fields that go straight into the database. Only plain strings
 * are accepted, so a body such as { set: ... } can never be read as a Prisma write operator.
 */
function assertStrings(fields) {
  for (const [field, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null && typeof value !== "string") {
      throw new ValidationError([`${field} must be a string`]);
    }
  }
}

/** The request's calendarEvent as the two message columns. */
function parseCalendar(calendarEvent) {
  if (calendarEvent === undefined || calendarEvent === null) {
    return { calendarDate: null, calendarTime: null };
  }
  if (typeof calendarEvent !== "object" || Array.isArray(calendarEvent)) {
    throw new ValidationError(["calendarEvent must be an object"]);
  }
  assertStrings({ "calendarEvent.time": calendarEvent.time });
  return {
    calendarDate:
      calendarEvent.date === undefined ||
      calendarEvent.date === null ||
      calendarEvent.date === ""
        ? null
        : toDate(calendarEvent.date),
    calendarTime: calendarEvent.time || null,
  };
}

/** The request's poll as the question column and the nested option rows (or null). */
function parsePoll(poll) {
  if (poll === undefined || poll === null) return null;
  if (typeof poll !== "object" || Array.isArray(poll)) {
    throw new ValidationError(["poll must be an object"]);
  }
  assertStrings({ "poll.question": poll.question });
  if (!poll.question || !poll.question.trim()) return null;
  const options = Array.isArray(poll.options) ? poll.options : [];
  if (options.length > MAX_POLL_OPTIONS) {
    throw new ValidationError([
      `poll can have at most ${MAX_POLL_OPTIONS} options`,
    ]);
  }
  const create = options.map((option, position) => {
    const text = typeof option === "string" ? option : option?.text;
    if (typeof text !== "string" || !text.trim()) {
      throw new ValidationError(["every poll option needs text"]);
    }
    return { text: text.trim(), position };
  });
  return { question: poll.question.trim(), create };
}

module.exports = {
  assertStrings,
  parseCalendar,
  parsePoll,
  USER_BRIEF,
  MESSAGE_INCLUDE,
  REACTION_INCLUDE,
  reactionToApi,
  messageToApi,
  reactionsByMessage,
};
