import { showsLoadError } from "@/lib/queryErrors";
import { useMemo, useState } from "react";
import { AlertCircle, Plus, ShieldAlert, UserCheck } from "lucide-react";
import toast from "react-hot-toast";
import {
  Button,
  ConfirmModal,
  DataTable,
  EmptyState,
  PageHeader,
  SearchInput,
} from "@/components/ui";
import { classifyLoadError } from "@/components/layout/PageLayouts";
import { appointmentService, type Appointment } from "@/services/appointments";
import { useAppointments } from "@/queries/lists";
import { useWrite } from "@/queries/useWrite";
import { useHeldSocieties } from "@/hooks/useHeldSocieties";
import { usePermissions } from "@/hooks/usePermissions";
import { extractServerError } from "@/lib/format";
import { formatPositionName } from "@/components/officers/format";
import { officerColumns } from "@/components/officers/officerColumns";
import { OfficerCards } from "@/components/officers/OfficerCards";
import { ReportOfficerModal } from "@/components/officers/ReportOfficerModal";

export default function OfficersPage() {
  const {
    societies,
    activeSocietyId,
    activeSociety,
    defaultSocietyId,
    seesAll,
  } = useHeldSocieties();
  const { hasAccess, isSuperAdmin, userRole } = usePermissions();

  const canView = isSuperAdmin || hasAccess("members", "view");
  const canPropose = isSuperAdmin || hasAccess("members", "create");
  const canApproveOrEnd =
    isSuperAdmin || userRole.toLowerCase() === "society_faculty_advisor";

  const [actionError, setActionError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmEndItem, setConfirmEndItem] = useState<Appointment | null>(
    null,
  );

  // Report officer modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [reporting, setReporting] = useState(false);

  const appointmentsQuery = useAppointments(activeSocietyId, {
    enabled: canView,
  });
  const appointments = useMemo<Appointment[]>(
    () => appointmentsQuery.data?.data ?? [],
    [appointmentsQuery.data],
  );
  const loading = canView && appointmentsQuery.isLoading;
  const loadError = showsLoadError(appointmentsQuery)
    ? classifyLoadError(appointmentsQuery.error, "Failed to load officers.")
    : null;
  const loadStatus: "ready" | "forbidden" | "error" = loadError
    ? loadError.status === "forbidden"
      ? "forbidden"
      : "error"
    : "ready";
  const error = loadError?.message ?? null;
  const fetchAppointments = () => void appointmentsQuery.refetch();

  const changeStatus = useWrite(
    "appointments",
    ({ id, action }: { id: string; action: "approve" | "end" }) =>
      action === "approve"
        ? appointmentService.approve(id)
        : appointmentService.end(id),
  );

  const handleStatusChange = async (id: string, action: "approve" | "end") => {
    try {
      setBusyId(id);
      setActionError(null);
      if (action === "approve") {
        await changeStatus.mutateAsync({ id, action });
        toast.success("Appointment approved");
      } else {
        await changeStatus.mutateAsync({ id, action });
        toast.success("Appointment ended");
        setConfirmEndItem(null);
      }
    } catch (err) {
      setActionError(
        extractServerError(err, `Failed to ${action} appointment`),
      );
    } finally {
      setBusyId(null);
    }
  };

  const filteredAppointments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return appointments;
    return appointments.filter((item) => {
      const userName =
        typeof item.user === "string" ? item.user : item.user.name || "";
      const userEmail =
        typeof item.user === "string" ? "" : item.user.email || "";
      const position = formatPositionName(item);
      const unit = item.societyName || "Student Branch";
      return (
        userName.toLowerCase().includes(q) ||
        userEmail.toLowerCase().includes(q) ||
        position.toLowerCase().includes(q) ||
        (item.roleKey || "").toLowerCase().includes(q) ||
        unit.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q)
      );
    });
  }, [appointments, searchQuery]);

  const rowActions = { busyId, handleStatusChange, setConfirmEndItem };
  const columns = officerColumns({ canApproveOrEnd, ...rowActions });

  return (
    <>
      <div className="flex flex-col gap-4">
        <PageHeader
          title="Officers"
          count={loading ? undefined : filteredAppointments.length}
          subtitle={activeSociety ? activeSociety.name : "All units"}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-40 sm:w-64">
                <SearchInput
                  onSearch={setSearchQuery}
                  placeholder="Search officers..."
                />
              </div>
              {canPropose && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => setModalOpen(true)}
                >
                  <Plus size={15} />
                  Report officer
                </Button>
              )}
            </div>
          }
        />

        {!canView || loadStatus === "forbidden" ? (
          <EmptyState
            icon={<ShieldAlert size={20} />}
            title="Access restricted"
            description="You do not have permission to view officer appointments."
          />
        ) : loadStatus === "error" && error ? (
          <div className="border border-hairline rounded-md bg-surface p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-body-sm text-red-600">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
            <Button variant="secondary" size="sm" onClick={fetchAppointments}>
              Retry
            </Button>
          </div>
        ) : (
          <>
            {actionError && (
              <div className="px-3 py-2 rounded-md border border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-800/60 text-body-sm text-red-700 dark:text-red-300">
                {actionError}
              </div>
            )}

            <OfficerCards
              loading={loading}
              appointments={filteredAppointments}
              searchQuery={searchQuery}
              activeSociety={activeSociety}
              canApproveOrEnd={canApproveOrEnd}
              {...rowActions}
            />

            <div className="hidden sm:block">
              <DataTable
                columns={columns}
                data={filteredAppointments}
                loading={loading}
                emptyState={
                  <EmptyState
                    className="border-0 py-8"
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
                }
              />
            </div>
          </>
        )}
      </div>

      {modalOpen && (
        <ReportOfficerModal
          societies={societies}
          activeSocietyId={activeSocietyId}
          defaultSocietyId={defaultSocietyId}
          seesAll={seesAll}
          isSuperAdmin={isSuperAdmin}
          submitting={reporting}
          setSubmitting={setReporting}
          onClose={() => setModalOpen(false)}
        />
      )}

      {confirmEndItem && (
        <ConfirmModal
          isOpen={!!confirmEndItem}
          onClose={() => setConfirmEndItem(null)}
          onConfirm={() => handleStatusChange(confirmEndItem.id, "end")}
          title="End appointment"
          description={`End ${typeof confirmEndItem.user === "string" ? confirmEndItem.user : confirmEndItem.user.name}'s appointment as ${formatPositionName(confirmEndItem)}?`}
          confirmLabel="End appointment"
          loading={busyId === confirmEndItem.id}
        />
      )}
    </>
  );
}
