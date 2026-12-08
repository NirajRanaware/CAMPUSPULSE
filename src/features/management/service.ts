import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ISSUE_PRIORITY_META, ISSUE_STATUS_META } from "@/config";
import { parsePersistedComplaintClassification } from "@/lib/ai/classification-schema";
import { recommendDepartmentWithGemini } from "@/lib/ai/department-recommendation";
import type { DepartmentCandidate } from "@/lib/ai/department-recommendation-schema";
import { detectDuplicatesWithGemini } from "@/lib/ai/duplicate-detection";
import {
  DUPLICATE_DB_RETRIEVAL_LIMIT,
  DUPLICATE_LOOKBACK_DAYS,
  type DuplicateSourceIssue,
} from "@/lib/ai/duplicate-detection-schema";
import { calculatePriorityRecommendation } from "@/lib/priority/priority-engine";
import { dispatchNotificationForEvent } from "@/features/notifications/notification-service";
import { getRoleDisplayLabel } from "@/lib/auth/profile";
import {
  canProfileAccessIssue,
  requireDepartmentAccess,
  requireRole,
} from "@/lib/auth/rbac";
import { getSupabaseConnectionStatus } from "@/lib/supabase";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import {
  DATABASE_ISSUE_PRIORITIES,
  type DatabaseIssuePriority,
} from "@/types/database";
import type {
  ApplyIssuePriorityResult,
  AssignIssueDepartmentResult,
  DetectDuplicateIssuesResult,
  GetIssuePriorityRecommendationResult,
  ManagementDepartmentOption,
  ManagementIssueRecord,
  ManagementIssueUpdateItem,
  ManagementWorkspaceDataResult,
  RecommendIssueDepartmentResult,
  UpdateIssueStatusResult,
} from "./types";
import { isValidManagementUuid } from "./validation";
import {
  buildDefaultTransitionDescription,
  isKnownIssueStatus,
  validateStatusTransition,
  validateStatusUpdateNote,
} from "./workflow";

export interface ManagementServiceDeps {
  readonly isConfigured?: () => boolean;
  readonly getClient?: () => Promise<SupabaseClient<Database>>;
  readonly recommendDepartment?: typeof recommendDepartmentWithGemini;
  readonly detectDuplicates?: typeof detectDuplicatesWithGemini;
  readonly now?: () => string;
}

export interface RecommendIssueDepartmentInput {
  readonly issueId: string;
}

export interface DetectDuplicateIssuesInput {
  readonly issueId: string;
}

export interface AssignIssueDepartmentInput {
  readonly issueId: string;
  readonly departmentId: string;
}

export interface UpdateIssueStatusInput {
  readonly issueId: string;
  readonly targetStatus: string;
  readonly note?: string;
}

function mapManagementDbError(
  error: { code?: string; message?: string } | null,
): string {
  switch (error?.code) {
    case "42501":
      return "Your account does not currently have database permission for this management action.";
    case "42P01":
      return "Management database schema is not initialized yet. Run the database migrations first.";
    case "23503":
      return "The referenced complaint or department record could not be linked cleanly.";
    case "23514":
      return "The status update could not satisfy database integrity requirements. Provide a valid update description.";
    case "PGRST116":
      return "The target complaint could not be confirmed after updating. Please refresh and verify.";
    default:
      return "We could not complete this management request cleanly. Please try again shortly.";
  }
}

/**
 * Loads scoped campus issues, department metadata, and chronological status
 * update history for verified admins (campus-wide) or department_staff
 * (strictly scoped to their assigned department).
 */
