"use strict";

const { toApi } = require("../db/serialize");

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
  if (calendarDate)
    out.calendarEvent = { date: calendarDate, time: calendarTime };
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

module.exports = {
  USER_BRIEF,
  MESSAGE_INCLUDE,
  REACTION_INCLUDE,
  reactionToApi,
  messageToApi,
  reactionsByMessage,
};
