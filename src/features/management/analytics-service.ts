import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ANALYTICS_MAX_RECORDS,
  ANALYTICS_PAGE_SIZE,
  type AnalyticsDepartmentInput,
  type AnalyticsIssueInput,
  computeAnalyticsWindowBounds,
  parseAnalyticsDateRange,
  validateAnalyticsReferenceDate,
} from "@/lib/analytics/analytics-schema";
import { computeManagementAnalytics } from "@/lib/analytics/analytics-engine";
import { requireDepartmentAccess } from "@/lib/auth/rbac";
import { getSupabaseConnectionStatus } from "@/lib/supabase";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import type { ManagementAnalyticsResult } from "./types";

export interface ManagementAnalyticsServiceDeps {
  readonly isConfigured?: () => boolean;
  readonly getClient?: () => Promise<SupabaseClient<Database>>;
  readonly pageSize?: number;
  readonly maxRecords?: number;
  readonly now?: () => string;
}

export interface GetManagementAnalyticsInput {
  readonly dateRange?: unknown;
  readonly referenceNowIso?: unknown;
}

function mapAnalyticsDbError(
  error: { code?: string; message?: string } | null,
): string {
  switch (error?.code) {
    case "42501":
      return "Your account does not currently hold database permission to read management analytics.";
    case "42P01":
      return "Analytics database schema is not initialized yet. Run database migrations first.";
    default:
      return "Unable to retrieve live complaint analytics right now. Please try again shortly.";
  }
}

/**
 * Loads strictly read-only, non-identifying analytics records using the
 * authenticated SSR Supabase client (never a privileged bypass client). Enforces
 * admin campus-wide scope vs department_staff single-department scope and
 * deterministic bounded pagination without fabricating totals on capped sets.
 */
export async function getManagementAnalyticsData(
  input: GetManagementAnalyticsInput = {},
  deps: ManagementAnalyticsServiceDeps = {},
): Promise<ManagementAnalyticsResult> {
  const rangeValidation = parseAnalyticsDateRange(input.dateRange);
  if (!rangeValidation.ok) {
    return {
      ok: false,
      reason: "validation_error",
      message: rangeValidation.error,
    };
  }

  const clockNowIso = deps.now ? deps.now() : new Date().toISOString();
  const clockNowMs = Date.parse(clockNowIso);
  const safeClockMs = Number.isNaN(clockNowMs) ? Date.now() : clockNowMs;
  const referenceDateInput =
    input.referenceNowIso !== undefined ? input.referenceNowIso : clockNowIso;

  const refValidation = validateAnalyticsReferenceDate(
    referenceDateInput,
    safeClockMs,
  );
  if (!refValidation.ok) {
    return {
      ok: false,
      reason: "validation_error",
      message: refValidation.error,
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
        "Supabase environment variables are not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to load live analytics.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    const access = await requireDepartmentAccess(undefined, supabase);
    if (!access.ok) {
      if (access.reason === "unauthenticated") {
        return {
          ok: false,
          reason: "unauthenticated",
          message: access.error.message,
        };
      }

      if (access.reason === "missing_department") {
        return {
          ok: false,
          reason: "missing_department",
          message:
            "Your department staff profile is not assigned to an active campus department yet.",
        };
      }

      return {
        ok: false,
        reason: "forbidden",
        message: access.error.message,
      };
    }

    const profile = access.value;
    if (profile.role !== "admin" && profile.role !== "department_staff") {
      return {
        ok: false,
        reason: "forbidden",
        message:
          "Management or department staff access is required to view complaint analytics.",
      };
    }

    let deptQuery = supabase
      .from("departments")
      .select("id, name, code, is_active");

    // Department staff receive only their own assigned department metadata.
    if (profile.role === "department_staff" && profile.departmentId) {
      deptQuery = deptQuery.eq("id", profile.departmentId);
    }

    const { data: deptRows, error: deptError } = await deptQuery.order("name", {
      ascending: true,
    });

    if (deptError) {
      console.error("[management/analytics] Departments query failed", {
        code: deptError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapAnalyticsDbError(deptError),
      };
    }

    const departments: AnalyticsDepartmentInput[] = (deptRows ?? []).map(
      (d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        isActive: d.is_active,
      }),
    );

    const bounds = computeAnalyticsWindowBounds(
      rangeValidation.range,
      refValidation.nowMs,
    );

    const pageSize = Math.max(1, deps.pageSize ?? ANALYTICS_PAGE_SIZE);
    const maxRecords = Math.max(1, deps.maxRecords ?? ANALYTICS_MAX_RECORDS);
    const totalFetchTarget = maxRecords + 1;

    const collectedIssues: AnalyticsIssueInput[] = [];
    let offset = 0;

    while (collectedIssues.length < totalFetchTarget) {
      const remainingToTarget = totalFetchTarget - collectedIssues.length;
      const batchLimit = Math.min(pageSize, remainingToTarget);
      const rangeEnd = offset + batchLimit - 1;

      // Select strictly non-identifying analytics columns (excludes title,
      // description, reporter_id, location, ai_analysis, updated_at).
      let issuesQuery = supabase
        .from("issues")
        .select(
          "ticket_number, category, priority, status, department_id, created_at, resolved_at",
        );

      // Explicit defense-in-depth department scoping for department_staff.
      if (profile.role === "department_staff" && profile.departmentId) {
        issuesQuery = issuesQuery.eq("department_id", profile.departmentId);
      }

      if (bounds.windowStartIso !== null) {
        issuesQuery = issuesQuery.gte("created_at", bounds.windowStartIso);
      }
      issuesQuery = issuesQuery.lte("created_at", bounds.windowEndIso);

      const { data: pageRows, error: issuesError } = await issuesQuery
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, rangeEnd);

      if (issuesError) {
        console.error("[management/analytics] Issues query failed", {
          code: issuesError.code ?? "unknown",
        });
        return {
          ok: false,
          reason: "database_error",
          message: mapAnalyticsDbError(issuesError),
        };
      }

      const rows = pageRows ?? [];
      for (const row of rows) {
        collectedIssues.push({
          ticketNumber: row.ticket_number,
          category: row.category,
          priority: row.priority,
          status: row.status,
          departmentId: row.department_id,
          createdAt: row.created_at,
          resolvedAt: row.resolved_at ?? null,
        });
      }

      if (rows.length < batchLimit) {
        break;
      }

      offset += rows.length;
    }

    const isCompleteDataset = collectedIssues.length <= maxRecords;
    const boundedIssues = collectedIssues.slice(0, maxRecords);

    const analytics = computeManagementAnalytics(boundedIssues, departments, {
      range: rangeValidation.range,
      role: profile.role,
      staffDepartmentId: profile.departmentId,
      nowIso: refValidation.nowIso,
      isCompleteDataset,
      dbMaxLimit: maxRecords,
    });

    return {
      ok: true,
      analytics,
      actorName: profile.fullName,
    };
  } catch (error) {
    console.error("[management/analytics] Unexpected query failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapAnalyticsDbError(null),
    };
  }
}
