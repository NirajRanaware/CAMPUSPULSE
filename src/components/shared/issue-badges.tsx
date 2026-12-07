import { Badge, type BadgeVariant } from "@/components/ui";
import { ISSUE_PRIORITY_META, ISSUE_STATUS_META } from "@/config";
import type { IssuePriority, IssueStatus } from "@/types/common";

const STATUS_VARIANT_MAP: Readonly<Record<IssueStatus, BadgeVariant>> = {
  submitted: "neutral",
  under_review: "warning",
  assigned: "info",
  in_progress: "info",
  resolved: "success",
  rejected: "danger",
};

const PRIORITY_VARIANT_MAP: Readonly<Record<IssuePriority, BadgeVariant>> = {
  low: "neutral",
  medium: "info",
  high: "warning",
  critical: "danger",
};

export function IssueStatusBadge({ status }: { status: IssueStatus }) {
  return (
    <Badge variant={STATUS_VARIANT_MAP[status]} dot>
      {ISSUE_STATUS_META[status].label}
    </Badge>
  );
}

export function IssuePriorityBadge({ priority }: { priority: IssuePriority }) {
  return (
    <Badge variant={PRIORITY_VARIANT_MAP[priority]}>
      {ISSUE_PRIORITY_META[priority].label}
    </Badge>
  );
}
