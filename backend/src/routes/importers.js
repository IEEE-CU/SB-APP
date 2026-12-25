const express = require("express");
const { randomUUID } = require("node:crypto");
const { lockUnit, ensureStatuses } = require("../services/tasks/shared");
const router = express.Router({ mergeParams: true });
const { authenticate, societyAccessByParam } = require("../middleware/auth");
const { requirePermission } = require("../middleware/rbac");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { normalizeWrite, ValidationError } = require("../db/validation");
const { invalidId } = require("../utils/http");

// AUD-019: the target society comes only from the URL. Before any write the
// caller must hold community_hub:create, belong to that society (ADMIN is
// unrestricted, as elsewhere), and the society must exist.
const requireExistingSociety = async (req, res, next) => {
  try {
    const { societyId } = req.params;
    if (!isValidId(societyId)) {
      return invalidId(res);
    }
    if (
      !(await prisma.society.findUnique({
        where: { id: societyId.toLowerCase() },
        select: { id: true },
      }))
    ) {
      return res
        .status(404)
        .json({ success: false, message: "Society not found." });
    }
    next();
  } catch (err) {
    next(err);
  }
};

const importGuards = [
  authenticate,
  requirePermission("community_hub", "create"),
  societyAccessByParam("societyId"),
  requireExistingSociety,
];

const DEFAULT_SLACK_CHANNEL_NAME = "imported-slack-channel";
const MAX_REPORTED_ERRORS = 20;

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Validates the whole Slack payload and every channel and message document
 * against the same write rules the database client applies, without touching the database.
 * Nothing is written unless this returns no errors, so a validation failure can
 * no longer leave a channel (or any message) behind.
 *
 * Messages are mapped to the Message schema: text/content -> body and plainText,
 * the authenticated caller -> authorId, the path society -> societyId. The
 * channel reference is only known after the channel exists, so a placeholder id
 * stands in while validating. Fields in the payload cannot set authorId,
 * societyId or channelId.
 *
 * @returns {{ errors: string[], plan: Array }} plan: one entry per channel
 */
function buildSlackImportPlan(body, societyId, authorId) {
  const errors = [];
  if (!isPlainObject(body)) {
    return { errors: ["Request body must be a JSON object."], plan: [] };
  }
  const { channels = [], messages = [] } = body;
  if (!Array.isArray(channels)) errors.push("channels must be an array.");
  if (!Array.isArray(messages)) errors.push("messages must be an array.");
  if (errors.length) return { errors, plan: [] };

  const schemaErrors = (model, data) => {
    try {
      return {
        data: normalizeWrite(model, data, { isCreate: true }),
        errors: [],
      };
    } catch (err) {
      if (err instanceof ValidationError) return { data, errors: err.errors };
      throw err;
    }
  };

  const parsedMessages = messages.map((m, i) => {
    const label = `messages[${i}]`;
    if (!isPlainObject(m)) {
      errors.push(`${label} must be an object.`);
      return null;
    }
    if (typeof m.channel !== "string" || m.channel === "") {
      errors.push(`${label}.channel must be a non-empty string.`);
    }
    const text = m.text || m.content;
    if (typeof text !== "string" || text.trim() === "") {
      errors.push(`${label} needs non-empty text (or content) as a string.`);
      return null;
    }
    schemaErrors("Message", { body: text, plainText: text }).errors.forEach(
      (message) => errors.push(`${label}: ${message}`),
    );
    return { channel: m.channel, text };
  });

  const plan = channels.map((ch, i) => {
    const label = `channels[${i}]`;
    if (!isPlainObject(ch)) {
      errors.push(`${label} must be an object.`);
      return null;
    }
    if (ch.name && typeof ch.name !== "string") {
      errors.push(`${label}.name must be a string.`);
      return null;
    }
    const checked = schemaErrors("Channel", {
      name: ch.name || DEFAULT_SLACK_CHANNEL_NAME,
    });
    checked.errors.forEach((message) => errors.push(`${label}: ${message}`));
    return {
      // Names are trimmed and lowercased; look up and create by the stored form.
      name: checked.data.name,
      messages: parsedMessages.filter((m) => m && m.channel === ch.name),
    };
  });

  return { errors, plan };
}

// POST /api/v1/societies/:societyId/importer/slack
router.post("/slack", importGuards, async (req, res, next) => {
  try {
    const { societyId } = req.params;
    const authorId = req.user.id;

    const { errors, plan } = buildSlackImportPlan(
      req.body,
      societyId,
      authorId,
    );
    if (errors.length) {
      return res.status(400).json({
        success: false,
        message: "Validation Error",
        errors: errors.slice(0, MAX_REPORTED_ERRORS),
      });
    }

    let importedChannels = 0;
    let importedMessages = 0;
    const sid = societyId.toLowerCase();

    // One transaction: a failure part-way leaves no channel and no message behind.
    await prisma.$transaction(async (tx) => {
      for (const entry of plan) {
        let existing = await tx.channel.findUnique({
          where: { societyId_name: { societyId: sid, name: entry.name } },
        });
        if (!existing) {
          existing = await tx.channel.create({
            data: { name: entry.name, type: "chat", societyId: sid },
          });
          importedChannels++;
        }

        for (const m of entry.messages) {
          await tx.message.create({
            data: {
              body: m.text,
              plainText: m.text,
              authorId,
              societyId: sid,
              channelId: existing.id,
            },
          });
          importedMessages++;
        }
      }
    });

    res.json({
      success: true,
      message: "Slack import completed",
      importedChannels,
      importedMessages,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/societies/:societyId/importer/todoist
router.post("/todoist", importGuards, async (req, res, next) => {
  try {
    const { societyId } = req.params;
    const tasks = req.body?.tasks ?? [];
    if (!Array.isArray(tasks) || !tasks.every(isPlainObject)) {
      return res.status(400).json({
        success: false,
        message: "Validation Error",
        errors: ["tasks must be an array of objects."],
      });
    }
    // Only strings reach the database: an object here would be read as a write operator.
    const text = (v) => (typeof v === "string" ? v : "");
    // Imported tasks are the importer's own private tasks. All of them or none.
    const unit = societyId.toLowerCase();
    const userId = req.user.id;
    const importedTasks = await prisma.$transaction(async (tx) => {
      await lockUnit(tx, unit);
      await ensureStatuses(tx, unit);
      const statuses = await tx.taskStatusDef.findMany({
        where: { societyId: unit },
        orderBy: [{ position: "asc" }, { id: "asc" }],
      });
      const open = statuses.find((s) => s.category === "open");
      const done = statuses.find((s) => s.category === "done");
      const { _max } = await tx.task.aggregate({
        where: { societyId: unit },
        _max: { position: true },
      });
      const rows = tasks.map((t, i) => {
        const title = text(t.content).trim() || text(t.title).trim();
        const completed = Boolean(t.is_completed);
        return {
          id: randomUUID(),
          title: title.slice(0, 200) || "Imported Task",
          description: text(t.description).slice(0, 20000),
          societyId: unit,
          isPrivate: true,
          createdById: userId,
          statusId: completed ? done.id : open.id,
          completedAt: completed ? new Date() : null,
          position: (_max.position ?? -1) + 1 + i,
          priority:
            t.priority === 4 ? "HIGH" : t.priority === 3 ? "MEDIUM" : "LOW",
        };
      });
      const { count } = await tx.task.createMany({ data: rows });
      await tx.taskAssignee.createMany({
        data: rows.map((row) => ({ taskId: row.id, userId })),
      });
      return count;
    });

    res.json({
      success: true,
      message: "Todoist import completed",
      importedTasks,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
