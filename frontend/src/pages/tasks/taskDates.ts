// Due dates are stored as a day. These work on "YYYY-MM-DD" strings so that a time zone never
// moves a task to the day before.

export const dayOf = (due: string | null | undefined): string =>
  due ? due.slice(0, 10) : "";

/** "Mar 1, 2026" for a due date, the same day in every time zone. */
export function formatDay(due: string): string {
  const [y, m, d] = dayOf(due).split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function localDay(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Today by the branch's clock, which is what the server checks dates against. */
export const branchDay = (date: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);

export function addDays(day: string, count: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return localDay(new Date(y!, m! - 1, d! + count));
}

export const isOverdue = (
  task: { dueDate?: string | null; status: { category: string } },
  today: string = localDay(),
) =>
  task.status.category === "open" &&
  !!task.dueDate &&
  dayOf(task.dueDate) < today;

export const DUE_GROUPS = [
  "Overdue",
  "Today",
  "Next 7 days",
  "Later",
  "No date",
] as const;
export type DueGroup = (typeof DUE_GROUPS)[number];

export function dueGroup(
  due: string | null | undefined,
  today: string = localDay(),
): DueGroup {
  const day = dayOf(due);
  if (!day) return "No date";
  if (day < today) return "Overdue";
  if (day === today) return "Today";
  return day <= addDays(today, 7) ? "Next 7 days" : "Later";
}

/** Tasks by group, earliest first inside each; empty groups are left out. */
export function groupByDue<T extends { dueDate?: string | null }>(
  tasks: T[],
  today: string = localDay(),
): [DueGroup, T[]][] {
  const groups = new Map<DueGroup, T[]>(DUE_GROUPS.map((g) => [g, []]));
  for (const task of tasks)
    groups.get(dueGroup(task.dueDate, today))!.push(task);
  return [...groups]
    .filter(([, rows]) => rows.length)
    .map(([name, rows]) => [
      name,
      rows.sort((a, b) => dayOf(a.dueDate).localeCompare(dayOf(b.dueDate))),
    ]);
}

/** The weeks of a month as day strings, Sunday first, padded with the neighbouring months. */
export function monthGrid(year: number, month: number): string[][] {
  const first = new Date(year, month, 1);
  const start = localDay(new Date(year, month, 1 - first.getDay()));
  const days = new Date(year, month + 1, 0).getDate();
  const weeks = Math.ceil((first.getDay() + days) / 7);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)),
  );
}
