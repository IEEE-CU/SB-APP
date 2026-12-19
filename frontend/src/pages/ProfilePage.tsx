import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";
import { userService } from "@/services/users";
import { useWrite } from "@/queries/useWrite";
import { Badge, Button, Input } from "@/components/ui";
import { DetailPageLayout } from "@/components/layout/PageLayouts";
import { extractServerError, formatRoleKey } from "@/lib/format";

export default function ProfilePage() {
  const { user, userRole, userScope, updateUserProfile } = useAuthStore();
  const { societies, activeSociety } = useSocietyStore();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name || "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saveProfile = useWrite("users", (v: { id: string; name: string }) =>
    userService.updateUser(v.id, { name: v.name }),
  );

  const userSociety =
    societies.find((s) => s.id === userScope?.societyId) || activeSociety;
  const roleKey = formatRoleKey(userRole, userSociety?.shortName);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Full name is required");
      return;
    }
    if (!user?.id) return;
    setNameError(null);
    setSaving(true);
    try {
      const res = await saveProfile.mutateAsync({
        id: user.id,
        name: trimmed,
      });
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
    <DetailPageLayout
      backTo="/dashboard"
      backLabel="Back to dashboard"
      title="Profile"
      fallbackTitle="Profile"
      notFound={!user}
      notFoundTitle="Profile unavailable"
      notFoundMessage="Sign in to view and manage your profile."
      actions={
        user && !editing ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setName(user.name || "");
                setNameError(null);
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
      sidePanel={
        user && (
          <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-3">
            <h2 className="text-section text-ink">Access & unit</h2>
            <dl className="flex flex-col gap-2 text-body-sm">
              <div className="flex justify-between items-center gap-2">
                <dt className="text-ink-muted">Role</dt>
                <dd>
                  <Badge variant="primary">{roleKey}</Badge>
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Unit</dt>
                <dd className="text-ink font-medium text-right">
                  {userSociety?.name || "Branch-wide"}
                </dd>
              </div>
              <div className="flex justify-between items-center gap-2">
                <dt className="text-ink-muted">Status</dt>
                <dd>
                  <Badge variant="success">Active</Badge>
                </dd>
              </div>
            </dl>
          </section>
        )
      }
    >
      {user && (
        <section className="border border-hairline rounded-md bg-surface p-5">
          {editing ? (
            <form
              onSubmit={handleSave}
              noValidate
              className="flex flex-col gap-4"
            >
              <h2 className="text-section text-ink">Edit profile</h2>
              <Input
                id="profile-name"
                label="Full name *"
                type="text"
                value={name}
                error={nameError || undefined}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(null);
                }}
              />
              <div className="flex items-center gap-2 pt-3 border-t border-hairline">
                <Button type="submit" loading={saving} size="sm">
                  Save changes
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={saving}
                  onClick={() => {
                    setEditing(false);
                    setNameError(null);
                    setName(user.name || "");
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <>
              <h2 className="text-section text-ink mb-4">Account details</h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-body-sm">
                <div>
                  <dt className="text-caption font-medium text-ink-muted">
                    Name
                  </dt>
                  <dd className="text-ink font-medium mt-0.5">
                    {user.name || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-caption font-medium text-ink-muted">
                    Email
                  </dt>
                  <dd className="text-ink mt-0.5 break-all">
                    {user.email || "—"}
                  </dd>
                </div>
              </dl>
            </>
          )}
        </section>
      )}
    </DetailPageLayout>
  );
}
