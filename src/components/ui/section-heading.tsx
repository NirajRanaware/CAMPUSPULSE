import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SectionHeadingProps extends HTMLAttributes<HTMLDivElement> {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: ReactNode;
  as?: "h1" | "h2" | "h3";
}

const HEADING_CLASSES: Readonly<Record<"h1" | "h2" | "h3", string>> = {
  h1: "text-h1 text-foreground",
  h2: "text-h2 text-foreground",
  h3: "text-h3 text-foreground",
};

export function SectionHeading({
  title,
  description,
  eyebrow,
  actions,
  as = "h2",
  className,
  ...props
}: SectionHeadingProps) {
  const HeadingTag = as;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
      {...props}
    >
      <div className="min-w-0 space-y-1">
        {eyebrow ? (
          <p className="text-caption font-semibold uppercase tracking-wider text-primary">
            {eyebrow}
          </p>
        ) : null}
        <HeadingTag className={HEADING_CLASSES[as]}>{title}</HeadingTag>
        {description ? (
          <p className="max-w-2xl text-small text-muted-foreground">{description}</p>
        ) : null}
      </div>

      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
