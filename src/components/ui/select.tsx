import { useId, type SelectHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import {
  FIELD_CONTROL_BASE_CLASSES,
  FieldWrapper,
  getFieldControlStateClasses,
} from "./field-wrapper";

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  placeholder?: string;
  options: readonly SelectOption[];
  containerClassName?: string;
}

export function Select({
  id,
  label,
  hint,
  error,
  placeholder,
  options,
  required,
  disabled,
  className,
  containerClassName,
  ...props
}: SelectProps) {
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
        <select
          {...props}
          {...ariaProps}
          required={required}
          disabled={disabled}
          className={cn(
            FIELD_CONTROL_BASE_CLASSES,
            "h-10 px-3 cursor-pointer",
            getFieldControlStateClasses(Boolean(error)),
            className,
          )}
        >
          {placeholder ? (
            <option value="" disabled={required}>
              {placeholder}
            </option>
          ) : null}
          {options.map((option) => (
            <option
              key={option.value}
              value={option.value}
              disabled={option.disabled}
            >
              {option.label}
            </option>
          ))}
        </select>
      )}
    </FieldWrapper>
  );
}