export async function getManagementWorkspaceData(
  deps: ManagementServiceDeps = {},
): Promise<ManagementWorkspaceDataResult> {
  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      errorMessage:
        "Supabase environment variables are not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable live management queues.",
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
          errorMessage: access.error.message,
        };
      }

      if (access.reason === "missing_department") {
        return {
          ok: false,
          reason: "missing_department",
          errorMessage:
            "Your department staff profile is not linked to an assigned campus department yet.",
        };
      }

      return {
        ok: false,
        reason: "forbidden",
        errorMessage: access.error.message,
      };
    }

    const profile = access.value;
    if (profile.role !== "admin" && profile.role !== "department_staff") {
      return {
        ok: false,
        reason: "forbidden",
        errorMessage: "Management authorization is required to view these records.",
      };
    }

    const { data: deptRows, error: deptError } = await supabase
      .from("departments")
      .select("id, name, code, description, is_active")
      .order("name", { ascending: true });

    if (deptError) {
      console.error("[management/get-workspace] Departments query failed", {
        code: deptError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        errorMessage: mapManagementDbError(deptError),
      };
    }

    const mappedDepartments: ManagementDepartmentOption[] = (deptRows ?? []).map(
      (row) => ({
        id: row.id,
        name: row.name,
        code: row.code,
        description: row.description,
        isActive: row.is_active,
      }),
    );

    const departmentById = new Map(
      mappedDepartments.map((dept) => [dept.id, dept]),
    );

    let issuesQuery = supabase
      .from("issues")
      .select(
        "id, ticket_number, title, description, category, location, priority, status, affected_count, department_id, ai_analysis, created_at, updated_at, resolved_at",
      );

    // Explicit defense-in-depth department filter for department_staff
    // matching PostgreSQL issues_select_scoped RLS.
    if (profile.role === "department_staff" && profile.departmentId) {
      issuesQuery = issuesQuery.eq("department_id", profile.departmentId);
    }

    const { data: issueRows, error: issueError } = await issuesQuery.order(
      "created_at",
      { ascending: false },
    );

    if (issueError) {
      console.error("[management/get-workspace] Issues query failed", {
        code: issueError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        errorMessage: mapManagementDbError(issueError),
      };
    }

    const issues: ManagementIssueRecord[] = (issueRows ?? []).map((row) => {
      const assignedDept = row.department_id
        ? departmentById.get(row.department_id) ?? null
        : null;

      return {
        id: row.id,
        ticketNumber: row.ticket_number,
        title: row.title,
        description: row.description,
        category: row.category,
        location: row.location,
        priority: row.priority,
        status: row.status,
        affectedCount: row.affected_count,
        departmentId: row.department_id,
        departmentName: assignedDept?.name ?? null,
        departmentCode: assignedDept?.code ?? null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        resolvedAt: row.resolved_at ?? null,
        aiClassification: parsePersistedComplaintClassification(row.ai_analysis),
      };
    });

    const updatesByIssueId: Record<string, ManagementIssueUpdateItem[]> = {};
    let updatesWarning: string | undefined;

    if (issues.length > 0) {
      try {
        const issueIds = issues.map((item) => item.id);
        const { data: updateRows, error: updatesError } = await supabase
          .from("issue_updates")
          .select(
            "id, issue_id, actor_id, previous_status, new_status, description, created_at",
          )
          .in("issue_id", issueIds)
          .order("created_at", { ascending: true });

        if (updatesError) {
          console.error("[management/get-workspace] Updates query failed", {
            code: updatesError.code ?? "unknown",
          });
          updatesWarning =
            "Ticket update history is temporarily unavailable, though complaint records loaded.";
        } else {
          const rows = updateRows ?? [];
          const actorLabels = new Map<string, string>();
          actorLabels.set(
            profile.id,
            `${profile.fullName} (${getRoleDisplayLabel(profile.role)})`,
          );

          // Only admins hold RLS permission on public.profiles to resolve other actors.
          if (profile.role === "admin" && rows.length > 0) {
            const actorIdsToLookup = Array.from(
              new Set(
                rows
                  .map((r) => r.actor_id)
                  .filter(
                    (id): id is string =>
                      typeof id === "string" && id !== profile.id,
                  ),
              ),
            );

            if (actorIdsToLookup.length > 0) {
              try {
                const { data: actorProfiles } = await supabase
                  .from("profiles")
                  .select("id, full_name, role")
                  .in("id", actorIdsToLookup);

                for (const actor of actorProfiles ?? []) {
                  actorLabels.set(
                    actor.id,
                    `${actor.full_name} (${getRoleDisplayLabel(actor.role)})`,
                  );
                }
              } catch {
                // Keep neutral fallback attribution if profile lookup is unavailable.
              }
            }
          }

          for (const row of rows) {
            const list = updatesByIssueId[row.issue_id] ?? [];
            const actorLabel = row.actor_id
              ? actorLabels.get(row.actor_id) ?? "Campus Coordinator"
              : "System Update";

            list.push({
              id: row.id,
              issueId: row.issue_id,
              previousStatus: row.previous_status,
              newStatus: row.new_status,
              description: row.description,
              createdAt: row.created_at,
              actorLabel,
            });
            updatesByIssueId[row.issue_id] = list;
          }
        }
      } catch {
        updatesWarning =
          "Ticket update history is temporarily unavailable, though complaint records loaded.";
      }
    }

    const visibleDepartments =
      profile.role === "admin"
        ? mappedDepartments
        : mappedDepartments.filter((dept) => dept.id === profile.departmentId);

    const activeDepartments =
      profile.role === "admin"
        ? mappedDepartments.filter((dept) => dept.isActive)
        : [];

    const staffDept = profile.departmentId
      ? departmentById.get(profile.departmentId) ?? null
      : null;

    return {
      ok: true,
      role: profile.role,
      actorName: profile.fullName,
      staffDepartmentId: profile.departmentId,
      staffDepartmentName: staffDept?.name ?? null,
      issues,
      activeDepartments,
      allDepartments: visibleDepartments,
      updatesByIssueId,
      updatesWarning,
    };
  } catch (error) {
    console.error("[management/get-workspace] Unexpected failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      errorMessage: mapManagementDbError(null),
    };
  }
}

