import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  FileQuestion,
  ShieldAlert,
} from "lucide-react";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import PageHeader from "@/components/ui/PageHeader";

interface BackLinkProps {
  backTo?: string;
  backLabel?: string;
  onBack?: () => void;
  className?: string;
}

export function BackLink({
  backTo,
  backLabel = "Back",
  onBack,
  className = "",
}: BackLinkProps) {
  const navigate = useNavigate();
  if (!backTo && !onBack) return null;

  return (
    <button
      type="button"
      onClick={() => (onBack ? onBack() : navigate(backTo!))}
      className={`inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit ${className}`}
    >
      <ArrowLeft size={15} />
      <span>{backLabel}</span>
    </button>
  );
}

interface StateGateProps {
  loading?: boolean;
  forbidden?: boolean;
  forbiddenMessage?: string;
  notFound?: boolean;
  notFoundTitle?: string;
  notFoundMessage?: string;
  error?: string | null;
  onRetry?: () => void;
  backTo?: string;
  backLabel?: string;
  onBack?: () => void;
  fallbackTitle: string;
  widthClass?: string;
}

export function PageStateGate({
  loading,
  forbidden,
  forbiddenMessage = "You do not have permission to view this page.",
  notFound,
  notFoundTitle = "Not found",
  notFoundMessage = "The requested record could not be found.",
  error,
  onRetry,
  backTo,
  backLabel = "Go back",
  onBack,
  fallbackTitle,
  widthClass = "max-w-5xl",
}: StateGateProps) {
  const navigate = useNavigate();

  const backAction =
    backTo || onBack ? (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => (onBack ? onBack() : navigate(backTo!))}
      >
        {backLabel}
      </Button>
    ) : undefined;

  if (loading) {
    return (
      <div className={`${widthClass} mx-auto w-full flex flex-col gap-5`}>
        <BackLink backTo={backTo} backLabel={backLabel} onBack={onBack} />
        <div className="border border-hairline rounded-md bg-surface py-12">
          <LoadingSpinner />
        </div>
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className={`${widthClass} mx-auto w-full flex flex-col gap-5`}>
        <BackLink backTo={backTo} backLabel={backLabel} onBack={onBack} />
        <PageHeader title={fallbackTitle} />
        <EmptyState
          icon={<ShieldAlert size={22} />}
          title="Permission denied"
          description={forbiddenMessage}
          action={backAction}
        />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className={`${widthClass} mx-auto w-full flex flex-col gap-5`}>
        <BackLink backTo={backTo} backLabel={backLabel} onBack={onBack} />
        <PageHeader title={fallbackTitle} />
        <EmptyState
          icon={<FileQuestion size={22} />}
          title={notFoundTitle}
          description={notFoundMessage}
          action={backAction}
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className={`${widthClass} mx-auto w-full flex flex-col gap-5`}>
        <BackLink backTo={backTo} backLabel={backLabel} onBack={onBack} />
        <PageHeader title={fallbackTitle} />
        <EmptyState
          icon={<AlertCircle size={22} className="text-red-500" />}
          title="Something went wrong"
          description={error}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              {onRetry && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={onRetry}
                >
                  Retry
                </Button>
              )}
              {backAction}
            </div>
          }
        />
      </div>
    );
  }

  return null;
}
