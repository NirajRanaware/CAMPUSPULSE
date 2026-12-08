import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { ManagementDashboardView } from "@/features/management";
import {
  SAMPLE_MANAGEMENT_PORTAL_PROFILE,
  SAMPLE_PORTAL_DEPARTMENTS,
  SAMPLE_PORTAL_ISSUES,
} from "@/features/management/data/portal-sample-fixtures";
import { getManagementWorkspaceData } from "@/features/management/service";
import { getServerAuthContext } from "@/lib/auth/profile";
import { buildLoginPath } from "@/lib/auth/redirects";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `Management Dashboard — ${APP_IDENTITY.name}`,
  description: `Management Portal live issue overview and department assignment queue for ${APP_IDENTITY.name}.`,
};

function ManagementDashboardLoadingFallback() {
  return (
    <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Loading Management Dashboard..." />
    </div>
  );
}

async function ManagementDashboardContent() {
  const { isConfigured } = getSupabaseConnectionStatus();

  if (!isConfigured) {
    return (
      <ManagementDashboardView
        actorName={SAMPLE_MANAGEMENT_PORTAL_PROFILE.name}
        role="admin"
        issues={SAMPLE_PORTAL_ISSUES}
        allDepartments={SAMPLE_PORTAL_DEPARTMENTS}
        isSupabaseConfigured={true}
        isSampleMode={true}
      />
    );
  }

  const auth = await getServerAuthContext();
  if (auth.status === "unauthenticated") {
    return (
      <ManagementDashboardView
        actorName={SAMPLE_MANAGEMENT_PORTAL_PROFILE.name}
        role="admin"
        issues={SAMPLE_PORTAL_ISSUES}
        allDepartments={SAMPLE_PORTAL_DEPARTMENTS}
        isSupabaseConfigured={true}
        isSampleMode={true}
      />
    );
  }

  const workspace = await getManagementWorkspaceData();

  if (!workspace.ok) {
    if (workspace.reason === "unauthenticated") {
      redirect(buildLoginPath({ reason: "auth_required" }));
    }

    return (
      <ManagementDashboardView
        loadError={workspace.errorMessage}
        isSupabaseConfigured={true}
      />
    );
  }

  return (
    <ManagementDashboardView
      actorName={workspace.actorName}
      role={workspace.role}
      staffDepartmentName={workspace.staffDepartmentName}
      issues={workspace.issues}
      allDepartments={workspace.allDepartments}
      isSupabaseConfigured={true}
    />
  );
}

export default function ManagementDashboardPage() {
  return (
    <Suspense fallback={<ManagementDashboardLoadingFallback />}>
      <ManagementDashboardContent />
    </Suspense>
  );
}
