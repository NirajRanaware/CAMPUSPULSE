import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireRole } from "@/lib/auth/rbac";
import { generateManagementCopilotResponse } from "@/lib/ai/management-copilot";
import {
  aggregateManagementCopilotContext,
  COPILOT_DB_ISSUE_LIMIT,
  COPILOT_PRIVACY_REPHRASE_MESSAGE,
  type CopilotDepartmentRecord,
  type CopilotHistoryTurn,
  type CopilotIssueRecord,
  inspectCopilotQuestionForIdentifiers,
  type ManagementCopilotContext,
  validateCopilotQuestionInput,
} from "@/lib/ai/management-copilot-schema";
import { getSupabaseConnectionStatus } from "@/lib/supabase";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import type {
  AskManagementCopilotResult,
  ManagementCopilotAccessResult,
  ManagementCopilotContextResult,
} from "./types";

export interface ManagementCopilotServiceDeps {
  readonly isConfigured?: () => boolean;
  readonly getClient?: () => Promise<SupabaseClient<Database>>;
  readonly generateResponse?: typeof generateManagementCopilotResponse;
  readonly dbIssueLimit?: number;
  readonly now?: () => string;
}

function mapCopilotDbError(
  error: { code?: string; message?: string } | null,
): string {
  switch (error?.code) {
    case "42501":
      return "Your account does not currently hold database permission to read campus complaint summaries.";
    case "42P01":
      return "Campus database schema is not initialized yet. Run database migrations first.";
    default:
      return "Unable to retrieve live campus complaint data for the Copilot right now.";
  }
}

/**
 * Verifies administrator authorization cleanly without triggering campus-wide
 * reads when unauthenticated or non-admin.
 */
export async function verifyManagementCopilotAccess(
  deps: ManagementCopilotServiceDeps = {},
): Promise<ManagementCopilotAccessResult> {
  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to use live Copilot intelligence.",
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
          "Administrator access is required to use the CAMPUSPULSE Management Copilot.",
      };
    }

    return {
      ok: true,
      actorName: adminCheck.value.fullName,
    };
  } catch (error) {
    console.error("[management/copilot-access] Unexpected failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapCopilotDbError(null),
    };
  }
}

/**
 * Retrieves bounded non-identifying complaint metadata (excluding titles,
 * descriptions, comments, and reporter details) and active departments via the
 * verified administrator SSR Supabase client (never service_role).
 */
