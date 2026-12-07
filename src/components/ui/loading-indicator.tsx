import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type LoadingSize = "sm" | "md" | "lg";

export interface LoadingIndicatorProps extends HTMLAttributes<HTMLDivElement> {
  size?: LoadingSize;
  label?: string;
  inline?: boolean;
}

const SPINNER_SIZES: Readonly<Record<LoadingSize, string>> = {
  sm: "h-4 w-4",
  md: "h-5 w-5",
  lg: "h-7 w-7",
};

export function LoadingIndicator({
  size = "md",
  label,
  inline = false,
  className,
  ...props
}: LoadingIndicatorProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        inline
          ? "inline-flex items-center gap-2"
          : "flex items-center justify-center gap-2.5",
        "text-muted-foreground",
        className,
      )}
      {...props}
    >
      <svg
        className={cn("animate-spin text-primary", SPINNER_SIZES[size])}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <circle
          className="opacity-20"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="3"
        />
        <path
          className="opacity-90"
          fill="currentColor"
          d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
        />
      </svg>

      {label ? (
        <span className="text-small text-muted-foreground">{label}</span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </div>
  );
}
