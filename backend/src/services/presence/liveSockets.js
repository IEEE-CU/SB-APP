"use strict";

const { prisma } = require("../../config/prisma");
const { isValidId, UUID_PATTERN } = require("../../db/ids");
const { canAccessChannel } = require("./access");
const { resolvePermissions } = require("../resolvePermissions");

// "channel_<uuid>" or "channel:<uuid>"
const CHANNEL_ROOM = new RegExp(
  "^(?:channel[_:]|canvas:)(" + UUID_PATTERN.source.slice(1, -1) + ")$",
  "i",
);

/**
 * Puts the socket in the room of the society its user belongs to NOW, leaving any other one.
 * Presence is delivered through that room, so it is re-checked and not only set at connect.
 * A lookup failure leaves the socket in no society room (fail closed).
 */
async function syncSocietyRoom(socket, userId, isClosed = () => false) {
  let societyId = null;
  const sync = (socket.data.societySync ?? 0) + 1;
  socket.data.societySync = sync;
  try {
    societyId = (await resolvePermissions(userId, true))?.scope?.societyId;
  } catch {
    societyId = null;
  }
  // a socket that closed while we were looking up joins nothing
  if (isClosed() || socket.disconnected) return null;
  // A check that started later has already answered: this one is out of date. Only an
  // applied answer counts, or a stream of new checks could keep any from applying.
  const applied = socket.data.societyApplied ?? 0;
  if (applied > sync) return socket.data.societyRoom ?? null;
  socket.data.societyApplied = sync;
  const room = societyId ? `society:${societyId}` : null;
  const previous = socket.data.societyRoom ?? null;
  if (previous !== room) {
    if (previous) socket.leave(previous);
    if (room) socket.join(room);
    // the first placement is announced by the connection itself
    if (applied) announceMove(socket, userId, previous, room);
    socket.data.societyRoom = room;
  }
  return room;
}

/** Tells both societies, and the moved socket itself, that someone changed rooms. */
function announceMove(socket, userId, from, to) {
  const nsp = socket.nsp;
  if (!nsp) return;
  const stillThere = [...(nsp.adapter.rooms.get(from) ?? [])].some(
    (id) => nsp.sockets.get(id)?.user?.id === userId,
  );
  if (from && !stillThere)
    nsp.to(from).emit("presence:update", { userId, status: "offline" });
  const status = socket.data.presenceStatus ?? "online";
  if (to) nsp.to(to).emit("presence:update", { userId, status });
  socket.emit("presence:stale");
}

/**
 * Re-checks the live sockets after the permission matrix changed (AUD-007).
 *
 * Joining a channel room is authorized once, at join time, and a joined room keeps delivering
 * messages. Without this, a user whose community_hub:view was just revoked kept receiving
 * every message of the channels they had already joined until they disconnected, although
 * every HTTP request of theirs was already refused. After a matrix edit, each live socket's
 * channel rooms (message delivery `channel_<id>` and the typing/canvas relay `channel:<id>`)
 * are authorized again with the same rule as joining (canAccessChannel, fresh permissions)
 * and the ones no longer allowed are left. A socket whose user no longer exists is
 * disconnected. Direct-message rooms are untouched: they depend on participation, not on the
 * matrix. Only this process's sockets are visible (state is per process).
 *
 * @returns {Promise<{ checked: number, left: number, disconnected: number }>}
 */
async function reauthorizeLiveSockets(io) {
  const summary = { checked: 0, left: 0, disconnected: 0 };
  const sockets = io && io.sockets && io.sockets.sockets;
  if (!sockets || typeof sockets.values !== "function") return summary;

  await Promise.allSettled(
    [...sockets.values()].map(async (socket) => {
      const userId = socket.user && socket.user.id;
      if (!userId) return;
      summary.checked += 1;

      let exists = true;
      try {
        exists = isValidId(userId)
          ? Boolean(
              await prisma.user.findUnique({
                where: { id: userId },
                select: { id: true },
              }),
            )
          : false;
      } catch {
        exists = true; // a lookup failure is not evidence that the user is gone
      }
      if (!exists) {
        summary.disconnected += 1;
        socket.disconnect(true);
        return;
      }

      // only sockets that have been placed once; a connecting one is placed by its own lookup
      if (socket.data?.societyRoom !== undefined)
        await syncSocietyRoom(socket, userId);

      for (const room of [...socket.rooms]) {
        const match = CHANNEL_ROOM.exec(room);
        if (!match) continue;
        let allowed = false;
        try {
          allowed = await canAccessChannel(userId, match[1]);
        } catch {
          allowed = false; // fail closed
        }
        if (!allowed) {
          socket.leave(room);
          summary.left += 1;
        }
      }
    }),
  );
  return summary;
}

/**
 * Re-checks live sockets after a role or appointment change, so a user who lost access (a
 * position ended, a role reassigned) stops receiving channel messages at once instead of at
 * their next reconnect. Never throws: the change itself has already been saved, so a failure
 * here is only logged.
 */
async function reauthorizeAfterAccessChange(req) {
  try {
    const io =
      req && req.app && typeof req.app.get === "function"
        ? req.app.get("io")
        : null;
    if (io) await reauthorizeLiveSockets(io);
  } catch (error) {
    console.error(
      "Could not re-check live sockets after an access change:",
      error.message,
    );
  }
}

/**
 * Disconnects every live socket that belongs to `userId` (all devices), after the account's
 * password changed (AUD-007B). Ownership comes from the authenticated socket's own identity,
 * never from anything a client sent. The socket's normal `disconnect` handler then releases its
 * rooms, typing state and presence, and tells the society the user went offline if it was the
 * last one. Only this process's sockets are visible (state is per process). A socket that fails
 * to close is logged (socket id and error message only) and does not stop the others.
 *
 * @returns {{ matched: number, disconnected: number, failed: number }}
 */
function disconnectUserSockets(io, userId) {
  const summary = { matched: 0, disconnected: 0, failed: 0 };
  const sockets = io && io.sockets && io.sockets.sockets;
  if (!sockets || typeof sockets.values !== "function" || !userId)
    return summary;

  const target = String(userId);
  for (const socket of [...sockets.values()]) {
    const id = socket.user && socket.user.id;
    if (!id || String(id) !== target) continue;
    summary.matched += 1;
    try {
      socket.disconnect(true);
      summary.disconnected += 1;
    } catch (error) {
      summary.failed += 1;
      console.error(
        `Could not disconnect socket ${socket.id} after a password change: ${error.message}`,
      );
    }
  }
  return summary;
}

module.exports = {
  syncSocietyRoom,
  reauthorizeLiveSockets,
  reauthorizeAfterAccessChange,
  disconnectUserSockets,
};
