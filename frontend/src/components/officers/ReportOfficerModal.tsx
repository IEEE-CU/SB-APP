import type { useHeldSocieties } from "@/hooks/useHeldSocieties";
import { showsLoadError } from "@/lib/queryErrors";
import { useMemo, useState } from "react";
import { Building2, Shield, User as UserIcon } from "lucide-react";
import toast from "react-hot-toast";
import {
  CreateLayout,
  DatePicker,
  Input,
  Modal,
  SelectChip,
} from "@/components/ui";
import { appointmentService } from "@/services/appointments";
import { useRoleDefinitions, useUserList } from "@/queries/lists";
import { useWrite } from "@/queries/useWrite";
import { extractServerError } from "@/lib/format";
import { type User } from "@/types/models";

const UNIT_POSITION = /^society_(?!faculty_advisor)/;

type Held = ReturnType<typeof useHeldSocieties>;

type Props = Pick<
  Held,
  "societies" | "activeSocietyId" | "defaultSocietyId" | "seesAll"
> & {
  isSuperAdmin: boolean;
  /** Held by the page, so closing and reopening the form cannot send a second report. */
  submitting: boolean;
  setSubmitting: (value: boolean) => void;
  onClose: () => void;
};

/** The "Report officer" form. Mounted only while open, so it always starts empty. */
export function ReportOfficerModal({
  societies,
  activeSocietyId,
  defaultSocietyId,
  seesAll,
  isSuperAdmin,
  submitting,
  setSubmitting,
  onClose,
}: Props) {
  const [selectedUnitId, setSelectedUnitId] = useState<string>(
    activeSocietyId || defaultSocietyId,
  );
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    userId?: string;
    role?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);

  // Form options load with the form.
  const usersQuery = useUserList(1, 100);
  const rolesQuery = useRoleDefinitions(100);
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
      onClose();
    } catch (err) {
      setFormError(extractServerError(err, "Failed to report officer"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Report officer" size="lg">
      <CreateLayout
        variant="dialog"
        formId="report-officer-form"
        onSubmit={handlePropose}
        onCancel={onClose}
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
  );
}
