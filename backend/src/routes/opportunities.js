const express = require("express");
const { OpportunityBody } = require("@prisma/client");
const { prisma } = require("../config/prisma");
const { toApi } = require("../db/serialize");
const sources = require("../config/opportunitySources");
const { authenticate } = require("../middleware/auth");
const { isSafeWebUrl } = require("../utils/urlSafety");

const router = express.Router();

router.use(authenticate);

// The enum in the schema is the single list of valid codes.
const SOCIETY_CODES = Object.values(OpportunityBody);

/**
 * @route   GET /api/opportunities/societies
 * @desc    List the societies available for filtering, with their source page
 * @access  All authenticated users
 */
router.get("/societies", (req, res) => {
  res.json({
    success: true,
    data: sources.map(({ society, label, url }) => ({ society, label, url })),
  });
});

/**
 * @route   GET /api/opportunities?society=WIE
 * @desc    Get scraped awards/grants/scholarships for a society
 * @access  All authenticated users
 */
router.get("/", async (req, res, next) => {
  try {
    const { society } = req.query;

    if (typeof society !== "string" || !SOCIETY_CODES.includes(society)) {
      return res.status(400).json({
        success: false,
        message: `Please provide a valid society (${SOCIETY_CODES.join(", ")})`,
      });
    }

    // AUD-030: a stored link that is not a plain http(s) URL (for example one scraped
    // before links were validated) is never served. Nothing is rewritten; the next
    // successful scrape drops such rows.
    const opportunities = (
      await prisma.opportunity.findMany({
        where: { society },
        orderBy: [{ scrapedAt: "desc" }, { id: "desc" }],
      })
    ).filter((item) => isSafeWebUrl(item.link));

    const source = sources.find((s) => s.society === society);

    res.json({
      success: true,
      count: opportunities.length,
      data: toApi(opportunities),
      fallbackUrl: source ? source.url : null,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
