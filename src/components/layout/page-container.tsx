import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface PageContainerProps extends HTMLAttributes<HTMLDivElement> {
  size?: "md" | "lg" | "xl";
}

const MAX_WIDTH_CLASSES: Readonly<Record<"md" | "lg" | "xl", string>> = {
  md: "max-w-4xl",
  lg: "max-w-6xl",
  xl: "max-w-7xl",
};

/**
 * Standard horizontal container enforcing consistent CAMPUSPULSE page width and gutters.
 */
export function PageContainer({
  size = "xl",
  className,
  ...props
}: PageContainerProps) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-4 sm:px-6 lg:px-8",
        MAX_WIDTH_CLASSES[size],
        className,
      )}
      {...props}
    />
  );
}
