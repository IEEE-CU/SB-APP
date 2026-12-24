import { UserPresenceBadge } from "@/components/ui/UserPresenceBadge";
import { showsLoadError } from "@/lib/queryErrors";
import { useMemo, useState } from "react";
import {
  AlertCircle,
  Building2,
  Check,
  Plus,
  Shield,
  ShieldAlert,
  User as UserIcon,
  UserCheck,
  XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  Badge,
  Button,
  ConfirmModal,
  CreateLayout,
  DataTable,
  DatePicker,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  SelectChip,
} from "@/components/ui";
import type { Column } from "@/components/ui/DataTable";
import type { BadgeVariant } from "@/components/ui/Badge";
import { classifyLoadError } from "@/components/layout/PageLayouts";
import { appointmentService, type Appointment } from "@/services/appointments";
import {
  useAppointments,
  useRoleDefinitions,
  useUserList,
} from "@/queries/lists";
import { useWrite } from "@/queries/useWrite";
import { useHeldSocieties } from "@/hooks/useHeldSocieties";
import { usePermissions } from "@/hooks/usePermissions";
import { extractServerError, formatDate } from "@/lib/format";
import type { User } from "@/types/models";

const UNIT_POSITION = /^society_(?!faculty_advisor)/;

function appointmentStatusVariant(status: Appointment["status"]): BadgeVariant {
  if (status === "approved") return "success";
  if (status === "pending") return "warning";
  return "neutral";
}

function formatPositionName(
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

function formatAppointmentStatus(status: Appointment["status"]): string {
  if (!status) return "Unknown";
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
}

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

  const [selectedUnitId, setSelectedUnitId] = useState<string>(
    activeSocietyId || defaultSocietyId,
  );
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    userId?: string;
    role?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);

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

  // Form options load only while the report modal is open.
  const usersQuery = useUserList(1, 100, { enabled: modalOpen });
  const rolesQuery = useRoleDefinitions(100, { enabled: modalOpen });
  const users = useMemo<User[]>(
    () => usersQuery.data?.data ?? [],
    [usersQuery.data],
  );
  const roles = useMemo(() => rolesQuery.data?.data ?? [], [rolesQuery.data]);
  const usersAllowed = !showsLoadError(usersQuery);
  const rolesAllowed = !showsLoadError(rolesQuery);

  const propose = useWrite(
    "appointments",
    (data: Parameters<typeof appointmentService.propose>[0]) =>
      appointmentService.propose(data),
  );
  const changeStatus = useWrite(
    "appointments",
    ({ id, action }: { id: string; action: "approve" | "end" }) =>
      action === "approve"
        ? appointmentService.approve(id)
        : appointmentService.end(id),
  );

  const openReportModal = () => {
    setSelectedUnitId(activeSocietyId || defaultSocietyId);
    setUserId("");
    setRole("");
    setTermStart("");
    setTermEnd("");
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  };

  const targetSocietyId = activeSocietyId || selectedUnitId || null;

  const availableRoles = useMemo(() => {
    return roles.filter((r) => {
      if (!isSuperAdmin && !UNIT_POSITION.test(r.name)) return false;
      if (r.scope === "society" && !targetSocietyId) return false;
      return true;
    });
  }, [roles, isSuperAdmin, targetSocietyId]);

  const handlePropose = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { userId?: string; role?: string } = {};
    if (!userId.trim()) nextErrors.userId = "User is required";
    if (!role.trim()) nextErrors.role = "Position is required";
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    try {
      setSubmitting(true);
      setFieldErrors({});
      setFormError(null);
      await propose.mutateAsync({
        userId: userId.trim(),
        role: role.trim(),
        societyId: targetSocietyId,
        termStart: termStart || undefined,
        termEnd: termEnd || null,
      });
      toast.success("Officer appointment reported");
      setModalOpen(false);
    } catch (err) {
      setFormError(extractServerError(err, "Failed to report officer"));
    } finally {
      setSubmitting(false);
    }
  };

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
                <Button size="sm" variant="primary" onClick={openReportModal}>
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

            {/* Stacked cards below 640px */}
            <div className="sm:hidden flex flex-col gap-2.5">
              {loading ? (
                <div className="border border-hairline rounded-md bg-surface px-3 py-8 text-center text-body-sm text-ink-muted">
                  Loading...
                </div>
              ) : filteredAppointments.length === 0 ? (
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
                filteredAppointments.map((item) => {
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
                              onClick={() =>
                                handleStatusChange(item.id, "approve")
                              }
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

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Report officer"
        size="lg"
      >
        <CreateLayout
          variant="dialog"
          formId="report-officer-form"
          onSubmit={handlePropose}
          onCancel={() => setModalOpen(false)}
          submitLabel="Submit"
          submitting={submitting}
          serverError={formError}
          chips={
            <>
              {!activeSocietyId && societies.length > 0 && (
                <SelectChip
                  label="Unit"
                  placeholder="Student Branch"
                  icon={<Building2 size={13} />}
                  value={selectedUnitId}
                  disabled={!seesAll && societies.length <= 1}
                  options={[
                    ...(seesAll
                      ? [{ value: "", label: "Student Branch (branch-wide)" }]
                      : []),
                    ...societies.map((s) => ({
                      value: s.id,
                      label: s.shortName || s.name,
                      description: s.name,
                    })),
                  ]}
                  onChange={setSelectedUnitId}
                />
              )}
              {usersAllowed && users.length > 0 && (
                <SelectChip
                  label="User"
                  placeholder="Select user *"
                  icon={<UserIcon size={13} />}
                  value={userId}
                  error={fieldErrors.userId}
                  options={users.map((u) => ({
                    value: u.id,
                    label: u.name,
                    description: u.email,
                  }))}
                  onChange={(val) => {
                    setUserId(val);
                    if (fieldErrors.userId)
                      setFieldErrors((prev) => ({
                        ...prev,
                        userId: undefined,
                      }));
                  }}
                />
              )}
              {rolesAllowed && availableRoles.length > 0 && (
                <SelectChip
                  label="Position"
                  placeholder="Select position *"
                  icon={<Shield size={13} />}
                  value={role}
                  error={fieldErrors.role}
                  options={availableRoles.map((r) => ({
                    value: r.name,
                    label: r.displayName || r.name,
                  }))}
                  onChange={(val) => {
                    setRole(val);
                    if (fieldErrors.role)
                      setFieldErrors((prev) => ({ ...prev, role: undefined }));
                  }}
                />
              )}
              <DatePicker
                id="officer-term-start"
                label="Term start"
                placeholder="Term start"
                value={termStart}
                onChange={setTermStart}
              />
              <DatePicker
                id="officer-term-end"
                label="Term end"
                placeholder="Term end"
                value={termEnd}
                onChange={setTermEnd}
              />
            </>
          }
        >
          {(!usersAllowed || users.length === 0) && (
            <Input
              id="officer-user-id"
              label="User ID *"
              placeholder="Enter user ID"
              value={userId}
              error={fieldErrors.userId}
              onChange={(e) => {
                setUserId(e.target.value);
                if (fieldErrors.userId)
                  setFieldErrors((prev) => ({ ...prev, userId: undefined }));
              }}
            />
          )}

          {(!rolesAllowed || availableRoles.length === 0) && (
            <Input
              id="officer-role-input"
              label="Position (role key) *"
              placeholder="e.g. society_chair"
              value={role}
              error={fieldErrors.role}
              onChange={(e) => {
                setRole(e.target.value);
                if (fieldErrors.role)
                  setFieldErrors((prev) => ({ ...prev, role: undefined }));
              }}
            />
          )}
        </CreateLayout>
      </Modal>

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
