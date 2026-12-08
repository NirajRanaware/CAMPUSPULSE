"use server";

import { revalidatePath } from "next/cache";
import type {
  MarkAllNotificationsReadResult,
  MarkNotificationReadResult,
  NotificationListResult,
  RetryNotificationsResult,
} from "./notification-schema";
import {
  getMyNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  retryPendingNotificationsAdmin,
} from "./notification-service";

export async function loadMyNotificationsAction(input?: {
  limit?: number;
  offset?: number;
  syncPending?: boolean;
}): Promise<NotificationListResult> {
  return getMyNotifications({
    limit: input?.limit,
    offset: input?.offset,
    syncPending: input?.syncPending ?? true,
    includeAdminOutboxSummary: true,
  });
}

export async function markNotificationReadAction(input: {
  notificationId: string;
}): Promise<MarkNotificationReadResult> {
  const result = await markNotificationAsRead({
    notificationId: input?.notificationId ?? "",
  });
  if (result.ok) {
    revalidatePath("/notifications");
    revalidatePath("/student", "layout");
    revalidatePath("/management", "layout");
  }
  return result;
}

export async function markAllNotificationsReadAction(): Promise<MarkAllNotificationsReadResult> {
  const result = await markAllNotificationsAsRead();
  if (result.ok) {
    revalidatePath("/notifications");
    revalidatePath("/student", "layout");
    revalidatePath("/management", "layout");
  }
  return result;
}

export async function retryPendingNotificationsAction(input?: {
  limit?: number;
}): Promise<RetryNotificationsResult> {
  const result = await retryPendingNotificationsAdmin({
    limit: input?.limit,
  });
  if (result.ok) {
    revalidatePath("/notifications");
    revalidatePath("/student", "layout");
    revalidatePath("/management", "layout");
  }
  return result;
}
