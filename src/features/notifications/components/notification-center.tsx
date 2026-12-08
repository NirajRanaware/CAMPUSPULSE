"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Badge, LoadingIndicator } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  loadMyNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "../actions";
import {
  formatNotificationTimestamp,
  formatUnreadNotificationBadge,
  type NotificationItem,
} from "../notification-schema";

export interface NotificationCenterProps {
  readonly enableLive?: boolean;
  readonly initialUnreadCount?: number;
  readonly initialNotifications?: readonly NotificationItem[];
}

export function NotificationCenter({
  enableLive = false,
  initialUnreadCount = 0,
  initialNotifications = [],
}: NotificationCenterProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [items, setItems] = useState<readonly NotificationItem[]>(
    initialNotifications,
  );
  const [syncedUnreadProp, setSyncedUnreadProp] = useState(initialUnreadCount);
  const [syncedItemsProp, setSyncedItemsProp] = useState(initialNotifications);

  if (
    initialUnreadCount !== syncedUnreadProp ||
    initialNotifications !== syncedItemsProp
  ) {
    setSyncedUnreadProp(initialUnreadCount);
    setSyncedItemsProp(initialNotifications);
    setUnreadCount(initialUnreadCount);
    setItems(initialNotifications);
  }
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | undefined>(
    undefined,
  );

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerButtonRef.current?.focus();
      }
    }

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  async function refreshNotifications() {
    if (!enableLive || isLoading) {
      return;
    }
    setIsLoading(true);
    setErrorMessage(undefined);
    try {
      const res = await loadMyNotificationsAction({
        limit: 8,
        offset: 0,
        syncPending: true,
      });
      if (!res.ok) {
        setErrorMessage(res.message);
        return;
      }
      setItems(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      setErrorMessage("Unable to refresh notifications right now.");
    } finally {
      setIsLoading(false);
    }
  }

  function handleToggle() {
    if (!enableLive) {
      return;
    }
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    if (nextOpen) {
      void refreshNotifications();
    }
  }

  async function handleMarkRead(notificationId: string) {
    if (!enableLive || isMutating) {
      return;
    }
    setIsMutating(true);
    setErrorMessage(undefined);
    try {
      const res = await markNotificationReadAction({ notificationId });
      if (!res.ok) {
        setErrorMessage(res.message);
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
      setErrorMessage("Unable to mark notification as read.");
    } finally {
      setIsMutating(false);
    }
  }

  async function handleMarkAllRead() {
    if (!enableLive || isMutating || unreadCount === 0) {
      return;
    }
    setIsMutating(true);
    setErrorMessage(undefined);
    try {
      const res = await markAllNotificationsReadAction();
      if (!res.ok) {
        setErrorMessage(res.message);
        return;
      }
      setItems((prev) =>
        prev.map((item) =>
          item.isRead ? item : { ...item, isRead: true, readAt: res.readAt },
        ),
      );
      setUnreadCount(0);
    } catch {
      setErrorMessage("Unable to mark all notifications as read.");
    } finally {
      setIsMutating(false);
    }
  }

  if (!enableLive) {
    return (
      <div
        role="status"
        aria-label="Notifications preview indicator"
        className="hidden items-center gap-1.5 rounded-pill border border-border bg-surface-muted px-2.5 py-1 text-caption text-muted-foreground sm:inline-flex"
      >
        <svg
          className="h-3.5 w-3.5 text-secondary"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 01-3.46 0" />
        </svg>
        <span>Alerts: Preview</span>
      </div>
    );
  }

  const badgeLabel = formatUnreadNotificationBadge(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerButtonRef}
        type="button"
        onClick={handleToggle}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : "Notifications, no unread alerts"
        }
        className="relative inline-flex h-9 items-center gap-1.5 rounded-pill border border-border-strong bg-surface px-2.5 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
      >
        <svg
          className="h-4 w-4 text-foreground"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 01-3.46 0" />
        </svg>
        <span className="hidden sm:inline">Alerts</span>
        {unreadCount > 0 ? (
          <Badge variant="danger" size="sm">
            {badgeLabel}
          </Badge>
        ) : (
          <span className="rounded-pill bg-surface-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
            0
          </span>
        )}
      </button>

      {isOpen ? (
        <div
          role="dialog"
          aria-label="Recent notifications"
          className="fixed inset-x-4 top-18 z-40 rounded-xl border border-border-strong bg-surface p-3 shadow-floating sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
            <div className="flex items-center gap-2">
              <p className="text-small font-semibold text-foreground">
                Notifications
              </p>
              {unreadCount > 0 ? (
                <Badge variant="info" size="sm">
                  {badgeLabel} unread
                </Badge>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isLoading || isMutating}
                onClick={() => void refreshNotifications()}
                className="rounded px-1.5 py-1 text-caption font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 cursor-pointer"
              >
                Refresh
              </button>
              <button
                type="button"
                disabled={isMutating || unreadCount === 0}
                onClick={() => void handleMarkAllRead()}
                className="rounded px-1.5 py-1 text-caption font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:text-muted-foreground disabled:no-underline disabled:opacity-50 cursor-pointer"
              >
                Mark all read
              </button>
            </div>
          </div>

          {errorMessage ? (
            <p
              role="alert"
              className="mt-2 rounded-md border border-danger/30 bg-danger-soft px-2.5 py-1.5 text-caption text-danger"
            >
              {errorMessage}
            </p>
          ) : null}

          <div className="mt-2 max-h-80 space-y-2 overflow-y-auto">
            {isLoading && items.length === 0 ? (
              <div className="flex items-center justify-center py-6">
                <LoadingIndicator size="sm" label="Loading notifications..." />
              </div>
            ) : items.length === 0 ? (
              <p className="py-6 text-center text-caption text-muted-foreground">
                You have no notifications yet.
              </p>
            ) : (
              items.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    "rounded-lg border p-2.5 text-caption transition-colors",
                    item.isRead
                      ? "border-border bg-surface text-muted-foreground"
                      : "border-primary/25 bg-primary-soft/35 text-foreground",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-foreground">{item.title}</p>
                    {!item.isRead ? (
                      <span
                        className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary"
                        aria-hidden="true"
                      >
                        <span className="sr-only">Unread notification</span>
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-muted-foreground">{item.message}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>{formatNotificationTimestamp(item.createdAt)}</span>
                    <div className="flex items-center gap-2">
                      {item.issueHref ? (
                        <Link
                          href={item.issueHref}
                          onClick={() => setIsOpen(false)}
                          className="rounded px-1.5 py-0.5 font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          View ticket
                        </Link>
                      ) : null}
                      {!item.isRead ? (
                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={() => void handleMarkRead(item.id)}
                          className="rounded px-1.5 py-0.5 font-medium text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 cursor-pointer"
                        >
                          Mark read
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-2.5 border-t border-border pt-2.5 text-center">
            <Link
              href="/notifications"
              onClick={() => setIsOpen(false)}
              className="inline-flex rounded px-2 py-1 text-caption font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              View all notifications
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
