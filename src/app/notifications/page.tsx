import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { ManagementPortalShell } from "@/features/management";
import { NotificationsPageView } from "@/features/notifications";
import { NOTIFICATION_PAGE_SIZE } from "@/features/notifications/notification-schema";
import { getMyNotifications } from "@/features/notifications/notification-service";
import { StudentPortalShell } from "@/features/student";
import {
  getInitialsFromName,
  getRoleDisplayLabel,
} from "@/lib/auth/profile";
import { buildLoginPath } from "@/lib/auth/redirects";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `Notifications — ${APP_IDENTITY.name}`,
  description: `In-app notifications history and unread alert management for ${APP_IDENTITY.name}.`,
};

function NotificationsFallback() {
  return (
    <div className="flex min-h-[300px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Loading notifications..." />
    </div>
  );
}

async function NotificationsContent() {
  const { isConfigured } = getSupabaseConnectionStatus();

  if (!isConfigured) {
    return (
      <StudentPortalShell>
        <NotificationsPageView isSupabaseConfigured={false} />
      </StudentPortalShell>
    );
  }

  const res = await getMyNotifications({
    limit: NOTIFICATION_PAGE_SIZE,
    offset: 0,
    syncPending: true,
    includeAdminOutboxSummary: true,
  });

  if (!res.ok) {
    if (res.reason === "unauthenticated") {
      redirect(buildLoginPath({ reason: "auth_required" }));
    }

    return (
      <StudentPortalShell enableLogout>
        <NotificationsPageView
          isSupabaseConfigured={true}
          loadError={res.message}
        />
      </StudentPortalShell>
    );
  }

  const profile = {
    name: res.actorName,
    initials: getInitialsFromName(res.actorName),
    subtitle: getRoleDisplayLabel(res.role),
  };

  const content = (
    <NotificationsPageView
      isSupabaseConfigured={true}
      initialNotifications={res.notifications}
      initialUnreadCount={res.unreadCount}
      initialHasMore={res.hasMore}
      initialOutboxSummary={res.outboxSummary}
      role={res.role}
    />
  );

  if (res.role === "student") {
    return (
      <StudentPortalShell
        enableLogout
        profile={profile}
        notificationUnreadCount={res.unreadCount}
        initialNotifications={res.notifications}
      >
        {content}
      </StudentPortalShell>
    );
  }

  return (
    <ManagementPortalShell
      enableLogout
      profile={profile}
      notificationUnreadCount={res.unreadCount}
      initialNotifications={res.notifications}
    >
      {content}
    </ManagementPortalShell>
  );
}

export default function NotificationsPage() {
  return (
    <Suspense fallback={<NotificationsFallback />}>
      <NotificationsContent />
    </Suspense>
  );
}
