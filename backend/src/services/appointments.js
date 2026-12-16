const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const UserRole = require("../models/UserRole");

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
 * Which appointment a request acts under. `managed` is false for accounts that
 * have no appointment yet; they keep using their single UserRole.
 */
async function selectAppointment(userId, unitId) {
  const all = await appointmentsOf(userId);
  if (all.length === 0) return { managed: false, active: [], chosen: null };
  const active = all.filter((a) => isActive(a));
  const chosen =
    active.find((a) => unitId && unitOf(a) === unitId) ||
    active.find(isSuper) ||
    active[0] ||
    null;
  return { managed: true, active, chosen };
}

/** Turns an account's single UserRole into an appointment before it gets more. */
async function adoptUserRole(userId) {
  if (await Appointment.exists({ user: userId })) return;
  const current = await UserRole.findOne({ user: userId });
  if (!current) return;
  await Appointment.create({
    user: userId,
    role: current.role,
    society: current.society,
    termStart: current.assignedAt,
    status: "approved",
    proposedBy: current.assignedBy,
    approvedBy: current.assignedBy,
  });
}

module.exports = {
  isActive,
  isSuper,
  isBranchWide,
  unitOf,
  appointmentsOf,
  selectAppointment,
  adoptUserRole,
};
