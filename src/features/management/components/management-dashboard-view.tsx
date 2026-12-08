import Link from "next/link";
import { IssuePriorityBadge, IssueStatusBadge } from "@/components/shared/issue-badges";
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
import type { DatabaseUserRole } from "@/types/database";
import {
  computeLiveDepartmentSummaries,
  computeLiveManagementStats,
  computeLiveStatusDistribution,
  formatManagementDate,
} from "../format";
import type {
  ManagementDepartmentOption,
  ManagementIssueRecord,
} from "../types";
import { ManagementErrorCard } from "./management-error-card";

export interface ManagementDashboardViewProps {
  actorName?: string;
  role?: Extract<DatabaseUserRole, "admin" | "department_staff">;
  staffDepartmentName?: string | null;
  issues?: readonly ManagementIssueRecord[];
  allDepartments?: readonly ManagementDepartmentOption[];
  loadError?: string;
  isSupabaseConfigured?: boolean;
  isSampleMode?: boolean;
}

export function ManagementDashboardView({
  actorName,
  role = "department_staff",
  staffDepartmentName = null,
  issues = [],
  allDepartments = [],
  loadError,
  isSupabaseConfigured = true,
  isSampleMode = false,
}: ManagementDashboardViewProps) {
  const isAdmin = role === "admin";
  const stats = computeLiveManagementStats(issues);
  const statusDistribution = computeLiveStatusDistribution(issues);
  const departments = computeLiveDepartmentSummaries(allDepartments, issues);
  const recentIssues = issues.slice(0, 4);

  return (
    <div className="space-y-6">
      {isSampleMode ? (
        <div
          role="note"
          className="rounded-lg border border-info/30 bg-info-soft/75 px-4 py-3 text-caption text-foreground"
        >
          <span className="font-semibold">Sample Data Preview (Read-Only):</span>{" "}
          Exploring the Management Dashboard with illustrative campus issues and departments. Real campus data and write controls remain protected.
        </div>
      ) : null}

      {!isSupabaseConfigured ? (
        <div
          role="status"
          className="rounded-lg border border-warning/35 bg-warning-soft/60 px-4 py-3 text-caption text-foreground"
        >
          <span className="font-semibold">Supabase environment not configured:</span>{" "}
          Management metrics and assignment queues require{" "}
          <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
        </div>
      ) : null}

      {loadError && isSupabaseConfigured ? (
        <ManagementErrorCard
          title="Unable to load management dashboard"
          message={loadError}
        />
      ) : null}

      {/* Welcome & Shortcuts */}
      <Card>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isAdmin ? "info" : "neutral"} dot>
                {isAdmin
                  ? "Administrator Portal"
                  : `Department Staff · ${staffDepartmentName ?? "Assigned Department"}`}
              </Badge>
              <Badge variant={isSampleMode ? "warning" : "neutral"}>
                {isSampleMode
                  ? "Sample Data (Read-Only)"
                  : isSupabaseConfigured && !loadError
                    ? "Live Database"
                    : "Unavailable"}
              </Badge>
            </div>
            <h2 className="text-h1 text-foreground">
              Welcome{actorName ? `, ${actorName}` : ""}
            </h2>
            <p className="max-w-2xl text-body text-muted-foreground">
              {isAdmin
                ? "Monitor campus-wide issue queues, route unassigned complaints to active departments, and oversee resolution workloads."
                : "Monitor campus complaints assigned to your department and inspect ticket details in your scoped queue."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isAdmin ? (
              <Link
                href="/management/issues?assignment=unassigned"
                className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-small font-medium text-primary-foreground shadow-card transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Assign Complaints ({stats.unassigned})
              </Link>
            ) : null}
            <Link
              href="/management/issues"
              className="inline-flex h-10 items-center justify-center rounded-md border border-border-strong bg-surface px-3.5 text-small font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Manage Issues
            </Link>
            <Link
              href="/management/departments"
              className="inline-flex h-10 items-center justify-center rounded-md border border-border-strong bg-surface px-3.5 text-small font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Departments
            </Link>
          </div>
        </div>
      </Card>

      {/* Overview Metric Cards */}
      <section aria-labelledby="mgmt-overview-heading" className="space-y-4">
        <SectionHeading
          id="mgmt-overview-heading"
          title="Campus Issue Overview"
          description={
            !isSupabaseConfigured || loadError
              ? "Live queue metrics will display once database connectivity is restored."
              : `Breakdown across ${stats.total} visible issue${stats.total === 1 ? "" : "s"}: ${stats.submitted} Submitted, ${stats.underReview} Under Review, ${stats.assigned} Assigned, ${stats.inProgress} In Progress, ${stats.resolved} Resolved, and ${stats.rejected} Rejected.`
          }
          actions={
            <Badge variant="neutral">
              {isSupabaseConfigured && !loadError ? "Live Counts" : "Unavailable"}
            </Badge>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card padding="sm">
            <p className="text-label text-muted-foreground">Total Visible Issues</p>
            <p className="mt-2 text-h1 font-bold text-foreground">{stats.total}</p>
            <p className="mt-1 text-caption text-muted-foreground">
              {isAdmin
                ? `${stats.withDepartment} assigned · ${stats.unassigned} unassigned`
                : "Scoped to your assigned department"}
            </p>
          </Card>

          <Card padding="sm">
            <p className="text-label text-muted-foreground">
              {isAdmin ? "Awaiting Assignment" : "Open Queue Issues"}
            </p>
            <p className="mt-2 text-h1 font-bold text-warning">
              {isAdmin ? stats.unassigned : stats.open}
            </p>
            <p className="mt-1 text-caption text-muted-foreground">
              {isAdmin
                ? "Complaints needing a responsible department"
                : "Submitted, under review, assigned, or active"}
            </p>
          </Card>

          <Card padding="sm">
            <p className="text-label text-muted-foreground">
              Critical / High Priority
            </p>
            <p className="mt-2 text-h1 font-bold text-danger">
              {stats.criticalOrHigh}
            </p>
            <p className="mt-1 text-caption text-muted-foreground">
              Open high-urgency complaints
            </p>
          </Card>

          <Card padding="sm">
            <p className="text-label text-muted-foreground">Resolved Issues</p>
            <p className="mt-2 text-h1 font-bold text-success">
              {stats.resolved}
            </p>
            <p className="mt-1 text-caption text-muted-foreground">
              Completed resolutions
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
              <Badge variant="neutral">Live Breakdown</Badge>
            </div>
            <CardDescription>
              Proportional distribution across {stats.total} visible complaint
              {stats.total === 1 ? "" : "s"}.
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
                  aria-label={`${item.label} status share`}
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
                <CardTitle>Department Workload Summary</CardTitle>
                <CardDescription>
                  {isAdmin
                    ? "Live assigned complaint counts across campus departments."
                    : "Your department's live ticket queue metrics."}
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
            {departments.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-surface-muted/40 p-4 text-small text-muted-foreground">
                No department records available for your scope yet.
              </p>
            ) : (
              departments.map((dept) => (
                <div
                  key={dept.id}
                  className="flex flex-col gap-2 rounded-lg border border-border bg-surface-muted/40 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-small font-semibold text-foreground">
                        {dept.name}
                      </p>
                      <Badge variant="neutral" className="font-mono">
                        {dept.code}
                      </Badge>
                    </div>
                    <p className="truncate text-caption text-muted-foreground">
                      {dept.description ?? "Campus department unit"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Badge variant={dept.openCount > 0 ? "warning" : "neutral"}>
                      {dept.openCount} Open
                    </Badge>
                    <Badge variant="success">
                      {dept.resolvedCount} Resolved
                    </Badge>
                    <Badge variant="neutral">{dept.totalIssues} Total</Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Issues */}
      <section aria-labelledby="mgmt-recent-issues-heading" className="space-y-4">
        <SectionHeading
          id="mgmt-recent-issues-heading"
          title="Recent Campus Complaints"
          description="Latest visible complaints with current department assignment status."
          actions={
            <Link
              href="/management/issues"
              className="inline-flex h-9 items-center justify-center rounded-md border border-border-strong bg-surface px-3.5 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Open Issues Queue
            </Link>
          }
        />

        {recentIssues.length === 0 ? (
          <EmptyState
            title="No complaints recorded yet"
            description="Submitted student complaints visible to your role will appear here."
          />
        ) : (
          <>
            <Card padding="none" className="hidden lg:block overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <caption className="sr-only">
                    Recent campus issue reports
                  </caption>
                  <thead>
                    <tr className="border-b border-border bg-surface-muted/60 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                      <th scope="col" className="px-4 py-3">Ticket ID</th>
                      <th scope="col" className="px-4 py-3">Issue Title</th>
                      <th scope="col" className="px-4 py-3">Department</th>
                      <th scope="col" className="px-4 py-3">Submitted</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="px-4 py-3">Priority</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-small">
                    {recentIssues.map((issue) => (
                      <tr key={issue.id} className="hover:bg-surface-muted/40">
                        <td className="px-4 py-3 font-mono text-caption font-semibold text-foreground whitespace-nowrap">
                          {issue.ticketNumber}
                        </td>
                        <td className="px-4 py-3 font-medium text-foreground">
                          <Link
                            href="/management/issues"
                            className="hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
                          >
                            {issue.title}
                          </Link>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {issue.departmentId === null ? (
                            <Badge variant="warning" dot>
                              Unassigned
                            </Badge>
                          ) : (
                            <Badge variant="neutral">
                              {issue.departmentName ?? "Assigned"}
                              {issue.departmentCode
                                ? ` (${issue.departmentCode})`
                                : ""}
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-caption text-muted-foreground whitespace-nowrap">
                          {formatManagementDate(issue.createdAt)}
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

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
              {recentIssues.map((issue) => (
                <Card key={issue.id} padding="sm" className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-caption font-semibold text-primary">
                      {issue.ticketNumber}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <IssueStatusBadge status={issue.status} />
                      <IssuePriorityBadge priority={issue.priority} />
                    </div>
                  </div>
                  <p className="text-small font-semibold text-foreground">
                    {issue.title}
                  </p>
                  <p className="text-caption text-muted-foreground">
                    {issue.departmentName ?? "Unassigned"} · {issue.location}
                  </p>
                </Card>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
