"use client";

import { useState } from "react";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingIndicator,
  SectionHeading,
} from "@/components/ui";
import {
  ANALYTICS_DATE_RANGE_LABELS,
  ANALYTICS_DATE_RANGES,
  type AnalyticsDateRange,
  type AnalyticsDistributionItem,
  type ManagementAnalyticsPayload,
} from "@/lib/analytics/analytics-schema";
import { cn } from "@/lib/utils";
import { getManagementAnalyticsAction } from "../actions";
import { getSamplePortalAnalyticsPayload } from "../data/portal-sample-fixtures";
import { formatManagementDateTime } from "../format";
import { ManagementErrorCard } from "./management-error-card";

const STATUS_BAR_COLOR: Readonly<Record<string, string>> = {
  submitted: "bg-info",
  under_review: "bg-warning",
  assigned: "bg-primary",
  in_progress: "bg-secondary",
  resolved: "bg-success",
  rejected: "bg-danger",
};

const PRIORITY_BAR_COLOR: Readonly<Record<string, string>> = {
  low: "bg-info",
  medium: "bg-warning",
  high: "bg-danger",
  critical: "bg-danger",
};

export interface AnalyticsViewProps {
  readonly initialAnalytics?: ManagementAnalyticsPayload;
  readonly actorName?: string;
  readonly loadError?: string;
  readonly isSupabaseConfigured?: boolean;
  readonly isSampleMode?: boolean;
}

function formatDurationHours(hours: number | null): string {
  if (hours === null) {
    return "Unavailable";
  }
  if (hours < 24) {
    return `${hours}h`;
  }
  const days = Math.round((hours / 24) * 10) / 10;
  return `${days}d (${hours}h)`;
}

function KpiCard({
  label,
  value,
  hint,
  badge,
}: {
  readonly label: string;
  readonly value: string | number;
  readonly hint: string;
  readonly badge?: { readonly label: string; readonly variant: "info" | "warning" | "danger" | "neutral" | "success" };
}) {
  return (
    <Card padding="md">
      <div className="flex items-start justify-between gap-2">
        <p className="text-caption font-medium text-muted-foreground">{label}</p>
        {badge ? (
          <Badge variant={badge.variant} size="sm">
            {badge.label}
          </Badge>
        ) : null}
      </div>
      <p className="mt-2 text-h1 font-semibold tracking-tight text-foreground">
        {value}
      </p>
      <p className="mt-1 text-caption text-muted-foreground">{hint}</p>
    </Card>
  );
}

