import Link from "next/link";
import { EmptyState } from "@/components/ui";

export default function StudentTicketNotFound() {
  return (
    <EmptyState
      as="h2"
      title="Ticket Not Found"
      description="The requested ticket is unavailable or could not be found in your submitted complaints."
      action={
        <>
          <Link
            href="/student/my-reports"
            className="inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-small font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Back to My Reports
          </Link>
          <Link
            href="/student/report"
            className="inline-flex h-10 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-small font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Report an Issue
          </Link>
        </>
      }
    />
  );
}
