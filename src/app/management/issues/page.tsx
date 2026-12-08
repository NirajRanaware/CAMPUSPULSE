import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import {
  IssuesManagementView,
  isValidManagementUuid,
  type AssignmentQueueFilter,
} from "@/features/management";
import {
  SAMPLE_PORTAL_DEPARTMENTS,
  SAMPLE_PORTAL_ISSUES,
  SAMPLE_PORTAL_UPDATES_BY_ISSUE_ID,
} from "@/features/management/data/portal-sample-fixtures";
import { getManagementWorkspaceData } from "@/features/management/service";
import { getServerAuthContext } from "@/lib/auth/profile";
import { buildLoginPath } from "@/lib/auth/redirects";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `Issues Management — ${APP_IDENTITY.name}`,
  description: `Inspect reported campus complaints, assign departments, and review department queues in ${APP_IDENTITY.name}.`,
};

function IssuesManagementLoadingFallback() {
  return (
    <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Loading campus issues and departments..." />
    </div>
  );
}

async function IssuesManagementContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ isConfigured }, resolvedSearchParams] = await Promise.all([
    Promise.resolve(getSupabaseConnectionStatus()),
    searchParams,
  ]);

  const rawAssignment = resolvedSearchParams.assignment;
  const assignmentValue = Array.isArray(rawAssignment)
    ? rawAssignment[0]
    : rawAssignment;
  const initialAssignmentFilter: AssignmentQueueFilter =
    assignmentValue === "unassigned" || assignmentValue === "assigned"
      ? assignmentValue
      : "all";

  const rawDeptId = resolvedSearchParams.departmentId;
  const deptValue = Array.isArray(rawDeptId) ? rawDeptId[0] : rawDeptId;
  const initialDepartmentId =
    typeof deptValue === "string" && isValidManagementUuid(deptValue)
      ? deptValue.trim()
      : "all";

  if (!isConfigured) {
    return (
      <IssuesManagementView
        role="admin"
        issues={SAMPLE_PORTAL_ISSUES}
        activeDepartments={SAMPLE_PORTAL_DEPARTMENTS}
        allDepartments={SAMPLE_PORTAL_DEPARTMENTS}
        updatesByIssueId={SAMPLE_PORTAL_UPDATES_BY_ISSUE_ID}
        isSupabaseConfigured={true}
        isSampleMode={true}
        initialAssignmentFilter={initialAssignmentFilter}
        initialDepartmentId={initialDepartmentId}
      />
    );
  }

  const auth = await getServerAuthContext();
  if (auth.status === "unauthenticated") {
    return (
      <IssuesManagementView
        role="admin"
        issues={SAMPLE_PORTAL_ISSUES}
        activeDepartments={SAMPLE_PORTAL_DEPARTMENTS}
        allDepartments={SAMPLE_PORTAL_DEPARTMENTS}
        updatesByIssueId={SAMPLE_PORTAL_UPDATES_BY_ISSUE_ID}
        isSupabaseConfigured={true}
        isSampleMode={true}
        initialAssignmentFilter={initialAssignmentFilter}
        initialDepartmentId={initialDepartmentId}
      />
    );
  }

  const workspace = await getManagementWorkspaceData();

  if (!workspace.ok) {
    if (workspace.reason === "unauthenticated") {
      redirect(buildLoginPath({ reason: "auth_required" }));
    }

    return (
      <IssuesManagementView
        loadError={workspace.errorMessage}
        isSupabaseConfigured={true}
        initialAssignmentFilter={initialAssignmentFilter}
        initialDepartmentId={initialDepartmentId}
      />
    );
  }

  return (
    <IssuesManagementView
      role={workspace.role}
      staffDepartmentName={workspace.staffDepartmentName}
      issues={workspace.issues}
      activeDepartments={workspace.activeDepartments}
      allDepartments={workspace.allDepartments}
      updatesByIssueId={workspace.updatesByIssueId}
      updatesWarning={workspace.updatesWarning}
      isSupabaseConfigured={true}
      initialAssignmentFilter={initialAssignmentFilter}
      initialDepartmentId={initialDepartmentId}
    />
  );
}

export default function ManagementIssuesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<IssuesManagementLoadingFallback />}>
      <IssuesManagementContent searchParams={searchParams} />
    </Suspense>
  );
}
