import { useId, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import {
  FIELD_CONTROL_BASE_CLASSES,
  FieldWrapper,
  getFieldControlStateClasses,
} from "./field-wrapper";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  containerClassName?: string;
}

export function Input({
  id,
  label,
  hint,
  error,
  required,
  disabled,
  className,
  containerClassName,
  type = "text",
  ...props
}: InputProps) {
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
        <input
          {...props}
          {...ariaProps}
          type={type}
          required={required}
          disabled={disabled}
          className={cn(
            FIELD_CONTROL_BASE_CLASSES,
            "h-10 px-3",
            getFieldControlStateClasses(Boolean(error)),
            className,
          )}
        />
      )}
    </FieldWrapper>
  );
}
