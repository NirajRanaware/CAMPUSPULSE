import {
  DATABASE_ISSUE_PRIORITIES,
  DATABASE_ISSUE_STATUSES,
  type DatabaseIssuePriority,
  type DatabaseIssueStatus,
  type DatabaseUserRole,
} from "@/types/database";
import {
  ANALYTICS_DATE_RANGE_LABELS,
  ANALYTICS_MAX_RECORDS,
  ANALYTICS_PRIORITY_LABELS,
  ANALYTICS_STATUS_LABELS,
  ANALYTICS_TIMEZONE,
  type AnalyticsDateRange,
  type AnalyticsDepartmentInput,
  type AnalyticsDepartmentWorkloadItem,
  type AnalyticsDistributionItem,
  type AnalyticsIssueInput,
  type AnalyticsResolutionTrendPoint,
  type AnalyticsSubmissionTrendPoint,
  computeAnalyticsWindowBounds,
  type ManagementAnalyticsPayload,
} from "./analytics-schema";

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

const UTC_DAY_LABEL_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function formatUtcDayLabel(dateKey: string): string {
  const parsed = Date.parse(`${dateKey}T00:00:00.000Z`);
  if (Number.isNaN(parsed)) {
    return dateKey;
  }
  return UTC_DAY_LABEL_FORMATTER.format(new Date(parsed));
}

function toUtcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function computePercentage(
  count: number,
  total: number,
  isCompleteDataset: boolean,
): number | null {
  if (!isCompleteDataset) {
    return null;
  }
  if (total === 0) {
    return 0;
  }
  return Math.round((count / total) * 100);
}

export interface ComputeManagementAnalyticsOptions {
  readonly range: AnalyticsDateRange;
  readonly role: Extract<DatabaseUserRole, "admin" | "department_staff">;
  readonly staffDepartmentId: string | null;
  readonly nowIso?: string;
  readonly isCompleteDataset?: boolean;
  readonly dbMaxLimit?: number;
}

/**
 * Pure deterministic analytics computation over database-sourced issue and
 * department metadata. Never mutates DB, never generates synthetic activity,
 * and omits percentages/rankings whenever datasets are truncated.
 */
