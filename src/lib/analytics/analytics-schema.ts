import { ISSUE_PRIORITY_META, ISSUE_STATUS_META } from "@/config";
import {
  DATABASE_ISSUE_PRIORITIES,
  DATABASE_ISSUE_STATUSES,
  type DatabaseIssuePriority,
  type DatabaseIssueStatus,
  type DatabaseUserRole,
} from "@/types/database";

export const ANALYTICS_DATE_RANGES = ["7d", "30d", "90d", "all"] as const;
export type AnalyticsDateRange = (typeof ANALYTICS_DATE_RANGES)[number];

export const ANALYTICS_DEFAULT_DATE_RANGE: AnalyticsDateRange = "30d";
export const ANALYTICS_TIMEZONE = "UTC" as const;
export const ANALYTICS_PAGE_SIZE = 500;
export const ANALYTICS_MAX_RECORDS = 5000;
export const ANALYTICS_AGING_THRESHOLDS_DAYS = [3, 7, 14, 30] as const;

export const ANALYTICS_DATE_RANGE_LABELS: Readonly<
  Record<AnalyticsDateRange, string>
> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

export interface AnalyticsIssueInput {
  readonly ticketNumber: string;
  readonly category: string;
  readonly priority: DatabaseIssuePriority;
  readonly status: DatabaseIssueStatus;
  readonly departmentId: string | null;
  readonly createdAt: string;
  readonly resolvedAt: string | null;
}

export interface AnalyticsDepartmentInput {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly isActive: boolean;
}

export interface AnalyticsDistributionItem {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  readonly percentage: number | null;
}

export interface AnalyticsDepartmentWorkloadItem {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly isActive: boolean;
  readonly totalAssigned: number;
  readonly unresolved: number;
  readonly resolved: number;
  readonly criticalCount: number;
  readonly highCount: number;
}

export interface AnalyticsSubmissionTrendPoint {
  readonly date: string;
  readonly label: string;
  readonly count: number;
}

export interface AnalyticsResolutionTrendPoint {
  readonly date: string;
  readonly label: string;
  readonly resolvedCount: number;
  readonly averageResolutionHours: number;
}

export interface AnalyticsSummaryKpis {
  readonly totalComplaints: number;
  readonly unresolvedComplaints: number;
  readonly resolvedComplaints: number;
  readonly rejectedComplaints: number;
  readonly unassignedComplaints: number;
  readonly criticalComplaints: number;
  readonly highPriorityComplaints: number;
  readonly averageResolutionHours: number | null;
  readonly averageResolutionDays: number | null;
}

export interface AnalyticsResolutionPerformance {
  readonly resolvedCount: number;
  readonly validTimedCount: number;
  readonly excludedInvalidResolvedCount: number;
  readonly averageResolutionHours: number | null;
  readonly averageResolutionDays: number | null;
  readonly trend: readonly AnalyticsResolutionTrendPoint[];
}

export interface AnalyticsAgingThresholdItem {
  readonly thresholdDays: number;
  readonly label: string;
  readonly count: number;
}

export interface AnalyticsAgingMetrics {
  readonly unresolvedTotal: number;
  readonly isOverlappingThresholds: true;
  readonly over3Days: number;
  readonly over7Days: number;
  readonly over14Days: number;
  readonly over30Days: number;
  readonly thresholds: readonly AnalyticsAgingThresholdItem[];
}

export interface AnalyticsMetadata {
  readonly dateRange: AnalyticsDateRange;
  readonly dateRangeLabel: string;
  readonly windowStartIso: string | null;
  readonly windowEndIso: string;
  readonly timezone: typeof ANALYTICS_TIMEZONE;
  readonly generatedAt: string;
  readonly scopeRole: Extract<DatabaseUserRole, "admin" | "department_staff">;
  readonly scopedDepartmentId: string | null;
  readonly scopedDepartmentName: string | null;
  readonly retrievedCount: number;
  readonly dbMaxLimit: number;
  readonly isCompleteDataset: boolean;
  readonly excludedInvalidCreatedCount: number;
  readonly excludedInvalidResolvedCount: number;
  readonly warnings: readonly string[];
  readonly unavailableMetrics: readonly string[];
}

export interface ManagementAnalyticsPayload {
  readonly summary: AnalyticsSummaryKpis;
  readonly statusDistribution: readonly AnalyticsDistributionItem[];
  readonly priorityDistribution: readonly AnalyticsDistributionItem[];
  readonly categoryDistribution: readonly AnalyticsDistributionItem[];
  readonly departmentWorkload: readonly AnalyticsDepartmentWorkloadItem[];
  readonly submissionTrend: readonly AnalyticsSubmissionTrendPoint[];
  readonly resolutionPerformance: AnalyticsResolutionPerformance;
  readonly agingMetrics: AnalyticsAgingMetrics;
  readonly metadata: AnalyticsMetadata;
}

