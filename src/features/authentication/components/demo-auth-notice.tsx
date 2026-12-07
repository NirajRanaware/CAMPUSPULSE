import { cn } from "@/lib/utils";

export interface DemoAuthNoticeProps {
  title: string;
  description: string;
  variant?: "info" | "preview";
  className?: string;
}

export function DemoAuthNotice({
  title,
  description,
  variant = "info",
  className,
}: DemoAuthNoticeProps) {
  const isPreview = variant === "preview";

  return (
    <div
      role={isPreview ? "status" : "note"}
      aria-live={isPreview ? "polite" : undefined}
      className={cn(
        "rounded-lg border px-3.5 py-3 text-caption leading-relaxed",
        isPreview
          ? "border-secondary/30 bg-secondary-soft text-foreground"
          : "border-info/25 bg-info-soft/75 text-info-foreground",
        className,
      )}
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-0.5">{description}</p>
    </div>
  );
}
