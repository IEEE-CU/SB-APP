const mongoose = require("mongoose");

const projectReportSchema = new mongoose.Schema(
  {
    societyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      required: true,
      index: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: false,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: ["financial", "activity", "general"],
      default: "general",
    },
    outcome: {
      type: String,
      default: "",
    },
    participants: {
      type: Number,
      default: 0,
    },
    highlights: {
      type: String,
      default: "",
    },
    takeaways: {
      type: String,
      default: "",
    },
    followUpPlan: {
      type: String,
      default: "",
    },
    beneficiaries: {
      type: Number,
      default: 0,
    },
    actualAmountSpent: {
      type: Number,
      default: 0,
    },
    images: [
      {
        type: String, // URLs
      },
    ],
    status: {
      type: String,
      enum: ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED"],
      default: "DRAFT",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

// Index for efficient queries
projectReportSchema.index({ societyId: 1, status: 1 });
projectReportSchema.index({ projectId: 1 });

// Transform output
projectReportSchema.set("toJSON", {
  transform: (doc, ret) => {
    ret.id = ret._id;
    ret.content = ret.description; // Map description to content for frontend
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model("ProjectReport", projectReportSchema);
