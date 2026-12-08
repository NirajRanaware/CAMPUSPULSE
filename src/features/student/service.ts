import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  type ComplaintClassification,
  parsePersistedComplaintClassification,
} from "@/lib/ai/classification-schema";
import { classifyComplaintWithGemini } from "@/lib/ai/gemini";
import { dispatchSubmissionNotificationForIssue } from "@/features/notifications/notification-service";
import { requireRole } from "@/lib/auth/rbac";
import { getSupabaseConnectionStatus } from "@/lib/supabase";
import { persistInitialIssueAiClassification } from "@/lib/supabase/ai-analysis-writer";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  Database,
  DatabaseIssuePriority,
  DatabaseIssueStatus,
} from "@/types/database";
import type {
  ReportFormValues,
  ReportValidationErrors,
  StudentTicketDetail,
  StudentTicketSummary,
  StudentTicketUpdateItem,
} from "./types";
import { validateReportForm } from "./validation";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_PATTERN.test(value.trim());
}

export interface SubmitIssueServiceDeps {
  readonly isConfigured?: () => boolean;
  readonly getClient?: () => Promise<SupabaseClient<Database>>;
  readonly classifyComplaint?: typeof classifyComplaintWithGemini;
  readonly persistClassification?: typeof persistInitialIssueAiClassification;
}

export type StudentServiceDeps = SubmitIssueServiceDeps;

export interface StudentTicketListResult {
  readonly ok: boolean;
  readonly reason?: "unconfigured" | "unauthenticated" | "forbidden" | "database_error";
  readonly tickets: readonly StudentTicketSummary[];
  readonly errorMessage?: string;
}

export type StudentTicketDetailResult =
  | {
      readonly ok: true;
      readonly ticket: StudentTicketDetail;
      readonly updates: readonly StudentTicketUpdateItem[];
      readonly updatesWarning?: string;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "not_found"
        | "database_error";
      readonly errorMessage: string;
    };

export interface SubmittedIssueReceipt {
  readonly id: string;
  readonly ticketNumber: string;
  readonly status: DatabaseIssueStatus;
  readonly priority: DatabaseIssuePriority;
  readonly createdAt: string;
}

export type ComplaintAiSubmissionSummary =
  | {
      readonly availability: "persisted";
      readonly classification: ComplaintClassification;
    }
  | {
      readonly availability: "unavailable";
      readonly warning: string;
    };

export interface SubmitIssueActionResult {
  readonly ok: boolean;
  readonly fieldErrors: ReportValidationErrors;
  readonly formError?: string;
  readonly issue?: SubmittedIssueReceipt;
  readonly successMessage?: string;
  readonly aiClassification?: ComplaintAiSubmissionSummary;
}

function mapSubmissionDbError(error: { code?: string; message?: string } | null): string {
  const code = error?.code ?? "";
  const msg = (error?.message ?? "").toLowerCase();

  if (code === "42501" || msg.includes("row-level security") || msg.includes("permission denied")) {
    return "You are not authorized to submit a campus complaint right now, or database security policies are not yet applied.";
  }

  if (code === "23514") {
    return "Submitted complaint details did not satisfy required field constraints.";
  }

  if (code === "42P01") {
    return "The issues database table is unavailable. Ensure database migrations are applied.";
  }

  if (msg.includes("fetch failed") || msg.includes("network") || msg.includes("timed out")) {
    return "Unable to reach the database right now. Check your connection and try again.";
  }

  return "Could not submit your campus complaint right now. Please try again.";
}

function mapTicketReadError(error: { code?: string; message?: string } | null): string {
  const code = error?.code ?? "";
  const msg = (error?.message ?? "").toLowerCase();

  if (code === "42501" || msg.includes("row-level security") || msg.includes("permission denied")) {
    return "Ticket data could not be loaded because database access policies are missing or denied.";
  }

  if (code === "42P01") {
    return "The campus tickets table is unavailable until database migrations are applied.";
  }

  if (msg.includes("fetch failed") || msg.includes("network") || msg.includes("timed out")) {
    return "Unable to reach the database right now. Please try again shortly.";
  }

  return "Unable to load your campus tickets right now. Please try again.";
}

