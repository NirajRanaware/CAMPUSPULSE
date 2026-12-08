import Link from "next/link";
import { IssuePriorityBadge, IssueStatusBadge } from "@/components/shared";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { ISSUE_STATUS_META } from "@/config";
import { formatTicketDateTime } from "../format";
import type { StudentTicketDetail, StudentTicketUpdateItem } from "../types";

export interface TicketDetailViewProps {
  ticket: StudentTicketDetail;
  updates: readonly StudentTicketUpdateItem[];
  updatesWarning?: string;
  isSampleMode?: boolean;
}

export function TicketDetailView({
  ticket,
  updates,
  updatesWarning,
  isSampleMode = false,
}: TicketDetailViewProps) {
  const statusMeta = ISSUE_STATUS_META[ticket.status];
  const departmentLabel = ticket.departmentName
    ? ticket.departmentCode
      ? `${ticket.departmentName} (${ticket.departmentCode})`
      : ticket.departmentName
    : ticket.departmentAssigned
      ? "Assigned department (details unavailable)"
      : "Pending department assignment";

  const finalOutcomeUpdate =
    ticket.status === "resolved" || ticket.status === "rejected"
      ? [...updates]
          .reverse()
          .find(
            (entry) =>
              entry.newStatus === ticket.status &&
              typeof entry.description === "string" &&
              entry.description.trim().length > 0,
          ) ?? null
      : null;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/student/my-reports"
          className="inline-flex h-9 items-center gap-2 rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span aria-hidden="true">&larr;</span>
          <span>Back to My Reports</span>
        </Link>
      </div>

      {/* Header Overview Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info" className="font-mono">
                {ticket.ticketNumber}
              </Badge>
              {isSampleMode ? <Badge variant="warning">Sample Data (Read-Only)</Badge> : null}
              <IssueStatusBadge status={ticket.status} />
              <IssuePriorityBadge priority={ticket.priority} />
            </div>
            <span className="text-caption text-muted-foreground">
              Submitted {formatTicketDateTime(ticket.createdAt)}
            </span>
          </div>
          <CardTitle as="h2" className="pt-1">
            {ticket.title}
          </CardTitle>
          <CardDescription>{statusMeta.description}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="rounded-lg border border-border bg-surface-muted/40 p-4">
            <p className="text-caption font-semibold uppercase tracking-wide text-muted-foreground">
              Complaint Description
            </p>
            <p className="mt-2 whitespace-pre-wrap text-body leading-relaxed text-foreground">
              {ticket.description}
            </p>
          </div>

          {finalOutcomeUpdate ? (
            <div
              role="status"
              className={
                ticket.status === "resolved"
                  ? "rounded-lg border border-success/35 bg-success-soft/65 p-4 space-y-1.5"
                  : "rounded-lg border border-danger/35 bg-danger-soft/65 p-4 space-y-1.5"
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-caption font-semibold uppercase tracking-wide text-foreground">
                  {ticket.status === "resolved"
                    ? "Official Resolution Note"
                    : "Official Rejection Reason"}
                </p>
                <time
                  dateTime={finalOutcomeUpdate.createdAt}
                  className="text-caption text-muted-foreground"
                >
                  {formatTicketDateTime(finalOutcomeUpdate.createdAt)}
                </time>
              </div>
              <p className="whitespace-pre-wrap text-small text-foreground">
                {finalOutcomeUpdate.description}
              </p>
            </div>
          ) : null}

          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border border-border bg-surface p-3.5">
              <dt className="text-caption text-muted-foreground">Category</dt>
              <dd className="mt-1 text-small font-semibold text-foreground">
                {ticket.category}
              </dd>
            </div>

            <div className="rounded-lg border border-border bg-surface p-3.5">
              <dt className="text-caption text-muted-foreground">Location</dt>
              <dd className="mt-1 text-small font-semibold text-foreground">
                {ticket.location}
              </dd>
            </div>

            <div className="rounded-lg border border-border bg-surface p-3.5">
              <dt className="text-caption text-muted-foreground">Affected People</dt>
              <dd className="mt-1 text-small font-semibold text-foreground">
                {ticket.affectedCount}
              </dd>
            </div>

            <div className="rounded-lg border border-border bg-surface p-3.5">
              <dt className="text-caption text-muted-foreground">Assigned Department</dt>
              <dd className="mt-1 text-small font-semibold text-foreground">
                {departmentLabel}
              </dd>
            </div>

            <div className="rounded-lg border border-border bg-surface p-3.5">
              <dt className="text-caption text-muted-foreground">Last Updated</dt>
              <dd className="mt-1 text-small font-semibold text-foreground">
                {formatTicketDateTime(ticket.updatedAt)}
              </dd>
            </div>

            <div className="rounded-lg border border-border bg-surface p-3.5">
              <dt className="text-caption text-muted-foreground">Resolved At</dt>
              <dd className="mt-1 text-small font-semibold text-foreground">
                {ticket.resolvedAt
                  ? formatTicketDateTime(ticket.resolvedAt)
                  : "Not yet resolved"}
              </dd>
            </div>
          </dl>

          {ticket.aiClassification ? (
            <div className="rounded-lg border border-border bg-surface p-4 space-y-1.5 text-caption">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-foreground">
                  AI Category Suggestion (Advisory):{" "}
                  {ticket.aiClassification.suggested_category}
                </p>
                <Badge
                  variant={
                    ticket.aiClassification.status === "needs_review"
                      ? "warning"
                      : "info"
                  }
                >
                  {ticket.aiClassification.status === "needs_review"
                    ? "Classification Needs Review"
                    : `${Math.round(ticket.aiClassification.confidence * 100)}% heuristic match`}
                </Badge>
              </div>
              <p className="text-muted-foreground">
                {ticket.aiClassification.explanation}
              </p>
            </div>
          ) : null}

          <p className="text-caption text-muted-foreground">
            Submitted complaint fields and workflow statuses are read-only for reporters. Campus management and assigned department staff manage triage and status progression.
          </p>
        </CardContent>
      </Card>

      {/* Update History Timeline */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle as="h3">Issue Update History</CardTitle>
            <Badge variant="neutral">
              {updates.length} {updates.length === 1 ? "Update" : "Updates"}
            </Badge>
          </div>
          <CardDescription>
            Chronological status changes and official coordinator notes recorded for this ticket.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {updatesWarning ? (
            <div
              role="note"
              className="rounded-lg border border-warning/35 bg-warning-soft/75 px-4 py-3 text-caption text-foreground"
            >
              {updatesWarning}
            </div>
          ) : null}

          {updates.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border-strong bg-surface-muted/40 px-4 py-5 text-small text-muted-foreground">
              No status updates have been posted yet. Current ticket status is{" "}
              <span className="font-semibold text-foreground">{statusMeta.label}</span>.
            </div>
          ) : (
            <ol className="space-y-3">
              {updates.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded-lg border border-border bg-surface-muted/35 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-caption">
                      {entry.previousStatus ? (
                        <>
                          <IssueStatusBadge status={entry.previousStatus} />
                          <span aria-hidden="true" className="text-muted-foreground">
                            &rarr;
                          </span>
                        </>
                      ) : null}
                      {entry.newStatus ? (
                        <IssueStatusBadge status={entry.newStatus} />
                      ) : (
                        <Badge variant="neutral">Activity Note</Badge>
                      )}
                    </div>
                    <time
                      dateTime={entry.createdAt}
                      className="text-caption text-muted-foreground"
                    >
                      {formatTicketDateTime(entry.createdAt)}
                    </time>
                  </div>

                  {entry.description ? (
                    <p className="text-small text-foreground">{entry.description}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
