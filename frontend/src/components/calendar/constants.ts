export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const SOURCE_META: Record<
  string,
  { label: string; badgeVariant: "primary" | "success" | "warning" | "neutral" }
> = {
  CalendarEvent: { label: "Calendar", badgeVariant: "success" },
  Event: { label: "Events", badgeVariant: "primary" },
  BoardCard: { label: "Board cards", badgeVariant: "warning" },
  Task: { label: "Tasks", badgeVariant: "neutral" },
  Message: { label: "Sessions", badgeVariant: "neutral" },
};