async function resolveAuthorizedStudentClient(
  deps: StudentServiceDeps,
): Promise<
  | {
      readonly ok: true;
      readonly supabase: SupabaseClient<Database>;
      readonly studentId: string;
      readonly studentName: string;
    }
  | {
      readonly ok: false;
      readonly reason: "unconfigured" | "unauthenticated" | "forbidden";
      readonly message: string;
    }
> {
  const configured =
    deps.isConfigured?.() ?? getSupabaseConnectionStatus().isConfigured;

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Database queries are unavailable because Supabase is not configured in this environment.",
    };
  }

  const supabase = await (deps.getClient ?? (() => createSupabaseServerClient()))();
  const roleCheck = await requireRole(["student"], supabase);

  if (!roleCheck.ok) {
    if (roleCheck.reason === "unauthenticated") {
      return {
        ok: false,
        reason: "unauthenticated",
        message: "Your session has expired or you are not signed in. Please sign in and try again.",
      };
    }

    if (roleCheck.reason === "forbidden_role") {
      return {
        ok: false,
        reason: "forbidden",
        message: "Only student accounts can access student complaint tracking.",
      };
    }

    return {
      ok: false,
      reason: "forbidden",
      message: roleCheck.error.userMessage,
    };
  }

  return {
    ok: true,
    supabase,
    studentId: roleCheck.value.id,
    studentName: roleCheck.value.fullName,
  };
}

/**
 * Validates and persists a student campus complaint using the authenticated
 * caller's SSR Supabase client so PostgreSQL RLS policies and column-level
 * INSERT privileges remain the enforced boundary.
 */
