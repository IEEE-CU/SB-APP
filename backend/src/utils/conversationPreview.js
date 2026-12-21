"use strict";

const { Prisma } = require("@prisma/client");
const { prisma } = require("../config/prisma");

const PREVIEW_MAX_LENGTH = 200;

const idOf = (ref) => (ref && ref.id ? String(ref.id) : ref ? String(ref) : "");

/**
 * Reduce stored message text to plain text for a sidebar preview. Messages keep their rich text
 * in `body` (may be HTML) and a plain version in `plainText`, but a client may send HTML in either,
 * so tags are always stripped here. Only harmless entities are decoded; &lt; and &gt; stay
 * encoded so the result can never turn back into markup.
 */
function toPlainPreview(message) {
  const source =
    typeof message?.plainText === "string" && message.plainText.trim()
      ? message.plainText
      : message?.body;
  if (typeof source !== "string") return "";
  let text = source;
  // Repeat until stable so nested fragments like "<<b>script>" cannot reassemble into a tag.
  for (let previous = null; previous !== text;) {
    previous = text;
    text = text.replace(/<[^>]*>?/g, " ");
  }
  text = text
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > PREVIEW_MAX_LENGTH
    ? `${text.slice(0, PREVIEW_MAX_LENGTH - 1)}…`
    : text;
}

/**
 * Shape one stored message as the frontend `Message` the sidebar reads. The conversation's
 * `userOne`/`userTwo` are already loaded and always include the author.
 */
function toLastMessage(message, conversation) {
  const authorId = idOf(message.authorId);
  const author = [conversation.userOne, conversation.userTwo].find(
    (user) => idOf(user) === authorId,
  );
  return {
    id: String(message.id),
    conversationId: String(message.conversationId),
    sender: { id: authorId, name: author?.name || "" },
    content: toPlainPreview(message),
    reactions: [],
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
  };
}

/** A conversation row as the API returns it: the two users nested under the old key names. */
function conversationToApi(conversation) {
  const { userOne, userTwo, userOneId, userTwoId, ...rest } = conversation;
  return {
    ...rest,
    userOneId: userOne || userOneId,
    userTwoId: userTwo || userTwoId,
  };
}

/**
 * Add `lastMessage` to each conversation (as plain JSON objects) with ONE query, no matter how
 * many conversations there are. Only top-level messages count, the same set GET /:id/messages
 * lists. Callers must pass only conversations the requester participates in; ids come from
 * those rows and from nowhere else. A conversation with no messages gets no lastMessage key.
 */
async function withLastMessages(conversations) {
  if (!conversations.length) return [];
  // DISTINCT ON keeps one row per conversation in the database. Prisma's own `distinct` would
  // read every message of every listed conversation and filter in memory.
  const ids = conversations.map((c) => c.id);
  const latest = await prisma.$queryRaw(Prisma.sql`
    SELECT DISTINCT ON ("conversationId")
      "id", "conversationId", "authorId", "body", "plainText", "createdAt", "updatedAt"
    FROM "messages"
    WHERE "conversationId" = ANY(${ids}::uuid[]) AND "parentMessageId" IS NULL
    ORDER BY "conversationId", "createdAt" DESC, "id" DESC
  `);
  const byConversation = new Map(
    latest.map((message) => [message.conversationId, message]),
  );
  return conversations.map((conversation) => {
    const json = conversationToApi(conversation);
    const message = byConversation.get(conversation.id);
    return message
      ? { ...json, lastMessage: toLastMessage(message, conversation) }
      : json;
  });
}

module.exports = {
  toPlainPreview,
  toLastMessage,
  withLastMessages,
  conversationToApi,
  PREVIEW_MAX_LENGTH,
};
