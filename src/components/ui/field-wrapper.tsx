import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface FieldWrapperProps {
  id: string;
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  children: (controlProps: {
    id: string;
    "aria-invalid": boolean | undefined;
    "aria-describedby": string | undefined;
  }) => ReactNode;
}

export const FIELD_CONTROL_BASE_CLASSES =
  "w-full rounded-md border bg-surface text-small text-foreground transition-colors placeholder:text-muted-foreground/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted-foreground disabled:opacity-75";

export function getFieldControlStateClasses(hasError: boolean): string {
  return hasError
    ? "border-danger focus-visible:ring-danger"
    : "border-border hover:border-border-strong focus-visible:border-primary focus-visible:ring-primary";
}

/**
 * Shared accessible wrapper for form controls (Input, Textarea, Select).
 * Keeps label association, hint/error descriptions, and ARIA attributes consistent.
 */
export function FieldWrapper({
  id,
  label,
  hint,
  error,
  required,
  disabled,
  className,
  children,
}: FieldWrapperProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label ? (
        <label
          htmlFor={id}
          className={cn(
            "text-label text-foreground",
            disabled && "text-muted-foreground",
          )}
        >
          {label}
          {required ? (
            <span className="ml-1 text-danger" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
      ) : null}

      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
      })}

      {error ? (
        <p id={errorId} role="alert" className="text-caption font-medium text-danger">
          {error}
        </p>
      ) : null}

      {hint && !error ? (
        <p id={hintId} className="text-caption text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
