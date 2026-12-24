const { resolvePermissions } = require("./resolvePermissions");
const { prisma } = require("../config/prisma");
const { userRoom } = require("./notifications");
const { isValidId } = require("../db/ids");
const {
  typingTarget,
  idFromPayload,
  safeAck,
  stillAllowed,
} = require("./presence/payloads");
const {
  canAccessChannel,
  isConversationParticipant,
} = require("./presence/access");
const {
  reauthorizeLiveSockets,
  reauthorizeAfterAccessChange,
  disconnectUserSockets,
  syncSocietyRoom,
} = require("./presence/liveSockets");
const { registerCanvasHandlers } = require("./presence/canvas");

const userSockets = new Map(); // userId -> Set of socketIds
const socketUserMap = new Map(); // socketId -> { userId, activeChannel, lastSeen }

// A typer is dropped this long after their last `typing:start` unless they
// send `typing:stop` (ChannelChatFeed never sends one; CommunityPage uses the
// same 3 s window on the client).
const TYPING_TTL_MS = 3000;

// A heartbeat is relayed to the whole society room, so what it may say and how often are
// bounded (AUD-012). Only these statuses are relayed (a missing status means "online");
// anything else is ignored. A status CHANGE is relayed immediately but spends a token from
// a small per-socket bucket; repeating the same status is only relayed as a refresh every
// HEARTBEAT_REFRESH_MS. One socket therefore cannot make the server fan out an unbounded
// stream of presence events to its society.
const HEARTBEAT_STATUSES = new Set(["online", "idle", "dnd"]);
const HEARTBEAT_BURST = 5;
// canvas:draw: strokes are relayed to the room, so cap size and rate per socket.
const MAX_STROKE_BYTES = 8 * 1024;
const CANVAS_BURST = 60;
const CANVAS_PER_SECOND = 60;
const HEARTBEAT_REFILL_MS = 1000;
const HEARTBEAT_REFRESH_MS = 30000;

