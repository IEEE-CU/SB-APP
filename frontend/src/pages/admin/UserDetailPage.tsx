import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { userService } from "@/services/users";
import { Badge } from "@/components/ui";
import {
  DetailPageLayout,
  classifyLoadError,
} from "@/components/layout/PageLayouts";
import { useBreadcrumbLabel } from "@/store/breadcrumbStore";
import { extractSocietyName, formatDate } from "@/lib/format";
import type { PopulatedSocietyRef, User } from "@/types/models";

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [user, setUser] = useState<User | null>(null);
  const [roleKey, setRoleKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadStatus, setLoadStatus] = useState<
    "ready" | "not-found" | "forbidden" | "error"
  >("ready");
  const [error, setError] = useState<string | null>(null);

  useBreadcrumbLabel(id, user?.name, "User");

  const loadUser = useCallback(async () => {
    if (!id) {
      setLoadStatus("not-found");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setLoadStatus("ready");
    try {
      const [userRes, rolesRes] = await Promise.all([
        userService.getUser(id),
        userService.getUserRoles().catch(() => null),
      ]);
      const u = userRes.data.data;
      if (!u) {
        setUser(null);
        setLoadStatus("not-found");
        return;
      }
      setUser(u);
      const match = rolesRes?.data?.data?.find((item) => item.id === id);
      setRoleKey(match?.roleKey || null);
    } catch (err) {
      const classified = classifyLoadError(err, "Failed to load user details.");
      setLoadStatus(classified.status);
      setError(classified.message);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadUser();
  }, [loadUser]);

  const societyLabel = user
    ? extractSocietyName(user.societyId as unknown as PopulatedSocietyRef)
    : "";

  return (
    <DetailPageLayout
      backTo="/admin/users"
      backLabel="Back to users"
      title={user?.name || "User"}
      fallbackTitle="User details"
      subtitle={user?.email}
      loading={loading}
      forbidden={loadStatus === "forbidden"}
      forbiddenMessage="Only administrators can view user details."
      notFound={loadStatus === "not-found" || (!loading && !error && !user)}
      notFoundTitle="User not found"
      notFoundMessage="The requested user could not be found."
      error={loadStatus === "error" ? error : null}
      onRetry={loadUser}
      sidePanel={
        user && (
          <section className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-3">
            <h2 className="text-section text-ink">Account status</h2>
            <dl className="flex flex-col gap-2 text-body-sm">
              <div className="flex justify-between items-center gap-2">
                <dt className="text-ink-muted">Status</dt>
                <dd>
                  <Badge variant={user.isActive ? "success" : "danger"}>
                    {user.isActive ? "Active" : "Inactive"}
                  </Badge>
                </dd>
              </div>
              <div className="flex justify-between items-center gap-2">
                <dt className="text-ink-muted">Position</dt>
                <dd>
                  <Badge variant={roleKey ? "primary" : "neutral"}>
                    {roleKey || "unassigned"}
                  </Badge>
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Joined</dt>
                <dd className="text-ink-secondary tabular-nums text-right">
                  {formatDate(user.createdAt)}
                </dd>
              </div>
            </dl>
          </section>
        )
      }
    >
      {user && (
        <section className="border border-hairline rounded-md bg-surface p-5">
          <h2 className="text-section text-ink mb-4">Profile information</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-body-sm">
            <div>
              <dt className="text-caption font-medium text-ink-muted">Name</dt>
              <dd className="text-ink font-medium mt-0.5">{user.name}</dd>
            </div>
            <div>
              <dt className="text-caption font-medium text-ink-muted">Email</dt>
              <dd className="text-ink mt-0.5 break-all">{user.email}</dd>
            </div>
            <div>
              <dt className="text-caption font-medium text-ink-muted">
                Primary unit
              </dt>
              <dd className="text-ink mt-0.5">
                {societyLabel || "Branch-wide / Unassigned"}
              </dd>
            </div>
            <div>
              <dt className="text-caption font-medium text-ink-muted">
                Last updated
              </dt>
              <dd className="text-ink-secondary mt-0.5 tabular-nums">
                {formatDate(user.updatedAt)}
              </dd>
            </div>
          </dl>
        </section>
      )}
    </DetailPageLayout>
  );
}
