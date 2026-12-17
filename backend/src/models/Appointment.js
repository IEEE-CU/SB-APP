const mongoose = require("mongoose");
const toJson = require("./plugins/toJson");

// A person holding one position in one unit for one term (the vTools officer report).
const appointmentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: mongoose.Schema.Types.ObjectId, ref: "Role", required: true },
    // null only for branch-wide roles such as the Local Advisory Committee.
    society: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Society",
      default: null,
    },
    termStart: { type: Date, default: Date.now },
    termEnd: { type: Date, default: null },
    status: {
      type: String,
      enum: ["pending", "approved", "ended"],
      default: "pending",
    },
    proposedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);
appointmentSchema.index({ user: 1, status: 1 });
appointmentSchema.index({ society: 1, status: 1 });
appointmentSchema.plugin(toJson);

module.exports = mongoose.model("Appointment", appointmentSchema);
