import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { getMyNotifications } from "@/features/notifications/notification-service";
import { DEMO_STUDENT_PROFILE, StudentPortalShell } from "@/features/student";
import {
  buildLoginPath,
  getDefaultRedirectForRole,
  isAllowedRouteForRole,
} from "@/lib/auth/redirects";
import {
  getInitialsFromName,
  getRoleDisplayLabel,
  getServerAuthContext,
} from "@/lib/auth/profile";

function StudentPortalAuthFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <p className="text-small text-muted-foreground">Verifying portal session...</p>
    </div>
  );
}

async function StudentAuthGate({ children }: { children: ReactNode }) {
  const auth = await getServerAuthContext();

  if (auth.status === "unauthenticated" || auth.status === "unconfigured") {
    return (
      <StudentPortalShell enableLogout={false} profile={DEMO_STUDENT_PROFILE}>
        {children}
      </StudentPortalShell>
    );
  }

  if (auth.status === "profile_unavailable") {
    redirect(buildLoginPath({ reason: "profile_unavailable" }));
  }

  if (!isAllowedRouteForRole("/student", auth.profile.role)) {
    redirect(getDefaultRedirectForRole(auth.profile.role));
  }

  const notifSummary = await getMyNotifications({
    limit: 6,
    offset: 0,
    syncPending: true,
  });

  return (
    <StudentPortalShell
      enableLogout
      profile={{
        name: auth.profile.fullName,
        initials: getInitialsFromName(auth.profile.fullName),
        subtitle: getRoleDisplayLabel(auth.profile.role),
      }}
      notificationUnreadCount={notifSummary.ok ? notifSummary.unreadCount : 0}
      initialNotifications={notifSummary.ok ? notifSummary.notifications : []}
    >
      {children}
    </StudentPortalShell>
  );
}

export default function StudentPortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<StudentPortalAuthFallback />}>
      <StudentAuthGate>{children}</StudentAuthGate>
    </Suspense>
  );
}