export async function submitStudentComplaint(
  rawInput: ReportFormValues,
  deps: SubmitIssueServiceDeps = {},
): Promise<SubmitIssueActionResult> {
  const configured =
    deps.isConfigured?.() ?? getSupabaseConnectionStatus().isConfigured;

  if (!configured) {
    return {
      ok: false,
      fieldErrors: {},
      formError:
        "Complaint submission is unavailable because Supabase is not configured in this environment.",
    };
  }

  try {
    const supabase = await (deps.getClient ?? (() => createSupabaseServerClient()))();
    const roleCheck = await requireRole(["student"], supabase);

    if (!roleCheck.ok) {
      if (roleCheck.reason === "unauthenticated") {
        return {
          ok: false,
          fieldErrors: {},
          formError: "Your session has expired or you are not signed in. Please sign in and try again.",
        };
      }

      if (roleCheck.reason === "forbidden_role") {
        return {
          ok: false,
          fieldErrors: {},
          formError: "Only student accounts can submit campus complaints through this form.",
        };
      }

      return {
        ok: false,
        fieldErrors: {},
        formError: roleCheck.error.userMessage,
      };
    }

    // Strict allowlist of user-submitted fields; ignores any client-supplied
    // reporter_id, role, status, priority, department_id, or workflow fields.
    const sanitizedInput: ReportFormValues = {
      title: typeof rawInput?.title === "string" ? rawInput.title : "",
      description: typeof rawInput?.description === "string" ? rawInput.description : "",
      category: typeof rawInput?.category === "string" ? rawInput.category : "",
      location: typeof rawInput?.location === "string" ? rawInput.location : "",
      affectedCount: typeof rawInput?.affectedCount === "string" ? rawInput.affectedCount : "",
    };

    const validation = validateReportForm(sanitizedInput);
    if (!validation.isValid) {
      return {
        ok: false,
        fieldErrors: validation.errors,
        formError: "Please correct the highlighted fields and try again.",
      };
    }

    const trimmedAffected = sanitizedInput.affectedCount.trim();
    const parsedAffectedCount =
      trimmedAffected.length === 0 ? 1 : Number(trimmedAffected);

    // Derive reporter_id strictly from the server-verified authenticated profile.
    // Omit id, ticket_number, priority, status, department_id, duplicate_of,
    // ai_analysis, timestamps, and resolved_at so PostgreSQL defaults apply cleanly.
    const { data, error } = await supabase
      .from("issues")
      .insert({
        reporter_id: roleCheck.value.id,
        title: sanitizedInput.title.trim(),
        description: sanitizedInput.description.trim(),
        category: sanitizedInput.category.trim(),
        location: sanitizedInput.location.trim(),
        affected_count: parsedAffectedCount,
      })
      .select("id, ticket_number, status, priority, created_at")
      .single();

    if (error || !data || !data.ticket_number) {
      if (error) {
        console.error("[student/submit-issue] Database insert failed", {
          code: error.code ?? "unknown",
        });
      }
      return {
        ok: false,
        fieldErrors: {},
        formError: mapSubmissionDbError(error),
      };
    }

    let aiClassification: ComplaintAiSubmissionSummary = {
      availability: "unavailable",
      warning:
        "Complaint saved successfully. AI category suggestion is currently unavailable.",
    };

    try {
      const classify = deps.classifyComplaint ?? classifyComplaintWithGemini;
      const persist =
        deps.persistClassification ?? persistInitialIssueAiClassification;

      const classificationOutcome = await classify({
        title: sanitizedInput.title.trim(),
        description: sanitizedInput.description.trim(),
        submittedCategory: sanitizedInput.category.trim(),
      });

      if (classificationOutcome.status === "classified") {
        const persistResult = await persist({
          issueId: data.id,
          expectedReporterId: roleCheck.value.id,
          classification: classificationOutcome.classification,
        });

        if (persistResult.ok) {
          aiClassification = {
            availability: "persisted",
            classification: classificationOutcome.classification,
          };
        }
      }
    } catch {
      // Preserve successful student complaint persistence cleanly when AI or storage fails.
    }

    try {
      await dispatchSubmissionNotificationForIssue(data.id, supabase);
    } catch {
      // Preserve successful student complaint persistence even if secondary notification dispatch fails.
    }

    return {
      ok: true,
      fieldErrors: {},
      issue: {
        id: data.id,
        ticketNumber: data.ticket_number,
        status: data.status,
        priority: data.priority,
        createdAt: data.created_at,
      },
      successMessage:
        "Your complaint has been saved. Use the generated ticket number below to track progress.",
      aiClassification,
    };
  } catch (error) {
    console.error("[student/submit-issue] Unexpected submission failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });

    return {
      ok: false,
      fieldErrors: {},
      formError: mapSubmissionDbError(
        typeof error === "object" && error !== null
          ? (error as { code?: string; message?: string })
          : null,
      ),
    };
  }
}

/**
 * Fetches all complaints submitted by the currently authenticated student,
 * ordered newest first. Enforces ownership both via reporter_id filter and
 * PostgreSQL RLS (issues_select_scoped) using the user-scoped SSR client.
 */
export async function getStudentTickets(
  deps: StudentServiceDeps = {},
): Promise<StudentTicketListResult> {
  try {
    const auth = await resolveAuthorizedStudentClient(deps);
    if (!auth.ok) {
      return {
        ok: false,
        reason: auth.reason,
        tickets: [],
        errorMessage: auth.message,
      };
    }

    const { data, error } = await auth.supabase
      .from("issues")
      .select(
        "id, ticket_number, title, category, location, priority, status, affected_count, created_at, updated_at",
      )
      .eq("reporter_id", auth.studentId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[student/get-tickets] Query failed", {
        code: error.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        tickets: [],
        errorMessage: mapTicketReadError(error),
      };
    }

    const tickets: StudentTicketSummary[] = (data ?? []).map((row) => ({
      id: row.id,
      ticketNumber: row.ticket_number,
      title: row.title,
      category: row.category,
      location: row.location,
      priority: row.priority,
      status: row.status,
      affectedCount: row.affected_count,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));

    return {
      ok: true,
      tickets,
    };
  } catch (error) {
    console.error("[student/get-tickets] Unexpected query failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      tickets: [],
      errorMessage: mapTicketReadError(
        typeof error === "object" && error !== null
          ? (error as { code?: string; message?: string })
          : null,
      ),
    };
  }
}

/**
 * Fetches full details, optional assigned department display metadata, and
 * chronological update history for a single student-owned complaint.
 * Never reveals whether another student's UUID exists.
 */
export async function getStudentTicketDetail(
  rawIssueId: string,
  deps: StudentServiceDeps = {},
): Promise<StudentTicketDetailResult> {
  const normalizedId = typeof rawIssueId === "string" ? rawIssueId.trim() : "";

  try {
    const auth = await resolveAuthorizedStudentClient(deps);
    if (!auth.ok) {
      return {
        ok: false,
        reason: auth.reason,
        errorMessage: auth.message,
      };
    }

    if (!isValidUuid(normalizedId)) {
      return {
        ok: false,
        reason: "not_found",
        errorMessage: "Ticket not found or you do not have permission to view it.",
      };
    }

    const { data: issue, error: issueError } = await auth.supabase
      .from("issues")
      .select(
        "id, ticket_number, title, description, category, location, priority, status, affected_count, department_id, ai_analysis, created_at, updated_at, resolved_at",
      )
      .eq("id", normalizedId)
      .eq("reporter_id", auth.studentId)
      .maybeSingle();

    if (issueError) {
      console.error("[student/get-ticket-detail] Issue lookup failed", {
        code: issueError.code ?? "unknown",
      });
      return {
        ok: false,
        reason: "database_error",
        errorMessage: mapTicketReadError(issueError),
      };
    }

    if (!issue) {
      return {
        ok: false,
        reason: "not_found",
        errorMessage: "Ticket not found or you do not have permission to view it.",
      };
    }

    let departmentName: string | null = null;
    let departmentCode: string | null = null;

    if (issue.department_id) {
      const { data: dept } = await auth.supabase
        .from("departments")
        .select("name, code")
        .eq("id", issue.department_id)
        .maybeSingle();

      if (dept) {
        departmentName = dept.name;
        departmentCode = dept.code;
      }
    }

    const { data: updateRows, error: updatesError } = await auth.supabase
      .from("issue_updates")
      .select("id, previous_status, new_status, description, created_at")
      .eq("issue_id", issue.id)
      .order("created_at", { ascending: true });

    let updatesWarning: string | undefined;
    if (updatesError) {
      console.error("[student/get-ticket-updates] Update history query failed", {
        code: updatesError.code ?? "unknown",
      });
      updatesWarning =
        "Update history is temporarily unavailable, though your ticket details are shown above.";
    }

    const updates: StudentTicketUpdateItem[] = (updateRows ?? []).map((u) => ({
      id: u.id,
      previousStatus: u.previous_status,
      newStatus: u.new_status,
      description: u.description,
      createdAt: u.created_at,
    }));

    return {
      ok: true,
      ticket: {
        id: issue.id,
        ticketNumber: issue.ticket_number,
        title: issue.title,
        description: issue.description,
        category: issue.category,
        location: issue.location,
        priority: issue.priority,
        status: issue.status,
        affectedCount: issue.affected_count,
        createdAt: issue.created_at,
        updatedAt: issue.updated_at,
        resolvedAt: issue.resolved_at,
        departmentName,
        departmentCode,
        departmentAssigned: issue.department_id !== null,
        aiClassification: parsePersistedComplaintClassification(issue.ai_analysis),
      },
      updates,
      updatesWarning,
    };
  } catch (error) {
    console.error("[student/get-ticket-detail] Unexpected failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      errorMessage: mapTicketReadError(
        typeof error === "object" && error !== null
          ? (error as { code?: string; message?: string })
          : null,
      ),
    };
  }
}
