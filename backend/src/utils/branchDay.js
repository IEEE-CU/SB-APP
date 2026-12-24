"use strict";

/*
 * Dates picked in a form (an event's day, a due date) are stored as midnight UTC of that day.
 * In India that instant is 5:30 in the morning, so comparing it with the current moment would
 * call today "past" for most of the day. Compare calendar days instead: startOfToday() is
 * today, by the branch's clock, in the same midnight-UTC form.
 */

const TIME_ZONE = "Asia/Kolkata";

/** The branch's clock at `now`: { day: "2031-03-10", time: "11:30" }. */
function branchClock(now = new Date()) {
  // The Swedish locale writes "2031-03-10 11:30".
  const [day, time] = now
    .toLocaleString("sv-SE", {
      timeZone: TIME_ZONE,
      dateStyle: "short",
      timeStyle: "short",
    })
    .split(" ");
  return { day, time };
}

const startOfToday = (now) => new Date(`${branchClock(now).day}T00:00:00.000Z`);

// India has no daylight saving, so the offset is fixed.
const OFFSET_MS = 5.5 * 3600 * 1000;

/** The instant today began in India, for values that carry a real time of day. */
const todayBegan = (now) => new Date(startOfToday(now).getTime() - OFFSET_MS);

module.exports = { branchClock, startOfToday, todayBegan };
