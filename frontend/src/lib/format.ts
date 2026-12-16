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
