import Link from "next/link";
import { IssuePriorityBadge, IssueStatusBadge } from "@/components/shared";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  SectionHeading,
} from "@/components/ui";
import { ISSUE_STATUS_META } from "@/config";
import { REPORTING_GUIDANCE_TIPS } from "../data/sample-data";
import {
  computeStudentTicketBreakdown,
  formatTicketDate,
  formatTicketDateTime,
} from "../format";
import type { StudentTicketSummary } from "../types";
import { TicketErrorCard } from "./ticket-error-card";

export interface StudentDashboardViewProps {
  studentName?: string;
  tickets?: readonly StudentTicketSummary[];
  loadError?: string;
  isSupabaseConfigured?: boolean;
  isSampleMode?: boolean;
}

export function StudentDashboardView({
  studentName,
  tickets = [],
  loadError,
  isSupabaseConfigured = true,
  isSampleMode = false,
}: StudentDashboardViewProps) {
  const breakdown = computeStudentTicketBreakdown(tickets);
  const recentTickets = tickets.slice(0, 4);
  const resolvedCount = breakdown.resolved;
  const resolutionPercent =
    breakdown.total > 0 ? Math.round((resolvedCount / breakdown.total) * 100) : 0;

  const overviewStats = [
    {
      id: "total-reports",
      label: "Total Reports",
      value: breakdown.total,
      caption: "All campus issues submitted under your account.",
    },
    {
      id: "pending-review",
      label: "Pending Review",
      value: breakdown.pendingCount,
      caption: "Submitted or under triage review.",
    },
    {
      id: "in-progress",
      label: "In Progress",
      value: breakdown.activeCount,
      caption: "Assigned or actively being resolved.",
    },
    {
      id: "resolved",
      label: "Resolved",
      value: breakdown.resolved,
      caption: "Complaints marked resolved by campus staff.",
    },
  ] as const;

  const statusSummaryDescription = !isSupabaseConfigured
    ? "Live ticket metrics will populate once Supabase environment configuration is provided."
    : loadError
      ? "Ticket metrics are temporarily unavailable until database access succeeds."
      : `Live breakdown across ${breakdown.total} submitted ticket${breakdown.total === 1 ? "" : "s"}: ${breakdown.pendingCount} Pending Review, ${breakdown.activeCount} Active, ${breakdown.resolved} Resolved, and ${breakdown.rejected} Rejected.`;

  return (
    <div className="space-y-6">
      {!isSupabaseConfigured ? (
        <div
          role="status"
          className="rounded-lg border border-warning/35 bg-warning-soft/60 px-4 py-3 text-caption text-foreground"
        >
          <span className="font-semibold">Supabase environment not configured:</span>{" "}
          Ticket data is unavailable until <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> are set.
        </div>
      ) : null}

      {isSampleMode ? (
        <div
          role="note"
          className="rounded-lg border border-info/30 bg-info-soft/75 px-4 py-3 text-caption text-foreground"
        >
          <span className="font-semibold">Sample Data Preview (Read-Only):</span>{" "}
          Viewing sample student dashboard data without authentication. Real campus records and database writes remain protected.
        </div>
      ) : null}

      {/* Welcome Banner Card */}
      <Card>
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isSampleMode ? "warning" : isSupabaseConfigured ? "info" : "warning"} dot>
                {isSampleMode
                  ? "Sample Data (Read-Only)"
                  : isSupabaseConfigured
                    ? "Student Account"
                    : "Configuration Pending"}
              </Badge>
              <Badge variant="neutral">Ticket Tracking</Badge>
            </div>
            <h2 className="text-h1 text-foreground">
              Welcome{studentName ? `, ${studentName}` : ""}
            </h2>
            <p className="max-w-2xl text-body text-muted-foreground">
              Submit campus maintenance, IT, or facility issues and follow real-time status
              progression and official resolution updates from one portal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              href="/student/report"
              className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-5 text-small font-medium text-primary-foreground shadow-card transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Report an Issue
            </Link>
            <Link
              href="/student/my-reports"
              className="inline-flex h-11 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-small font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              View My Reports
            </Link>
          </div>
        </div>
      </Card>

      {loadError && isSupabaseConfigured ? (
        <TicketErrorCard
          title="Unable to load your ticket summary"
          message={loadError}
        />
      ) : null}

      {/* Overview Statistics */}
      <section aria-labelledby="overview-stats-heading" className="space-y-4">
        <SectionHeading
          id="overview-stats-heading"
          title="My Ticket Overview"
          description={statusSummaryDescription}
          actions={
            <Badge variant="neutral">
              {isSupabaseConfigured && !loadError ? "Live Database" : "Unavailable"}
            </Badge>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {overviewStats.map((stat) => (
            <Card key={stat.id} padding="sm">
              <p className="text-label text-muted-foreground">{stat.label}</p>
              <p className="mt-2 text-h1 font-bold text-foreground">{stat.value}</p>
              <p className="mt-1 text-caption text-muted-foreground">{stat.caption}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Recent Reports */}
      <section aria-labelledby="recent-reports-heading" className="space-y-4">
        <SectionHeading
          id="recent-reports-heading"
          title="Recent Tickets"
          description="Your most recently submitted campus complaints with direct access to ticket details."
          actions={
            <Link
              href="/student/my-reports"
              className="inline-flex h-9 items-center justify-center rounded-md border border-border-strong bg-surface px-3.5 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Go to My Reports
            </Link>
          }
        />

        {!isSupabaseConfigured ? (
          <EmptyState
            title="Live ticket history unavailable"
            description="Configure Supabase environment credentials to view your submitted tickets here."
          />
        ) : loadError ? (
          <EmptyState
            title="Recent tickets could not be retrieved"
            description="Please retry loading your tickets or check back shortly."
            action={
              <Link
                href="/student/my-reports"
                className="inline-flex h-10 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-small font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Open My Reports
              </Link>
            }
          />
        ) : recentTickets.length === 0 ? (
          <EmptyState
            title="No complaints submitted yet"
            description="When you report a campus issue, your ticket number, status, and update timeline will appear here."
            action={
              <Link
                href="/student/report"
                className="inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-small font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Report an Issue
              </Link>
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <Card padding="none" className="hidden lg:block overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <caption className="sr-only">
                    Recent submitted student issue reports
                  </caption>
                  <thead>
                    <tr className="border-b border-border bg-surface-muted/60 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                      <th scope="col" className="px-4 py-3">Ticket ID</th>
                      <th scope="col" className="px-4 py-3">Issue Title</th>
                      <th scope="col" className="px-4 py-3">Category</th>
                      <th scope="col" className="px-4 py-3">Location</th>
                      <th scope="col" className="px-4 py-3">Submitted</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="px-4 py-3">Priority</th>
                      <th scope="col" className="px-4 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-small">
                    {recentTickets.map((ticket) => (
                      <tr key={ticket.id} className="hover:bg-surface-muted/40">
                        <td className="px-4 py-3 font-mono text-caption font-semibold text-foreground whitespace-nowrap">
                          {ticket.ticketNumber}
                        </td>
                        <td className="px-4 py-3 font-medium text-foreground">
                          <Link
                            href={`/student/my-reports/${ticket.id}`}
                            className="hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
                          >
                            {ticket.title}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                          {ticket.category}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {ticket.location}
                        </td>
                        <td className="px-4 py-3 text-caption text-muted-foreground whitespace-nowrap">
                          {formatTicketDate(ticket.createdAt)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <IssueStatusBadge status={ticket.status} />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <IssuePriorityBadge priority={ticket.priority} />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Link
                            href={`/student/my-reports/${ticket.id}`}
                            className="text-caption font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
                          >
                            View Ticket
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Tablet & Mobile Card Stack */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
              {recentTickets.map((ticket) => (
                <Card key={ticket.id} padding="sm" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-caption font-semibold text-primary">
                      {ticket.ticketNumber}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <IssueStatusBadge status={ticket.status} />
                      <IssuePriorityBadge priority={ticket.priority} />
                    </div>
                  </div>
                  <p className="text-small font-semibold text-foreground">{ticket.title}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted-foreground">
                    <span>{ticket.category}</span>
                    <span>{ticket.location}</span>
                    <span>{formatTicketDate(ticket.createdAt)}</span>
                  </div>
                  <div className="pt-1">
                    <Link
                      href={`/student/my-reports/${ticket.id}`}
                      className="inline-flex h-9 items-center justify-center rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      View Ticket
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Ticket Status Snapshot + Guidance & Progress */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Recent Ticket Statuses</CardTitle>
              <Badge variant="neutral">Status Snapshot</Badge>
            </div>
            <CardDescription>
              Current triage stage and latest recorded update timestamp for your recent tickets.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {recentTickets.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-surface-muted/40 p-4 text-small text-muted-foreground">
                No recent status snapshots available yet. Open a ticket once submitted to follow chronological updates.
              </p>
            ) : (
              recentTickets.map((ticket) => (
                <div
                  key={ticket.id}
                  className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface-muted/40 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/student/my-reports/${ticket.id}`}
                      className="font-mono text-caption font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
                    >
                      {ticket.ticketNumber}
                    </Link>
                    <IssueStatusBadge status={ticket.status} />
                  </div>
                  <p className="text-small font-medium text-foreground">{ticket.title}</p>
                  <p className="text-caption text-muted-foreground">
                    {ISSUE_STATUS_META[ticket.status].description}
                  </p>
                  <p className="text-caption text-muted-foreground">
                    Updated {formatTicketDateTime(ticket.updatedAt)}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Resolution Progress</CardTitle>
              <CardDescription>
                {resolvedCount} of {breakdown.total} submitted complaint
                {breakdown.total === 1 ? "" : "s"} marked Resolved ({resolutionPercent}%).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div
                className="h-2.5 w-full overflow-hidden rounded-pill bg-surface-muted"
                role="progressbar"
                aria-valuenow={resolutionPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Submitted complaint resolution rate"
              >
                <div
                  className="h-full rounded-pill bg-primary transition-all"
                  style={{ width: `${resolutionPercent}%` }}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Reporting Guidance</CardTitle>
              <CardDescription>
                Tips for filing clear, actionable campus issue reports.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-small text-muted-foreground">
                {REPORTING_GUIDANCE_TIPS.map((tip) => (
                  <li key={tip} className="flex items-start gap-2">
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-secondary"
                      aria-hidden="true"
                    />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
