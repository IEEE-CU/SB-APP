import { UserPresenceBadge } from "@/components/ui/UserPresenceBadge";
import { Check, XCircle } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { type Column } from "@/components/ui/DataTable";
import { type Appointment } from "@/services/appointments";
import { formatDate } from "@/lib/format";
import {
  appointmentStatusVariant,
  formatPositionName,
  formatAppointmentStatus,
} from "@/components/officers/format";

interface Actions {
  /** The appointment being approved or ended right now. */
  busyId: string | null;
  handleStatusChange: (id: string, action: "approve" | "end") => Promise<void>;
  setConfirmEndItem: (item: Appointment) => void;
}

/** The table's columns; the actions one only for those who may approve or end. */
export function officerColumns({
  canApproveOrEnd,
  busyId,
  handleStatusChange,
  setConfirmEndItem,
}: Actions & { canApproveOrEnd: boolean }): Column[] {
  const columns: Column[] = [
    {
      key: "user",
      header: "Officer",
      render: (item: Appointment) => {
        if (typeof item.user === "string") {
          return <span className="text-body-sm text-ink">{item.user}</span>;
        }
        return (
          <div className="flex flex-col min-w-0">
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="text-body-sm font-medium text-ink truncate">
                {item.user.name}
              </span>
              <UserPresenceBadge userId={item.user.id} />
            </span>
            <span className="text-caption text-ink-muted truncate">
              {item.user.email}
            </span>
          </div>
        );
      },
    },
    {
      key: "roleKey",
      header: "Position",
      render: (item: Appointment) => (
        <span className="text-body-sm text-ink">
          {formatPositionName(item)}
        </span>
      ),
    },
    {
      key: "societyName",
      header: "Unit",
      hideOnMobile: true,
      render: (item: Appointment) => (
        <span className="text-body-sm text-ink-secondary">
          {item.societyName || "Student Branch"}
        </span>
      ),
    },
    {
      key: "term",
      header: "Term",
      hideOnMobile: true,
      render: (item: Appointment) => (
        <span className="text-body-sm text-ink-secondary whitespace-nowrap">
          {formatDate(item.termStart)} –{" "}
          {item.termEnd ? formatDate(item.termEnd) : "Present"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (item: Appointment) => (
        <Badge variant={appointmentStatusVariant(item.status)}>
          {formatAppointmentStatus(item.status)}
        </Badge>
      ),
    },
  ];

  if (canApproveOrEnd) {
    columns.push({
      key: "actions",
      header: "Actions",
      render: (item: Appointment) => (
        <div className="flex items-center gap-1.5">
          {item.status === "pending" && (
            <Button
              size="sm"
              variant="primary"
              disabled={busyId === item.id}
              loading={busyId === item.id}
              onClick={(e) => {
                e.stopPropagation();
                void handleStatusChange(item.id, "approve");
              }}
            >
              <Check size={13} />
              Approve
            </Button>
          )}
          {item.status !== "ended" && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busyId === item.id}
              onClick={(e) => {
                e.stopPropagation();
                setConfirmEndItem(item);
              }}
            >
              <XCircle size={13} />
              End
            </Button>
          )}
        </div>
      ),
    });
  }

  return columns;
}
