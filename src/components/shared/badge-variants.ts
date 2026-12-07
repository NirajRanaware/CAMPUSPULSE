import type { IssuePriority, IssueStatus } from "@/types/common";

export type IssueBadgeVariant =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral";

export const ISSUE_STATUS_BADGE_VARIANTS: Readonly<Record<IssueStatus, IssueBadgeVariant>> = {
  submitted: "neutral",
  under_review: "warning",
  assigned: "info",
  in_progress: "info",
  resolved: "success",
  rejected: "danger",
};

export const ISSUE_PRIORITY_BADGE_VARIANTS: Readonly<Record<IssuePriority, IssueBadgeVariant>> = {
  low: "neutral",
  medium: "info",
  high: "warning",
  critical: "danger",
};
