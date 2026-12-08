import type { StudentTicketSummary } from "./types";

const TICKET_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const TICKET_DATETIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

export function formatTicketDate(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return "Date unavailable";
  }
  return TICKET_DATE_FORMATTER.format(parsed);
}

export function formatTicketDateTime(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return "Timestamp unavailable";
  }
  return TICKET_DATETIME_FORMATTER.format(parsed);
}

export interface StudentTicketBreakdown {
  readonly total: number;
  readonly submitted: number;
  readonly underReview: number;
  readonly assigned: number;
  readonly inProgress: number;
  readonly resolved: number;
  readonly rejected: number;
  readonly pendingCount: number;
  readonly activeCount: number;
}

export function computeStudentTicketBreakdown(
  tickets: readonly Pick<StudentTicketSummary, "status">[],
): StudentTicketBreakdown {
  let submitted = 0;
  let underReview = 0;
  let assigned = 0;
  let inProgress = 0;
  let resolved = 0;
  let rejected = 0;

  for (const ticket of tickets) {
    switch (ticket.status) {
      case "submitted":
        submitted += 1;
        break;
      case "under_review":
        underReview += 1;
        break;
      case "assigned":
        assigned += 1;
        break;
      case "in_progress":
        inProgress += 1;
        break;
      case "resolved":
        resolved += 1;
        break;
      case "rejected":
        rejected += 1;
        break;
    }
  }

  return {
    total: tickets.length,
    submitted,
    underReview,
    assigned,
    inProgress,
    resolved,
    rejected,
    pendingCount: submitted + underReview,
    activeCount: assigned + inProgress,
  };
}
