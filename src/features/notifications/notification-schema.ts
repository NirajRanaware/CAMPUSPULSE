import type { DatabaseNotificationType, DatabaseUserRole } from "@/types/database";

export const NOTIFICATION_PAGE_SIZE = 20;
export const NOTIFICATION_BADGE_CAP = 99;
export const NOTIFICATION_RETRY_DEFAULT_LIMIT = 50;

const NOTIFICATION_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidNotificationUuid(value: unknown): value is string {
  return (
    typeof value === "string" && NOTIFICATION_UUID_PATTERN.test(value.trim())
  );
}

export function formatUnreadNotificationBadge(count: number): string {
  if (!Number.isFinite(count) || count <= 0) {
    return "0";
  }
  if (count > NOTIFICATION_BADGE_CAP) {
    return `${NOTIFICATION_BADGE_CAP}+`;
  }
  return String(Math.floor(count));
}

export interface NotificationItem {
  readonly id: string;
  readonly issueId: string | null;
  readonly title: string;
  readonly message: string;
  readonly type: DatabaseNotificationType;
  readonly readAt: string | null;
  readonly isRead: boolean;
  readonly createdAt: string;
  readonly issueHref: string | null;
}

export interface NotificationOutboxSummary {
  readonly pendingCount: number;
  readonly failedCount: number;
}

export type NotificationListResult =
  | {
      readonly ok: true;
      readonly role: DatabaseUserRole;
      readonly actorName: string;
      readonly notifications: readonly NotificationItem[];
      readonly unreadCount: number;
      readonly hasMore: boolean;
      readonly nextOffset: number | null;
      readonly outboxSummary?: NotificationOutboxSummary;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "validation_error"
        | "database_error";
      readonly message: string;
    };

export type MarkNotificationReadResult =
  | {
      readonly ok: true;
      readonly notificationId: string;
      readonly alreadyRead: boolean;
      readonly readAt: string;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "validation_error"
        | "not_found"
        | "database_error";
      readonly message: string;
    };

export type MarkAllNotificationsReadResult =
  | {
      readonly ok: true;
      readonly updatedCount: number;
      readonly readAt: string;
    }
  | {
      readonly ok: false;
      readonly reason: "unconfigured" | "unauthenticated" | "database_error";
      readonly message: string;
    };

export type RetryNotificationsResult =
  | {
      readonly ok: true;
      readonly processedCount: number;
      readonly deliveredCount: number;
      readonly failedCount: number;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "validation_error"
        | "database_error";
      readonly message: string;
    };

export interface NotificationDispatchOutcome {
  readonly delivered: boolean;
  readonly deliveredCount: number;
  readonly warning?: string;
}

/**
 * Resolves a role-safe destination path for an issue reference without exposing
 * unauthorized management routes or inaccessible ticket URLs.
 */
export function resolveAuthorizedNotificationIssueHref(input: {
  readonly role: DatabaseUserRole;
  readonly issueId: string | null;
  readonly accessibleStaffIssueIds?: ReadonlySet<string>;
}): string | null {
  if (!isValidNotificationUuid(input.issueId)) {
    return null;
  }

  if (input.role === "student") {
    return `/student/my-reports/${input.issueId.trim()}`;
  }

  if (input.role === "admin") {
    return "/management/issues";
  }

  if (
    input.role === "department_staff" &&
    input.accessibleStaffIssueIds?.has(input.issueId.trim())
  ) {
    return "/management/issues";
  }

  return null;
}

export function formatNotificationTimestamp(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return "Just now";
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(parsed);
}
