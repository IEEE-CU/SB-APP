import { type BadgeVariant } from "@/components/ui/Badge";
import { type Appointment } from "@/services/appointments";

export function appointmentStatusVariant(
  status: Appointment["status"],
): BadgeVariant {
  if (status === "approved") return "success";
  if (status === "pending") return "warning";
  return "neutral";
}

export function formatPositionName(
  item: Pick<Appointment, "role" | "roleKey">,
): string {
  const rawRole = item.role?.trim();
  const rawKey = item.roleKey?.trim();
  let cleaned = "";
  if (rawRole) {
    cleaned = rawRole.replace(/^(society|sb)_/i, "").replace(/[_-]+/g, " ");
  } else if (rawKey) {
    cleaned = rawKey.includes("-")
      ? rawKey.replace(/^[a-z0-9]+-/i, "").replace(/[-_]+/g, " ")
      : rawKey.replace(/[_-]+/g, " ");
  }
  if (!cleaned) return "Officer";
  return cleaned
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export function formatAppointmentStatus(status: Appointment["status"]): string {
  if (!status) return "Unknown";
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
}