async function loadCopilotContextWithClient(
  supabase: SupabaseClient<Database>,
  deps: ManagementCopilotServiceDeps,
): Promise<ManagementCopilotContextResult> {
  const dbLimit = Math.max(1, deps.dbIssueLimit ?? COPILOT_DB_ISSUE_LIMIT);

  const { data: deptRows, error: deptError } = await supabase
    .from("departments")
    .select("id, name, code, is_active")
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (deptError) {
    console.error("[management/copilot-context] Departments query failed", {
      code: deptError.code ?? "unknown",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapCopilotDbError(deptError),
    };
  }

  // Fetch dbLimit + 1 rows strictly selecting non-identifying metadata
  // (excluding title, id, reporter_id, description, and ai_analysis).
  const { data: issueRows, error: issueError } = await supabase
    .from("issues")
    .select(
      "ticket_number, category, priority, status, department_id, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(dbLimit + 1);

  if (issueError) {
    console.error("[management/copilot-context] Issues query failed", {
      code: issueError.code ?? "unknown",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapCopilotDbError(issueError),
    };
  }

  const departments: CopilotDepartmentRecord[] = (deptRows ?? [])
    .filter((d) => d.is_active === true)
    .map((d) => ({
      id: d.id,
      name: d.name,
      code: d.code,
      isActive: d.is_active,
    }));

  const rows = issueRows ?? [];
  const hasMoreRecordsBeyondLimit = rows.length > dbLimit;

  const issues: CopilotIssueRecord[] = rows.slice(0, dbLimit).map((row) => ({
    ticketNumber: row.ticket_number,
    category: row.category,
    priority: row.priority,
    status: row.status,
    departmentId: row.department_id,
    createdAt: row.created_at,
  }));

  const nowIso = (deps.now ?? (() => new Date().toISOString()))();
  const context: ManagementCopilotContext = aggregateManagementCopilotContext(
    issues,
    departments,
    {
      dbLimit,
      hasMoreRecordsBeyondLimit,
      nowIso,
    },
  );

  return {
    ok: true,
    context,
  };
}

export async function getManagementCopilotContext(
  deps: ManagementCopilotServiceDeps = {},
): Promise<ManagementCopilotContextResult> {
  const configured = (
    deps.isConfigured ?? (() => getSupabaseConnectionStatus().isConfigured)
  )();

  if (!configured) {
    return {
      ok: false,
      reason: "unconfigured",
      message:
        "Supabase environment variables are not configured. Copilot context requires live complaint records.",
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
          "Only campus administrators may query campus-wide Copilot complaint intelligence.",
      };
    }

    return await loadCopilotContextWithClient(supabase, deps);
  } catch (error) {
    console.error("[management/copilot-context] Unexpected failure", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapCopilotDbError(null),
    };
  }
}

/**
 * Answers an administrator natural-language question strictly read-only:
 * validates input -> verifies admin role -> screens question for obvious
 * personal identifiers -> retrieves bounded non-identifying metadata -> invokes
 * Gemini with deterministic fallback. Never alters database state or logs raw
 * questions.
 */
export async function askManagementCopilot(
  rawInput: {
    readonly question: string;
    readonly recentHistory?: readonly CopilotHistoryTurn[];
  },
  deps: ManagementCopilotServiceDeps = {},
): Promise<AskManagementCopilotResult> {
  const questionValidation = validateCopilotQuestionInput(rawInput?.question);
  if (!questionValidation.ok) {
    return {
      ok: false,
      reason: "validation_error",
      message: questionValidation.error,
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
        "Supabase environment variables are not configured. Copilot context requires live complaint records.",
    };
  }

  let contextResult: ManagementCopilotContextResult;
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
          "Only campus administrators may query campus-wide Copilot complaint intelligence.",
      };
    }

    const privacyCheck = inspectCopilotQuestionForIdentifiers(
      questionValidation.question,
    );
    if (privacyCheck.hasIdentifyingInfo) {
      console.warn("[management/copilot] Question blocked by privacy screen", {
        reason: "privacy_blocked",
        categories: privacyCheck.detectedCategories,
      });
      return {
        ok: false,
        reason: "validation_error",
        message: COPILOT_PRIVACY_REPHRASE_MESSAGE,
      };
    }

    contextResult = await loadCopilotContextWithClient(supabase, deps);
  } catch (error) {
    console.error("[management/copilot] Unexpected authorization/context error", {
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "database_error",
      message: mapCopilotDbError(null),
    };
  }

  if (!contextResult.ok) {
    return {
      ok: false,
      reason: contextResult.reason,
      message: contextResult.message,
    };
  }

  const sanitizedHistory: CopilotHistoryTurn[] = Array.isArray(
    rawInput?.recentHistory,
  )
    ? rawInput.recentHistory
        .filter(
          (item): item is CopilotHistoryTurn =>
            Boolean(item) &&
            (item.role === "coordinator" || item.role === "copilot") &&
            typeof item.text === "string" &&
            item.text.trim().length > 0 &&
            !inspectCopilotQuestionForIdentifiers(item.text).hasIdentifyingInfo,
        )
        .slice(-4)
        .map((item) => ({
          role: item.role,
          text: item.text.trim().slice(0, 300),
        }))
    : [];

  const generate = deps.generateResponse ?? generateManagementCopilotResponse;
  const outcome = await generate(
    questionValidation.question,
    contextResult.context,
    { recentHistory: sanitizedHistory },
  );

  return {
    ok: true,
    question: questionValidation.question,
    outcome,
    contextSummary: {
      retrievedIssueCount: contextResult.context.retrievedIssueCount,
      unresolvedCount: contextResult.context.overallStats.unresolved,
      isBoundedDataset: contextResult.context.isBoundedDataset,
      dbIssueLimit: contextResult.context.dbIssueLimit,
    },
  };
}
