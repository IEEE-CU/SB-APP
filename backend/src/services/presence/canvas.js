"use strict";

const { prisma } = require("../../config/prisma");
const { isValidId } = require("../../db/ids");
const { lockChannel } = require("../../db/locks");
const { resolvePermissions } = require("../resolvePermissions");
const { isGrantingLevel } = require("../../middleware/rbac");
const { canAccessChannel } = require("./access");
const { idFromPayload, safeAck, stillAllowed } = require("./payloads");

/*
 * The saved whiteboard of a channel. Each drawn thing is its own row, so two people drawing at
 * once cannot overwrite each other. Reading needs access to the channel; drawing also needs
 * community_hub:create; erasing someone else's drawing or clearing the board needs
 * community_hub:delete.
 */

const MAX_ELEMENTS = 500;
const MAX_BOARD_BYTES = 3_000_000;
const MAX_POINTS = 1000;
const MAX_IMAGE_CHARS = 300_000;
const BURST = 30;
const PER_SECOND = 10;
const TYPES = new Set(["pen", "rectangle", "circle", "arrow", "text", "image"]);
// inline raster images only: a URL would make every viewer's browser fetch it
const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

const coordinate = (v) => Number.isFinite(v) && Math.abs(v) <= 5000;
// two decimals: long fractions would make a board far bigger than it looks
const round = (v) => Math.round(v * 100) / 100;

/** The element rebuilt from known fields only, or null if anything is off. */
function cleanElement(raw) {
  if (!raw || typeof raw !== "object" || !TYPES.has(raw.type)) return null;
  const { type, x, y, color, strokeWidth } = raw;
  if (!coordinate(x) || !coordinate(y)) return null;
  if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return null;
  if (!Number.isFinite(strokeWidth) || strokeWidth < 1 || strokeWidth > 20)
    return null;
  const out = {
    type,
    x: round(x),
    y: round(y),
    color,
    strokeWidth: round(strokeWidth),
  };

  if (type === "pen") {
    const { points } = raw;
    if (!Array.isArray(points) || points.length < 2) return null;
    if (points.length > MAX_POINTS) return null;
    if (!points.every((p) => p && coordinate(p.x) && coordinate(p.y)))
      return null;
    out.points = points.map((p) => ({ x: round(p.x), y: round(p.y) }));
  } else if (type === "text") {
    if (typeof raw.text !== "string" || !raw.text.trim()) return null;
    if (raw.text.length > 500) return null;
    out.text = raw.text;
  } else {
    if (!coordinate(raw.width) || !coordinate(raw.height)) return null;
    out.width = round(raw.width);
    out.height = round(raw.height);
    if (type === "image") {
      if (typeof raw.imageUrl !== "string") return null;
      if (raw.imageUrl.length > MAX_IMAGE_CHARS || !IMAGE.test(raw.imageUrl))
        return null;
      out.imageUrl = raw.imageUrl;
    }
  }
  return out;
}

const roomOf = (channelId) => `canvas:${channelId}`;

// Changes to one board are written and announced one after the other, so everyone hears
// them in the order they were saved.
const queues = new Map();
function inOrder(key, run) {
  const result = (queues.get(key) ?? Promise.resolve()).then(run);
  const tail = result
    .catch(() => {})
    .then(() => {
      if (queues.get(key) === tail) queues.delete(key);
    });
  queues.set(key, tail);
  return result;
}

async function may(userId, action) {
  const resolved = await resolvePermissions(userId);
  return isGrantingLevel(resolved?.permissions?.[`community_hub:${action}`]);
}

const allowed = async (userId, channelId, action) =>
  (await canAccessChannel(userId, channelId)) && (await may(userId, action));

