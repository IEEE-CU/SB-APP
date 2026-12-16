import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { userService } from "@/services/users";
import {
  Badge,
  Button,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { extractServerError, formatDate } from "@/lib/format";
import type { User } from "@/types/models";

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [roleKey, setRoleKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      userService.getUser(id),
      userService.getUserRoles().catch(() => null),
    ])
      .then(([userRes, rolesRes]) => {
        if (cancelled) return;
        setUser(userRes.data.data);
        const match = rolesRes?.data?.data?.find((u) => u.id === id);
        setRoleKey(match?.roleKey || null);
      })
      .catch((err) => {
        if (!cancelled) {
          setUser(null);
          setError(extractServerError(err, "Failed to load user details."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) return <LoadingSpinner />;

  if (error || !user) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="User details"
          actions={
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("/admin/users")}
            >
              <ArrowLeft size={14} />
              Back to users
            </Button>
          }
        />
        <EmptyState
          icon={<AlertCircle size={20} />}
          title="User not found"
          description={error || "The requested user could not be loaded."}
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate("/admin/users")}
            >
              Back to users
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-2xl">
      <PageHeader
        title={user.name}
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/admin/users")}
          >
            <ArrowLeft size={14} />
            Back
          </Button>
        }
      />

      <div className="bg-surface border border-hairline rounded-md p-5">
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-body-sm">
          <div>
            <dt className="text-caption font-medium text-ink-muted">Email</dt>
            <dd className="text-ink mt-0.5">{user.email}</dd>
          </div>
          <div>
            <dt className="text-caption font-medium text-ink-muted">
              Position
            </dt>
            <dd className="mt-1">
              <Badge variant={roleKey ? "primary" : "neutral"}>
                {roleKey || "unassigned"}
              </Badge>
            </dd>
          </div>
          <div>
            <dt className="text-caption font-medium text-ink-muted">Status</dt>
            <dd className="mt-1">
              <Badge variant={user.isActive ? "success" : "danger"}>
                {user.isActive ? "Active" : "Inactive"}
              </Badge>
            </dd>
          </div>
          <div>
            <dt className="text-caption font-medium text-ink-muted">Joined</dt>
            <dd className="text-ink mt-0.5">{formatDate(user.createdAt)}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
