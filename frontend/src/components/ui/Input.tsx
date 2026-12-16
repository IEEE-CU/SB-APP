import {
  forwardRef,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

interface FieldWrapperProps {
  label?: string;
  error?: string;
  id?: string;
}

const baseFieldClass =
  "w-full rounded-md border border-hairline bg-surface px-3 text-body-sm text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed";

export interface InputProps
  extends InputHTMLAttributes<HTMLInputElement>, FieldWrapperProps {}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, id, className = "", ...props }, ref) => (
    <div className="flex flex-col gap-1">
      {label && (
        <label
          htmlFor={id}
          className="text-caption font-medium text-ink-secondary"
        >
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={id}
        className={`${baseFieldClass} h-8 ${error ? "border-red-500" : ""} ${className}`}
        {...props}
      />
      {error && <span className="text-caption text-red-600">{error}</span>}
    </div>
  ),
);
Input.displayName = "Input";

export interface SelectProps
  extends SelectHTMLAttributes<HTMLSelectElement>, FieldWrapperProps {}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, id, className = "", children, ...props }, ref) => (
    <div className="flex flex-col gap-1">
      {label && (
        <label
          htmlFor={id}
          className="text-caption font-medium text-ink-secondary"
        >
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={id}
        className={`${baseFieldClass} h-8 ${error ? "border-red-500" : ""} ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <span className="text-caption text-red-600">{error}</span>}
    </div>
  ),
);
Select.displayName = "Select";

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldWrapperProps {}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, id, className = "", ...props }, ref) => (
    <div className="flex flex-col gap-1">
      {label && (
        <label
          htmlFor={id}
          className="text-caption font-medium text-ink-secondary"
        >
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={id}
        className={`${baseFieldClass} py-2 ${error ? "border-red-500" : ""} ${className}`}
        {...props}
      />
      {error && <span className="text-caption text-red-600">{error}</span>}
    </div>
  ),
);
Textarea.displayName = "Textarea";

export default Input;
