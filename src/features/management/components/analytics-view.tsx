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
  MANAGEMENT_SAMPLE_ISSUES,
  SAMPLE_ISSUE_TREND_SERIES,
  getCategoryDistribution,
  getDepartmentSummaries,
  getPriorityDistribution,
  getStatusDistribution,
} from "../data/sample-data";
import type { DistributionBarItem } from "../types";

const STATUS_BAR_COLOR: Record<string, string> = {
  submitted: "bg-info",
  under_review: "bg-warning",
  assigned: "bg-primary",
  in_progress: "bg-secondary",
  resolved: "bg-success",
  rejected: "bg-danger",
};

const PRIORITY_BAR_COLOR: Record<string, string> = {
  low: "bg-info",
  medium: "bg-warning",
  high: "bg-danger",
  critical: "bg-danger",
};

function DistributionCard({
  title,
  description,
  items,
  colorForKey,
}: {
  title: string;
  description: string;
  items: readonly DistributionBarItem[];
  colorForKey: (key: string) => string;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{title}</CardTitle>
          <Badge variant="neutral">Sample Share</Badge>
        </div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3.5">
        {items.map((item) => (
          <div key={item.key} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-small">
              <span className="font-medium text-foreground">{item.label}</span>
              <span className="text-caption text-muted-foreground">
                {item.count} ({item.percentage}%)
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={`${item.label} proportion`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={item.percentage}
              className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted"
            >
              <div
                className={`h-full rounded-full ${colorForKey(item.key)}`}
                style={{ width: `${item.percentage}%` }}
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function AnalyticsView() {
  const statusDistribution = getStatusDistribution(MANAGEMENT_SAMPLE_ISSUES);
  const priorityDistribution = getPriorityDistribution(MANAGEMENT_SAMPLE_ISSUES);
  const categoryDistribution = getCategoryDistribution(MANAGEMENT_SAMPLE_ISSUES);
  const departmentSummaries = getDepartmentSummaries(MANAGEMENT_SAMPLE_ISSUES);

  const maxTrendValue = Math.max(
    ...SAMPLE_ISSUE_TREND_SERIES.map((point) => Math.max(point.reported, point.resolved)),
    10,
  );
  const chartHeight = 160;
  const chartBaselineY = 186;
  const groupSpacing = 96;
  const firstGroupX = 52;

  return (
    <div className="space-y-6">
      <PreviewModeBanner message={MANAGEMENT_PORTAL_PREVIEW_NOTICE} />

      <SectionHeading
        title="Illustrative Campus Issue Analytics"
        description="Placeholder visualizations derived strictly from the 9-record sample dataset and a 6-period illustrative trend series."
        actions={<Badge variant="warning">Illustrative Charts Only</Badge>}
      />

      {/* 1. Trend Chart */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Sample Reported vs. Resolved Trend</CardTitle>
              <CardDescription>
                Six-period placeholder comparison showing illustrative intake vs. closed volume.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-caption text-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-primary" aria-hidden="true" />
                Reported (Sample)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-success" aria-hidden="true" />
                Resolved (Sample)
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="w-full overflow-hidden rounded-lg border border-border bg-surface-muted/50 p-3">
            <svg
              viewBox="0 0 640 220"
              role="img"
              aria-label="Illustrative bar chart comparing sample reported issues and sample resolved issues across six periods"
              className="h-auto w-full"
            >
              <title>Sample Reported vs. Resolved Trend</title>
              {[0, 0.5, 1].map((ratio) => {
                const y = Math.round(chartBaselineY - ratio * chartHeight);
                const tickValue = Math.round(ratio * maxTrendValue);
                return (
                  <g key={ratio}>
                    <line
                      x1={32}
                      y1={y}
                      x2={620}
                      y2={y}
                      stroke="currentColor"
                      className="text-border"
                      strokeDasharray={ratio === 0 ? undefined : "4 4"}
                    />
                    <text
                      x={24}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-muted-foreground text-[11px]"
                    >
                      {tickValue}
                    </text>
                  </g>
                );
              })}

              {SAMPLE_ISSUE_TREND_SERIES.map((point, index) => {
                const baseX = firstGroupX + index * groupSpacing;
                const reportedHeight = Math.round((point.reported / maxTrendValue) * chartHeight);
                const resolvedHeight = Math.round((point.resolved / maxTrendValue) * chartHeight);
                const reportedY = chartBaselineY - reportedHeight;
                const resolvedY = chartBaselineY - resolvedHeight;

                return (
                  <g key={point.period}>
                    <rect
                      x={baseX}
                      y={reportedY}
                      width={24}
                      height={reportedHeight}
                      rx={4}
                      className="fill-primary"
                    />
                    <text
                      x={baseX + 12}
                      y={reportedY - 5}
                      textAnchor="middle"
                      className="fill-foreground text-[11px] font-medium"
                    >
                      {point.reported}
                    </text>

                    <rect
                      x={baseX + 30}
                      y={resolvedY}
                      width={24}
                      height={resolvedHeight}
                      rx={4}
                      className="fill-success"
                    />
                    <text
                      x={baseX + 42}
                      y={resolvedY - 5}
                      textAnchor="middle"
                      className="fill-foreground text-[11px] font-medium"
                    >
                      {point.resolved}
                    </text>

                    <text
                      x={baseX + 27}
                      y={206}
                      textAnchor="middle"
                      className="fill-muted-foreground text-[11px]"
                    >
                      {point.period}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {SAMPLE_ISSUE_TREND_SERIES.map((point) => (
              <div
                key={point.period}
                className="rounded-md border border-border bg-surface-muted px-3 py-2 text-caption"
              >
                <p className="font-semibold text-foreground">{point.period}</p>
                <p className="text-muted-foreground">
                  {point.reported} reported · {point.resolved} resolved
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 2 & 3. Status & Priority Distributions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <DistributionCard
          title="Sample Status Distribution"
          description="Counts and proportions across all 6 workflow statuses in the sample queue."
          items={statusDistribution}
          colorForKey={(key) => STATUS_BAR_COLOR[key] ?? "bg-primary"}
        />

        <DistributionCard
          title="Sample Priority Distribution"
          description="Urgency breakdown across Low, Medium, High, and Critical sample tickets."
          items={priorityDistribution}
          colorForKey={(key) => PRIORITY_BAR_COLOR[key] ?? "bg-primary"}
        />
      </div>

      {/* 4 & 5. Category Distribution & Department Comparisons */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <DistributionCard
          title="Sample Category Distribution"
          description="Volume across all 8 campus issue categories in the illustrative set."
          items={categoryDistribution}
          colorForKey={() => "bg-secondary"}
        />

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Department Open vs. Closed Comparison</CardTitle>
              <Badge variant="neutral">6 Departments</Badge>
            </div>
            <CardDescription>
              Side-by-side illustrative comparison of open items versus closed items per department.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-4 text-caption text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-warning" aria-hidden="true" />
                Open
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-success" aria-hidden="true" />
                Closed (Resolved / Rejected)
              </span>
            </div>

            {departmentSummaries.map((dept) => {
              const closedCount = dept.totalIssues - dept.openCount;
              const openPercent =
                dept.totalIssues === 0
                  ? 0
                  : Math.round((dept.openCount / dept.totalIssues) * 100);
              const closedPercent =
                dept.totalIssues === 0 ? 0 : 100 - openPercent;

              return (
                <div key={dept.name} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-small">
                    <span className="font-medium text-foreground">{dept.name}</span>
                    <span className="text-caption text-muted-foreground">
                      {dept.openCount} open · {closedCount} closed ({dept.totalIssues} total)
                    </span>
                  </div>
                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface-muted">
                    {openPercent > 0 ? (
                      <div
                        className="h-full bg-warning"
                        style={{ width: `${openPercent}%` }}
                        title={`${dept.name}: ${dept.openCount} open`}
                      />
                    ) : null}
                    {closedPercent > 0 ? (
                      <div
                        className="h-full bg-success"
                        style={{ width: `${closedPercent}%` }}
                        title={`${dept.name}: ${closedCount} closed`}
                      />
                    ) : null}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
