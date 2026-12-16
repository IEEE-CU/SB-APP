import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";
import { userService } from "@/services/users";
import { Badge, Button, Input, PageHeader } from "@/components/ui";
import { extractServerError, formatRoleKey } from "@/lib/format";
import toast from "react-hot-toast";

export default function ProfilePage() {
  const { user, userRole, userScope, updateUserProfile } = useAuthStore();
  const { societies, activeSociety } = useSocietyStore();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name || "");
  const [saving, setSaving] = useState(false);

  const userSociety =
    societies.find((s) => s.id === userScope?.societyId) || activeSociety;
  const roleKey = formatRoleKey(userRole, userSociety?.shortName);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || !name.trim()) return;
    setSaving(true);
    try {
      const res = await userService.updateUser(user.id, { name: name.trim() });
      updateUserProfile(res.data.data);
      toast.success("Profile updated");
      setEditing(false);
    } catch (err) {
      toast.error(extractServerError(err, "Failed to update profile"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 max-w-xl">
      <PageHeader
        title="Profile"
        actions={
          !editing ? (
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setName(user?.name || "");
                  setEditing(true);
                }}
              >
                Edit profile
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate("/change-password")}
              >
                Change password
              </Button>
            </div>
          ) : undefined
        }
      />

      <div className="bg-surface border border-hairline rounded-md p-5 space-y-4">
        {editing ? (
          <form onSubmit={handleSave} className="space-y-3">
            <Input
              id="profile-name"
              label="Full name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <div className="flex items-center gap-2 pt-2 border-t border-hairline">
              <Button type="submit" loading={saving} size="sm">
                Save changes
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setEditing(false);
                  setName(user?.name || "");
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-body-sm">
            <div>
              <dt className="text-caption font-medium text-ink-muted">Name</dt>
              <dd className="text-ink font-medium mt-0.5">
                {user?.name || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-caption font-medium text-ink-muted">Email</dt>
              <dd className="text-ink mt-0.5">{user?.email || "—"}</dd>
            </div>
            <div>
              <dt className="text-caption font-medium text-ink-muted">Role</dt>
              <dd className="mt-1">
                <Badge variant="primary">{roleKey}</Badge>
              </dd>
            </div>
            <div>
              <dt className="text-caption font-medium text-ink-muted">
                Society
              </dt>
              <dd className="text-ink mt-0.5">
                {userSociety?.name || "Branch-wide"}
              </dd>
            </div>
            <div>
              <dt className="text-caption font-medium text-ink-muted">
                Status
              </dt>
              <dd className="mt-1">
                <Badge variant="success">Active</Badge>
              </dd>
            </div>
          </dl>
        )}
      </div>
    </div>
  );
}
