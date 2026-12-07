import Link from "next/link";
import { IssuePriorityBadge, IssueStatusBadge } from "@/components/shared/issue-badges";
import { PreviewModeBanner } from "@/components/shared/preview-mode-banner";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SectionHeading,
} from "@/components/ui";
import { MANAGEMENT_PORTAL_PREVIEW_NOTICE } from "../constants";
import {
  DEMO_MANAGEMENT_PROFILE,
  MANAGEMENT_ACTIVITY_FEED,
  MANAGEMENT_SAMPLE_ISSUES,
  getDepartmentSummaries,
  getManagementOverviewStats,
  getStatusDistribution,
} from "../data/sample-data";

export function ManagementDashboardView() {
  const stats = getManagementOverviewStats(MANAGEMENT_SAMPLE_ISSUES);
  const statusDistribution = getStatusDistribution(MANAGEMENT_SAMPLE_ISSUES);
  const departments = getDepartmentSummaries(MANAGEMENT_SAMPLE_ISSUES);
  const recentIssues = MANAGEMENT_SAMPLE_ISSUES.slice(0, 4);

  return (
    <div className="space-y-6">
      <PreviewModeBanner message={MANAGEMENT_PORTAL_PREVIEW_NOTICE} />

      {/* Welcome & Shortcuts */}
      <Card>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info" dot>
                Illustrative Management View
              </Badge>
              <Badge variant="neutral">{DEMO_MANAGEMENT_PROFILE.subtitle}</Badge>
            </div>
            <h2 className="text-h1 text-foreground">
              Welcome, {DEMO_MANAGEMENT_PROFILE.name}
            </h2>
            <p className="max-w-2xl text-body text-muted-foreground">
              Monitor sample campus issue queues, review department workloads, inspect
              illustrative analytics, and preview management copilot workflows.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/management/issues"
              className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-small font-medium text-primary-foreground shadow-card transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Review Sample Issues
            </Link>
            <Link
              href="/management/departments"
              className="inline-flex h-10 items-center justify-center rounded-md border border-border-strong bg-surface px-3.5 text-small font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Departments
            </Link>
            <Link
              href="/management/analytics"
              className="inline-flex h-10 items-center justify-center rounded-md border border-border-strong bg-surface px-3.5 text-small font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Analytics
            </Link>
            <Link
              href="/management/copilot"
              className="inline-flex h-10 items-center justify-center rounded-md bg-secondary px-4 text-small font-medium text-secondary-foreground shadow-card transition-colors hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Open Copilot Preview
            </Link>
          </div>
        </div>
      </Card>

      {/* Overview Metric Cards */}
      <section aria-labelledby="mgmt-overview-heading" className="space-y-4">
        <SectionHeading
          id="mgmt-overview-heading"
          title="Sample Campus Issue Overview"
          description={`Breakdown across all ${stats.total} illustrative issues: ${stats.submitted} Submitted, ${stats.underReview} Under Review, ${stats.assigned} Assigned, ${stats.inProgress} In Progress, ${stats.resolved} Resolved, and ${stats.rejected} Rejected.`}
          actions={<Badge variant="neutral">Sample Data</Badge>}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card padding="sm">
            <p className="text-label text-muted-foreground">Total Reported Issues</p>
            <p className="mt-2 text-h1 font-bold text-foreground">{stats.total}</p>
            <p className="mt-1 text-caption text-muted-foreground">
              Includes {stats.rejected} rejected duplicate item
            </p>
          </Card>

          <Card padding="sm">
            <p className="text-label text-muted-foreground">Open Issues</p>
            <p className="mt-2 text-h1 font-bold text-foreground">{stats.open}</p>
            <p className="mt-1 text-caption text-muted-foreground">
              Submitted, under review, assigned, or active
            </p>
          </Card>

          <Card padding="sm">
            <p className="text-label text-muted-foreground">Critical / High Priority</p>
            <p className="mt-2 text-h1 font-bold text-danger">{stats.criticalOrHigh}</p>
            <p className="mt-1 text-caption text-muted-foreground">
              Open urgent sample issues
            </p>
          </Card>

          <Card padding="sm">
            <p className="text-label text-muted-foreground">Resolved Issues</p>
            <p className="mt-2 text-h1 font-bold text-success">{stats.resolved}</p>
            <p className="mt-1 text-caption text-muted-foreground">
              Completed sample resolutions
            </p>
          </Card>
        </div>
      </section>

      {/* Status Overview + Department Summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Issue Status Overview</CardTitle>
              <Badge variant="neutral">Sample Breakdown</Badge>
            </div>
            <CardDescription>
              Proportional distribution across all {stats.total} illustrative issues.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3.5">
            {statusDistribution.map((item) => (
              <div key={item.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-small">
                  <span className="font-medium text-foreground">{item.label}</span>
                  <span className="font-mono text-caption text-muted-foreground">
                    {item.count} ({item.percentage}%)
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${item.label} sample status share`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={item.percentage}
                  className="h-2 w-full overflow-hidden rounded-pill bg-surface-muted"
                >
                  <div
                    className="h-full rounded-pill bg-primary"
                    style={{ width: `${item.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Department-Level Summary</CardTitle>
                <CardDescription>
                  Sample workload split across the 6 planned campus departments.
                </CardDescription>
              </div>
              <Link
                href="/management/departments"
                className="inline-flex h-8 items-center justify-center rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                All Departments
              </Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {departments.map((dept) => (
              <div
                key={dept.name}
                className="flex flex-col gap-2 rounded-lg border border-border bg-surface-muted/40 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-small font-semibold text-foreground">{dept.name}</p>
                  <p className="truncate text-caption text-muted-foreground">
                    {dept.targetWindowLabel}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Badge variant={dept.openCount > 0 ? "warning" : "neutral"}>
                    {dept.openCount} Open
                  </Badge>
                  <Badge variant="success">{dept.resolvedCount} Resolved</Badge>
                  <Badge variant="neutral">{dept.totalIssues} Total</Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Recent Issues + Activity */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <SectionHeading
            title="Recent Sample Issue Reports"
            description="Latest illustrative campus reports awaiting review or active resolution."
            actions={
              <Link
                href="/management/issues"
                className="inline-flex h-9 items-center justify-center rounded-md border border-border-strong bg-surface px-3.5 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Manage All Issues
              </Link>
            }
          />

          {/* Desktop Table */}
          <Card padding="none" className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <caption className="sr-only">
                  Recent sample campus issue reports
                </caption>
                <thead>
                  <tr className="border-b border-border bg-surface-muted/60 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                    <th scope="col" className="px-4 py-3">Ticket ID</th>
                    <th scope="col" className="px-4 py-3">Issue Title</th>
                    <th scope="col" className="px-4 py-3">Department</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Priority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-small">
                  {recentIssues.map((issue) => (
                    <tr key={issue.ticketId} className="hover:bg-surface-muted/40">
                      <td className="px-4 py-3 font-mono text-caption font-semibold text-foreground whitespace-nowrap">
                        {issue.ticketId}
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">
                        {issue.title}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {issue.department}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <IssueStatusBadge status={issue.status} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <IssuePriorityBadge priority={issue.priority} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Tablet & Mobile Card Stack */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
            {recentIssues.map((issue) => (
              <Card key={issue.ticketId} padding="sm" className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-caption font-semibold text-primary">
                    {issue.ticketId}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <IssueStatusBadge status={issue.status} />
                    <IssuePriorityBadge priority={issue.priority} />
                  </div>
                </div>
                <p className="text-small font-semibold text-foreground">{issue.title}</p>
                <p className="text-caption text-muted-foreground">
                  {issue.department} · {issue.location}
                </p>
              </Card>
            ))}
          </div>
        </div>

        <Card className="xl:col-span-4">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Recent Activity</CardTitle>
              <Badge variant="neutral">Illustrative</Badge>
            </div>
            <CardDescription>
              Sample triage and department routing updates.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {MANAGEMENT_ACTIVITY_FEED.map((item) => (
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
      </div>
    </div>
  );
}
