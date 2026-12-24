import type { BadgeVariant } from "@/components/ui/Badge";
import type { PopulatedSocietyRef } from "@/types/models";

export function extractSocietyId(ref?: PopulatedSocietyRef): string {
  if (!ref) return "";
  if (typeof ref === "string") return ref;
  return ref.id || ref._id || "";
}

export function extractSocietyName(
  ref?: PopulatedSocietyRef,
  fallbackName?: string,
): string {
  if (ref && typeof ref === "object") {
    if (ref.name) return ref.name;
    if (ref.shortName) return ref.shortName;
  }
  return fallbackName || "";
}

export function statusBadgeVariant(status?: string): BadgeVariant {
  if (!status) return "neutral";
  const s = status.toUpperCase();
  if (
    s === "COMPLETED" ||
    s === "PUBLISHED" ||
    s === "APPROVED" ||
    s === "AWARDED" ||
    s === "ACTIVE"
  ) {
    return "success";
  }
  if (
    s === "IN_PROGRESS" ||
    s === "ONGOING" ||
    s === "REGISTRATION_OPEN" ||
    s === "SUBMITTED" ||
    s === "UPCOMING" ||
    s === "ANNOUNCED"
  ) {
    return "primary";
  }
  if (
    s === "ON_HOLD" ||
    s === "PROPOSED" ||
    s === "DRAFT" ||
    s === "PLANNING" ||
    s === "UNDER_REVIEW" ||
    s === "MEDIUM"
  ) {
    return "warning";
  }
  if (
    s === "CANCELLED" ||
    s === "REJECTED" ||
    s === "RETIRED" ||
    s === "HIGH"
  ) {
    return "danger";
  }
  return "neutral";
}

export function formatStatus(status?: string): string {
  if (!status) return "—";
  return status.toLowerCase().replace(/_/g, " ");
}

export function formatDate(
  value?: string,
  options: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
  },
): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, options);
}

/** A value that stands for a calendar day (stored as UTC midnight) keeps that day everywhere. */
export function formatDay(value?: string): string {
  return formatDate(value, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: value?.includes("T00:00:00") ? "UTC" : undefined,
  });
}

/** "now", "5m", "3h", "2d", then a date. */
export function timeAgo(iso: string): string {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / (60 * 24))}d`;
  return formatDate(iso, { month: "short", day: "numeric" });
}

export function toDateInputValue(value?: string): string {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? ""
    : parsed.toISOString().slice(0, 10);
}

export function extractServerError(err: unknown, fallback: string): string {
  const axiosErr = err as {
    message?: string;
    response?: {
      data?: {
        message?: string;
        errors?: string[];
        error?: { message?: string };
      };
    };
  };
  const data = axiosErr?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors.join(", ");
  }
  return data?.error?.message || data?.message || axiosErr?.message || fallback;
}

/**
 * Formats an RBAC role name into `society-position` (e.g., `cs-webmaster`, `sb-chair-elect`).
 */
export function formatRoleKey(
  roleName?: string | null,
  societyShortName?: string | null,
): string {
  if (!roleName) return "member";
  const position = roleName.replace(/^(society|sb)_/, "").replace(/_/g, "-");
  if (!roleName.startsWith("society_")) return roleName.replace(/_/g, "-");
  const society = String(societyShortName || "society")
    .toLowerCase()
    .replace(/^ieee\s+/, "")
    .replace(/\s+/g, "-");
  return `${society}-${position}`;
}

/**
 * Formats a Date (or ISO string) as local YYYY-MM-DD so calendar cells match local timezone (e.g. IST).
 */
export function toLocalDateKey(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Map a failed read to the page state it should show: 403 forbidden, 404 not found, else error. */
export function classifyLoadError(
  err: unknown,
  fallbackMessage: string,
): { status: "not-found" | "forbidden" | "error"; message: string } {
  const status = (err as { response?: { status?: number } })?.response?.status;
  const message = extractServerError(err, fallbackMessage);
  if (status === 403) return { status: "forbidden", message };
  if (status === 404) return { status: "not-found", message };
  return { status: "error", message };
}
