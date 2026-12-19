import type { FormEvent, InputHTMLAttributes, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  FileQuestion,
  ShieldAlert,
} from "lucide-react";
import Button from "./Button";
import EmptyState from "./EmptyState";
import LoadingSpinner from "./LoadingSpinner";
import PageHeader from "./PageHeader";

export interface CreateLayoutProps {
  variant?: "page" | "dialog";
  formId: string;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  // Navigation & header (page variant)
  backTo?: string;
  backLabel?: string;
  onBack?: () => void;
  contextLabel?: string;
  fallbackTitle?: string;
  // Title input
  titleInputProps?: InputHTMLAttributes<HTMLInputElement>;
  titleError?: string;
  titleSlot?: ReactNode;
  // Property chips row
  chips?: ReactNode;
  // Labelled property rows (document pages)
  properties?: ReactNode;
  // Body fields
  children?: ReactNode;
  // Footer
  submitLabel?: string;
  cancelLabel?: string;
  onCancel?: () => void;
  submitting?: boolean;
  onSaveDraft?: () => void;
  saveDraftLabel?: string;
  savingDraft?: boolean;
  footerLeft?: ReactNode;
  // Server / state gates
  serverError?: string | null;
  loading?: boolean;
  forbidden?: boolean;
  forbiddenMessage?: string;
  notFound?: boolean;
  notFoundTitle?: string;
  notFoundMessage?: string;
  error?: string | null;
  onRetry?: () => void;
}

export function CreateLayout({
  variant = "page",
  formId,
  onSubmit,
  backTo,
  backLabel = "Back",
  onBack,
  contextLabel,
  fallbackTitle = "Form",
  titleInputProps,
  titleError,
  titleSlot,
  chips,
  properties,
  children,
  submitLabel = "Create",
  cancelLabel = "Cancel",
  onCancel,
  submitting = false,
  onSaveDraft,
  saveDraftLabel = "Save draft",
  savingDraft = false,
  footerLeft,
  serverError,
  loading,
  forbidden,
  forbiddenMessage = "You do not have permission to access this form.",
  notFound,
  notFoundTitle = "Not found",
  notFoundMessage = "The requested record could not be found.",
  error,
  onRetry,
}: CreateLayoutProps) {
  const navigate = useNavigate();

  const handleCancel = () => {
    if (onCancel) onCancel();
    else if (onBack) onBack();
    else if (backTo) void navigate(backTo);
  };

  if (variant === "page" && (loading || forbidden || notFound || error)) {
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

    return (
      <div className="max-w-[760px] mx-auto w-full flex flex-col gap-5">
        {(backTo || onBack) && (
          <button
            type="button"
            onClick={() => (onBack ? onBack() : navigate(backTo!))}
            className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
          >
            <ArrowLeft size={15} />
            <span>{backLabel}</span>
          </button>
        )}

        {loading ? (
          <div className="border border-hairline rounded-md bg-surface py-12">
            <LoadingSpinner />
          </div>
        ) : forbidden ? (
          <>
            <PageHeader title={fallbackTitle} />
            <EmptyState
              icon={<ShieldAlert size={22} />}
              title="Permission denied"
              description={forbiddenMessage}
              action={backAction}
            />
          </>
        ) : notFound ? (
          <>
            <PageHeader title={fallbackTitle} />
            <EmptyState
              icon={<FileQuestion size={22} />}
              title={notFoundTitle}
              description={notFoundMessage}
              action={backAction}
            />
          </>
        ) : (
          <>
            <PageHeader title={fallbackTitle} />
            <EmptyState
              icon={<AlertCircle size={22} className="text-red-500" />}
              title="Something went wrong"
              description={error || "Failed to load."}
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
          </>
        )}
      </div>
    );
  }

  const isBusy = submitting || savingDraft;
  const isDialog = variant === "dialog";

  return (
    <div
      className={
        isDialog
          ? "w-full flex flex-col"
          : "max-w-[880px] mx-auto w-full flex flex-col pb-8"
      }
    >
      {!isDialog && (backTo || onBack || contextLabel) && (
        <div className="flex items-center justify-between gap-3 mb-3">
          {backTo || onBack ? (
            <button
              type="button"
              onClick={() => (onBack ? onBack() : navigate(backTo!))}
              className="inline-flex items-center gap-1.5 text-body-sm text-ink-muted hover:text-ink w-fit"
            >
              <ArrowLeft size={15} />
              <span>{backLabel}</span>
            </button>
          ) : (
            <span />
          )}
          {contextLabel && (
            <span className="text-caption font-medium text-ink-muted">
              {contextLabel}
            </span>
          )}
        </div>
      )}

      <form
        id={formId}
        onSubmit={onSubmit}
        noValidate
        className={`flex flex-col min-w-0 ${
          isDialog
            ? ""
            : "rounded-lg border border-hairline bg-surface shadow-sm"
        }`}
      >
        {serverError && (
          <div
            className={`${isDialog ? "" : "mx-5 sm:mx-10 mt-5"} mb-3 p-2.5 rounded-md border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/30 text-caption text-red-700 dark:text-red-300`}
          >
            {serverError}
          </div>
        )}

        {(titleSlot || titleInputProps) && (
          <div
            className={`flex flex-col gap-1 pb-2 ${isDialog ? "" : "px-5 sm:px-10 pt-7"}`}
          >
            {titleSlot ?? (
              <input
                type="text"
                {...titleInputProps}
                className={`w-full bg-transparent border-0 px-0 py-1 text-[24px] sm:text-[30px] font-semibold tracking-tight text-ink placeholder:text-ink-faint focus:outline-none focus:ring-0 ${
                  titleInputProps?.className || ""
                }`}
              />
            )}
            {titleError && (
              <span className="text-caption text-red-600">{titleError}</span>
            )}
          </div>
        )}

        {chips && (
          <div className="flex flex-wrap items-center gap-1.5 py-2.5 border-b border-hairline">
            {chips}
          </div>
        )}

        {properties && (
          <div className="mx-5 sm:mx-10 pt-1 pb-5 border-b border-hairline">
            {properties}
          </div>
        )}

        <div
          className={`flex flex-col min-w-0 ${isDialog ? "gap-4 py-4" : "gap-7 px-5 sm:px-10 py-6"}`}
        >
          {children}
        </div>

        <div
          className={`sticky bottom-0 z-10 border-t border-hairline py-3 flex flex-wrap items-center justify-between gap-2 ${
            isDialog
              ? "bg-surface -mx-4 sm:-mx-5 px-4 sm:px-5 -mb-4 sm:-mb-5"
              : "bg-canvas-soft rounded-b-lg px-5 sm:px-10"
          }`}
        >
          <div className="text-caption text-ink-muted min-w-0">
            {footerLeft}
          </div>
          <div className="flex items-center gap-2 ml-auto">
            {(onCancel || onBack || backTo) && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isBusy}
                onClick={handleCancel}
              >
                {cancelLabel}
              </Button>
            )}
            {onSaveDraft && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={savingDraft}
                disabled={isBusy}
                onClick={onSaveDraft}
              >
                {saveDraftLabel}
              </Button>
            )}
            <Button
              type="submit"
              form={formId}
              size="sm"
              loading={submitting}
              disabled={isBusy}
            >
              {submitLabel}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

export default CreateLayout;
