import { ReactNode } from "react";
import { usePermissions } from "@/hooks/usePermissions";

interface PermissionGateProps {
  module?: string;
  action?: string;
  requireSuperAdmin?: boolean;
  children: ReactNode;
  fallback?: ReactNode;
}

export default function PermissionGate({
  module,
  action = "read",
  requireSuperAdmin = false,
  children,
  fallback = null,
}: PermissionGateProps) {
  const { hasAccess, isSuperAdmin } = usePermissions();
  const allowed = requireSuperAdmin
    ? isSuperAdmin
    : module
      ? hasAccess(module, action)
      : true;

  return allowed ? <>{children}</> : <>{fallback}</>;
}
