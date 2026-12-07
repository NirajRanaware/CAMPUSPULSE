import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";
export type AvatarTone = "primary" | "secondary" | "neutral";

export interface AvatarProps extends HTMLAttributes<HTMLDivElement> {
  name?: string;
  initials?: string;
  size?: AvatarSize;
  tone?: AvatarTone;
}

const SIZE_CLASSES: Readonly<Record<AvatarSize, string>> = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
  xl: "h-16 w-16 text-lg",
};

const TONE_CLASSES: Readonly<Record<AvatarTone, string>> = {
  primary: "bg-primary-soft text-primary border-primary/20",
  secondary: "bg-secondary-soft text-secondary border-secondary/20",
  neutral: "bg-surface-muted text-foreground border-border",
};

function computeInitials(name?: string, explicitInitials?: string): string {
  if (explicitInitials && explicitInitials.trim().length > 0) {
    return explicitInitials.trim().slice(0, 2).toUpperCase();
  }

  if (!name || name.trim().length === 0) {
    return "?";
  }

  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function Avatar({
  name,
  initials,
  size = "md",
  tone = "primary",
  className,
  ...props
}: AvatarProps) {
  const displayInitials = computeInitials(name, initials);
  const label = name ? `Avatar for ${name}` : `Avatar ${displayInitials}`;

  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-pill border font-semibold select-none",
        SIZE_CLASSES[size],
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    >
      {displayInitials}
    </div>
  );
}