function setupPresenceHandlers(io) {
  // room -> Map(userId -> { name, socketId, timer }) of users currently typing
  const typing = new Map();

  // Tells every member of the room who is typing, excluding the recipient.
  const emitTypingUpdate = (target) => {
    const members = io.sockets?.adapter?.rooms?.get(target.room);
    if (!members) return;
    const active = typing.get(target.room);
    for (const socketId of members) {
      const recipient = String(socketUserMap.get(socketId)?.userId);
      const activeTypingUsers = [];
      if (active) {
        for (const [typerId, entry] of active) {
          if (typerId !== recipient) activeTypingUsers.push(entry.name);
        }
      }
      io.to(socketId).emit("typing:update", {
        [target.key]: target.id,
        activeTypingUsers,
      });
    }
  };

  // Removes a typer (explicit stop, expiry, leaving the room, disconnect).
  const clearTyper = (target, typerId) => {
    const active = typing.get(target.room);
    const entry = active?.get(typerId);
    if (!entry) return false;
    clearTimeout(entry.timer);
    active.delete(typerId);
    if (active.size === 0) typing.delete(target.room);
    emitTypingUpdate(target);
    return true;
  };

  io.on("connection", (socket) => {
    const userId = socket.user?.id;
    if (!userId) return;

    // The token was verified once, at the handshake. Treat it like the REST
    // middleware does (an expired token is no longer authentication): once
    // `exp` passes, protected actions are refused and the socket is
    // disconnected, which releases its rooms and typing state through the
    // disconnect handler below. Tokens without an `exp` are not time-limited.
    const tokenExpiresAtMs =
      typeof socket.user?.exp === "number" ? socket.user.exp * 1000 : null;
    const tokenExpired = () =>
      tokenExpiresAtMs !== null && tokenExpiresAtMs <= Date.now();

    if (tokenExpired()) {
      socket.disconnect(true);
      return;
    }

    let expiryTimer = null;
    const armExpiry = () => {
      const delay = tokenExpiresAtMs - Date.now();
      if (delay <= 0) {
        socket.disconnect(true);
        return;
      }
      // setTimeout cannot exceed 2^31-1 ms; re-arm when it fires early.
      expiryTimer = setTimeout(armExpiry, Math.min(delay, 2147483647));
      if (typeof expiryTimer.unref === "function") expiryTimer.unref();
    };
    if (tokenExpiresAtMs !== null) armExpiry();

    // Registers an event handler that refuses to run on an expired token.
    const onEvent = (event, handler) => {
      socket.on(event, (...args) => {
        if (event !== "disconnect" && tokenExpired()) {
          const ack = args[args.length - 1];
          safeAck(ack, { success: false });
          socket.disconnect(true);
          return undefined;
        }
        return handler(...args);
      });
    };

    // The typing identity comes from the authenticated socket. The JWT only
    // carries the id, so the display name is read once per connection from
    // the user record.
    let cachedName = null;
    const displayName = async () => {
      if (cachedName) return cachedName;
      try {
        const doc = isValidId(userId)
          ? await prisma.user.findUnique({
              where: { id: userId },
              select: { name: true },
            })
          : null;
        const name = doc && typeof doc.name === "string" ? doc.name.trim() : "";
        cachedName = name || null;
      } catch {
        cachedName = null;
      }
      return cachedName;
    };

    // Track active connection
    if (!userSockets.has(userId)) {
      userSockets.set(userId, new Set());
    }
    userSockets.get(userId).add(socket.id);
    socketUserMap.set(socket.id, {
      userId,
      activeChannel: null,
      lastSeen: new Date(),
      status: "online",
    });

    // The user's own room (services/notifications.js). The id is the authenticated one and no
    // client event can join this room.
    socket.join(userRoom(userId));

    // Join the caller's own society room so society-scoped broadcasts reach
    // only that society's sockets. Users with no society scope join no room.
    //
    // Presence is delivered only through this room: it is visible to the
    // user's own society and to nobody else. There is no global fallback; if
    // the society cannot be established nothing is emitted. Payloads carry
    // only `userId` and `status`.
    socket.data ??= {};
    socket.data.societyRoom = null;
    let socketClosed = false;
    const emitPresence = (payload) => {
      const room = socket.data.societyRoom;
      if (room && !socketClosed) {
        io.to(room).emit("presence:update", payload);
      }
    };

    const societyKnown = syncSocietyRoom(
      socket,
      userId,
      () => socketClosed,
    ).then((room) => {
      // Notify the society that the user is online (once the room is known)
      if (room) emitPresence({ userId, status: "online" });
    });

    // Joining a room is authorized against the persisted channel/conversation
    // and the caller's permissions; the id in the payload proves nothing.

    // Typing/canvas relay room (`channel:<id>`)
    onEvent("room:join", async (payload, ack) => {
      try {
        const channelId = idFromPayload(payload, "channelId");
        if (!channelId || !(await canAccessChannel(userId, channelId))) {
          return safeAck(ack, { success: false });
        }
        socket.join(`channel:${channelId}`);
        // Access may have been revoked while the join was pending (the sweep
        // only sees rooms already joined), so check again once joined. A check
        // that errors counts as denied.
        if (!(await stillAllowed(() => canAccessChannel(userId, channelId)))) {
          socket.leave(`channel:${channelId}`);
          return safeAck(ack, { success: false });
        }
        const info = socketUserMap.get(socket.id);
        if (info) info.activeChannel = channelId;
        safeAck(ack, { success: true });
      } catch {
        safeAck(ack, { success: false });
      }
    });

    onEvent("room:leave", (payload, ack) => {
      const channelId = idFromPayload(payload, "channelId");
      if (!channelId) return safeAck(ack, { success: false });
      socket.leave(`channel:${channelId}`);
      const info = socketUserMap.get(socket.id);
      if (info && info.activeChannel === channelId) info.activeChannel = null;
      safeAck(ack, { success: true });
    });

    // Message delivery rooms: the REST routes emit message:* events into
    // `channel_<id>` and `conversation_<id>`.
    onEvent("channel:join", async (payload, ack) => {
      try {
        const channelId = idFromPayload(payload, "channelId");
        if (!channelId || !(await canAccessChannel(userId, channelId))) {
          return safeAck(ack, { success: false });
        }
        socket.join(`channel_${channelId}`);
        if (!(await stillAllowed(() => canAccessChannel(userId, channelId)))) {
          socket.leave(`channel_${channelId}`);
          return safeAck(ack, { success: false });
        }
        safeAck(ack, { success: true });
      } catch {
        safeAck(ack, { success: false });
      }
    });

    onEvent("channel:leave", (payload, ack) => {
      const channelId = idFromPayload(payload, "channelId");
      if (!channelId) return safeAck(ack, { success: false });
      socket.leave(`channel_${channelId}`);
      clearTyper(
        { key: "channelId", id: channelId, room: `channel_${channelId}` },
        String(userId),
      );
      safeAck(ack, { success: true });
    });

    onEvent("conversation:join", async (payload, ack) => {
      try {
        const conversationId = idFromPayload(payload, "conversationId");
        if (
          !conversationId ||
          !(await isConversationParticipant(userId, conversationId))
        ) {
          return safeAck(ack, { success: false });
        }
        socket.join(`conversation_${conversationId}`);
        if (
          !(await stillAllowed(() =>
            isConversationParticipant(userId, conversationId),
          ))
        ) {
          socket.leave(`conversation_${conversationId}`);
          return safeAck(ack, { success: false });
        }
        safeAck(ack, { success: true });
      } catch {
        safeAck(ack, { success: false });
      }
    });

    onEvent("conversation:leave", (payload, ack) => {
      const conversationId = idFromPayload(payload, "conversationId");
      if (!conversationId) return safeAck(ack, { success: false });
      socket.leave(`conversation_${conversationId}`);
      clearTyper(
        {
          key: "conversationId",
          id: conversationId,
          room: `conversation_${conversationId}`,
        },
        String(userId),
      );
      safeAck(ack, { success: true });
    });

    // Typing indicators for channels and conversations. The sender must be a
    // member of the corresponding delivery room (`channel_<id>` /
    // `conversation_<id>`); those rooms are only ever joined through the
    // authorized channel:join / conversation:join handlers above. Any identity
    // fields in the payload are ignored.
    onEvent("typing:start", async (payload) => {
      try {
        const target = typingTarget(payload);
        if (!target || !socket.rooms.has(target.room)) return;

        const name = await displayName();
        // Fail closed without a server-known identity, and re-check
        // membership because the lookup was asynchronous.
        if (!name || !socket.rooms.has(target.room)) return;

        const typerId = String(userId);
        let active = typing.get(target.room);
        if (!active) {
          active = new Map();
          typing.set(target.room, active);
        }
        const existing = active.get(typerId);
        if (existing) clearTimeout(existing.timer);

        const timer = setTimeout(
          () => clearTyper(target, typerId),
          TYPING_TTL_MS,
        );
        if (typeof timer.unref === "function") timer.unref();
        active.set(typerId, { name, socketId: socket.id, timer });

        socket.to(target.room).emit("typing:start", {
          [target.key]: target.id,
          userId,
          userName: name,
          user: { id: userId, name },
        });
        emitTypingUpdate(target);
      } catch {
        /* a failed typing notification must never affect the socket */
      }
    });

    onEvent("typing:stop", (payload) => {
      try {
        const target = typingTarget(payload);
        if (!target || !socket.rooms.has(target.room)) return;

        clearTyper(target, String(userId));
        socket.to(target.room).emit("typing:stop", {
          [target.key]: target.id,
          userId,
          user: { id: userId },
        });
      } catch {
        /* ignore */
      }
    });

    registerCanvasHandlers({ io, socket, userId, onEvent });

    // Canvas stroke broadcasting
    const canvasBucket = { tokens: CANVAS_BURST, refilledAt: Date.now() };
    onEvent("canvas:draw", (payload) => {
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return;
      }
      const channelId = idFromPayload(payload, "channelId");
      if (!channelId) return;
      if (!socket.rooms.has(`channel:${channelId}`)) return;
      const stroke = payload.stroke;
      if (!stroke || typeof stroke !== "object") return;
      let size;
      try {
        size = JSON.stringify(stroke).length;
      } catch {
        return;
      }
      if (size > MAX_STROKE_BYTES) return;
      const now = Date.now();
      canvasBucket.tokens = Math.min(
        CANVAS_BURST,
        canvasBucket.tokens +
          ((now - canvasBucket.refilledAt) / 1000) * CANVAS_PER_SECOND,
      );
      canvasBucket.refilledAt = now;
      if (canvasBucket.tokens < 1) return;
      canvasBucket.tokens -= 1;
      socket.to(`channel:${channelId}`).emit("canvas:draw", {
        channelId,
        stroke: payload.stroke,
      });
    });

    // Heartbeat for status updates (online / idle / dnd)

    const beat = {
      status: null,
      emittedAt: 0,
      tokens: HEARTBEAT_BURST,
      refilledAt: Date.now(),
    };
    onEvent("presence:heartbeat", (payload) => {
      const info = socketUserMap.get(socket.id);
      if (info) {
        info.lastSeen = new Date();
      }

      const requested =
        payload && typeof payload === "object" && !Array.isArray(payload)
          ? payload.status
          : undefined;
      let status;
      if (requested === undefined || requested === null) status = "online";
      else if (
        typeof requested === "string" &&
        HEARTBEAT_STATUSES.has(requested)
      )
        status = requested;
      else return; // not a status this server relays

      const now = Date.now();
      beat.tokens = Math.min(
        HEARTBEAT_BURST,
        beat.tokens + (now - beat.refilledAt) / HEARTBEAT_REFILL_MS,
      );
      beat.refilledAt = now;
      if (status === beat.status && now - beat.emittedAt < HEARTBEAT_REFRESH_MS)
        return;
      if (beat.tokens < 1) return;
      beat.tokens -= 1;
      beat.status = status;
      if (info) info.status = status;
      socket.data.presenceStatus = status;
      beat.emittedAt = now;
      emitPresence({ userId, status });
    });

    // Who in the caller's own society is connected right now. presence:update only reports
    // changes, so a page asks once after connecting. Same audience as the updates.
    // each answer costs a permission lookup: a burst of ten, then one a second
    const asks = { tokens: 10, refilledAt: Date.now() };
    onEvent("presence:list", async (_payload, ack) => {
      const now = Date.now();
      asks.tokens = Math.min(10, asks.tokens + (now - asks.refilledAt) / 1000);
      asks.refilledAt = now;
      if (asks.tokens < 1) return safeAck(ack, { success: false });
      asks.tokens -= 1;
      await societyKnown;
      // the appointment may have ended or moved since this socket connected
      const room = await syncSocietyRoom(socket, userId);
      const statuses = new Map();
      const members = room ? io.sockets.adapter.rooms.get(room) : undefined;
      for (const socketId of members ?? []) {
        const info = socketUserMap.get(socketId);
        // any connection that is plainly online wins over an idle or busy tab
        if (info && statuses.get(info.userId) !== "online")
          statuses.set(info.userId, info.status);
      }
      safeAck(ack, {
        success: true,
        users: [...statuses].map(([id, status]) => ({ userId: id, status })),
      });
    });

    // Handle Disconnect
    onEvent("disconnect", () => {
      if (expiryTimer) clearTimeout(expiryTimer);

      // Drop this socket's typing entries (and tell the rooms) before its
      // membership data disappears.
      for (const [room, active] of [...typing]) {
        for (const [typerId, entry] of [...active]) {
          if (entry.socketId !== socket.id) continue;
          const isChannel = room.startsWith("channel_");
          const id = room.slice(
            isChannel ? "channel_".length : "conversation_".length,
          );
          clearTyper(
            { key: isChannel ? "channelId" : "conversationId", id, room },
            typerId,
          );
        }
      }

      const info = socketUserMap.get(socket.id);
      if (info) {
        socketUserMap.delete(socket.id);
      }

      // Stop any in-flight society resolution from emitting or joining.
      const room = socket.data.societyRoom;
      socketClosed = true;

      const userSet = userSockets.get(userId);
      if (userSet) {
        userSet.delete(socket.id);
        const status = userSet.size === 0 ? "offline" : "online";
        if (userSet.size === 0) {
          userSockets.delete(userId);
        }
        // Tell only the user's own society (never a global broadcast).
        if (room) {
          io.to(room).emit("presence:update", { userId, status });
        }
      }
    });
  });
}

function getOnlineUsers() {
  const online = [];
  for (const [userId, sockets] of userSockets.entries()) {
    if (sockets.size > 0) {
      online.push(userId);
    }
  }
  return online;
}

module.exports = {
  setupPresenceHandlers,
  reauthorizeLiveSockets,
  reauthorizeAfterAccessChange,
  disconnectUserSockets,
  getOnlineUsers,
  userSockets,
  socketUserMap,
};