export const ANALYTICS_STATUS_LABELS: Readonly<
  Record<DatabaseIssueStatus, string>
> = Object.fromEntries(
  DATABASE_ISSUE_STATUSES.map((status) => [
    status,
    ISSUE_STATUS_META[status].label,
  ]),
) as Record<DatabaseIssueStatus, string>;

export const ANALYTICS_PRIORITY_LABELS: Readonly<
  Record<DatabaseIssuePriority, string>
> = Object.fromEntries(
  DATABASE_ISSUE_PRIORITIES.map((priority) => [
    priority,
    ISSUE_PRIORITY_META[priority].label,
  ]),
) as Record<DatabaseIssuePriority, string>;

/**
 * Validates raw user-supplied date-range selectors cleanly against supported
 * options ("7d" | "30d" | "90d" | "all").
 */
export function parseAnalyticsDateRange(
  rawRange: unknown,
):
  | { readonly ok: true; readonly range: AnalyticsDateRange }
  | { readonly ok: false; readonly error: string } {
  if (rawRange === undefined || rawRange === null || rawRange === "") {
    return { ok: true, range: ANALYTICS_DEFAULT_DATE_RANGE };
  }

  if (typeof rawRange !== "string") {
    return {
      ok: false,
      error: "Date range must be a valid string option (7d, 30d, 90d, or all).",
    };
  }

  const normalized = rawRange.trim().toLowerCase();
  if ((ANALYTICS_DATE_RANGES as readonly string[]).includes(normalized)) {
    return { ok: true, range: normalized as AnalyticsDateRange };
  }

  return {
    ok: false,
    error: `Unsupported date range "${rawRange}". Choose one of: 7d, 30d, 90d, or all.`,
  };
}

/**
 * Validates optional reference date / ISO input and prevents future timestamps.
 */
export function validateAnalyticsReferenceDate(
  rawNowIso: unknown,
  clockNowMs: number = Date.now(),
):
  | { readonly ok: true; readonly nowIso: string; readonly nowMs: number }
  | { readonly ok: false; readonly error: string } {
  if (rawNowIso === undefined || rawNowIso === null || rawNowIso === "") {
    return {
      ok: true,
      nowIso: new Date(clockNowMs).toISOString(),
      nowMs: clockNowMs,
    };
  }

  if (typeof rawNowIso !== "string") {
    return { ok: false, error: "Analytics reference timestamp must be a string." };
  }

  const trimmed = rawNowIso.trim();
  const parsedMs = Date.parse(trimmed);
  if (Number.isNaN(parsedMs)) {
    return { ok: false, error: "Analytics reference timestamp is invalid." };
  }

  // Reject future reference timestamps beyond a minor 60s clock-skew tolerance.
  if (parsedMs > clockNowMs + 60_000) {
    return {
      ok: false,
      error: "Future reference dates are not permitted for analytics queries.",
    };
  }

  return {
    ok: true,
    nowIso: new Date(parsedMs).toISOString(),
    nowMs: parsedMs,
  };
}

const MS_PER_DAY = 86_400_000;

/**
 * Computes consistent UTC rolling window bounds `[windowStartIso, windowEndIso]`:
 * - `7d`: exact 7*24h rolling window ending at `nowIso`
 * - `30d`: exact 30*24h rolling window ending at `nowIso`
 * - `90d`: exact 90*24h rolling window ending at `nowIso`
 * - `all`: unbounded lower limit (`windowStartIso = null`), upper bound `nowIso`
 */
export function computeAnalyticsWindowBounds(
  range: AnalyticsDateRange,
  nowMs: number,
): {
  readonly windowStartMs: number | null;
  readonly windowStartIso: string | null;
  readonly windowEndMs: number;
  readonly windowEndIso: string;
} {
  const windowEndIso = new Date(nowMs).toISOString();

  if (range === "all") {
    return {
      windowStartMs: null,
      windowStartIso: null,
      windowEndMs: nowMs,
      windowEndIso,
    };
  }

  const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  const windowStartMs = nowMs - days * MS_PER_DAY;
  return {
    windowStartMs,
    windowStartIso: new Date(windowStartMs).toISOString(),
    windowEndMs: nowMs,
    windowEndIso,
  };
}
