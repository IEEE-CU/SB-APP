import type { FormEvent, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Button, PageHeader } from "@/components/ui";
import { BackLink, PageStateGate } from "./PageStateGate";

export type PageLoadStatus =
  "ready" | "loading" | "not-found" | "forbidden" | "error";

export { classifyLoadError } from "@/lib/format";

export interface DetailPageLayoutProps {
  title: string;
  count?: number | string;
  subtitle?: string;
  actions?: ReactNode;
  backTo?: string;
  backLabel?: string;
  onBack?: () => void;
  printHiddenBack?: boolean;
  sidePanel?: ReactNode;
  children?: ReactNode;
  loading?: boolean;
  forbidden?: boolean;
  forbiddenMessage?: string;
  notFound?: boolean;
  notFoundTitle?: string;
  notFoundMessage?: string;
  error?: string | null;
  onRetry?: () => void;
  fallbackTitle?: string;
  className?: string;
}

export function DetailPageLayout({
  title,
  count,
  subtitle,
  actions,
  backTo,
  backLabel = "Back",
  onBack,
  printHiddenBack = false,
  sidePanel,
  children,
  loading,
  forbidden,
  forbiddenMessage,
  notFound,
  notFoundTitle,
  notFoundMessage,
  error,
  onRetry,
  fallbackTitle = title || "Details",
  className = "",
}: DetailPageLayoutProps) {
  if (loading || forbidden || notFound || error) {
    return (
      <PageStateGate
        loading={loading}
        forbidden={forbidden}
        forbiddenMessage={forbiddenMessage}
        notFound={notFound}
        notFoundTitle={notFoundTitle}
        notFoundMessage={notFoundMessage}
        error={error}
        onRetry={onRetry}
        backTo={backTo}
        backLabel={backLabel}
        onBack={onBack}
        fallbackTitle={fallbackTitle}
      />
    );
  }

  return (
    <div
      className={`max-w-5xl mx-auto w-full flex flex-col gap-5 ${className}`}
    >
      <BackLink
        backTo={backTo}
        backLabel={backLabel}
        onBack={onBack}
        className={printHiddenBack ? "print:hidden" : ""}
      />

      <PageHeader
        title={title}
        count={count}
        subtitle={subtitle}
        actions={actions}
      />

      {sidePanel ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="lg:col-span-2 flex flex-col gap-4 min-w-0">
            {children}
          </div>
          <aside className="flex flex-col gap-4 min-w-0">{sidePanel}</aside>
        </div>
      ) : (
        <div className="flex flex-col gap-4 min-w-0">{children}</div>
      )}
    </div>
  );
}

export interface FormPageLayoutProps {
  title: string;
  subtitle?: string;
  backTo?: string;
  backLabel?: string;
  onBack?: () => void;
  formId: string;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  submitLabel?: string;
  cancelLabel?: string;
  onCancel?: () => void;
  submitting?: boolean;
  actions?: ReactNode;
  serverError?: string | null;
  sidePanel?: ReactNode;
  children?: ReactNode;
  loading?: boolean;
  forbidden?: boolean;
  forbiddenMessage?: string;
  notFound?: boolean;
  notFoundTitle?: string;
  notFoundMessage?: string;
  error?: string | null;
  onRetry?: () => void;
  fallbackTitle?: string;
}

export function FormPageLayout({
  title,
  subtitle,
  backTo,
  backLabel = "Back",
  onBack,
  formId,
  onSubmit,
  submitLabel = "Save",
  cancelLabel = "Cancel",
  onCancel,
  submitting = false,
  actions,
  serverError,
  sidePanel,
  children,
  loading,
  forbidden,
  forbiddenMessage = "You do not have permission to access this form.",
  notFound,
  notFoundTitle,
  notFoundMessage,
  error,
  onRetry,
  fallbackTitle = title || "Form",
}: FormPageLayoutProps) {
  const navigate = useNavigate();

  if (loading || forbidden || notFound || error) {
    return (
      <PageStateGate
        loading={loading}
        forbidden={forbidden}
        forbiddenMessage={forbiddenMessage}
        notFound={notFound}
        notFoundTitle={notFoundTitle}
        notFoundMessage={notFoundMessage}
        error={error}
        onRetry={onRetry}
        backTo={backTo}
        backLabel={backLabel}
        onBack={onBack}
        fallbackTitle={fallbackTitle}
      />
    );
  }

  const handleCancel = () => {
    if (onCancel) onCancel();
    else if (onBack) onBack();
    else if (backTo) void navigate(backTo);
  };

  const resolvedActions = actions ?? (
    <div className="flex items-center gap-2">
      {(onCancel || onBack || backTo) && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={submitting}
          onClick={handleCancel}
        >
          {cancelLabel}
        </Button>
      )}
      <Button type="submit" form={formId} size="sm" loading={submitting}>
        {submitLabel}
      </Button>
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col gap-5">
      <BackLink backTo={backTo} backLabel={backLabel} onBack={onBack} />

      <PageHeader title={title} subtitle={subtitle} actions={resolvedActions} />

      <form
        id={formId}
        onSubmit={onSubmit}
        noValidate
        className={
          sidePanel
            ? "grid grid-cols-1 lg:grid-cols-3 gap-4 items-start"
            : "flex flex-col gap-4"
        }
      >
        {serverError && (
          <div
            className={`${sidePanel ? "lg:col-span-3 " : ""}p-3 rounded-md bg-red-500/10 border border-red-500/30 text-body-sm text-red-600 dark:text-red-400`}
          >
            {serverError}
          </div>
        )}

        {sidePanel ? (
          <>
            <div className="lg:col-span-2 flex flex-col gap-4 min-w-0">
              {children}
            </div>
            <aside className="flex flex-col gap-4 min-w-0">{sidePanel}</aside>
          </>
        ) : (
          <div className="flex flex-col gap-4 min-w-0">{children}</div>
        )}
      </form>
    </div>
  );
}
