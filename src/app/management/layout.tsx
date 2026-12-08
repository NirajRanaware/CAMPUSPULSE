import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { ManagementPortalShell } from "@/features/management";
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

function ManagementPortalAuthFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <p className="text-small text-muted-foreground">Verifying portal session...</p>
    </div>
  );
}

async function ManagementAuthGate({ children }: { children: ReactNode }) {
  const auth = await getServerAuthContext();

  if (auth.status === "unauthenticated" || auth.status === "unconfigured") {
    redirect(buildLoginPath({ reason: "auth_required" }));
  }

  if (auth.status === "profile_unavailable") {
    redirect(buildLoginPath({ reason: "profile_unavailable" }));
  }

  if (!isAllowedRouteForRole("/management", auth.profile.role)) {
    redirect(getDefaultRedirectForRole(auth.profile.role));
  }

  return (
    <ManagementPortalShell
      enableLogout
      profile={{
        name: auth.profile.fullName,
        initials: getInitialsFromName(auth.profile.fullName),
        subtitle: getRoleDisplayLabel(auth.profile.role),
      }}
    >
      {children}
    </ManagementPortalShell>
  );
}

export default function ManagementPortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<ManagementPortalAuthFallback />}>
      <ManagementAuthGate>{children}</ManagementAuthGate>
    </Suspense>
  );
}
