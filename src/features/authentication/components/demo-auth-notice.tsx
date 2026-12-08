import { cn } from "@/lib/utils";

export interface DemoAuthNoticeProps {
  title: string;
  description: string;
  variant?: "info" | "preview" | "error";
  className?: string;
}

export function DemoAuthNotice({
  title,
  description,
  variant = "info",
  className,
}: DemoAuthNoticeProps) {
  const isPreview = variant === "preview";
  const isError = variant === "error";

  return (
    <div
      role={isError ? "alert" : isPreview ? "status" : "note"}
      aria-live={isError ? "assertive" : isPreview ? "polite" : undefined}
      className={cn(
        "overflow-hidden rounded-lg border px-3.5 py-3 text-caption leading-relaxed",
        isError
          ? "border-danger/35 bg-danger-soft/80 text-danger-foreground"
          : isPreview
            ? "border-secondary/30 bg-secondary-soft text-foreground"
            : "border-info/25 bg-info-soft/75 text-info-foreground",
        className,
      )}
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-0.5 [overflow-wrap:anywhere]">{description}</p>
    </div>
  );
}
