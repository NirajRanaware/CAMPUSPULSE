import Link from "next/link";
import {
  IssuePriorityBadge,
  IssueStatusBadge,
  PreviewModeBanner,
} from "@/components/shared";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SectionHeading,
} from "@/components/ui";
import { STUDENT_PORTAL_PREVIEW_NOTICE } from "../constants";
import {
  DEMO_STUDENT_PROFILE,
  REPORTING_GUIDANCE_TIPS,
  SAMPLE_ACTIVITY_FEED,
  SAMPLE_STUDENT_REPORTS,
  getOverviewStatsFromReports,
  getReportStatusBreakdown,
} from "../data/sample-data";

export function StudentDashboardView() {
  const breakdown = getReportStatusBreakdown(SAMPLE_STUDENT_REPORTS);
  const stats = getOverviewStatsFromReports(SAMPLE_STUDENT_REPORTS);
  const recentReports = SAMPLE_STUDENT_REPORTS.slice(0, 4);
  const resolvedCount = breakdown.resolved;
  const totalCount = breakdown.total || 1;
  const resolutionPercent = Math.round((resolvedCount / totalCount) * 100);

  return (
    <div className="space-y-6">
      <PreviewModeBanner message={STUDENT_PORTAL_PREVIEW_NOTICE} />

      {/* Welcome Banner Card */}
      <Card>
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info" dot>
                Illustrative Dashboard
              </Badge>
              <Badge variant="neutral">{DEMO_STUDENT_PROFILE.subtitle}</Badge>
            </div>
            <h2 className="text-h1 text-foreground">
              Welcome, {DEMO_STUDENT_PROFILE.name}
            </h2>
            <p className="max-w-2xl text-body text-muted-foreground">
              Report campus maintenance, IT, or facility issues, inspect sample resolution
              workflows, and preview campus guidance in one centralized portal.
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
              View Sample Reports
            </Link>
          </div>
        </div>
      </Card>

      {/* Overview Statistics */}
      <section aria-labelledby="overview-stats-heading" className="space-y-4">
        <SectionHeading
          id="overview-stats-heading"
          title="Sample Overview"
          description={`Breakdown across all ${breakdown.total} illustrative items: ${breakdown.pending} Pending Review, ${breakdown.inProgress} In Progress, ${breakdown.resolved} Resolved, and ${breakdown.rejected} Rejected.`}
          actions={<Badge variant="neutral">Sample Data</Badge>}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => (
            <Card key={stat.id} padding="sm">
              <p className="text-label text-muted-foreground">{stat.label}</p>
              <p className="mt-2 text-h1 font-bold text-foreground">{stat.value}</p>
              <p className="mt-1 text-caption text-muted-foreground">{stat.caption}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Recent Sample Reports */}
      <section aria-labelledby="recent-reports-heading" className="space-y-4">
        <SectionHeading
          id="recent-reports-heading"
          title="Recent Sample Reports"
          description="Illustrative complaints demonstrating ticket IDs, categories, locations, statuses, and priorities."
          actions={
            <Link
              href="/student/my-reports"
              className="inline-flex h-9 items-center justify-center rounded-md border border-border-strong bg-surface px-3.5 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Go to My Reports
            </Link>
          }
        />

        {/* Desktop Table */}
        <Card padding="none" className="hidden lg:block overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">
                Recent sample student issue reports
              </caption>
              <thead>
                <tr className="border-b border-border bg-surface-muted/60 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                  <th scope="col" className="px-4 py-3">Ticket ID</th>
                  <th scope="col" className="px-4 py-3">Issue Title</th>
                  <th scope="col" className="px-4 py-3">Category</th>
                  <th scope="col" className="px-4 py-3">Location</th>
                  <th scope="col" className="px-4 py-3">Date</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Priority</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-small">
                {recentReports.map((report) => (
                  <tr key={report.ticketId} className="hover:bg-surface-muted/40">
                    <td className="px-4 py-3 font-mono text-caption font-semibold text-foreground whitespace-nowrap">
                      {report.ticketId}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">
                      {report.title}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                      {report.category}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {report.location}
                    </td>
                    <td className="px-4 py-3 text-caption text-muted-foreground whitespace-nowrap">
                      {report.submittedAt}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <IssueStatusBadge status={report.status} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <IssuePriorityBadge priority={report.priority} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Tablet & Mobile Card Stack */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
          {recentReports.map((report) => (
            <Card key={report.ticketId} padding="sm" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-caption font-semibold text-primary">
                  {report.ticketId}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <IssueStatusBadge status={report.status} />
                  <IssuePriorityBadge priority={report.priority} />
                </div>
              </div>
              <p className="text-small font-semibold text-foreground">{report.title}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted-foreground">
                <span>{report.category}</span>
                <span>{report.location}</span>
                <span>{report.submittedAt}</span>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Activity + Guidance & Sample Progress */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Recent Sample Activity</CardTitle>
              <Badge variant="neutral">Illustrative</Badge>
            </div>
            <CardDescription>
              Example timeline updates showing how students follow ticket progress.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {SAMPLE_ACTIVITY_FEED.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface-muted/40 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-caption font-semibold text-foreground">
                    {item.ticketId}
                  </span>
                  <IssueStatusBadge status={item.status} />
                </div>
                <p className="text-small text-foreground">{item.summary}</p>
                <p className="text-caption text-muted-foreground">{item.timestamp}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Sample Resolution Progress</CardTitle>
              <CardDescription>
                {resolvedCount} of {totalCount} illustrative sample items marked Resolved ({resolutionPercent}%).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div
                className="h-2.5 w-full overflow-hidden rounded-pill bg-surface-muted"
                role="progressbar"
                aria-valuenow={resolutionPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Illustrative sample resolution rate"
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
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-secondary" aria-hidden="true" />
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
