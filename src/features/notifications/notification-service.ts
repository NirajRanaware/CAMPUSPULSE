import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAuthenticatedUser, requireRole } from "@/lib/auth/rbac";
import { getSupabaseConnectionStatus } from "@/lib/supabase";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import {
  isValidNotificationUuid,
  type MarkAllNotificationsReadResult,
  type MarkNotificationReadResult,
  NOTIFICATION_PAGE_SIZE,
  NOTIFICATION_RETRY_DEFAULT_LIMIT,
  type NotificationDispatchOutcome,
  type NotificationItem,
  type NotificationListResult,
  type NotificationOutboxSummary,
  resolveAuthorizedNotificationIssueHref,
  type RetryNotificationsResult,
} from "./notification-schema";

export interface NotificationServiceDeps {
  readonly isConfigured?: () => boolean;
  readonly getClient?: () => Promise<SupabaseClient<Database>>;
  readonly now?: () => string;
}

function mapNotificationDbError(
  error: { code?: string; message?: string } | null,
): string {
  switch (error?.code) {
    case "42501":
      return "You do not currently have permission to access these notifications.";
    case "42P01":
      return "Notifications schema is not initialized yet. Run database migrations first.";
    default:
      return "Unable to load or update notifications cleanly right now.";
  }
}

/**
 * Triggers isolated notification delivery for a committed workflow event ID
 * using the authenticated SSR client. Failures are caught and logged without
 * exposing sensitive data or reverting the committed primary complaint workflow.
 */
export async function dispatchNotificationForEvent(
  eventId: string | null | undefined,
  supabase: SupabaseClient<Database>,
): Promise<NotificationDispatchOutcome> {
  if (!isValidNotificationUuid(eventId)) {
    return {
      delivered: false,
      deliveredCount: 0,
      warning: "Workflow saved, though notification event identifier was unavailable.",
    };
  }

  try {
    const { data, error } = await supabase.rpc(
      "dispatch_complaint_notifications",
      { p_event_id: eventId.trim() },
    );

    if (error) {
      console.warn("[notifications/dispatch] Notification dispatch failed", {
        code: error.code ?? "dispatch_error",
      });
      return {
        delivered: false,
        deliveredCount: 0,
        warning:
          "Primary complaint action succeeded, and pending notifications remain queued for retry.",
      };
    }

    const deliveredCount = typeof data === "number" ? data : 0;
    return {
      delivered: true,
      deliveredCount,
    };
  } catch (err) {
    console.warn("[notifications/dispatch] Unexpected dispatch exception", {
      code:
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code: unknown }).code)
          : "unexpected",
    });
    return {
      delivered: false,
      deliveredCount: 0,
      warning:
        "Primary complaint action succeeded, and pending notifications remain queued for retry.",
    };
  }
}

/**
 * Resolves the database-generated submission event ID for a persisted student
 * complaint and dispatches its confirmation notification safely.
 */
export async function dispatchSubmissionNotificationForIssue(
  issueId: string,
  supabase: SupabaseClient<Database>,
): Promise<NotificationDispatchOutcome> {
  if (!isValidNotificationUuid(issueId)) {
    return { delivered: false, deliveredCount: 0 };
  }

  try {
    const { data: eventRow, error } = await supabase
      .from("issue_events")
      .select("id")
      .eq("issue_id", issueId.trim())
      .eq("event_kind", "submitted")
      .maybeSingle();

    if (error || !eventRow?.id) {
      if (error) {
        console.warn("[notifications/submission] Event lookup failed", {
          code: error.code ?? "lookup_error",
        });
      }
      return {
        delivered: false,
        deliveredCount: 0,
        warning:
          "Complaint saved cleanly; confirmation notification will sync on next view.",
      };
    }

    return await dispatchNotificationForEvent(eventRow.id, supabase);
  } catch (err) {
    console.warn("[notifications/submission] Unexpected submission notify error", {
      code:
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code: unknown }).code)
          : "unexpected",
    });
    return {
      delivered: false,
      deliveredCount: 0,
      warning:
        "Complaint saved cleanly; confirmation notification will sync on next view.",
    };
  }
}

/**
 * Loads authenticated user's notifications (optionally running recipient-scoped
 * self-sync first) along with exact unread database count and bounded page slice.
 */
