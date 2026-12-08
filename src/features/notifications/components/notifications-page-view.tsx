"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingIndicator,
  SectionHeading,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  loadMyNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  retryPendingNotificationsAction,
} from "../actions";
import {
  formatNotificationTimestamp,
  NOTIFICATION_PAGE_SIZE,
  type NotificationItem,
  type NotificationOutboxSummary,
} from "../notification-schema";

export interface NotificationsPageViewProps {
  readonly initialNotifications?: readonly NotificationItem[];
  readonly initialUnreadCount?: number;
  readonly initialHasMore?: boolean;
  readonly initialOutboxSummary?: NotificationOutboxSummary;
  readonly role?: string;
  readonly loadError?: string;
  readonly isSupabaseConfigured?: boolean;
}

export function NotificationsPageView({
  initialNotifications = [],
  initialUnreadCount = 0,
  initialHasMore = false,
  initialOutboxSummary,
  role = "student",
  loadError,
  isSupabaseConfigured = true,
}: NotificationsPageViewProps) {
  const [items, setItems] = useState<readonly NotificationItem[]>(
    initialNotifications,
  );
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [outboxSummary, setOutboxSummary] = useState<
    NotificationOutboxSummary | undefined
  >(initialOutboxSummary);
  const [syncedProps, setSyncedProps] = useState({
    initialNotifications,
    initialUnreadCount,
    initialHasMore,
    initialOutboxSummary,
  });

  if (
    initialNotifications !== syncedProps.initialNotifications ||
    initialUnreadCount !== syncedProps.initialUnreadCount ||
    initialHasMore !== syncedProps.initialHasMore ||
    initialOutboxSummary !== syncedProps.initialOutboxSummary
  ) {
    setSyncedProps({
      initialNotifications,
      initialUnreadCount,
      initialHasMore,
      initialOutboxSummary,
    });
    setItems(initialNotifications);
    setUnreadCount(initialUnreadCount);
    setHasMore(initialHasMore);
    setOutboxSummary(initialOutboxSummary);
  }
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [actionError, setActionError] = useState<string | undefined>(loadError);
  const [retryFeedback, setRetryFeedback] = useState<string | undefined>(
    undefined,
  );

  const isAdmin = role === "admin";
  const backHref =
    role === "student" ? "/student/dashboard" : "/management/dashboard";

  async function handleRefresh(force = false) {
    if (isRefreshing || (!force && isMutating)) {
      return;
    }
    setIsRefreshing(true);
    setActionError(undefined);
    try {
      const res = await loadMyNotificationsAction({
        limit: NOTIFICATION_PAGE_SIZE,
        offset: 0,
        syncPending: true,
      });
      if (!res.ok) {
        setActionError(res.message);
        return;
      }
      setItems(res.notifications);
      setUnreadCount(res.unreadCount);
      setHasMore(res.hasMore);
      if (res.outboxSummary) {
        setOutboxSummary(res.outboxSummary);
      }
    } catch {
      setActionError("Unable to refresh notification history right now.");
    } finally {
      setIsRefreshing(false);
    }
  }

  async function handleLoadMore() {
    if (isLoadingMore || !hasMore) {
      return;
    }
    setIsLoadingMore(true);
    setActionError(undefined);
    try {
      const res = await loadMyNotificationsAction({
        limit: NOTIFICATION_PAGE_SIZE,
        offset: items.length,
        syncPending: false,
      });
      if (!res.ok) {
        setActionError(res.message);
        return;
      }
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const merged = [...prev];
        for (const item of res.notifications) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
      setUnreadCount(res.unreadCount);
      setHasMore(res.hasMore);
    } catch {
      setActionError("Unable to load older notifications right now.");
    } finally {
      setIsLoadingMore(false);
    }
  }

  async function handleMarkRead(notificationId: string) {
    if (isMutating) {
      return;
    }
    setIsMutating(true);
    setActionError(undefined);
    try {
      const res = await markNotificationReadAction({ notificationId });
      if (!res.ok) {
        setActionError(res.message);
        return;
      }
      setItems((prev) =>
        prev.map((item) =>
          item.id === notificationId
            ? { ...item, isRead: true, readAt: res.readAt }
            : item,
        ),
      );
      if (!res.alreadyRead) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch {
      setActionError("Unable to mark notification as read.");
    } finally {
      setIsMutating(false);
    }
  }

  async function handleMarkAllRead() {
    if (isMutating || unreadCount === 0) {
      return;
    }
    setIsMutating(true);
    setActionError(undefined);
    try {
      const res = await markAllNotificationsReadAction();
      if (!res.ok) {
        setActionError(res.message);
        return;
      }
      setItems((prev) =>
        prev.map((item) =>
          item.isRead ? item : { ...item, isRead: true, readAt: res.readAt },
        ),
      );
      setUnreadCount(0);
    } catch {
      setActionError("Unable to mark all notifications as read.");
    } finally {
      setIsMutating(false);
    }
  }

  async function handleAdminRetry() {
    if (!isAdmin || isMutating) {
      return;
    }
    setIsMutating(true);
    setActionError(undefined);
    setRetryFeedback(undefined);
    try {
      const res = await retryPendingNotificationsAction({ limit: 50 });
      if (!res.ok) {
        setActionError(res.message);
        return;
      }
      setRetryFeedback(
        `Processed ${res.processedCount} outbox item(s): ${res.deliveredCount} delivered, ${res.failedCount} failed.`,
      );
      await handleRefresh(true);
    } catch {
      setActionError("Unable to retry pending notifications right now.");
    } finally {
      setIsMutating(false);
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="space-y-6">
        <SectionHeading
          title="Notifications"
          description="In-app database notifications require configured Supabase credentials."
          actions={<Badge variant="warning">Unconfigured</Badge>}
        />
        <EmptyState
          title="Notifications unavailable"
          description="Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to view your alerts."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeading
        title="Notification History"
        description="Real-time updates on your campus complaints and assignments stored in PostgreSQL."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={unreadCount > 0 ? "info" : "neutral"}>
              {unreadCount} Unread
            </Badge>
            <Link
              href={backHref}
              className="inline-flex h-9 items-center rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground hover:bg-surface-muted"
            >
              Back to Portal
            </Link>
          </div>
        }
      />

      {isAdmin && outboxSummary && (outboxSummary.pendingCount > 0 || outboxSummary.failedCount > 0) ? (
        <Card className="border-warning/35 bg-warning-soft/35">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Outbox Delivery Retry Queue (Admin)</CardTitle>
                <CardDescription>
                  Pending: {outboxSummary.pendingCount} · Failed:{" "}
                  {outboxSummary.failedCount} (aggregate counts only).
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isMutating}
                onClick={() => void handleAdminRetry()}
              >
                Retry Pending Deliveries
              </Button>
            </div>
          </CardHeader>
        </Card>
      ) : null}

      {retryFeedback ? (
        <div
          role="status"
          className="rounded-lg border border-info/35 bg-info-soft/50 px-4 py-3 text-caption text-foreground"
        >
          {retryFeedback}
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="rounded-lg border border-danger/35 bg-danger-soft/75 px-4 py-3 text-caption text-danger-foreground"
        >
          <p className="font-semibold">Notification notice</p>
          <p className="mt-0.5">{actionError}</p>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Your Alerts</CardTitle>
              <CardDescription>
                Showing latest notifications ordered newest first.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isRefreshing || isMutating}
                onClick={() => void handleRefresh()}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isMutating || unreadCount === 0}
                onClick={() => void handleMarkAllRead()}
              >
                Mark all as read
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {items.length === 0 ? (
            <EmptyState
              title="No notifications yet"
              description="When complaint submissions, department assignments, or workflow status transitions occur, notifications appear here."
            />
          ) : (
            <div className="space-y-2.5">
              {items.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    "flex flex-col gap-2 rounded-lg border p-4 transition-colors sm:flex-row sm:items-start sm:justify-between",
                    item.isRead
                      ? "border-border bg-surface"
                      : "border-primary/30 bg-primary-soft/30",
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-small font-semibold text-foreground">
                        {item.title}
                      </p>
                      <Badge
                        variant={item.isRead ? "neutral" : "info"}
                        size="sm"
                      >
                        {item.isRead ? "Read" : "Unread"}
                      </Badge>
                    </div>
                    <p className="text-small text-muted-foreground">
                      {item.message}
                    </p>
                    <p className="text-caption text-muted-foreground">
                      {formatNotificationTimestamp(item.createdAt)}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {item.issueHref ? (
                      <Link
                        href={item.issueHref}
                        className="inline-flex h-9 items-center rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground hover:bg-surface-muted"
                      >
                        Open Complaint
                      </Link>
                    ) : null}
                    {!item.isRead ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isMutating}
                        onClick={() => void handleMarkRead(item.id)}
                      >
                        Mark as read
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}

          {hasMore ? (
            <div className="pt-2 text-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isLoadingMore}
                onClick={() => void handleLoadMore()}
              >
                {isLoadingMore ? (
                  <LoadingIndicator size="sm" inline label="Loading..." />
                ) : (
                  "Load older notifications"
                )}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
