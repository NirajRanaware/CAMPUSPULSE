import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { DepartmentsView } from "@/features/management";
import {
  SAMPLE_PORTAL_DEPARTMENTS,
  SAMPLE_PORTAL_ISSUES,
} from "@/features/management/data/portal-sample-fixtures";
import { getManagementWorkspaceData } from "@/features/management/service";
import { getServerAuthContext } from "@/lib/auth/profile";
import { buildLoginPath } from "@/lib/auth/redirects";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `Departments — ${APP_IDENTITY.name}`,
  description: `Live department directory and assigned ticket workloads for ${APP_IDENTITY.name}.`,
};

function ManagementDepartmentsLoadingFallback() {
  return (
    <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Loading campus departments..." />
    </div>
  );
}

async function ManagementDepartmentsContent() {
  const { isConfigured } = getSupabaseConnectionStatus();

  if (!isConfigured) {
    return (
      <DepartmentsView
        role="admin"
        allDepartments={SAMPLE_PORTAL_DEPARTMENTS}
        issues={SAMPLE_PORTAL_ISSUES}
        isSupabaseConfigured={true}
        isSampleMode={true}
      />
    );
  }

  const auth = await getServerAuthContext();
  if (auth.status === "unauthenticated") {
    return (
      <DepartmentsView
        role="admin"
        allDepartments={SAMPLE_PORTAL_DEPARTMENTS}
        issues={SAMPLE_PORTAL_ISSUES}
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
      <DepartmentsView
        loadError={workspace.errorMessage}
        isSupabaseConfigured={true}
      />
    );
  }

  return (
    <DepartmentsView
      role={workspace.role}
      staffDepartmentName={workspace.staffDepartmentName}
      allDepartments={workspace.allDepartments}
      issues={workspace.issues}
      isSupabaseConfigured={true}
    />
  );
}

export default function ManagementDepartmentsPage() {
  return (
    <Suspense fallback={<ManagementDepartmentsLoadingFallback />}>
      <ManagementDepartmentsContent />
    </Suspense>
  );
}
