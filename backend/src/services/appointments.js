const { prisma } = require("../config/prisma");

const isActive = (a, now = new Date()) =>
  a.status === "approved" &&
  a.termStart <= now &&
  (!a.termEnd || a.termEnd > now);

const isSuper = (a) => a.role?.level === "super_admin";
const isBranchWide = (a) => isSuper(a) || a.role?.scope === "student_branch";
// The unit an appointment belongs to: its society id, or "" for branch-wide positions.
const unitOf = (a) => String(a.societyId || a.society?.id || "");

/** All of a user's appointments with their role and society loaded. */
async function appointmentsOf(userId) {
  return prisma.appointment.findMany({
    where: { userId },
    include: { role: true, society: true },
  });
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
