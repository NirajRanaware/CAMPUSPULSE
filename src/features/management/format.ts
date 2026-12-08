import { ISSUE_STATUSES, ISSUE_STATUS_META } from "@/config";
import type {
  DistributionBarItem,
  LiveDepartmentSummary,
  ManagementDepartmentOption,
  ManagementIssueRecord,
  ManagementOverviewStats,
} from "./types";

const MGMT_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const MGMT_DATETIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

export function formatManagementDate(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return "Date unavailable";
  }
  return MGMT_DATE_FORMATTER.format(parsed);
}

export function formatManagementDateTime(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return "Timestamp unavailable";
  }
  return MGMT_DATETIME_FORMATTER.format(parsed);
}

export interface LiveManagementStats extends ManagementOverviewStats {
  readonly unassigned: number;
  readonly withDepartment: number;
}

export function computeLiveManagementStats(
  issues: readonly ManagementIssueRecord[],
): LiveManagementStats {
  let submitted = 0;
  let underReview = 0;
  let assigned = 0;
  let inProgress = 0;
  let resolved = 0;
  let rejected = 0;
  let criticalOrHigh = 0;
  let unassigned = 0;
  let withDepartment = 0;

  for (const issue of issues) {
    if (issue.departmentId === null) {
      unassigned += 1;
    } else {
      withDepartment += 1;
    }

    switch (issue.status) {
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

    if (
      (issue.priority === "critical" || issue.priority === "high") &&
      issue.status !== "resolved" &&
      issue.status !== "rejected"
    ) {
      criticalOrHigh += 1;
    }
  }

  return {
    total: issues.length,
    open: submitted + underReview + assigned + inProgress,
    criticalOrHigh,
    resolved,
    submitted,
    underReview,
    assigned,
    inProgress,
    rejected,
    unassigned,
    withDepartment,
  };
}

export function computeLiveStatusDistribution(
  issues: readonly ManagementIssueRecord[],
): readonly DistributionBarItem[] {
  const total = issues.length || 1;

  return ISSUE_STATUSES.map((status) => {
    const count = issues.filter((issue) => issue.status === status).length;
    return {
      key: status,
      label: ISSUE_STATUS_META[status].label,
      count,
      percentage: issues.length === 0 ? 0 : Math.round((count / total) * 100),
    };
  });
}

export function computeLiveDepartmentSummaries(
  departments: readonly ManagementDepartmentOption[],
  issues: readonly ManagementIssueRecord[],
): readonly LiveDepartmentSummary[] {
  return departments.map((dept) => {
    const deptIssues = issues.filter((issue) => issue.departmentId === dept.id);
    const totalIssues = deptIssues.length;
    const resolvedCount = deptIssues.filter(
      (issue) => issue.status === "resolved",
    ).length;
    const inProgressCount = deptIssues.filter(
      (issue) => issue.status === "in_progress",
    ).length;
    const openCount = deptIssues.filter(
      (issue) => issue.status !== "resolved" && issue.status !== "rejected",
    ).length;

    return {
      id: dept.id,
      name: dept.name,
      code: dept.code,
      description: dept.description,
      isActive: dept.isActive,
      totalIssues,
      openCount,
      inProgressCount,
      resolvedCount,
      resolutionRatePercent:
        totalIssues > 0 ? Math.round((resolvedCount / totalIssues) * 100) : 0,
    };
  });
}