export async function getMyNotifications(
  input: {
    readonly limit?: number;
    readonly offset?: number;
    readonly syncPending?: boolean;
    readonly includeAdminOutboxSummary?: boolean;
  } = {},
  deps: NotificationServiceDeps = {},
): Promise<NotificationListResult> {
  const limit =
    typeof input.limit === "number" && Number.isFinite(input.limit)
      ? Math.min(Math.max(Math.floor(input.limit), 1), 50)
      : NOTIFICATION_PAGE_SIZE;
  const offset =
    typeof input.offset === "number" && Number.isFinite(input.offset)
      ? Math.max(Math.floor(input.offset), 0)
      : 0;

  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to load notifications.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    const authResult = await requireAuthenticatedUser(supabase);
    if (!authResult.ok) {
      return {
        ok: false,
        reason:
          authResult.reason === "unauthenticated" ? "unauthenticated" : "forbidden",
        message: authResult.error.message,
      };
    }

    const profile = authResult.value;

    // Best-effort recipient-only self-sync so missed pending rows deliver smoothly.
    if (input.syncPending !== false) {
      try {
        const { error: syncError } = await supabase.rpc(
          "sync_my_pending_notifications",
          { p_limit: 20 },
        );
        if (syncError) {
          console.warn("[notifications/self-sync] Sync failed", {
            code: syncError.code ?? "sync_error",
          });
        }
      } catch (syncErr) {
        console.warn("[notifications/self-sync] Unexpected exception", {
          code:
            typeof syncErr === "object" && syncErr !== null && "code" in syncErr
              ? String((syncErr as { code: unknown }).code)
              : "unexpected",
        });
      }
    }

    // Exact database unread count independent of page size.
    const { count: unreadTotal, error: countError } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", profile.id)
      .is("read_at", null);

    if (countError) {
      console.error("[notifications/unread-count] Query failed", {
        code: countError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapNotificationDbError(countError),
      };
    }

    const { data: rows, error: listError } = await supabase
      .from("notifications")
      .select("id, user_id, issue_id, title, message, type, read_at, created_at")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + limit);

    if (listError) {
      console.error("[notifications/list] Query failed", {
        code: listError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapNotificationDbError(listError),
      };
    }

    const fetched = rows ?? [];
    const hasMore = fetched.length > limit;
    const pageRows = fetched.slice(0, limit);

    // For department_staff, verify which referenced issues remain accessible to their department.
    let accessibleStaffIssueIds: Set<string> | undefined;
    if (profile.role === "department_staff" && profile.departmentId) {
      const distinctIssueIds = Array.from(
        new Set(
          pageRows
            .map((r) => r.issue_id)
            .filter((id): id is string => isValidNotificationUuid(id)),
        ),
      );

      if (distinctIssueIds.length > 0) {
        try {
          const { data: accessibleIssues } = await supabase
            .from("issues")
            .select("id")
            .eq("department_id", profile.departmentId)
            .in("id", distinctIssueIds);
          accessibleStaffIssueIds = new Set(
            (accessibleIssues ?? []).map((item) => item.id),
          );
        } catch {
          accessibleStaffIssueIds = new Set();
        }
      } else {
        accessibleStaffIssueIds = new Set();
      }
    }

    const notifications: NotificationItem[] = pageRows.map((row) => ({
      id: row.id,
      issueId: row.issue_id,
      title: row.title,
      message: row.message,
      type: row.type,
      readAt: row.read_at,
      isRead: row.read_at !== null,
      createdAt: row.created_at,
      issueHref: resolveAuthorizedNotificationIssueHref({
        role: profile.role,
        issueId: row.issue_id,
        accessibleStaffIssueIds,
      }),
    }));

    let outboxSummary: NotificationOutboxSummary | undefined;
    if (input.includeAdminOutboxSummary && profile.role === "admin") {
      try {
        const { data: summaryRows } = await supabase.rpc(
          "get_notification_outbox_summary",
        );
        const first = Array.isArray(summaryRows) ? summaryRows[0] : summaryRows;
        if (first && typeof first === "object") {
          outboxSummary = {
            pendingCount: Number(
              (first as { pending_count?: unknown }).pending_count ?? 0,
            ),
            failedCount: Number(
              (first as { failed_count?: unknown }).failed_count ?? 0,
            ),
          };
        }
      } catch {
        // Non-fatal diagnostics omission
      }
    }

    return {
      ok: true,
      role: profile.role,
      actorName: profile.fullName,
      notifications,
      unreadCount: unreadTotal ?? 0,
      hasMore,
      nextOffset: hasMore ? offset + limit : null,
      outboxSummary,
    };
  } catch (err) {
    console.error("[notifications/get-list] Unexpected failure", {
      code:
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapNotificationDbError(null),
    };
  }
}

/**
 * Marks a single owned notification as read (setting strictly `read_at`).
 */
export async function markNotificationAsRead(
  rawInput: { readonly notificationId: string },
  deps: NotificationServiceDeps = {},
): Promise<MarkNotificationReadResult> {
  const notificationId =
    typeof rawInput?.notificationId === "string"
      ? rawInput.notificationId.trim()
      : "";

  if (!isValidNotificationUuid(notificationId)) {
    return {
      ok: false,
      reason: "validation_error",
      message: "Invalid notification identifier.",
    };
  }

  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    const authResult = await requireAuthenticatedUser(supabase);
    if (!authResult.ok) {
      return {
        ok: false,
        reason: "unauthenticated",
        message: authResult.error.message,
      };
    }

    const userId = authResult.value.id;

    // Verify ownership first so another user's ID never matches or mutates.
    const { data: existing, error: lookupError } = await supabase
      .from("notifications")
      .select("id, read_at")
      .eq("id", notificationId)
      .eq("user_id", userId)
      .maybeSingle();

    if (lookupError) {
      console.error("[notifications/mark-read] Lookup failed", {
        code: lookupError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapNotificationDbError(lookupError),
      };
    }

    if (!existing) {
      return {
        ok: false,
        reason: "not_found",
        message: "Notification could not be found.",
      };
    }

    if (existing.read_at !== null) {
      return {
        ok: true,
        notificationId: existing.id,
        alreadyRead: true,
        readAt: existing.read_at,
      };
    }

    const nowIso = (deps.now ?? (() => new Date().toISOString()))();
    const { data: updated, error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("id", notificationId)
      .eq("user_id", userId)
      .is("read_at", null)
      .select("id, read_at")
      .maybeSingle();

    if (updateError) {
      console.error("[notifications/mark-read] Update failed", {
        code: updateError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapNotificationDbError(updateError),
      };
    }

    return {
      ok: true,
      notificationId: updated?.id ?? notificationId,
      alreadyRead: !updated,
      readAt: updated?.read_at ?? nowIso,
    };
  } catch (err) {
    console.error("[notifications/mark-read] Unexpected failure", {
      code:
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapNotificationDbError(null),
    };
  }
}

/**
 * Marks all unread notifications belonging strictly to the caller as read.
 */
export async function markAllNotificationsAsRead(
  deps: NotificationServiceDeps = {},
): Promise<MarkAllNotificationsReadResult> {
  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    const authResult = await requireAuthenticatedUser(supabase);
    if (!authResult.ok) {
      return {
        ok: false,
        reason: "unauthenticated",
        message: authResult.error.message,
      };
    }

    const nowIso = (deps.now ?? (() => new Date().toISOString()))();
    const { data: updatedRows, error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("user_id", authResult.value.id)
      .is("read_at", null)
      .select("id");

    if (updateError) {
      console.error("[notifications/mark-all-read] Update failed", {
        code: updateError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapNotificationDbError(updateError),
      };
    }

    return {
      ok: true,
      updatedCount: (updatedRows ?? []).length,
      readAt: nowIso,
    };
  } catch (err) {
    console.error("[notifications/mark-all-read] Unexpected failure", {
      code:
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapNotificationDbError(null),
    };
  }
}

/**
 * Administrator-only retry trigger for pending/failed durable outbox rows,
 * returning strictly aggregate counts without exposing other users' records.
 */
export async function retryPendingNotificationsAdmin(
  input: { readonly limit?: number } = {},
  deps: NotificationServiceDeps = {},
): Promise<RetryNotificationsResult> {
  const rawLimit = input.limit ?? NOTIFICATION_RETRY_DEFAULT_LIMIT;
  if (
    typeof rawLimit !== "number" ||
    !Number.isFinite(rawLimit) ||
    rawLimit < 1 ||
    rawLimit > 200
  ) {
    return {
      ok: false,
      reason: "validation_error",
      message: "Retry limit must be a number between 1 and 200.",
    };
  }

  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message: "Supabase environment variables are not configured.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    const adminCheck = await requireRole(["admin"], supabase);
    if (!adminCheck.ok) {
      return {
        ok: false,
        reason:
          adminCheck.reason === "unauthenticated"
            ? "unauthenticated"
            : "forbidden",
        message:
          adminCheck.reason === "unauthenticated"
            ? adminCheck.error.message
            : "Only campus administrators may retry pending notification deliveries.",
      };
    }

    const { data, error } = await supabase.rpc(
      "retry_pending_complaint_notifications",
      { p_limit: Math.floor(rawLimit) },
    );

    if (error) {
      console.error("[notifications/admin-retry] Retry RPC failed", {
        code: error.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapNotificationDbError(error),
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: true,
      processedCount: Number(
        (row as { processed_count?: unknown })?.processed_count ?? 0,
      ),
      deliveredCount: Number(
        (row as { delivered_count?: unknown })?.delivered_count ?? 0,
      ),
      failedCount: Number(
        (row as { failed_count?: unknown })?.failed_count ?? 0,
      ),
    };
  } catch (err) {
    console.error("[notifications/admin-retry] Unexpected exception", {
      code:
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapNotificationDbError(null),
    };
  }
}
