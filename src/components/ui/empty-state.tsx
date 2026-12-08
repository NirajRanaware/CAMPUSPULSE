import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps extends HTMLAttributes<HTMLDivElement> {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
  as?: "h2" | "h3" | "h4";
}

function DefaultEmptyIcon() {
  return (
    <svg
      className="h-6 w-6 text-primary"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18" />
      <path d="M8 14h8" />
    </svg>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  as: Heading = "h3",
  className,
  ...props
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-surface-muted/50 px-6 py-10 text-center",
        className,
      )}
      {...props}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-border bg-surface shadow-card">
        {icon ?? <DefaultEmptyIcon />}
      </div>

      <Heading className="mt-4 text-h3 text-foreground">{title}</Heading>
      <p className="mt-1.5 max-w-md text-small text-muted-foreground">{description}</p>

      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
