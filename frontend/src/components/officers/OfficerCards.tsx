import { Check, UserCheck, XCircle } from "lucide-react";
import { Badge, Button, EmptyState } from "@/components/ui";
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

type Props = Actions & {
  loading: boolean;
  appointments: Appointment[];
  searchQuery: string;
  activeSociety?: { name: string } | null;
  canApproveOrEnd: boolean;
};

/** The list as stacked cards, below 640px. */
export function OfficerCards({
  loading,
  appointments,
  searchQuery,
  activeSociety,
  canApproveOrEnd,
  busyId,
  handleStatusChange,
  setConfirmEndItem,
}: Props) {
  return (
    <div className="sm:hidden flex flex-col gap-2.5">
      {loading ? (
        <div className="border border-hairline rounded-md bg-surface px-3 py-8 text-center text-body-sm text-ink-muted">
          Loading...
        </div>
      ) : appointments.length === 0 ? (
        <EmptyState
          className="py-8"
          icon={<UserCheck size={20} />}
          title={
            searchQuery
              ? "No officers match your search"
              : "No officer appointments"
          }
          description={
            searchQuery
              ? "Try clearing your search query."
              : activeSociety
                ? `No appointments recorded for ${activeSociety.name}.`
                : "No appointments recorded yet."
          }
        />
      ) : (
        appointments.map((item) => {
          const userName =
            typeof item.user === "string" ? item.user : item.user.name;
          const userEmail =
            typeof item.user === "string" ? null : item.user.email;
          const showActions =
            canApproveOrEnd &&
            (item.status === "pending" || item.status !== "ended");

          return (
            <div
              key={item.id}
              className="border border-hairline rounded-md bg-surface p-3.5 flex flex-col gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-body-sm font-medium text-ink truncate">
                    {userName}
                  </p>
                  {userEmail && (
                    <p className="text-caption text-ink-muted truncate">
                      {userEmail}
                    </p>
                  )}
                </div>
                <Badge variant={appointmentStatusVariant(item.status)}>
                  {formatAppointmentStatus(item.status)}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-secondary">
                <span className="font-medium text-ink">
                  {formatPositionName(item)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{item.societyName || "Student Branch"}</span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">
                  {formatDate(item.termStart)} –{" "}
                  {item.termEnd ? formatDate(item.termEnd) : "Present"}
                </span>
              </div>

              {showActions && (
                <div className="flex items-center gap-2 pt-2 border-t border-hairline">
                  {item.status === "pending" && (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={busyId === item.id}
                      loading={busyId === item.id}
                      onClick={() => handleStatusChange(item.id, "approve")}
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
                      onClick={() => setConfirmEndItem(item)}
                    >
                      <XCircle size={13} />
                      End
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
