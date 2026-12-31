const express = require("express");
const { authenticate } = require("../middleware/auth");
const { search } = require("../services/search");

const router = express.Router();

router.use(authenticate);

/**
 * @route   GET /api/search?q=&type=&limit=
 * @desc    Events, projects, tasks, messages, people and documents matching the text, limited to what the
 *          caller may see. Under two characters finds nothing.
 * @access  All authenticated users
 */
router.get("/", async (req, res, next) => {
  try {
    res.json({ success: true, data: await search(req.user, req.query) });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
