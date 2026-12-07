import { cn } from "@/lib/utils";
import { STUDENT_PORTAL_PREVIEW_NOTICE } from "../constants";

export interface PreviewModeBannerProps {
  message?: string;
  className?: string;
}

export function PreviewModeBanner({
  message = STUDENT_PORTAL_PREVIEW_NOTICE,
  className,
}: PreviewModeBannerProps) {
  return (
    <div
      role="note"
      className={cn(
        "flex items-start gap-2.5 rounded-lg border border-info/25 bg-info-soft/75 px-3.5 py-2.5 text-caption leading-relaxed text-info-foreground",
        className,
      )}
    >
      <svg
        className="mt-0.5 h-4 w-4 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4" />
        <path d="M12 8h.01" />
      </svg>
      <span>{message}</span>
    </div>
  );
}
