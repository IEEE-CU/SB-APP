const express = require("express");
const { authenticate } = require("../middleware/auth");
const upload = require("../middleware/upload");
const { isValidId } = require("../db/ids");
const { respondOrNext } = require("../services/serviceError");
const { invalidId } = require("../utils/http");
const tasks = require("../services/tasks/tasks");
const details = require("../services/tasks/details");
const setup = require("../services/tasks/setup");
const automation = require("../services/tasks/automation");
const { bodyOf } = require("../services/tasks/input");

// Who may do what is decided per task in services/tasks/access: shared tasks follow the
// Community Hub permissions of the unit, private tasks belong to their creator alone, so a
// member with no permissions can still keep their own list.
const router = express.Router();
router.use(authenticate);

for (const name of ["id", "itemId", "commentId", "attachmentId"]) {
  router.param(name, (req, res, next, value) => {
    if (!isValidId(value)) return invalidId(res);
    req.params[name] = value.toLowerCase();
    next();
  });
}

/** Runs a service call and answers with what it returns. */
const handle =
  (work, status = 200) =>
  async (req, res, next) => {
    try {
      const data = await work(req, req.app.get("io"));
      res.status(status).json({ success: true, data });
    } catch (error) {
      respondOrNext(res, next, error);
    }
  };

/** Lists answer with their counts beside the rows. */
const list = (work) => async (req, res, next) => {
  try {
    res.json({ success: true, ...(await work(req)) });
  } catch (error) {
    respondOrNext(res, next, error);
  }
};

// Fixed paths come before "/:id".
router.get(
  "/meta",
  handle((req) => setup.meta(req.user, req.query)),
);
router.get(
  "/my",
  list((req) => tasks.myTasks(req.user)),
);

router.post(
  "/lists",
  handle((req) => setup.createList(req.user, bodyOf(req)), 201),
);
router.patch(
  "/lists/:id",
  handle((req) => setup.updateList(req.user, req.params.id, bodyOf(req))),
);
router.delete(
  "/lists/:id",
  handle((req) => setup.removeList(req.user, req.params.id)),
);

router.post(
  "/statuses",
  handle((req) => setup.createStatus(req.user, bodyOf(req)), 201),
);
router.patch(
  "/statuses/:id",
  handle((req) => setup.updateStatus(req.user, req.params.id, bodyOf(req))),
);
router.delete(
  "/statuses/:id",
  handle((req) => setup.removeStatus(req.user, req.params.id, req.query)),
);

router.get(
  "/templates",
  handle(() => automation.listTemplates()),
);
router.post(
  "/templates/:key",
  handle(
    (req, io) =>
      automation.useTemplate(req.user, req.params.key, bodyOf(req), io),
    201,
  ),
);

router.get(
  "/schedules",
  handle((req) => automation.listSchedules(req.user, req.query)),
);
router.post(
  "/schedules",
  handle(
    (req, io) => automation.createSchedule(req.user, bodyOf(req), io),
    201,
  ),
);
router.patch(
  "/schedules/:id",
  handle((req, io) =>
    automation.updateSchedule(req.user, req.params.id, bodyOf(req), io),
  ),
);
router.delete(
  "/schedules/:id",
  handle((req) => automation.removeSchedule(req.user, req.params.id)),
);

router.get(
  "/",
  list((req) => tasks.listTasks(req.user, req.query)),
);
router.post(
  "/",
  handle((req, io) => tasks.createTask(req.user, bodyOf(req), io), 201),
);
router.get(
  "/:id",
  handle((req) => tasks.getTask(req.user, req.params.id)),
);

const update = handle((req, io) =>
  tasks.updateTask(req.user, req.params.id, bodyOf(req), io),
);
router.put("/:id", update);
router.patch("/:id", update);
router.delete(
  "/:id",
  handle((req) => tasks.deleteTask(req.user, req.params.id)),
);

router.post(
  "/:id/checklist",
  handle((req) => details.addItem(req.user, req.params.id, bodyOf(req)), 201),
);
router.patch(
  "/:id/checklist/:itemId",
  handle((req) =>
    details.updateItem(req.user, req.params.id, req.params.itemId, bodyOf(req)),
  ),
);
router.delete(
  "/:id/checklist/:itemId",
  handle((req) =>
    details.removeItem(req.user, req.params.id, req.params.itemId),
  ),
);

router.post(
  "/:id/comments",
  handle(
    (req, io) => details.addComment(req.user, req.params.id, bodyOf(req), io),
    201,
  ),
);
router.delete(
  "/:id/comments/:commentId",
  handle((req) =>
    details.removeComment(req.user, req.params.id, req.params.commentId),
  ),
);

router.post(
  "/:id/attachments",
  upload.single("file"),
  handle(
    (req) => details.addAttachment(req.user, req.params.id, req.file),
    201,
  ),
);
router.get("/:id/attachments/:attachmentId", async (req, res, next) => {
  try {
    const { file, stream, length } = await details.openAttachment(
      req.user,
      req.params.id,
      req.params.attachmentId,
    );
    // Always a download, never shown in the app's own origin: an uploaded page or script
    // must not run as the person opening it.
    res.attachment(file.fileName);
    res.set("Content-Type", "application/octet-stream");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Cache-Control", "private, no-store");
    if (length !== undefined) res.set("Content-Length", String(length));
    stream.on("error", next);
    // pipe() leaves the source open when the client gives up part way.
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  } catch (error) {
    respondOrNext(res, next, error);
  }
});
router.delete(
  "/:id/attachments/:attachmentId",
  handle((req) =>
    details.removeAttachment(req.user, req.params.id, req.params.attachmentId),
  ),
);

module.exports = router;
