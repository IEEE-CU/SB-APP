import { showsLoadError } from "@/lib/queryErrors";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Building2, Shield, UserPlus, Users } from "lucide-react";
import { userService, type UserRoleEntry } from "@/services/users";
import {
  useRoleDefinitions,
  useSocietyList,
  useUserRoles,
} from "@/queries/lists";
import { useWrite } from "@/queries/useWrite";
import { useAuthStore } from "@/store/authStore";
import {
  Badge,
  Button,
  CreateLayout,
  DataTable,
  EmptyState,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  SelectChip,
} from "@/components/ui";
import type { Column } from "@/components/ui/DataTable";
import { extractServerError } from "@/lib/format";
import toast from "react-hot-toast";

interface RowDraft {
  role: string;
  societyId: string;
}

export default function UserManagementPage() {
  const currentUserId = useAuthStore((s) => s.user?.id);

  // Edits the user has made to a row but not saved yet; everything else shows the server value.
  const [draftEdits, setDraftEdits] = useState<Record<string, RowDraft>>({});
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Invite modal state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [invitePassword, setInvitePassword] = useState("");
  const [inviteRole, setInviteRole] = useState("");
  const [inviteSocietyId, setInviteSocietyId] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const userRolesQuery = useUserRoles();
  const rolesQuery = useRoleDefinitions(100);
  const societiesQuery = useSocietyList(1, 100);
  const usersData = userRolesQuery.data?.data;
  const rolesData = rolesQuery.data?.data;
  const societiesData = societiesQuery.data?.data;
  const users = useMemo<UserRoleEntry[]>(() => usersData ?? [], [usersData]);
  const roles = useMemo(() => rolesData ?? [], [rolesData]);
  const societies = useMemo(
    () => (societiesData ?? []).filter((s) => s.isActive !== false),
    [societiesData],
  );
  const roleByName = useMemo(
    () => new Map(roles.map((r) => [r.name, r])),
    [roles],
  );

  const queries = [userRolesQuery, rolesQuery, societiesQuery];
  const loading = queries.some((q) => q.isLoading);
  const failed = queries.find((q) => showsLoadError(q));
  const loadError = failed
    ? extractServerError(failed.error, "Failed to load users and roles")
    : null;
  const loadAll = () => {
    for (const q of queries) void q.refetch();
  };

  const drafts = useMemo(() => {
    const out: Record<string, RowDraft> = {};
    for (const u of users) {
      out[u.id] = draftEdits[u.id] ?? {
        role: u.role || "",
        societyId: u.societyId || "",
      };
    }
    return out;
  }, [users, draftEdits]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.role && u.role.toLowerCase().includes(q)) ||
        (u.roleKey && u.roleKey.toLowerCase().includes(q)),
    );
  }, [users, searchQuery]);

  const assignRole = useWrite(
    "users",
    ({
      id,
      role,
      societyId,
    }: {
      id: string;
      role: string;
      societyId: string | null;
    }) => userService.assignUserRole(id, { role, societyId }),
  );
  const inviteUser = useWrite(
    "users",
    async (v: {
      name: string;
      email: string;
      password: string;
      role: string;
      societyId: string | null;
    }) => {
      const res = await userService.inviteUser({
        name: v.name,
        email: v.email,
        password: v.password,
      });
      if (v.role) {
        await userService.assignUserRole(res.data.data.user.id, {
          role: v.role,
          societyId: v.societyId,
        });
      }
    },
  );

  const updateDraft = (userId: string, patch: Partial<RowDraft>) => {
    setDraftEdits((prev) => ({
      ...prev,
      [userId]: {
        ...(prev[userId] ?? drafts[userId] ?? { role: "", societyId: "" }),
        ...patch,
      },
    }));
  };

  const handleSaveRole = async (user: UserRoleEntry) => {
    const draft = drafts[user.id];
    if (!draft || !draft.role) {
      toast.error("Please select a role");
      return;
    }
    const selectedRole = roleByName.get(draft.role);
    if (selectedRole?.scope === "society" && !draft.societyId) {
      toast.error("This role requires an active society");
      return;
    }

    setSavingUserId(user.id);
    try {
      await assignRole.mutateAsync({
        id: user.id,
        role: draft.role,
        societyId: draft.societyId || null,
      });
      toast.success(`Updated role for ${user.name}`);
      setDraftEdits({});
    } catch (err) {
      toast.error(extractServerError(err, "Failed to update user role"));
    } finally {
      setSavingUserId(null);
    }
  };

  const resetInviteForm = () => {
    setInviteName("");
    setInviteEmail("");
    setInvitePassword("");
    setInviteRole("");
    setInviteSocietyId("");
    setInviteError(null);
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);

    if (!inviteName.trim() || !inviteEmail.trim() || !invitePassword) {
      setInviteError("Name, email, and password are required");
      return;
    }
    if (invitePassword.length < 15) {
      setInviteError("Password must be at least 15 characters");
      return;
    }
    const selectedInviteRole = inviteRole ? roleByName.get(inviteRole) : null;
    if (selectedInviteRole?.scope === "society" && !inviteSocietyId) {
      setInviteError("Please select an active society for this role");
      return;
    }

    setInviting(true);
    try {
      await inviteUser.mutateAsync({
        name: inviteName.trim(),
        email: inviteEmail.trim(),
        password: invitePassword,
        role: inviteRole,
        societyId: inviteSocietyId || null,
      });

      toast.success(`Invited ${inviteName.trim()}`);
      resetInviteForm();
      setInviteOpen(false);
      setDraftEdits({});
    } catch (err) {
      setInviteError(extractServerError(err, "Failed to invite user"));
    } finally {
      setInviting(false);
    }
  };

  const selectedInviteRoleDef = inviteRole ? roleByName.get(inviteRole) : null;

  const columns: Column[] = [
    {
      key: "name",
      header: "Name",
      render: (item: UserRoleEntry) => (
        <div className="flex items-center gap-2">
          <Link
            to={`/admin/users/${item.id}`}
            className="text-primary hover:underline font-medium"
          >
            {item.name}
          </Link>
          {item.id === currentUserId && <Badge variant="neutral">You</Badge>}
        </div>
      ),
    },
    { key: "email", header: "Email" },
    {
      key: "roleKey",
      header: "Position",
      render: (item: UserRoleEntry) => (
        <Badge variant={item.roleKey ? "primary" : "neutral"}>
          {item.roleKey || "unassigned"}
        </Badge>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (item: UserRoleEntry) => {
        const draft = drafts[item.id] || {
          role: item.role || "",
          societyId: item.societyId || "",
        };
        const isSelf = item.id === currentUserId;
        return (
          <Select
            aria-label={`Role for ${item.name}`}
            value={draft.role}
            disabled={isSelf}
            onChange={(e) => {
              const nextRole = e.target.value;
              const def = roleByName.get(nextRole);
              updateDraft(item.id, {
                role: nextRole,
                societyId: def?.scope === "society" ? draft.societyId : "",
              });
            }}
            className="min-w-[170px]"
          >
            <option value="">Unassigned</option>
            {roles.map((r) => (
              <option key={r.name} value={r.name}>
                {r.displayName || r.name}
              </option>
            ))}
          </Select>
        );
      },
    },
    {
      key: "societyId",
      header: "Society",
      render: (item: UserRoleEntry) => {
        const draft = drafts[item.id] || {
          role: item.role || "",
          societyId: item.societyId || "",
        };
        const isSelf = item.id === currentUserId;
        return (
          <Select
            aria-label={`Society for ${item.name}`}
            value={draft.societyId}
            disabled={isSelf}
            onChange={(e) =>
              updateDraft(item.id, { societyId: e.target.value })
            }
            className="min-w-[160px]"
          >
            <option value="">None</option>
            {societies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      render: (item: UserRoleEntry) => {
        const draft = drafts[item.id] || {
          role: item.role || "",
          societyId: item.societyId || "",
        };
        const isSelf = item.id === currentUserId;
        const isDirty =
          draft.role !== (item.role || "") ||
          draft.societyId !== (item.societyId || "");
        return (
          <Button
            size="sm"
            variant={isDirty ? "primary" : "secondary"}
            disabled={isSelf || !isDirty}
            loading={savingUserId === item.id}
            onClick={() => handleSaveRole(item)}
          >
            Save
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Users & roles"
        count={users.length}
        actions={
          <div className="flex items-center gap-2">
            <div className="w-48 sm:w-64">
              <SearchInput
                onSearch={setSearchQuery}
                placeholder="Search by name, email, or role..."
              />
            </div>
            <Button
              size="sm"
              onClick={() => {
                resetInviteForm();
                setInviteOpen(true);
              }}
            >
              <UserPlus size={14} />
              Invite user
            </Button>
          </div>
        }
      />

      {loading ? (
        <LoadingSpinner />
      ) : loadError ? (
        <EmptyState
          icon={<AlertCircle size={20} />}
          title="Could not load users"
          description={loadError}
          action={
            <Button size="sm" variant="secondary" onClick={loadAll}>
              Retry
            </Button>
          }
        />
      ) : filteredUsers.length === 0 ? (
        <EmptyState
          icon={<Users size={20} />}
          title={searchQuery ? "No matching users" : "No users yet"}
          description={
            searchQuery
              ? "Try a different name, email, or role."
              : "Invite your first branch member to assign roles."
          }
          action={
            !searchQuery ? (
              <Button
                size="sm"
                onClick={() => {
                  resetInviteForm();
                  setInviteOpen(true);
                }}
              >
                <UserPlus size={14} />
                Invite user
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTable columns={columns} data={filteredUsers} />
      )}

      <Modal
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite user"
        size="lg"
      >
        <CreateLayout
          variant="dialog"
          formId="invite-user-form"
          onSubmit={handleInviteSubmit}
          onCancel={() => setInviteOpen(false)}
          submitLabel="Create user"
          submitting={inviting}
          serverError={inviteError}
          titleInputProps={{
            id: "invite-name",
            placeholder: "Full name (e.g. Jane Doe)",
            "aria-label": "Full name",
            value: inviteName,
            onChange: (e) => setInviteName(e.target.value),
            required: true,
          }}
          chips={
            <>
              <SelectChip
                label="Role"
                placeholder="Default role"
                icon={<Shield size={13} />}
                value={inviteRole}
                options={[
                  { value: "", label: "Default (No RBAC role yet)" },
                  ...roles.map((r) => ({
                    value: r.name,
                    label: r.displayName || r.name,
                  })),
                ]}
                onChange={(nextRole) => {
                  setInviteRole(nextRole);
                  const def = roleByName.get(nextRole);
                  if (def?.scope !== "society") {
                    setInviteSocietyId("");
                  }
                }}
              />
              <SelectChip
                label="Unit"
                placeholder={
                  selectedInviteRoleDef?.scope === "society"
                    ? "Select unit *"
                    : "No unit"
                }
                icon={<Building2 size={13} />}
                value={inviteSocietyId}
                options={[
                  { value: "", label: "None" },
                  ...societies.map((s) => ({
                    value: s.id,
                    label: s.shortName || s.name,
                    description: s.name,
                  })),
                ]}
                onChange={setInviteSocietyId}
              />
            </>
          }
        >
          <Input
            id="invite-email"
            label="Email *"
            type="email"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="jane@ieee.org"
            required
          />

          <Input
            id="invite-password"
            label="Temporary password * (min 15 chars)"
            type="password"
            value={invitePassword}
            onChange={(e) => setInvitePassword(e.target.value)}
            placeholder="At least 15 characters"
            required
          />
        </CreateLayout>
      </Modal>
    </div>
  );
}
