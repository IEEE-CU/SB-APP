"use strict";

const { isValidId } = require("../../db/ids");

/*
 * Reading what a socket client sent: ids, typing targets, acknowledgements.
 * No state, no database.
 */

/**
 * Resolves a typing payload to exactly one delivery room. The payload must
 * carry either a channelId or a conversationId (a well-formed id), never both.
 * Typing is relayed through the same authorized delivery rooms as messages.
 */
const typingTarget = (payload) => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const hasChannel =
    payload.channelId !== undefined && payload.channelId !== null;
  const hasConversation =
    payload.conversationId !== undefined && payload.conversationId !== null;
  if (hasChannel === hasConversation) return null;

  if (hasChannel) {
    const id = idFromPayload(payload, "channelId");
    return id ? { key: "channelId", id, room: `channel_${id}` } : null;
  }
  const id = idFromPayload(payload, "conversationId");
  return id ? { key: "conversationId", id, room: `conversation_${id}` } : null;
};

/**
 * Extracts an identifier from a socket payload that is either the id itself
 * (CommunityPage sends the raw id) or an object carrying it under `key`
 * (ChannelChatFeed and the canvas send `{ channelId }`). Returns null for
 * anything that is not a well-formed id.
 */
const idFromPayload = (payload, key) => {
  let value;
  if (typeof payload === "string") {
    value = payload;
  } else if (
    payload &&
    typeof payload === "object" &&
    !Array.isArray(payload)
  ) {
    value = payload[key];
  }
  return typeof value === "string" && isValidId(value) ? value : null;
};

const safeAck = (ack, result) => {
  if (typeof ack !== "function") return;
  try {
    ack(result);
  } catch {
    /* a misbehaving acknowledgement callback must not break the handler */
  }
};

// Re-check after joining: a check that throws counts as "no longer allowed",
// so the caller removes the socket from the room instead of leaving it joined.
const stillAllowed = async (check) => {
  try {
    return Boolean(await check());
  } catch {
    return false;
  }
};

module.exports = { typingTarget, idFromPayload, safeAck, stillAllowed };
