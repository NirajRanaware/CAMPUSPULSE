import type {
  DepartmentName,
  IssueCategory,
  IssuePriority,
  IssueStatus,
} from "@/types/common";

export interface ManagementSampleIssue {
  readonly ticketId: string;
  readonly title: string;
  readonly description: string;
  readonly reporterLabel: string;
  readonly category: IssueCategory;
  readonly department: DepartmentName;
  readonly location: string;
  readonly submittedAt: string;
  readonly updatedAt: string;
  readonly status: IssueStatus;
  readonly priority: IssuePriority;
  readonly affectedCount: number;
  readonly triageNote: string;
}

export interface ManagementOverviewStats {
  readonly total: number;
  readonly open: number;
  readonly criticalOrHigh: number;
  readonly resolved: number;
  readonly submitted: number;
  readonly underReview: number;
  readonly assigned: number;
  readonly inProgress: number;
  readonly rejected: number;
}

export interface ManagementIssueFilters {
  query: string;
  status: "all" | IssueStatus;
  priority: "all" | IssuePriority;
  category: "all" | IssueCategory;
  department: "all" | DepartmentName;
}

export interface DepartmentSummary {
  readonly name: DepartmentName;
  readonly description: string;
  readonly totalIssues: number;
  readonly openCount: number;
  readonly inProgressCount: number;
  readonly resolvedCount: number;
  readonly resolutionRatePercent: number;
  readonly targetWindowLabel: string;
}

export type DepartmentWorkloadFilter = "all" | "active" | "clear";

export interface ManagementActivityItem {
  readonly id: string;
  readonly ticketId: string;
  readonly summary: string;
  readonly timestamp: string;
  readonly status: IssueStatus;
}

export interface DistributionBarItem {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  readonly percentage: number;
}

export interface TrendPeriodPoint {
  readonly period: string;
  readonly reported: number;
  readonly resolved: number;
}

export interface CopilotMessage {
  readonly id: string;
  readonly sender: "coordinator" | "copilot";
  readonly text: string;
  readonly timestampLabel: string;
}

export interface CopilotReplyEntry {
  readonly question: string;
  readonly keywords: readonly string[];
  readonly answer: string;
}
