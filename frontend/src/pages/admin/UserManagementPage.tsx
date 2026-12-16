import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { UserPlus, X } from "lucide-react";
import {
  userService,
  type RoleDefinition,
  type UserRoleEntry,
} from "@/services/users";
import { societyService } from "@/services/societies";
import { useAuthStore } from "@/store/authStore";
import {
  Button,
  DataTable,
  LoadingSpinner,
  SearchInput,
} from "@/components/ui";
import { AnimatedCard, PageTransition } from "@/components/ui/WatermelonMotion";
import type { Society } from "@/types/models";
import toast from "react-hot-toast";

interface RowDraft {
  role: string;
  societyId: string;
}

function getApiErrorMessage(err: any, fallback: string): string {
  return (
    err?.response?.data?.error?.message ||
    err?.response?.data?.message ||
    fallback
  );
}

export default function UserManagementPage() {
  const currentUserId = useAuthStore((s) => s.user?.id);

  const [users, setUsers] = useState<UserRoleEntry[]>([]);
  const [filteredUsers, setFilteredUsers] = useState<UserRoleEntry[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [societies, setSocieties] = useState<Society[]>([]);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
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

  const roleByName = useMemo(
    () => new Map(roles.map((r) => [r.name, r])),
    [roles],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [userRolesRes, rolesRes, societiesRes] = await Promise.all([
        userService.getUserRoles(),
        userService.getRoles(100),
        societyService.getSocieties(1, 100),
      ]);
      const userList = userRolesRes.data.data || [];
      const roleList = rolesRes.data.data || [];
      const societyList = (societiesRes.data.data || []).filter(
        (s) => s.isActive !== false,
      );

      setUsers(userList);
      setRoles(roleList);
      setSocieties(societyList);

      const initialDrafts: Record<string, RowDraft> = {};
      for (const u of userList) {
        initialDrafts[u.id] = {
          role: u.role || "",
          societyId: u.societyId || "",
        };
      }
      setDrafts(initialDrafts);
    } catch (err: any) {
      setLoadError(getApiErrorMessage(err, "Failed to load users and roles"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      setFilteredUsers(users);
      return;
    }
    setFilteredUsers(
      users.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.role && u.role.toLowerCase().includes(q)),
      ),
    );
  }, [users, searchQuery]);

  const updateDraft = (userId: string, patch: Partial<RowDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [userId]: {
        ...(prev[userId] || { role: "", societyId: "" }),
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
      await userService.assignUserRole(user.id, {
        role: draft.role,
        societyId: draft.societyId || null,
      });
      toast.success(`Updated role for ${user.name}`);
      await loadAll();
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, "Failed to update user role"));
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
      const res = await userService.inviteUser({
        name: inviteName.trim(),
        email: inviteEmail.trim(),
        password: invitePassword,
      });
      const createdUserId = res.data.data.user.id;

      if (inviteRole) {
        await userService.assignUserRole(createdUserId, {
          role: inviteRole,
          societyId: inviteSocietyId || null,
        });
      }

      toast.success(`Invited ${inviteName.trim()}`);
      resetInviteForm();
      setInviteOpen(false);
      await loadAll();
    } catch (err: any) {
      setInviteError(getApiErrorMessage(err, "Failed to invite user"));
    } finally {
      setInviting(false);
    }
  };

  const selectedInviteRoleDef = inviteRole ? roleByName.get(inviteRole) : null;

  const columns = [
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
          {item.id === currentUserId && (
            <span className="text-[11px] font-semibold text-ink-muted">
              (You)
            </span>
          )}
        </div>
      ),
    },
    { key: "email", header: "Email" },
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
          <select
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
            className="px-2.5 py-1.5 bg-surface border border-hairline rounded-lg text-body-sm text-ink disabled:opacity-60"
          >
            <option value="">Unassigned</option>
            {roles.map((r) => (
              <option key={r.name} value={r.name}>
                {r.displayName || r.name}
              </option>
            ))}
          </select>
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
          <select
            value={draft.societyId}
            disabled={isSelf}
            onChange={(e) =>
              updateDraft(item.id, { societyId: e.target.value })
            }
            className="px-2.5 py-1.5 bg-surface border border-hairline rounded-lg text-body-sm text-ink disabled:opacity-60"
          >
            <option value="">None</option>
            {societies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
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

  if (loading) return <LoadingSpinner />;

  return (
    <PageTransition>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-heading-1 font-bold text-ink">User Management</h1>
          <p className="text-body-sm text-ink-muted mt-1">
            Invite users and assign roles and active societies
          </p>
        </div>
        <Button
          onClick={() => {
            resetInviteForm();
            setInviteOpen(true);
          }}
        >
          <UserPlus size={16} className="mr-2" />
          Invite User
        </Button>
      </div>

      {loadError && (
        <div className="mb-4 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 text-body-sm flex items-center justify-between">
          <span>{loadError}</span>
          <Button size="sm" variant="secondary" onClick={loadAll}>
            Retry
          </Button>
        </div>
      )}

      {inviteOpen && (
        <AnimatedCard className="bg-surface/80 backdrop-blur-xl border border-hairline rounded-3xl p-6 mb-6 shadow-xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-heading-3 font-bold text-ink">Invite User</h2>
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="p-1.5 rounded-lg hover:bg-canvas-soft text-ink-muted hover:text-ink"
            >
              <X size={18} />
            </button>
          </div>
          <form onSubmit={handleInviteSubmit} className="space-y-4">
            {inviteError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 text-body-sm">
                {inviteError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-body-sm font-medium text-ink-secondary mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full px-3.5 py-2 bg-surface border border-hairline rounded-lg text-body-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-body-sm font-medium text-ink-secondary mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="jane@ieee.org"
                  className="w-full px-3.5 py-2 bg-surface border border-hairline rounded-lg text-body-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-body-sm font-medium text-ink-secondary mb-1">
                  Temporary Password * (min 15 chars)
                </label>
                <input
                  type="password"
                  value={invitePassword}
                  onChange={(e) => setInvitePassword(e.target.value)}
                  placeholder="At least 15 characters"
                  className="w-full px-3.5 py-2 bg-surface border border-hairline rounded-lg text-body-sm text-ink"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-body-sm font-medium text-ink-secondary mb-1">
                  Initial Role (optional)
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => {
                    setInviteRole(e.target.value);
                    const def = roleByName.get(e.target.value);
                    if (def?.scope !== "society") {
                      setInviteSocietyId("");
                    }
                  }}
                  className="w-full px-3.5 py-2 bg-surface border border-hairline rounded-lg text-body-sm text-ink"
                >
                  <option value="">Default (No RBAC role yet)</option>
                  {roles.map((r) => (
                    <option key={r.name} value={r.name}>
                      {r.displayName || r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-body-sm font-medium text-ink-secondary mb-1">
                  Society{" "}
                  {selectedInviteRoleDef?.scope === "society"
                    ? "*"
                    : "(optional)"}
                </label>
                <select
                  value={inviteSocietyId}
                  onChange={(e) => setInviteSocietyId(e.target.value)}
                  className="w-full px-3.5 py-2 bg-surface border border-hairline rounded-lg text-body-sm text-ink"
                >
                  <option value="">None</option>
                  {societies.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex gap-3 pt-1">
              <Button type="submit" loading={inviting}>
                Create User
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setInviteOpen(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        </AnimatedCard>
      )}

      <AnimatedCard className="bg-surface/60 backdrop-blur-xl border border-white/20 dark:border-white/5 rounded-3xl p-6 shadow-2xl">
        <div className="mb-6 max-w-sm">
          <SearchInput
            onSearch={setSearchQuery}
            placeholder="Search users..."
          />
        </div>
        <div className="rounded-2xl overflow-hidden border border-white/10 dark:border-white/5">
          <DataTable columns={columns} data={filteredUsers} />
        </div>
      </AnimatedCard>
    </PageTransition>
  );
}
