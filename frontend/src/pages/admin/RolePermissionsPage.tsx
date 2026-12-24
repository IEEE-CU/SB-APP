import { useState } from "react";
import toast from "react-hot-toast";
import {
  ConfirmModal,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { Select } from "@/components/ui/Input";
import { extractServerError } from "@/lib/format";
import {
  usePermissionList,
  useRolePermissions,
  useRoles,
} from "@/queries/admin";
import { useWrite } from "@/queries/useWrite";
import {
  ACCESS_LEVELS,
  adminService,
  type AccessLevelValue,
  type Permission,
} from "@/services/admin";

const words = (value: string) => value.replace(/_/g, " ");
const labelOf = (level: AccessLevelValue) =>
  ACCESS_LEVELS.find(([value]) => value === level)![1];

/** What each position may do. A change applies to everyone holding it. */
export default function RolePermissionsPage() {
  const roles = useRoles();
  const permissions = usePermissionList();
  const [roleId, setRoleId] = useState("");
  const granted = useRolePermissions(roleId);
  const [pending, setPending] = useState<{
    permission: Permission;
    level: AccessLevelValue;
  } | null>(null);

  const role = roles.data?.find((r) => r.id === roleId);
  const levels = new Map(
    (granted.data ?? []).map((g) => [g.permission.key, g.accessLevel]),
  );

  const save = useWrite(
    "permissions",
    (change: { permission: Permission; level: AccessLevelValue }) =>
      adminService.setRolePermission(
        roleId,
        change.permission.id,
        change.level,
      ),
  );
  const onConfirm = async () => {
    try {
      await save.mutateAsync(pending!);
      toast.success("Permission updated");
    } catch (err) {
      toast.error(extractServerError(err, "Could not update the permission"));
    } finally {
      setPending(null);
    }
  };

  const sorted = [...(roles.data ?? [])].sort((a, b) =>
    a.displayName.localeCompare(b.displayName),
  );

  return (
    <div className="space-y-4">
      <PageHeader title="Permissions" />
      <div className="max-w-sm">
        <Select
          id="permission-role"
          label="Position"
          value={roleId}
          onChange={(e) => setRoleId(e.target.value)}
        >
          <option value="">Choose a position</option>
          {sorted.map((r) => (
            <option key={r.id} value={r.id}>
              {r.displayName}
            </option>
          ))}
        </Select>
      </div>

      {roles.isError || permissions.isError || granted.isError ? (
        <EmptyState
          title="Could not load permissions"
          description="Please reload the page."
        />
      ) : !roleId ? (
        <EmptyState
          title="Pick a position"
          description="Its access to each area is shown here."
        />
      ) : permissions.isLoading || granted.isLoading ? (
        <LoadingSpinner />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Object.entries(permissions.data ?? {}).map(([module, list]) => (
            <section
              key={module}
              className="border border-hairline rounded-md bg-surface p-4"
            >
              <h2 className="text-section text-ink capitalize mb-2">
                {words(module)}
              </h2>
              <ul className="space-y-2">
                {list.map((permission) => (
                  <li
                    key={permission.id}
                    className="flex items-center justify-between gap-3"
                  >
                    <span className="text-body-sm text-ink-secondary capitalize">
                      {words(permission.action)}
                    </span>
                    <select
                      aria-label={`${words(module)} ${words(permission.action)}`}
                      value={levels.get(permission.key) ?? "none"}
                      disabled={save.isPending}
                      onChange={(e) =>
                        setPending({
                          permission,
                          level: e.target.value as AccessLevelValue,
                        })
                      }
                      className="h-8 px-2 rounded-md bg-surface border border-hairline text-caption text-ink"
                    >
                      {ACCESS_LEVELS.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <ConfirmModal
        isOpen={!!pending}
        onClose={() => setPending(null)}
        onConfirm={onConfirm}
        loading={save.isPending}
        title="Change permission"
        description={
          pending
            ? `Everyone who is ${role?.displayName} gets "${labelOf(pending.level)}" for ${words(pending.permission.module)}: ${words(pending.permission.action)}.`
            : ""
        }
        confirmLabel="Change"
      />
    </div>
  );
}
