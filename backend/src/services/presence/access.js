"use strict";

const { resolvePermissions } = require("../resolvePermissions");
const { prisma } = require("../../config/prisma");
const { isValidId } = require("../../db/ids");
const {
  attachScope,
  isSocietyInScope,
  isGrantingLevel,
} = require("../../middleware/rbac");

/* Who may join a channel or conversation room. Never trusts the room name alone. */

/**
 * Same rule the REST channel routes apply: the caller needs the community hub
 * view permission and the channel's society must be within their scope.
 * Never trusts the room name alone.
 */
async function canAccessChannel(userId, channelId) {
  const resolved = await resolvePermissions(userId);
  if (!resolved || !resolved.permissions) return false;
  if (!isGrantingLevel(resolved.permissions["community_hub:view"]))
    return false;
  if (
    resolved.scope?.type === "society" &&
    !resolved.scope.societyId &&
    resolved.role !== "sb_branch_counselor"
  ) {
    return false;
  }

  const channel = isValidId(channelId)
    ? await prisma.channel.findUnique({
        where: { id: channelId },
        select: { societyId: true },
      })
    : null;
  if (!channel) return false;

  // Reuse the existing scope computation instead of re-implementing it.
  const scopeRequest = {
    user: { id: userId },
    userScope: resolved.scope || {},
    userRole: resolved.role,
  };
  const inertResponse = {
    status: () => inertResponse,
    json: () => inertResponse,
  };
  let failure = null;
  await attachScope("societyId")(scopeRequest, inertResponse, (err) => {
    failure = err || null;
  });
  if (failure) return false;

  return isSocietyInScope(scopeRequest, channel.societyId);
}

/** Direct messages are limited to the two participants (as in the REST routes). */
async function isConversationParticipant(userId, conversationId) {
  const conversation = isValidId(conversationId)
    ? await prisma.conversation.findUnique({
        where: { id: conversationId },
        select: { userOneId: true, userTwoId: true },
      })
    : null;
  if (!conversation) return false;
  const uid = String(userId);
  return conversation.userOneId === uid || conversation.userTwoId === uid;
}

module.exports = { canAccessChannel, isConversationParticipant };
