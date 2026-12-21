const express = require("express");
const { prisma } = require("../config/prisma");
const { toApi } = require("../db/serialize");
const { ValidationError } = require("../db/validation");
const { authenticate, adminOnly } = require("../middleware/auth");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

const ID = "institution-settings";

// Created on first read: the table holds exactly one row (a CHECK pins the id).
const loadOrCreate = () =>
  prisma.institution.upsert({ where: { id: ID }, create: {}, update: {} });

/**
 * @route   GET /api/institution
 * @desc    Get institution settings
 * @access  All authenticated users
 */
router.get("/", async (req, res, next) => {
  try {
    res.json({ success: true, data: toApi(await loadOrCreate()) });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   PATCH /api/institution/logo
 * @desc    Update institution logo
 * @access  Admin only
 */
router.patch("/logo", adminOnly, async (req, res, next) => {
  try {
    const { logoUrl } = req.body;
    // An object here would be read by Prisma as a write operator.
    if (
      logoUrl !== undefined &&
      logoUrl !== null &&
      typeof logoUrl !== "string"
    ) {
      throw new ValidationError(["logoUrl must be a string"]);
    }
    const institution = await prisma.institution.upsert({
      where: { id: ID },
      create: { logoUrl: logoUrl || "" },
      update: { logoUrl: logoUrl || "" },
    });
    res.json({ success: true, data: toApi(institution) });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
