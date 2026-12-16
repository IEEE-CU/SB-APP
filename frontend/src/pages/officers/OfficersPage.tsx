import { useCallback, useEffect, useMemo, useState } from "react";
import { UserCheck, Plus, Check, XCircle } from "lucide-react";
import {
  PageHeader,
  Button,
  DataTable,
  Badge,
  EmptyState,
  Modal,
  Input,
  Select,
} from "@/components/ui";
import type { Column } from "@/components/ui/DataTable";
import type { BadgeVariant } from "@/components/ui/Badge";
import { appointmentService, type Appointment } from "@/services/appointments";
import { userService, type RoleDefinition } from "@/services/users";
import { useSocietyStore } from "@/store/societyStore";
import { usePermissions } from "@/hooks/usePermissions";
import { extractServerError, formatDate } from "@/lib/format";
import type { User } from "@/types/models";

const UNIT_POSITION = /^society_(?!faculty_advisor)/;

function appointmentStatusVariant(status: Appointment["status"]): BadgeVariant {
  if (status === "approved") return "success";
  if (status === "pending") return "warning";
  return "neutral";
}

export default function OfficersPage() {
  const { activeSocietyId, activeSociety, societies } = useSocietyStore();
  const { hasAccess, isSuperAdmin, userRole } = usePermissions();

  const canPropose = isSuperAdmin || hasAccess("members", "create");
  const canApproveOrEnd =
    isSuperAdmin || userRole.toLowerCase() === "society_faculty_advisor";

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Report officer modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [users, setUsers] = useState<User[]>([]);
  const [usersAllowed, setUsersAllowed] = useState(true);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [rolesAllowed, setRolesAllowed] = useState(true);

  const [selectedUnitId, setSelectedUnitId] = useState<string>(
    activeSocietyId || "",
  );
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchAppointments = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await appointmentService.list(activeSocietyId);
      setAppointments(res.data?.data || []);
    } catch (err) {
      setError(extractServerError(err, "Failed to load officers"));
    } finally {
      setLoading(false);
    }
  }, [activeSocietyId]);

  useEffect(() => {
    fetchAppointments();
  }, [fetchAppointments]);

  const loadFormOptions = useCallback(async () => {
    try {
      const res = await userService.getUsers(1, 100);
      const list = res.data?.data || [];
      setUsers(list);
      setUsersAllowed(true);
    } catch {
      setUsers([]);
      setUsersAllowed(false);
    }

    try {
      const res = await userService.getRoles(100);
      const list = res.data?.data || [];
      setRoles(list);
      setRolesAllowed(true);
    } catch {
      setRoles([]);
      setRolesAllowed(false);
    }
  }, []);

  const openReportModal = () => {
    setSelectedUnitId(activeSocietyId || "");
    setUserId("");
    setRole("");
    setTermStart("");
    setTermEnd("");
    setFormError(null);
    setModalOpen(true);
    loadFormOptions();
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
    if (!userId.trim() || !role.trim()) {
      setFormError("User and role are required");
      return;
    }
    try {
      setSubmitting(true);
      setFormError(null);
      await appointmentService.propose({
        userId: userId.trim(),
        role: role.trim(),
        societyId: targetSocietyId,
        termStart: termStart || undefined,
        termEnd: termEnd || null,
      });
      setModalOpen(false);
      await fetchAppointments();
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
        await appointmentService.approve(id);
      } else {
        await appointmentService.end(id);
      }
      await fetchAppointments();
    } catch (err) {
      setActionError(
        extractServerError(err, `Failed to ${action} appointment`),
      );
    } finally {
      setBusyId(null);
    }
  };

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
            <span className="text-body-sm font-medium text-ink truncate">
              {item.user.name}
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
          {item.roleKey || item.role}
        </span>
      ),
    },
    {
      key: "societyName",
      header: "Unit",
      render: (item: Appointment) => (
        <span className="text-body-sm text-ink-secondary">
          {item.societyName || "Student Branch"}
        </span>
      ),
    },
    {
      key: "term",
      header: "Term",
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
          {item.status}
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
                handleStatusChange(item.id, "approve");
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
                handleStatusChange(item.id, "end");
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
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Officers"
        count={appointments.length}
        subtitle={activeSociety ? activeSociety.name : "All units"}
        actions={
          canPropose ? (
            <Button size="md" variant="primary" onClick={openReportModal}>
              <Plus size={15} />
              Report officer
            </Button>
          ) : undefined
        }
      />

      {actionError && (
        <div className="px-3 py-2 rounded-md border border-red-300 bg-red-50 text-body-sm text-red-700">
          {actionError}
        </div>
      )}

      {error ? (
        <div className="p-4 rounded-md border border-red-300 bg-red-50 text-body-sm text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <Button size="sm" variant="secondary" onClick={fetchAppointments}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={appointments}
          loading={loading}
          emptyState={
            <EmptyState
              icon={<UserCheck size={24} />}
              title="No officer appointments"
              description={
                activeSociety
                  ? `No appointments recorded for ${activeSociety.name}.`
                  : "No appointments recorded yet."
              }
              action={
                canPropose ? (
                  <Button size="sm" variant="primary" onClick={openReportModal}>
                    <Plus size={14} />
                    Report officer
                  </Button>
                ) : undefined
              }
            />
          }
        />
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Report officer"
      >
        <form onSubmit={handlePropose} className="flex flex-col gap-3">
          {!activeSocietyId && societies.length > 0 && (
            <Select
              id="officer-unit"
              label="Unit"
              value={selectedUnitId}
              onChange={(e) => setSelectedUnitId(e.target.value)}
            >
              <option value="">Student Branch (branch-wide)</option>
              {societies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}

          {usersAllowed && users.length > 0 ? (
            <Select
              id="officer-user"
              label="User (by email)"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              required
            >
              <option value="">Select user by email...</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.email} ({u.name})
                </option>
              ))}
            </Select>
          ) : (
            <Input
              id="officer-user-id"
              label="User ID"
              placeholder="Enter user ID"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              required
            />
          )}

          {rolesAllowed && availableRoles.length > 0 ? (
            <Select
              id="officer-role"
              label="Position"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              required
            >
              <option value="">Select position...</option>
              {availableRoles.map((r) => (
                <option key={r.name} value={r.name}>
                  {r.displayName || r.name}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              id="officer-role-input"
              label="Position (role key)"
              placeholder="e.g. society_chair"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              required
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              id="officer-term-start"
              label="Term start"
              type="date"
              value={termStart}
              onChange={(e) => setTermStart(e.target.value)}
            />
            <Input
              id="officer-term-end"
              label="Term end"
              type="date"
              value={termEnd}
              onChange={(e) => setTermEnd(e.target.value)}
            />
          </div>

          {formError && (
            <p className="text-caption text-red-600">{formError}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Submit
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
