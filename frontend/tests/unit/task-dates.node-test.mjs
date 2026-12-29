// Unit tests for src/pages/tasks/taskDates.ts: due dates are days, and a time zone must never
// move one.
//   node --test tests/unit/task-dates.node-test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  dayOf,
  dueGroup,
  groupByDue,
  isOverdue,
  branchDay,
  localDay,
  monthGrid,
} from "../../src/pages/tasks/taskDates.ts";

const open = { category: "open" };

test("a stored date keeps its day whatever the time part says", () => {
  assert.equal(dayOf("2026-03-01T00:00:00.000Z"), "2026-03-01");
  assert.equal(dayOf("2026-03-01"), "2026-03-01");
  assert.equal(dayOf(null), "");
  assert.equal(dayOf(undefined), "");
});

test("a local date is written from the local calendar", () => {
  assert.equal(localDay(new Date(2026, 0, 5, 0, 1)), "2026-01-05");
  assert.equal(localDay(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("adding days crosses months, years and leap days", () => {
  assert.equal(addDays("2026-01-31", 1), "2026-02-01");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
});

test("only an open task with a past day is overdue", () => {
  const today = "2026-05-10";
  assert.equal(isOverdue({ dueDate: "2026-05-09", status: open }, today), true);
  assert.equal(
    isOverdue({ dueDate: "2026-05-10", status: open }, today),
    false,
  );
  assert.equal(isOverdue({ dueDate: null, status: open }, today), false);
  for (const category of ["done", "cancelled"])
    assert.equal(
      isOverdue({ dueDate: "2026-05-01", status: { category } }, today),
      false,
    );
});

test("the groups split at today and at seven days", () => {
  const today = "2026-05-10";
  assert.equal(dueGroup("2026-05-09", today), "Overdue");
  assert.equal(dueGroup("2026-05-10", today), "Today");
  assert.equal(dueGroup("2026-05-11", today), "Next 7 days");
  assert.equal(dueGroup("2026-05-17", today), "Next 7 days");
  assert.equal(dueGroup("2026-05-18", today), "Later");
  assert.equal(dueGroup(null, today), "No date");
});

test("grouping keeps the group order, sorts by day and drops empty groups", () => {
  const rows = [
    { id: 1, dueDate: null },
    { id: 2, dueDate: "2026-06-30" },
    { id: 3, dueDate: "2026-05-01" },
    { id: 4, dueDate: "2026-04-01" },
  ];
  assert.deepEqual(
    groupByDue(rows, "2026-05-10").map(([g, r]) => [g, r.map((x) => x.id)]),
    [
      ["Overdue", [4, 3]],
      ["Later", [2]],
      ["No date", [1]],
    ],
  );
  assert.deepEqual(groupByDue([], "2026-05-10"), []);
});

test("a month grid is whole weeks from Sunday and holds every day once", () => {
  for (let month = 0; month < 12; month += 1) {
    const weeks = monthGrid(2028, month);
    const days = weeks.flat();
    assert.ok(weeks.every((w) => w.length === 7));
    assert.equal(new Date(`${days[0]}T12:00:00`).getDay(), 0);
    assert.equal(new Set(days).size, days.length);
    const prefix = `2028-${String(month + 1).padStart(2, "0")}`;
    assert.equal(
      days.filter((d) => d.startsWith(prefix)).length,
      new Date(2028, month + 1, 0).getDate(),
    );
  }
  // February 2026 starts on a Sunday and has 28 days: exactly four weeks
  assert.equal(monthGrid(2026, 1).length, 4);
});

test("branchDay is the day in India, whatever the browser says", () => {
  assert.equal(branchDay(new Date("2026-12-29T18:29:00Z")), "2026-12-29");
  assert.equal(branchDay(new Date("2026-12-29T18:30:00Z")), "2026-12-30");
});
