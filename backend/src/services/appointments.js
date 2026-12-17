const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");

const isActive = (a, now = new Date()) =>
  a.status === "approved" &&
  a.termStart <= now &&
  (!a.termEnd || a.termEnd > now);

const isSuper = (a) => a.role?.level === "super_admin";
const isBranchWide = (a) => isSuper(a) || a.role?.scope === "student_branch";
const unitOf = (a) => String(a.society?._id || a.society || "");

/** All of a user's appointments, or [] when there is no database to ask. */
async function appointmentsOf(userId) {
  if (mongoose.connection.readyState !== 1) return [];
  return Appointment.find({ user: userId })
    .populate("role")
    .populate("society");
}

/**
 * Which appointment a request acts under.
 */
async function selectAppointment(userId, unitId) {
  const all = await appointmentsOf(userId);
  const active = all.filter((a) => isActive(a));
  const chosen =
    active.find((a) => unitId && unitOf(a) === unitId) ||
    active.find(isSuper) ||
    active[0] ||
    null;
  return { active, chosen };
}

module.exports = {
  isActive,
  isSuper,
  isBranchWide,
  unitOf,
  appointmentsOf,
  selectAppointment,
};
