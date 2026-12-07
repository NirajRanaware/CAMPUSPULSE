import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant = "success" | "warning" | "danger" | "info" | "neutral";
export type BadgeSize = "sm" | "md";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
}

const VARIANT_CLASSES: Readonly<Record<BadgeVariant, string>> = {
  success: "bg-success-soft text-success-foreground border-success/20",
  warning: "bg-warning-soft text-warning-foreground border-warning/20",
  danger: "bg-danger-soft text-danger-foreground border-danger/20",
  info: "bg-info-soft text-info-foreground border-info/20",
  neutral: "bg-surface-muted text-muted-foreground border-border",
};

const DOT_CLASSES: Readonly<Record<BadgeVariant, string>> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  info: "bg-info",
  neutral: "bg-muted-foreground",
};

const SIZE_CLASSES: Readonly<Record<BadgeSize, string>> = {
  sm: "px-2 py-0.5 text-caption gap-1.5",
  md: "px-2.5 py-1 text-label gap-1.5",
};

export function Badge({
  variant = "neutral",
  size = "sm",
  dot = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-pill border font-medium whitespace-nowrap",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    >
      {dot ? (
        <span
          className={cn("h-1.5 w-1.5 rounded-full", DOT_CLASSES[variant])}
          aria-hidden="true"
        />
      ) : null}
      {children}
    </span>
  );
}
