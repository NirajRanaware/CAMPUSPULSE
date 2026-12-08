import { useId, type InputHTMLAttributes, type ReactNode } from "react";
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
  endAdornment?: ReactNode;
  containerClassName?: string;
}

export function Input({
  id,
  label,
  hint,
  error,
  endAdornment,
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
      {(ariaProps) => {
        const inputElement = (
          <input
            {...props}
            {...ariaProps}
            type={type}
            required={required}
            disabled={disabled}
            className={cn(
              FIELD_CONTROL_BASE_CLASSES,
              "h-10 px-3",
              endAdornment ? "pr-11" : undefined,
              getFieldControlStateClasses(Boolean(error)),
              className,
            )}
          />
        );

        if (!endAdornment) {
          return inputElement;
        }

        return (
          <div className="relative">
            {inputElement}
            <div className="absolute inset-y-0 right-1 flex items-center">
              {endAdornment}
            </div>
          </div>
        );
      }}
    </FieldWrapper>
  );
}