function AnalyticsDistributionCard({
  title,
  description,
  items,
  isCompleteDataset,
  colorForKey,
}: {
  readonly title: string;
  readonly description: string;
  readonly items: readonly AnalyticsDistributionItem[];
  readonly isCompleteDataset: boolean;
  readonly colorForKey: (key: string) => string;
}) {
  const maxCount = Math.max(...items.map((i) => i.count), 1);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{title}</CardTitle>
          <Badge variant={isCompleteDataset ? "neutral" : "warning"}>
            {isCompleteDataset ? "Calculated Counts" : "% Withheld (Truncated)"}
          </Badge>
        </div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3.5">
        {items.length === 0 ? (
          <p className="text-caption text-muted-foreground">
            No records available in this dimension for the selected range.
          </p>
        ) : (
          items.map((item) => {
            const barWidth =
              item.percentage !== null
                ? item.percentage
                : Math.round((item.count / maxCount) * 100);

            return (
              <div key={item.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-small">
                  <span className="font-medium text-foreground">
                    {item.label}
                  </span>
                  <span className="text-caption text-muted-foreground">
                    {item.count}
                    {item.percentage !== null ? ` (${item.percentage}%)` : ""}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${item.label} count ${item.count}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={barWidth}
                  className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted"
                >
                  <div
                    className={`h-full rounded-full ${colorForKey(item.key)}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

export function AnalyticsView({
  initialAnalytics,
  actorName,
  loadError,
  isSupabaseConfigured = true,
  isSampleMode = false,
}: AnalyticsViewProps) {
  const [analytics, setAnalytics] = useState<
    ManagementAnalyticsPayload | undefined
  >(initialAnalytics);
  const [selectedRange, setSelectedRange] = useState<AnalyticsDateRange>(
    initialAnalytics?.metadata.dateRange ?? "30d",
  );
  const [isLoading, setIsLoading] = useState(false);
  const [filterError, setFilterError] = useState<string | undefined>(loadError);

  async function handleRangeChange(nextRange: AnalyticsDateRange) {
    if (isSampleMode) {
      setSelectedRange(nextRange);
      setFilterError(undefined);
      setAnalytics(getSamplePortalAnalyticsPayload(nextRange));
      return;
    }

    if (isLoading || !isSupabaseConfigured) {
      return;
    }

    setSelectedRange(nextRange);
    setFilterError(undefined);
    setIsLoading(true);

    try {
      const result = await getManagementAnalyticsAction({ dateRange: nextRange });
      if (!result.ok) {
        setFilterError(result.message);
        return;
      }
      setAnalytics(result.analytics);

      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("range", nextRange);
        window.history.replaceState(null, "", url.toString());
      }
    } catch {
      setFilterError(
        "Unable to refresh analytics for the selected date range. Please try again.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="space-y-6">
        <SectionHeading
          title="Management Analytics Dashboard"
          description="Live database analytics require configured Supabase environment credentials."
          actions={<Badge variant="warning">Unconfigured</Badge>}
        />
        <EmptyState
          title="Analytics service unconfigured"
          description="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to load role-scoped campus analytics from PostgreSQL."
        />
      </div>
    );
  }

  if (loadError && !analytics) {
    return (
      <div className="space-y-6">
        <SectionHeading
          title="Management Analytics Dashboard"
          description="Role-scoped real-time campus complaint intelligence and resolution metrics."
        />
        <ManagementErrorCard
          title="Unable to load management analytics"
          message={loadError}
        />
      </div>
    );
  }

  const metadata = analytics?.metadata;
  const summary = analytics?.summary;
  const isAdmin = metadata?.scopeRole === "admin";
  const isCompleteDataset = metadata?.isCompleteDataset ?? true;

  const trendPoints = analytics?.submissionTrend ?? [];
  const visibleTrendPoints = trendPoints.slice(-30);
  const maxSubmissionValue = Math.max(
    ...visibleTrendPoints.map((p) => p.count),
    1,
  );
  const chartWidth = Math.max(640, visibleTrendPoints.length * 42 + 64);
  const chartHeight = 160;
  const chartBaselineY = 186;

  return (
    <div className="space-y-6">
      {/* Header & Date-Range Controls */}
      <Card>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {isSampleMode ? (
                <Badge variant="warning" dot>
                  Sample Data (Read-Only)
                </Badge>
              ) : null}
              <Badge variant={isAdmin ? "info" : "neutral"} dot>
                {isAdmin
                  ? "Administrator · Campus-Wide"
                  : `Department Staff · ${metadata?.scopedDepartmentName ?? "Assigned Department"}`}
              </Badge>
              <Badge variant={isCompleteDataset ? "success" : "warning"}>
                {isCompleteDataset
                  ? "Complete Dataset"
                  : `Partial Dataset (Capped at ${metadata?.dbMaxLimit ?? 5000})`}
              </Badge>
              {metadata ? (
                <Badge variant="neutral">Timezone: {metadata.timezone}</Badge>
              ) : null}
            </div>
            <h2 className="text-h1 text-foreground">
              Management Analytics Dashboard
            </h2>
            <p className="text-body text-muted-foreground">
              {isSampleMode
                ? `Sample analytics preview computed strictly from isolated read-only fixtures${actorName ? ` · Viewing as ${actorName}` : ""}.`
                : `Real-time, strictly read-only metrics computed from live PostgreSQL complaint records${actorName ? ` · Signed in as ${actorName}` : ""}.`}
            </p>
            {metadata ? (
              <p className="text-caption text-muted-foreground">
                Scope: {metadata.dateRangeLabel} · Last updated{" "}
                {formatManagementDateTime(metadata.generatedAt)}
              </p>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="Analytics date range filter"
            className="flex flex-wrap items-center gap-2"
          >
            {ANALYTICS_DATE_RANGES.map((rangeKey) => {
              const active = selectedRange === rangeKey;
              return (
                <button
                  key={rangeKey}
                  type="button"
                  disabled={isLoading}
                  aria-pressed={active}
                  onClick={() => void handleRangeChange(rangeKey)}
                  className={cn(
                    "min-h-10 rounded-md border px-3.5 py-2 text-small font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer disabled:opacity-50",
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-card"
                      : "border-border-strong bg-surface text-foreground hover:bg-surface-muted",
                  )}
                >
                  {ANALYTICS_DATE_RANGE_LABELS[rangeKey]}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-border bg-surface p-6">
          <LoadingIndicator
            size="sm"
            label={`Refreshing ${ANALYTICS_DATE_RANGE_LABELS[selectedRange]} analytics...`}
          />
        </div>
      ) : null}

      {filterError ? (
        <ManagementErrorCard
          title="Analytics update issue"
          message={filterError}
        />
      ) : null}

      {/* Data Quality Warnings */}
      {metadata &&
      (metadata.warnings.length > 0 ||
        metadata.unavailableMetrics.length > 0) ? (
        <Card className="border-warning/40 bg-warning-soft/40">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>Data Quality & Completeness Notices</CardTitle>
              <Badge variant="warning">Transparency Notice</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-1.5 text-caption text-foreground">
            {metadata.warnings.map((warning, idx) => (
              <p key={idx}>• {warning}</p>
            ))}
            {metadata.unavailableMetrics.length > 0 ? (
              <p>
                • Unavailable metrics in current selection:{" "}
                {metadata.unavailableMetrics.join(", ")} (requires valid resolved
                timestamps).
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {analytics && summary && summary.totalComplaints === 0 ? (
        <EmptyState
          title={`No complaints found for ${analytics.metadata.dateRangeLabel}`}
          description="Try widening the date range selector above (for example, Last 90 days or All time) to inspect historical complaint metrics."
        />
      ) : null}

      {analytics && summary && summary.totalComplaints > 0 ? (
        <>
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <KpiCard
              label="Total Complaints"
              value={summary.totalComplaints}
              hint={metadata?.dateRangeLabel ?? "Selected range"}
              badge={
                !isCompleteDataset
                  ? { label: "Capped", variant: "warning" }
                  : undefined
              }
            />
            <KpiCard
              label="Unresolved"
              value={summary.unresolvedComplaints}
              hint="Excludes resolved & rejected"
              badge={{ label: "Active", variant: "warning" }}
            />
            <KpiCard
              label="Resolved"
              value={summary.resolvedComplaints}
              hint={`${summary.rejectedComplaints} rejected (not counted)`}
              badge={{ label: "Resolved", variant: "success" }}
            />
            <KpiCard
              label="Critical Priority"
              value={summary.criticalComplaints}
              hint="Stored critical severity"
              badge={{ label: "Critical", variant: "danger" }}
            />
            <KpiCard
              label="High Priority"
              value={summary.highPriorityComplaints}
              hint="Stored high severity"
              badge={{ label: "High", variant: "danger" }}
            />
            <KpiCard
              label="Avg Resolution Time"
              value={formatDurationHours(summary.averageResolutionHours)}
              hint={
                analytics.resolutionPerformance.validTimedCount > 0
                  ? `Across ${analytics.resolutionPerformance.validTimedCount} valid resolved ticket(s)`
                  : "No valid resolved_at timestamps"
              }
              badge={{
                label:
                  summary.averageResolutionHours === null
                    ? "Unavailable"
                    : "SLA",
                variant:
                  summary.averageResolutionHours === null ? "neutral" : "info",
              }}
            />
          </div>

          {/* Submission Trend Chart */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>Complaint Submission Trend (UTC Daily Buckets)</CardTitle>
                  <CardDescription>
                    Actual daily database submissions grouped by UTC calendar
                    date without synthetic zero-filled activity.
                    {trendPoints.length > visibleTrendPoints.length
                      ? ` Showing latest ${visibleTrendPoints.length} active days of ${trendPoints.length}.`
                      : ""}
                  </CardDescription>
                </div>
                <Badge variant="info">
                  {trendPoints.length} Active Day(s)
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {visibleTrendPoints.length === 0 ? (
                <p className="text-caption text-muted-foreground">
                  No valid submission dates recorded in this window.
                </p>
              ) : (
                <>
                  <div className="w-full overflow-x-auto rounded-lg border border-border bg-surface-muted/50 p-3">
                    <svg
                      viewBox={`0 0 ${chartWidth} 220`}
                      role="img"
                      aria-label={`Daily complaint submissions trend for ${analytics.metadata.dateRangeLabel}`}
                      className="h-auto min-w-[540px] w-full"
                    >
                      <title>Daily Complaint Submission Trend</title>
                      {[0, 0.5, 1].map((ratio) => {
                        const y = Math.round(
                          chartBaselineY - ratio * chartHeight,
                        );
                        const tickValue = Math.round(ratio * maxSubmissionValue);
                        return (
                          <g key={ratio}>
                            <line
                              x1={38}
                              y1={y}
                              x2={chartWidth - 16}
                              y2={y}
                              stroke="currentColor"
                              className="text-border"
                              strokeDasharray={ratio === 0 ? undefined : "4 4"}
                            />
                            <text
                              x={30}
                              y={y + 4}
                              textAnchor="end"
                              className="fill-muted-foreground text-[11px]"
                            >
                              {tickValue}
                            </text>
                          </g>
                        );
                      })}

                      {visibleTrendPoints.map((point, index) => {
                        const slotWidth =
                          (chartWidth - 64) / visibleTrendPoints.length;
                        const barWidth = Math.min(28, Math.max(12, slotWidth * 0.55));
                        const barX =
                          48 + index * slotWidth + (slotWidth - barWidth) / 2;
                        const barHeight = Math.max(
                          4,
                          Math.round(
                            (point.count / maxSubmissionValue) * chartHeight,
                          ),
                        );
                        const barY = chartBaselineY - barHeight;

                        return (
                          <g key={point.date}>
                            <rect
                              x={barX}
                              y={barY}
                              width={barWidth}
                              height={barHeight}
                              rx={4}
                              className="fill-primary"
                            />
                            <text
                              x={barX + barWidth / 2}
                              y={barY - 5}
                              textAnchor="middle"
                              className="fill-foreground text-[11px] font-medium"
                            >
                              {point.count}
                            </text>
                            <text
                              x={barX + barWidth / 2}
                              y={206}
                              textAnchor="middle"
                              className="fill-muted-foreground text-[10px]"
                            >
                              {point.label}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                    {visibleTrendPoints.slice(-6).map((point) => (
                      <div
                        key={point.date}
                        className="rounded-md border border-border bg-surface-muted px-3 py-2 text-caption"
                      >
                        <p className="font-semibold text-foreground">
                          {point.date}
                        </p>
                        <p className="text-muted-foreground">
                          {point.count} complaint(s)
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Status & Priority Distributions */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <AnalyticsDistributionCard
              title="Complaint Status Distribution"
              description="Live counts across all six workflow states."
              items={analytics.statusDistribution}
              isCompleteDataset={isCompleteDataset}
              colorForKey={(key) => STATUS_BAR_COLOR[key] ?? "bg-primary"}
            />

            <AnalyticsDistributionCard
              title="Complaint Priority Distribution"
              description="Stored Low, Medium, High, and Critical complaint severity levels."
              items={analytics.priorityDistribution}
              isCompleteDataset={isCompleteDataset}
              colorForKey={(key) => PRIORITY_BAR_COLOR[key] ?? "bg-primary"}
            />
          </div>

          {/* Category Distribution & Department Workload */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <AnalyticsDistributionCard
              title="Category Distribution"
              description="All complaint categories present in retrieved database records."
              items={analytics.categoryDistribution}
              isCompleteDataset={isCompleteDataset}
              colorForKey={() => "bg-secondary"}
            />

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>
                    {isAdmin
                      ? "Department Workload Comparison"
                      : "Your Assigned Department Workload"}
                  </CardTitle>
                  <Badge variant={isAdmin ? "info" : "neutral"}>
                    {isAdmin
                      ? isCompleteDataset
                        ? `${analytics.departmentWorkload.length} Department(s)`
                        : "Rankings Suppressed (Incomplete)"
                      : "Scoped View"}
                  </Badge>
                </div>
                <CardDescription>
                  {isAdmin
                    ? "Total assigned, unresolved, resolved, and critical complaints per campus department."
                    : "Strictly scoped to complaints assigned to your department."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {isAdmin && summary.unassignedComplaints > 0 ? (
                  <p className="rounded-md border border-border bg-surface-muted px-3 py-2 text-caption text-muted-foreground">
                    Unassigned campus complaints in selection:{" "}
                    <span className="font-semibold text-foreground">
                      {summary.unassignedComplaints}
                    </span>
                  </p>
                ) : null}

                {analytics.departmentWorkload.length === 0 ? (
                  <p className="text-caption text-muted-foreground">
                    No department workload records available for this selection.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {analytics.departmentWorkload.map((dept) => (
                      <div
                        key={dept.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-3.5 py-2.5 text-small"
                      >
                        <div>
                          <p className="font-medium text-foreground">
                            {dept.name}{" "}
                            <span className="text-caption text-muted-foreground">
                              ({dept.code})
                            </span>
                          </p>
                          <p className="text-caption text-muted-foreground">
                            {dept.totalAssigned} assigned · {dept.resolved}{" "}
                            resolved
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="warning">
                            {dept.unresolved} Unresolved
                          </Badge>
                          {dept.criticalCount > 0 ? (
                            <Badge variant="danger">
                              {dept.criticalCount} Critical
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Resolution Performance & Aging Unresolved */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>Resolution Performance</CardTitle>
                  <Badge variant="info">
                    {analytics.resolutionPerformance.resolvedCount} Resolved
                  </Badge>
                </div>
                <CardDescription>
                  Elapsed time measured strictly between created_at and valid
                  resolved_at timestamps (updated_at is never treated as
                  resolution).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border bg-surface-muted/50 p-3">
                    <p className="text-caption text-muted-foreground">
                      Average Resolution Time
                    </p>
                    <p className="mt-1 text-h2 font-semibold text-foreground">
                      {formatDurationHours(
                        analytics.resolutionPerformance.averageResolutionHours,
                      )}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-muted/50 p-3">
                    <p className="text-caption text-muted-foreground">
                      Valid Timed Resolutions
                    </p>
                    <p className="mt-1 text-h2 font-semibold text-foreground">
                      {analytics.resolutionPerformance.validTimedCount} /{" "}
                      {analytics.resolutionPerformance.resolvedCount}
                    </p>
                  </div>
                </div>

                {analytics.resolutionPerformance.excludedInvalidResolvedCount >
                0 ? (
                  <p className="rounded-md border border-warning/35 bg-warning-soft/50 px-3 py-2 text-caption text-foreground">
                    Excluded{" "}
                    {
                      analytics.resolutionPerformance
                        .excludedInvalidResolvedCount
                    }{" "}
                    resolved complaint(s) lacking valid resolved_at timestamps.
                  </p>
                ) : null}

                {analytics.resolutionPerformance.trend.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-caption font-semibold text-foreground">
                      Recent Daily Resolution Velocity (UTC)
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {analytics.resolutionPerformance.trend
                        .slice(-6)
                        .map((pt) => (
                          <div
                            key={pt.date}
                            className="flex items-center justify-between rounded-md border border-border px-3 py-1.5 text-caption"
                          >
                            <span className="font-medium text-foreground">
                              {pt.label} ({pt.date})
                            </span>
                            <span className="text-muted-foreground">
                              {pt.resolvedCount} resolved ·{" "}
                              {pt.averageResolutionHours}h avg
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-caption text-muted-foreground">
                    No resolution velocity trend points available in this window.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>Aging Unresolved Complaints</CardTitle>
                  <Badge variant="warning">
                    Overlapping Thresholds (Not Mutually Exclusive)
                  </Badge>
                </div>
                <CardDescription>
                  Cumulative counts of currently unresolved complaints older
                  than each threshold relative to{" "}
                  {metadata ? formatManagementDateTime(metadata.generatedAt) : "now"}.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  {analytics.agingMetrics.thresholds.map((bucket) => (
                    <div
                      key={bucket.thresholdDays}
                      className="rounded-lg border border-border bg-surface-muted/50 p-3"
                    >
                      <p className="text-caption text-muted-foreground">
                        {bucket.label}
                      </p>
                      <p className="mt-1 text-h2 font-semibold text-foreground">
                        {bucket.count}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="text-caption text-muted-foreground">
                  Note: A ticket unresolved for 10 days is included in both the
                  &gt; 3 days and &gt; 7 days thresholds.
                </p>
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
