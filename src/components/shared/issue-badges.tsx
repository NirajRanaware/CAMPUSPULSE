import { Badge } from "@/components/ui";
import { ISSUE_PRIORITY_META, ISSUE_STATUS_META } from "@/config";
import type { IssuePriority, IssueStatus } from "@/types/common";
import {
  ISSUE_PRIORITY_BADGE_VARIANTS,
  ISSUE_STATUS_BADGE_VARIANTS,
} from "./badge-variants";

export function IssueStatusBadge({ status }: { status: IssueStatus }) {
  return (
    <Badge variant={ISSUE_STATUS_BADGE_VARIANTS[status]} dot>
      {ISSUE_STATUS_META[status].label}
    </Badge>
  );
}

export function IssuePriorityBadge({ priority }: { priority: IssuePriority }) {
  return (
    <Badge variant={ISSUE_PRIORITY_BADGE_VARIANTS[priority]}>
      {ISSUE_PRIORITY_META[priority].label}
    </Badge>
  );
}