export function computeManagementAnalytics(
  rawIssues: readonly AnalyticsIssueInput[],
  rawDepartments: readonly AnalyticsDepartmentInput[],
  options: ComputeManagementAnalyticsOptions,
): ManagementAnalyticsPayload {
  const parsedNowMs = options.nowIso ? Date.parse(options.nowIso) : Date.now();
  const nowMs = Number.isNaN(parsedNowMs) ? Date.now() : parsedNowMs;
  const generatedAt = new Date(nowMs).toISOString();
  const bounds = computeAnalyticsWindowBounds(options.range, nowMs);
  const dbMaxLimit = options.dbMaxLimit ?? ANALYTICS_MAX_RECORDS;
  const isCompleteDataset = options.isCompleteDataset ?? true;

  // Enforce server-side role & department isolation even on direct engine calls.
  const roleScopedDepartments =
    options.role === "department_staff"
      ? rawDepartments.filter((d) => d.id === options.staffDepartmentId)
      : rawDepartments;

  const roleScopedIssues =
    options.role === "department_staff"
      ? options.staffDepartmentId
        ? rawIssues.filter((i) => i.departmentId === options.staffDepartmentId)
        : []
      : rawIssues;

  const deptById = new Map(roleScopedDepartments.map((d) => [d.id, d]));

  const statusCounts = new Map<DatabaseIssueStatus, number>(
    DATABASE_ISSUE_STATUSES.map((s) => [s, 0]),
  );
  const priorityCounts = new Map<DatabaseIssuePriority, number>(
    DATABASE_ISSUE_PRIORITIES.map((p) => [p, 0]),
  );
  const categoryCounts = new Map<string, number>();

  const deptAccumulators = new Map<
    string,
    {
      id: string;
      name: string;
      code: string;
      isActive: boolean;
      totalAssigned: number;
      unresolved: number;
      resolved: number;
      criticalCount: number;
      highCount: number;
    }
  >();

  for (const dept of roleScopedDepartments) {
    if (dept.isActive || options.role === "department_staff") {
      deptAccumulators.set(dept.id, {
        id: dept.id,
        name: dept.name,
        code: dept.code,
        isActive: dept.isActive,
        totalAssigned: 0,
        unresolved: 0,
        resolved: 0,
        criticalCount: 0,
        highCount: 0,
      });
    }
  }

  const submissionDailyCounts = new Map<string, number>();
  const resolutionDailyAccum = new Map<
    string,
    { count: number; totalHours: number }
  >();

  let totalComplaints = 0;
  let unresolvedComplaints = 0;
  let resolvedComplaints = 0;
  let rejectedComplaints = 0;
  let unassignedComplaints = 0;
  let criticalComplaints = 0;
  let highPriorityComplaints = 0;

  let validTimedResolvedCount = 0;
  let totalResolutionHours = 0;
  let excludedInvalidCreatedCount = 0;
  let excludedInvalidResolvedCount = 0;

  let over3Days = 0;
  let over7Days = 0;
  let over14Days = 0;
  let over30Days = 0;

  for (const issue of roleScopedIssues) {
    const createdMs = Date.parse(issue.createdAt);
    if (Number.isNaN(createdMs) || createdMs > bounds.windowEndMs) {
      excludedInvalidCreatedCount += 1;
      continue;
    }

    if (bounds.windowStartMs !== null && createdMs < bounds.windowStartMs) {
      continue;
    }

    totalComplaints += 1;

    const isResolved = issue.status === "resolved";
    const isRejected = issue.status === "rejected";
    const isUnresolved = !isResolved && !isRejected;

    statusCounts.set(issue.status, (statusCounts.get(issue.status) ?? 0) + 1);
    priorityCounts.set(
      issue.priority,
      (priorityCounts.get(issue.priority) ?? 0) + 1,
    );

    const normalizedCategory =
      issue.category.trim().length > 0 ? issue.category.trim() : "Uncategorized";
    categoryCounts.set(
      normalizedCategory,
      (categoryCounts.get(normalizedCategory) ?? 0) + 1,
    );

    if (isResolved) {
      resolvedComplaints += 1;
    } else if (isRejected) {
      rejectedComplaints += 1;
    } else {
      unresolvedComplaints += 1;
    }

    if (issue.priority === "critical") {
      criticalComplaints += 1;
    } else if (issue.priority === "high") {
      highPriorityComplaints += 1;
    }

    if (issue.departmentId === null) {
      unassignedComplaints += 1;
    } else {
      let deptAcc = deptAccumulators.get(issue.departmentId);
      if (!deptAcc) {
        const knownDept = deptById.get(issue.departmentId);
        if (knownDept) {
          deptAcc = {
            id: knownDept.id,
            name: knownDept.name,
            code: knownDept.code,
            isActive: knownDept.isActive,
            totalAssigned: 0,
            unresolved: 0,
            resolved: 0,
            criticalCount: 0,
            highCount: 0,
          };
          deptAccumulators.set(knownDept.id, deptAcc);
        }
      }

      if (deptAcc) {
        deptAcc.totalAssigned += 1;
        if (isUnresolved) {
          deptAcc.unresolved += 1;
        } else if (isResolved) {
          deptAcc.resolved += 1;
        }
        if (issue.priority === "critical") {
          deptAcc.criticalCount += 1;
        } else if (issue.priority === "high") {
          deptAcc.highCount += 1;
        }
      }
    }

    const createdDateKey = toUtcDateKey(createdMs);
    submissionDailyCounts.set(
      createdDateKey,
      (submissionDailyCounts.get(createdDateKey) ?? 0) + 1,
    );

    if (isUnresolved) {
      const ageDays = (nowMs - createdMs) / MS_PER_DAY;
      if (ageDays > 3) over3Days += 1;
      if (ageDays > 7) over7Days += 1;
      if (ageDays > 14) over14Days += 1;
      if (ageDays > 30) over30Days += 1;
    }

    if (isResolved) {
      if (!issue.resolvedAt) {
        excludedInvalidResolvedCount += 1;
      } else {
        const resolvedMs = Date.parse(issue.resolvedAt);
        if (
          Number.isNaN(resolvedMs) ||
          resolvedMs < createdMs ||
          resolvedMs > nowMs
        ) {
          excludedInvalidResolvedCount += 1;
        } else {
          const durationHours = (resolvedMs - createdMs) / MS_PER_HOUR;
          validTimedResolvedCount += 1;
          totalResolutionHours += durationHours;

          const resolvedDateKey = toUtcDateKey(resolvedMs);
          const dayBucket = resolutionDailyAccum.get(resolvedDateKey) ?? {
            count: 0,
            totalHours: 0,
          };
          dayBucket.count += 1;
          dayBucket.totalHours += durationHours;
          resolutionDailyAccum.set(resolvedDateKey, dayBucket);
        }
      }
    }
  }

  const averageResolutionHours =
    validTimedResolvedCount > 0
      ? roundOneDecimal(totalResolutionHours / validTimedResolvedCount)
      : null;
  const averageResolutionDays =
    averageResolutionHours !== null
      ? roundOneDecimal(averageResolutionHours / 24)
      : null;

  const statusDistribution: AnalyticsDistributionItem[] =
    DATABASE_ISSUE_STATUSES.map((status) => {
      const count = statusCounts.get(status) ?? 0;
      return {
        key: status,
        label: ANALYTICS_STATUS_LABELS[status],
        count,
        percentage: computePercentage(
          count,
          totalComplaints,
          isCompleteDataset,
        ),
      };
    });

  const priorityDistribution: AnalyticsDistributionItem[] =
    DATABASE_ISSUE_PRIORITIES.map((priority) => {
      const count = priorityCounts.get(priority) ?? 0;
      return {
        key: priority,
        label: ANALYTICS_PRIORITY_LABELS[priority],
        count,
        percentage: computePercentage(
          count,
          totalComplaints,
          isCompleteDataset,
        ),
      };
    });

  const categoryDistribution: AnalyticsDistributionItem[] = Array.from(
    categoryCounts.entries(),
  )
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([category, count]) => ({
      key: category,
      label: category,
      count,
      percentage: computePercentage(count, totalComplaints, isCompleteDataset),
    }));

  const departmentWorkload: AnalyticsDepartmentWorkloadItem[] = Array.from(
    deptAccumulators.values(),
  ).sort((a, b) =>
    isCompleteDataset
      ? b.unresolved - a.unresolved ||
        b.totalAssigned - a.totalAssigned ||
        a.name.localeCompare(b.name)
      : a.name.localeCompare(b.name),
  );

  const submissionTrend: AnalyticsSubmissionTrendPoint[] = Array.from(
    submissionDailyCounts.entries(),
  )
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => ({
      date,
      label: formatUtcDayLabel(date),
      count,
    }));

  const resolutionTrend: AnalyticsResolutionTrendPoint[] = Array.from(
    resolutionDailyAccum.entries(),
  )
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, bucket]) => ({
      date,
      label: formatUtcDayLabel(date),
      resolvedCount: bucket.count,
      averageResolutionHours: roundOneDecimal(bucket.totalHours / bucket.count),
    }));

  const warnings: string[] = [];
  const unavailableMetrics: string[] = [];

  if (!isCompleteDataset) {
    warnings.push(
      `Dataset truncated at ${dbMaxLimit} records. Totals, percentages, and department rankings are incomplete and proportional percentages are withheld.`,
    );
  }
  if (excludedInvalidCreatedCount > 0) {
    warnings.push(
      `${excludedInvalidCreatedCount} complaint record(s) had missing, invalid, or future created_at timestamps and were excluded from calculations.`,
    );
  }
  if (excludedInvalidResolvedCount > 0) {
    warnings.push(
      `${excludedInvalidResolvedCount} resolved complaint(s) lacked valid resolved_at timestamps (or resolved_at preceded created_at) and were excluded from average resolution time.`,
    );
  }
  if (averageResolutionHours === null) {
    unavailableMetrics.push("Average Resolution Time");
  }

  const scopedDepartmentName =
    options.role === "department_staff" && options.staffDepartmentId
      ? deptById.get(options.staffDepartmentId)?.name ?? null
      : null;

  return {
    summary: {
      totalComplaints,
      unresolvedComplaints,
      resolvedComplaints,
      rejectedComplaints,
      unassignedComplaints,
      criticalComplaints,
      highPriorityComplaints,
      averageResolutionHours,
      averageResolutionDays,
    },
    statusDistribution,
    priorityDistribution,
    categoryDistribution,
    departmentWorkload,
    submissionTrend,
    resolutionPerformance: {
      resolvedCount: resolvedComplaints,
      validTimedCount: validTimedResolvedCount,
      excludedInvalidResolvedCount,
      averageResolutionHours,
      averageResolutionDays,
      trend: resolutionTrend,
    },
    agingMetrics: {
      unresolvedTotal: unresolvedComplaints,
      isOverlappingThresholds: true,
      over3Days,
      over7Days,
      over14Days,
      over30Days,
      thresholds: [
        { thresholdDays: 3, label: "Over 3 days unresolved", count: over3Days },
        { thresholdDays: 7, label: "Over 7 days unresolved", count: over7Days },
        { thresholdDays: 14, label: "Over 14 days unresolved", count: over14Days },
        { thresholdDays: 30, label: "Over 30 days unresolved", count: over30Days },
      ],
    },
    metadata: {
      dateRange: options.range,
      dateRangeLabel: ANALYTICS_DATE_RANGE_LABELS[options.range],
      windowStartIso: bounds.windowStartIso,
      windowEndIso: bounds.windowEndIso,
      timezone: ANALYTICS_TIMEZONE,
      generatedAt,
      scopeRole: options.role,
      scopedDepartmentId:
        options.role === "department_staff" ? options.staffDepartmentId : null,
      scopedDepartmentName,
      retrievedCount: totalComplaints,
      dbMaxLimit,
      isCompleteDataset,
      excludedInvalidCreatedCount,
      excludedInvalidResolvedCount,
      warnings,
      unavailableMetrics,
    },
  };
}