function registerCanvasHandlers({ io, socket, userId, onEvent }) {
  const bucket = { tokens: BURST, refilledAt: Date.now() };
  const spend = () => {
    const now = Date.now();
    bucket.tokens = Math.min(
      BURST,
      bucket.tokens + ((now - bucket.refilledAt) / 1000) * PER_SECOND,
    );
    bucket.refilledAt = now;
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  };

  // Every handler answers the acknowledgement, and a failure never escapes as a rejection.
  const handle = (event, run) =>
    onEvent(event, async (payload, ack) => {
      try {
        const channelId = idFromPayload(payload, "channelId");
        const result = channelId && spend() && (await run(channelId, payload));
        safeAck(
          ack,
          result ? { success: true, ...result } : { success: false },
        );
      } catch (err) {
        console.error(`${event} failed:`, err.message);
        safeAck(ack, { success: false });
      }
    });

  let joining = false;
  const join = async (channelId) => {
    const mayRead = () => canAccessChannel(userId, channelId);
    if (!(await mayRead())) return null;
    socket.join(roomOf(channelId));
    // access may have been taken away while joining
    if (!(await stillAllowed(mayRead))) {
      socket.leave(roomOf(channelId));
      return null;
    }
    const rows = await prisma.canvasElement.findMany({
      where: { channelId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    return {
      elements: rows.map((r) => ({
        ...r.data,
        id: r.id,
        authorId: r.authorId,
      })),
      canDraw: await may(userId, "create"),
      canClear: await may(userId, "delete"),
    };
  };

  // a board can be a few megabytes, so one load at a time per connection
  handle("canvas:join", async (channelId) => {
    if (joining) return null;
    joining = true;
    try {
      return await join(channelId);
    } finally {
      joining = false;
    }
  });

  onEvent("canvas:leave", (payload) => {
    const channelId = idFromPayload(payload, "channelId");
    if (channelId) socket.leave(roomOf(channelId));
  });

  handle("canvas:add", (channelId, payload) =>
    inOrder(channelId, async () => {
      const id = payload.element?.id;
      const data = cleanElement(payload.element);
      if (!data || typeof id !== "string" || !isValidId(id)) return null;
      if (!(await allowed(userId, channelId, "create"))) return null;
      const size = Buffer.byteLength(JSON.stringify(data));
      // Count and insert under the channel's row lock, or additions arriving together
      // would all pass the limits.
      const count = await prisma.$transaction(async (tx) => {
        await lockChannel(tx, channelId);
        const used = await tx.canvasElement.aggregate({
          where: { channelId },
          _count: true,
          _sum: { size: true },
        });
        if (used._count >= MAX_ELEMENTS) return 0;
        if ((used._sum.size ?? 0) + size > MAX_BOARD_BYTES) return 0;
        // an id already in use (on any board) adds nothing
        const added = await tx.canvasElement.createMany({
          data: [{ id, channelId, data, size, authorId: userId }],
          skipDuplicates: true,
        });
        return added.count;
      });
      if (!count) return null;
      // the sender too: a clear that arrived meanwhile has wiped their copy
      io.to(roomOf(channelId)).emit("canvas:added", {
        channelId,
        element: { ...data, id, authorId: userId },
      });
      return {};
    }),
  );

  handle("canvas:remove", (channelId, payload) =>
    inOrder(channelId, async () => {
      const { id } = payload;
      if (typeof id !== "string" || !isValidId(id)) return null;
      if (!(await allowed(userId, channelId, "create"))) return null;
      // other people's drawings need the same permission as clearing the board
      const own = (await may(userId, "delete")) ? {} : { authorId: userId };
      const { count } = await prisma.canvasElement.deleteMany({
        where: { id, channelId, ...own },
      });
      if (!count) return null;
      io.to(roomOf(channelId)).emit("canvas:removed", { channelId, id });
      return {};
    }),
  );

  handle("canvas:clear", (channelId) =>
    inOrder(channelId, async () => {
      if (!(await allowed(userId, channelId, "delete"))) return null;
      // in line with additions, so the board and what is announced agree
      await prisma.$transaction(async (tx) => {
        await lockChannel(tx, channelId);
        await tx.canvasElement.deleteMany({ where: { channelId } });
      });
      io.to(roomOf(channelId)).emit("canvas:cleared", { channelId });
      return {};
    }),
  );
}

module.exports = { registerCanvasHandlers, cleanElement };