/**
 * Assigns or reassigns a complaint's department_id strictly on behalf of a
 * verified administrator using the authenticated user-scoped SSR client.
 * Never alters status, priority, ownership, or unrelated issue fields.
 */
export async function assignIssueDepartment(
  rawInput: AssignIssueDepartmentInput,
  deps: ManagementServiceDeps = {},
): Promise<AssignIssueDepartmentResult> {
  const issueId =
    typeof rawInput?.issueId === "string" ? rawInput.issueId.trim() : "";
  const departmentId =
    typeof rawInput?.departmentId === "string"
      ? rawInput.departmentId.trim()
      : "";

  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to assign issues.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    // Derive actor and persisted role strictly from verified session + DB profile.
    const adminCheck = await requireRole(["admin"], supabase);
    if (!adminCheck.ok) {
      if (adminCheck.reason === "unauthenticated") {
        return {
          ok: false,
          reason: "unauthenticated",
          message: adminCheck.error.message,
        };
      }

      return {
        ok: false,
        reason: "forbidden",
        message: "Only campus administrators may assign or reassign departments.",
      };
    }

    if (!isValidManagementUuid(issueId)) {
      return {
        ok: false,
        reason: "validation_error",
        message: "Invalid complaint identifier.",
      };
    }

    if (!isValidManagementUuid(departmentId)) {
      return {
        ok: false,
        reason: "validation_error",
        message: "Please select a valid active department.",
      };
    }

    // Atomic RPC executes row-locked assignment, immutable event capture,
    // and outbox snapshot creation in a single PostgreSQL transaction.
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "assign_issue_department_atomic",
      {
        p_issue_id: issueId,
        p_department_id: departmentId,
      },
    );

    if (rpcError) {
      console.error("[management/assign-department] Atomic assignment RPC failed", {
        code: rpcError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: rpcError.code === "42501" ? "forbidden" : "database_error",
        message:
          rpcError.code === "42501"
            ? "Only campus administrators may assign or reassign departments."
            : mapManagementDbError(rpcError),
      };
    }

    const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    if (!row) {
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(null),
      };
    }

    if (row.outcome === "invalid_department") {
      return {
        ok: false,
        reason: "invalid_department",
        message: "Selected department is unavailable or inactive.",
      };
    }

    if (row.outcome === "not_found") {
      return {
        ok: false,
        reason: "not_found",
        message: "The requested campus complaint could not be found.",
      };
    }

    if (
      !row.ticket_number ||
      !row.department_name ||
      !row.department_code ||
      !row.status ||
      !row.priority
    ) {
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(null),
      };
    }

    // Unchanged assignment emits zero workflow events and skips notification dispatch.
    if (row.outcome === "unchanged") {
      return {
        ok: true,
        issueId: row.issue_id,
        ticketNumber: row.ticket_number,
        departmentId: row.department_id,
        departmentName: row.department_name,
        departmentCode: row.department_code,
        status: row.status,
        priority: row.priority,
        reassigned: row.reassigned,
        message: `Ticket ${row.ticket_number} is already assigned to ${row.department_name} (${row.department_code}).`,
      };
    }

    const dispatchOutcome = await dispatchNotificationForEvent(
      row.event_id,
      supabase,
    );

    return {
      ok: true,
      issueId: row.issue_id,
      ticketNumber: row.ticket_number,
      departmentId: row.department_id,
      departmentName: row.department_name,
      departmentCode: row.department_code,
      status: row.status,
      priority: row.priority,
      reassigned: row.reassigned,
      notificationWarning: dispatchOutcome.warning,
      message: row.reassigned
        ? `Ticket ${row.ticket_number} reassigned to ${row.department_name} (${row.department_code}).`
        : `Ticket ${row.ticket_number} assigned to ${row.department_name} (${row.department_code}).`,
    };
  } catch (error) {
    console.error("[management/assign-department] Unexpected failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapManagementDbError(null),
    };
  }
}

