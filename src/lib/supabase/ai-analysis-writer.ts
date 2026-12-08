import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  isValidIsoTimestamp,
  type ComplaintClassification,
  toAiAnalysisJson,
  validateAiClassificationResponse,
} from "@/lib/ai/classification-schema";
import { requireSupabaseAdminEnv } from "@/lib/env/server";
import type { Database } from "@/types/database";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PersistAiClassificationResult =
  | {
      readonly ok: true;
      readonly status: "recorded";
    }
  | {
      readonly ok: false;
      readonly reason:
        | "missing_service_role_key"
        | "validation_error"
        | "not_eligible"
        | "rpc_error";
      readonly message: string;
    };

export interface AiAnalysisWriterDeps {
  readonly getAdminEnv?: () => {
    supabaseUrl: string;
    supabaseServiceRoleKey: string;
  };
  readonly createAdminClient?: (
    url: string,
    serviceRoleKey: string,
  ) => SupabaseClient<Database>;
}

/**
 * Isolated privileged persistence helper invoking strictly the write-once
 * PostgreSQL RPC `public.record_initial_issue_ai_analysis` after an
 * authenticated student complaint INSERT succeeds.
 *
 * Never exported from client barrels or used for general DB operations.
 */
export async function persistInitialIssueAiClassification(
  input: {
    readonly issueId: string;
    readonly expectedReporterId: string;
    readonly classification: ComplaintClassification;
  },
  deps: AiAnalysisWriterDeps = {},
): Promise<PersistAiClassificationResult> {
  const issueId = typeof input?.issueId === "string" ? input.issueId.trim() : "";
  const expectedReporterId =
    typeof input?.expectedReporterId === "string"
      ? input.expectedReporterId.trim()
      : "";

  if (!UUID_PATTERN.test(issueId) || !UUID_PATTERN.test(expectedReporterId)) {
    return {
      ok: false,
      reason: "validation_error",
      message: "Invalid issue or reporter identifier for classification storage.",
    };
  }

  if (
    !input.classification ||
    !isValidIsoTimestamp(input.classification.classified_at)
  ) {
    return {
      ok: false,
      reason: "validation_error",
      message: "AI classification payload failed pre-persistence validation.",
    };
  }

  // Re-validate immediately prior to database persistence (Section 6.8).
  const recheck = validateAiClassificationResponse(input.classification, {
    model: input.classification.model,
    classifiedAt: input.classification.classified_at,
    confidenceThreshold: 0,
  });

  if (!recheck.ok) {
    return {
      ok: false,
      reason: "validation_error",
      message: "AI classification payload failed pre-persistence validation.",
    };
  }

  let supabaseUrl: string;
  let serviceRoleKey: string;

  try {
    const adminEnv = (deps.getAdminEnv ?? (() => requireSupabaseAdminEnv()))();
    supabaseUrl = adminEnv.supabaseUrl;
    serviceRoleKey = adminEnv.supabaseServiceRoleKey;
  } catch {
    console.info("[supabase/ai-writer] Service-role key unset; skipping AI persistence", {
      reason: "missing_service_role_key",
    });
    return {
      ok: false,
      reason: "missing_service_role_key",
      message: "Server-side AI storage is not configured cleanly.",
    };
  }

  try {
    const adminClient = (
      deps.createAdminClient ??
      ((url: string, key: string) =>
        createClient<Database>(url, key, {
          auth: {
            autoRefreshToken: false,
            persistSession: false,
          },
        }))
    )(supabaseUrl, serviceRoleKey);

    const validatedClassification: ComplaintClassification = {
      ...recheck.classification,
      status: input.classification.status,
    };

    const { data, error } = await adminClient.rpc(
      "record_initial_issue_ai_analysis",
      {
        p_issue_id: issueId,
        p_expected_reporter_id: expectedReporterId,
        p_ai_analysis: toAiAnalysisJson(validatedClassification),
      },
    );

    if (error) {
      console.warn("[supabase/ai-writer] Write-once AI RPC failed", {
        code: error.code ?? "rpc_error",
      });
      return {
        ok: false,
        reason: "rpc_error",
        message: "AI classification could not be persisted to ticket metadata.",
      };
    }

    if (data === "recorded") {
      return {
        ok: true,
        status: "recorded",
      };
    }

    if (data === "invalid_input") {
      return {
        ok: false,
        reason: "validation_error",
        message: "AI classification rejected by database input check.",
      };
    }

    return {
      ok: false,
      reason: "not_eligible",
      message:
        "Ticket is not eligible for initial AI classification (already classified or status changed).",
    };
  } catch (err) {
    console.warn("[supabase/ai-writer] Unexpected RPC error", {
      code:
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code: unknown }).code)
          : "unexpected",
    });
    return {
      ok: false,
      reason: "rpc_error",
      message: "AI classification could not be persisted cleanly.",
    };
  }
}
