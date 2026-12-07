import { useId, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import {
  FIELD_CONTROL_BASE_CLASSES,
  FieldWrapper,
  getFieldControlStateClasses,
} from "./field-wrapper";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  containerClassName?: string;
}

export function Textarea({
  id,
  label,
  hint,
  error,
  required,
  disabled,
  rows = 4,
  className,
  containerClassName,
  ...props
}: TextareaProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;

  return (
    <FieldWrapper
      id={controlId}
      label={label}
      hint={hint}
      error={error}
      required={required}
      disabled={disabled}
      className={containerClassName}
    >
      {(ariaProps) => (
        <textarea
          {...props}
          {...ariaProps}
          rows={rows}
          required={required}
          disabled={disabled}
          className={cn(
            FIELD_CONTROL_BASE_CLASSES,
            "min-h-[96px] px-3 py-2.5 resize-y",
            getFieldControlStateClasses(Boolean(error)),
            className,
          )}
        />
      )}
    </FieldWrapper>
  );
}