/**
 * Transitions complaint workflow status and inserts a persistent entry into
 * public.issue_updates for verified department_staff (own department only) or
 * admins (campus-wide) via the user-scoped SSR Supabase client.
 */
export async function updateIssueStatus(
  rawInput: UpdateIssueStatusInput,
  deps: ManagementServiceDeps = {},
): Promise<UpdateIssueStatusResult> {
  const issueId =
    typeof rawInput?.issueId === "string" ? rawInput.issueId.trim() : "";
  const rawTargetStatus =
    typeof rawInput?.targetStatus === "string"
      ? rawInput.targetStatus.trim()
      : "";
  const rawNote = typeof rawInput?.note === "string" ? rawInput.note : "";

  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to update ticket statuses.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    // Enforce verified role (admin or department_staff with non-null department).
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
          reason: "forbidden",
          message:
            "Your department staff profile requires an assigned department before updating complaints.",
        };
      }

      return {
        ok: false,
        reason: "forbidden",
        message:
          "Only authorized department staff or campus administrators may update complaint status.",
      };
    }

    const profile = access.value;

    if (!isValidManagementUuid(issueId)) {
      return {
        ok: false,
        reason: "validation_error",
        message: "Invalid complaint identifier.",
      };
    }

    if (!isKnownIssueStatus(rawTargetStatus)) {
      return {
        ok: false,
        reason: "invalid_status",
        message: "The requested workflow status is invalid.",
      };
    }

    const noteValidation = validateStatusUpdateNote(rawTargetStatus, rawNote);
    if (!noteValidation.valid) {
      return {
        ok: false,
        reason: "validation_error",
        message: noteValidation.error ?? "Invalid update explanation.",
      };
    }

    const { data: existingIssue, error: issueLookupError } = await supabase
      .from("issues")
      .select(
        "id, ticket_number, reporter_id, department_id, status, priority, resolved_at",
      )
      .eq("id", issueId)
      .maybeSingle();

    if (issueLookupError) {
      console.error("[management/update-status] Issue lookup failed", {
        code: issueLookupError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(issueLookupError),
      };
    }

    if (!existingIssue) {
      return {
        ok: false,
        reason: "not_found",
        message:
          "The requested campus complaint could not be found or is outside your authorized scope.",
      };
    }

    if (!canProfileAccessIssue(profile, existingIssue)) {
      return {
        ok: false,
        reason: "forbidden",
        message:
          "You are not authorized to update complaints assigned outside your department.",
      };
    }

    const transitionValidation = validateStatusTransition(
      existingIssue.status,
      rawTargetStatus,
      existingIssue.department_id,
    );

    if (!transitionValidation.valid) {
      return {
        ok: false,
        reason: "invalid_transition",
        message:
          transitionValidation.error ?? "Requested status transition is not allowed.",
      };
    }

    const auditDescription =
      noteValidation.normalized.length > 0
        ? noteValidation.normalized
        : buildDefaultTransitionDescription(
            existingIssue.status,
            rawTargetStatus,
          );

    // Atomic RPC transitions issues.status, sets resolved_at, captures the
    // synchronous issue_event, inserts the linked issue_updates row, and snapshots
    // notification_outbox in one ACID PostgreSQL transaction.
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "transition_issue_status_atomic",
      {
        p_issue_id: existingIssue.id,
        p_expected_status: existingIssue.status,
        p_target_status: rawTargetStatus,
        p_description: auditDescription,
      },
    );

    if (rpcError) {
      console.error("[management/update-status] Atomic status RPC failed", {
        code: rpcError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: rpcError.code === "42501" ? "forbidden" : "database_error",
        message:
          rpcError.code === "42501"
            ? "You are not authorized to update this complaint status."
            : mapManagementDbError(rpcError),
      };
    }

    const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    if (!row) {
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(null),
      };
    }

    if (row.outcome === "not_found") {
      return {
        ok: false,
        reason: "not_found",
        message:
          "The requested campus complaint could not be found or is outside your authorized scope.",
      };
    }

    if (row.outcome === "status_conflict") {
      return {
        ok: false,
        reason: "database_error",
        message:
          "Complaint status changed concurrently before your update completed. Please refresh and verify the current status.",
      };
    }

    if (row.outcome === "invalid_transition") {
      return {
        ok: false,
        reason: "invalid_transition",
        message:
          transitionValidation.error ?? "Requested status transition is not allowed.",
      };
    }

    if (
      !row.ticket_number ||
      !row.previous_status ||
      !row.new_status ||
      !row.updated_at ||
      !row.update_id ||
      !row.update_created_at
    ) {
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(null),
      };
    }

    const dispatchOutcome = await dispatchNotificationForEvent(
      row.event_id,
      supabase,
    );

    const actorLabel = `${profile.fullName} (${getRoleDisplayLabel(profile.role)})`;

    return {
      ok: true,
      issueId: row.issue_id,
      ticketNumber: row.ticket_number,
      previousStatus: row.previous_status,
      newStatus: row.new_status,
      resolvedAt: row.resolved_at ?? null,
      updatedAt: row.updated_at,
      notificationWarning: dispatchOutcome.warning,
      updateEntry: {
        id: row.update_id,
        issueId: row.issue_id,
        previousStatus: row.previous_status,
        newStatus: row.new_status,
        description: auditDescription,
        createdAt: row.update_created_at,
        actorLabel,
      },
      message: `Ticket ${row.ticket_number} updated to ${ISSUE_STATUS_META[row.new_status].label}.`,
    };
  } catch (error) {
    console.error("[management/update-status] Unexpected failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapManagementDbError(null),
    };
  }
}

/**
 * Generates an on-demand advisory AI department recommendation strictly for an
 * authenticated administrator using real active departments from PostgreSQL
 * via the authenticated SSR client. Never mutates issues.department_id,
 * priority, status, or any other workflow field.
 */
export async function recommendIssueDepartment(
  rawInput: RecommendIssueDepartmentInput,
  deps: ManagementServiceDeps = {},
): Promise<RecommendIssueDepartmentResult> {
  const issueId =
    typeof rawInput?.issueId === "string" ? rawInput.issueId.trim() : "";

  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Department recommendation requires live complaint and department records.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    // Only verified administrators may inspect cross-department routing
    // recommendations; unauthenticated, student, and department_staff callers
    // are rejected before querying issues or active department pools.
    const adminCheck = await requireRole(["admin"], supabase);
    if (!adminCheck.ok) {
      if (adminCheck.reason === "unauthenticated") {
        return {
          ok: false,
          reason: "unauthenticated",
          message: adminCheck.error.message,
        };
      }

      return {
        ok: false,
        reason: "forbidden",
        message:
          "Only campus administrators may generate AI department recommendations.",
      };
    }

    if (!isValidManagementUuid(issueId)) {
      return {
        ok: false,
        reason: "validation_error",
        message: "Invalid complaint identifier.",
      };
    }

    const { data: issueRow, error: issueError } = await supabase
      .from("issues")
      .select("id, title, description, category")
      .eq("id", issueId)
      .maybeSingle();

    if (issueError) {
      console.error("[management/recommend-department] Issue lookup failed", {
        code: issueError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(issueError),
      };
    }

    if (!issueRow) {
      return {
        ok: false,
        reason: "not_found",
        message: "The requested campus complaint could not be found.",
      };
    }

    const { data: deptRows, error: deptError } = await supabase
      .from("departments")
      .select("id, name, code, description, is_active")
      .eq("is_active", true)
      .order("name", { ascending: true });

    if (deptError) {
      console.error("[management/recommend-department] Departments query failed", {
        code: deptError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(deptError),
      };
    }

    const candidates: DepartmentCandidate[] = (deptRows ?? [])
      .filter((row) => row.is_active === true)
      .map((row) => ({
        id: row.id,
        name: row.name,
        code: row.code,
        description: row.description,
        isActive: row.is_active,
      }));

    const recommend = deps.recommendDepartment ?? recommendDepartmentWithGemini;
    const outcome = await recommend({
      title: issueRow.title,
      description: issueRow.description,
      submittedCategory: issueRow.category,
      candidates,
    });

    if (outcome.status === "unavailable") {
      return {
        ok: true,
        issueId: issueRow.id,
        outcome,
        recommendedDepartment: null,
      };
    }

    const matchedDept = outcome.recommendation.recommended_department_id
      ? candidates.find(
          (dept) => dept.id === outcome.recommendation.recommended_department_id,
        ) ?? null
      : null;

    if (outcome.status === "recommended" && !matchedDept) {
      return {
        ok: true,
        issueId: issueRow.id,
        outcome: {
          status: "unavailable",
          reason: "invalid_output",
          message:
            "AI department recommendation is currently unavailable. Please review the complaint manually.",
        },
        recommendedDepartment: null,
      };
    }

    return {
      ok: true,
      issueId: issueRow.id,
      outcome,
      recommendedDepartment: matchedDept
        ? {
            id: matchedDept.id,
            name: matchedDept.name,
            code: matchedDept.code,
          }
        : null,
    };
  } catch (error) {
    console.error("[management/recommend-department] Unexpected failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapManagementDbError(null),
    };
  }
}

/**
 * Generates an on-demand advisory potential duplicate list strictly for an
 * authenticated administrator using bounded recent complaint reads from
 * PostgreSQL via the authenticated SSR client. Never merges complaints or
 * modifies duplicate_of, department_id, status, priority, or issue_updates.
 */
export async function detectDuplicateIssues(
  rawInput: DetectDuplicateIssuesInput,
  deps: ManagementServiceDeps = {},
): Promise<DetectDuplicateIssuesResult> {
  const issueId =
    typeof rawInput?.issueId === "string" ? rawInput.issueId.trim() : "";

  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Duplicate detection requires live complaint records.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    // Only verified administrators may inspect cross-campus complaints for
    // potential duplicates; students, department_staff, and unauthenticated
    // callers are rejected before querying public.issues.
    const adminCheck = await requireRole(["admin"], supabase);
    if (!adminCheck.ok) {
      if (adminCheck.reason === "unauthenticated") {
        return {
          ok: false,
          reason: "unauthenticated",
          message: adminCheck.error.message,
        };
      }

      return {
        ok: false,
        reason: "forbidden",
        message:
          "Only campus administrators may run AI duplicate complaint detection.",
      };
    }

    if (!isValidManagementUuid(issueId)) {
      return {
        ok: false,
        reason: "validation_error",
        message: "Invalid complaint identifier.",
      };
    }

    const { data: issueRow, error: issueError } = await supabase
      .from("issues")
      .select(
        "id, ticket_number, title, description, category, location, status, created_at",
      )
      .eq("id", issueId)
      .maybeSingle();

    if (issueError) {
      console.error("[management/detect-duplicates] Target issue lookup failed", {
        code: issueError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(issueError),
      };
    }

    if (!issueRow) {
      return {
        ok: false,
        reason: "not_found",
        message: "The requested campus complaint could not be found.",
      };
    }

    const nowIso = (deps.now ?? (() => new Date().toISOString()))();
    const nowMs = Date.parse(nowIso);
    const safeNowMs = Number.isNaN(nowMs) ? Date.now() : nowMs;
    const lookbackCutoffIso = new Date(
      safeNowMs - DUPLICATE_LOOKBACK_DAYS * 86_400_000,
    ).toISOString();

    const { data: candidateRows, error: candidateError } = await supabase
      .from("issues")
      .select(
        "id, ticket_number, title, description, category, location, status, created_at",
      )
      .neq("id", issueRow.id)
      .neq("status", "rejected")
      .gte("created_at", lookbackCutoffIso)
      .order("created_at", { ascending: false })
      .limit(DUPLICATE_DB_RETRIEVAL_LIMIT);

    if (candidateError) {
      console.error("[management/detect-duplicates] Candidate pool query failed", {
        code: candidateError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(candidateError),
      };
    }

    const currentSource: DuplicateSourceIssue = {
      id: issueRow.id,
      ticketNumber: issueRow.ticket_number,
      title: issueRow.title,
      description: issueRow.description,
      category: issueRow.category,
      location: issueRow.location ?? null,
      status: issueRow.status,
      createdAt: issueRow.created_at,
    };

    const candidatePool: DuplicateSourceIssue[] = (candidateRows ?? []).map(
      (row) => ({
        id: row.id,
        ticketNumber: row.ticket_number,
        title: row.title,
        description: row.description,
        category: row.category,
        location: row.location ?? null,
        status: row.status,
        createdAt: row.created_at,
      }),
    );

    const runDetect = deps.detectDuplicates ?? detectDuplicatesWithGemini;
    const outcome = await runDetect(
      {
        currentIssue: currentSource,
        candidatePool,
      },
      {
        now: () => nowIso,
      },
    );

    return {
      ok: true,
      issueId: issueRow.id,
      outcome,
      lookbackDays: DUPLICATE_LOOKBACK_DAYS,
    };
  } catch (error) {
    console.error("[management/detect-duplicates] Unexpected failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapManagementDbError(null),
    };
  }
}

/**
 * Computes an explainable deterministic priority recommendation on demand
 * strictly for an authenticated administrator via the SSR client.
 * Never mutates issues.priority or any workflow field.
 */
export async function getIssuePriorityRecommendation(
  rawInput: { readonly issueId: string },
  deps: ManagementServiceDeps = {},
): Promise<GetIssuePriorityRecommendationResult> {
  const issueId =
    typeof rawInput?.issueId === "string" ? rawInput.issueId.trim() : "";

  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Priority scoring requires live complaint data.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    const adminCheck = await requireRole(["admin"], supabase);
    if (!adminCheck.ok) {
      if (adminCheck.reason === "unauthenticated") {
        return {
          ok: false,
          reason: "unauthenticated",
          message: adminCheck.error.message,
        };
      }

      return {
        ok: false,
        reason: "forbidden",
        message:
          "Only campus administrators may calculate campus-wide priority recommendations.",
      };
    }

    if (!isValidManagementUuid(issueId)) {
      return {
        ok: false,
        reason: "validation_error",
        message: "Invalid complaint identifier.",
      };
    }

    const { data: issueRow, error: issueError } = await supabase
      .from("issues")
      .select(
        "id, ticket_number, title, description, category, status, priority, affected_count, created_at",
      )
      .eq("id", issueId)
      .maybeSingle();

    if (issueError) {
      console.error("[management/priority-recommendation] Issue lookup failed", {
        code: issueError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(issueError),
      };
    }

    if (!issueRow) {
      return {
        ok: false,
        reason: "not_found",
        message: "The requested campus complaint could not be found.",
      };
    }

    const calcResult = calculatePriorityRecommendation(
      {
        issueId: issueRow.id,
        title: issueRow.title,
        description: issueRow.description,
        category: issueRow.category,
        status: issueRow.status,
        affectedCount: issueRow.affected_count,
        createdAt: issueRow.created_at,
      },
      { now: deps.now },
    );

    if (!calcResult.ok) {
      return {
        ok: false,
        reason: calcResult.reason,
        message: calcResult.message,
      };
    }

    return {
      ok: true,
      issueId: issueRow.id,
      currentPriority: issueRow.priority,
      recommendation: calcResult.recommendation,
    };
  } catch (error) {
    console.error("[management/priority-recommendation] Unexpected failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapManagementDbError(null),
    };
  }
}

/**
 * Re-fetches complaint details from PostgreSQL, recalculates deterministic
 * priority server-side (ignoring any client-supplied priority/score), and
 * persists strictly issues.priority for a verified administrator.
 */
export async function applyIssuePriorityRecommendation(
  rawInput: { readonly issueId: string },
  deps: ManagementServiceDeps = {},
): Promise<ApplyIssuePriorityResult> {
  const issueId =
    typeof rawInput?.issueId === "string" ? rawInput.issueId.trim() : "";

  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Priority updates require live database access.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    const adminCheck = await requireRole(["admin"], supabase);
    if (!adminCheck.ok) {
      if (adminCheck.reason === "unauthenticated") {
        return {
          ok: false,
          reason: "unauthenticated",
          message: adminCheck.error.message,
        };
      }

      return {
        ok: false,
        reason: "forbidden",
        message:
          "Only campus administrators may apply priority engine recommendations.",
      };
    }

    if (!isValidManagementUuid(issueId)) {
      return {
        ok: false,
        reason: "validation_error",
        message: "Invalid complaint identifier.",
      };
    }

    const { data: existingIssue, error: fetchError } = await supabase
      .from("issues")
      .select(
        "id, ticket_number, title, description, category, status, priority, affected_count, created_at",
      )
      .eq("id", issueId)
      .maybeSingle();

    if (fetchError) {
      console.error("[management/apply-priority] Issue lookup failed", {
        code: fetchError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(fetchError),
      };
    }

    if (!existingIssue) {
      return {
        ok: false,
        reason: "not_found",
        message: "The requested campus complaint could not be found.",
      };
    }

    // Recompute server-side from live DB row so client cannot tamper with priority.
    const calcResult = calculatePriorityRecommendation(
      {
        issueId: existingIssue.id,
        title: existingIssue.title,
        description: existingIssue.description,
        category: existingIssue.category,
        status: existingIssue.status,
        affectedCount: existingIssue.affected_count,
        createdAt: existingIssue.created_at,
      },
      { now: deps.now },
    );

    if (!calcResult.ok) {
      return {
        ok: false,
        reason: calcResult.reason,
        message: calcResult.message,
      };
    }

    const targetPriority = calcResult.recommendation.recommendedPriority;

    // Update strictly the priority column; never alter status, department_id,
    // duplicate_of, ai_analysis, or other workflow fields.
    const { data: updatedIssue, error: updateError } = await supabase
      .from("issues")
      .update({ priority: targetPriority })
      .eq("id", existingIssue.id)
      .select("id, ticket_number, priority")
      .single();

    if (
      updateError ||
      !updatedIssue ||
      updatedIssue.priority !== targetPriority
    ) {
      console.error("[management/apply-priority] Priority update failed", {
        code: updateError?.code ?? "update_unconfirmed",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(updateError),
      };
    }

    return {
      ok: true,
      issueId: updatedIssue.id,
      ticketNumber: updatedIssue.ticket_number,
      previousPriority: existingIssue.priority,
      priority: updatedIssue.priority,
      recommendation: calcResult.recommendation,
      message: `Ticket ${updatedIssue.ticket_number} priority updated to ${ISSUE_PRIORITY_META[updatedIssue.priority].label} (Score ${calcResult.recommendation.score}/100).`,
    };
  } catch (error) {
    console.error("[management/apply-priority] Unexpected failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapManagementDbError(null),
    };
  }
}

/**
 * Allows a verified administrator to manually override issues.priority
 * independently of the deterministic priority recommendation.
 */
export async function setManualIssuePriority(
  rawInput: { readonly issueId: string; readonly priority: string },
  deps: ManagementServiceDeps = {},
): Promise<ApplyIssuePriorityResult> {
  const issueId =
    typeof rawInput?.issueId === "string" ? rawInput.issueId.trim() : "";
  const rawPriority =
    typeof rawInput?.priority === "string"
      ? rawInput.priority.trim().toLowerCase()
      : "";

  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Priority updates require live database access.",
    };
  }

  try {
    const supabase = deps.getClient
      ? await deps.getClient()
      : await createSupabaseServerClient();

    const adminCheck = await requireRole(["admin"], supabase);
    if (!adminCheck.ok) {
      if (adminCheck.reason === "unauthenticated") {
        return {
          ok: false,
          reason: "unauthenticated",
          message: adminCheck.error.message,
        };
      }

      return {
        ok: false,
        reason: "forbidden",
        message: "Only campus administrators may manually override priority.",
      };
    }

    if (!isValidManagementUuid(issueId)) {
      return {
        ok: false,
        reason: "validation_error",
        message: "Invalid complaint identifier.",
      };
    }

    if (!(DATABASE_ISSUE_PRIORITIES as readonly string[]).includes(rawPriority)) {
      return {
        ok: false,
        reason: "validation_error",
        message: "Please select a valid complaint priority.",
      };
    }

    const targetPriority = rawPriority as DatabaseIssuePriority;

    const { data: existingIssue, error: fetchError } = await supabase
      .from("issues")
      .select("id, ticket_number, priority")
      .eq("id", issueId)
      .maybeSingle();

    if (fetchError) {
      console.error("[management/manual-priority] Issue lookup failed", {
        code: fetchError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(fetchError),
      };
    }

    if (!existingIssue) {
      return {
        ok: false,
        reason: "not_found",
        message: "The requested campus complaint could not be found.",
      };
    }

    const { data: updatedIssue, error: updateError } = await supabase
      .from("issues")
      .update({ priority: targetPriority })
      .eq("id", existingIssue.id)
      .select("id, ticket_number, priority")
      .single();

    if (
      updateError ||
      !updatedIssue ||
      updatedIssue.priority !== targetPriority
    ) {
      console.error("[management/manual-priority] Priority update failed", {
        code: updateError?.code ?? "update_unconfirmed",
      });
      return {
        ok: false,
        reason: "database_error",
        message: mapManagementDbError(updateError),
      };
    }

    return {
      ok: true,
      issueId: updatedIssue.id,
      ticketNumber: updatedIssue.ticket_number,
      previousPriority: existingIssue.priority,
      priority: updatedIssue.priority,
      message: `Ticket ${updatedIssue.ticket_number} priority manually set to ${ISSUE_PRIORITY_META[updatedIssue.priority].label}.`,
    };
  } catch (error) {
    console.error("[management/manual-priority] Unexpected failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapManagementDbError(null),
    };
  }
}
