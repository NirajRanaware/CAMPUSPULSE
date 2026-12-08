import "server-only";
import {
  buildDepartmentRecommendationSystemInstruction,
  buildDepartmentRecommendationUserPrompt,
  DEPARTMENT_RECOMMENDATION_JSON_SCHEMA,
  isComplaintContextInsufficientForRecommendation,
} from "./department-recommendation-prompt";
import {
  AI_RECOMMENDATION_CONFIDENCE_THRESHOLD,
  buildServerDepartmentRecommendation,
  type DepartmentCandidate,
  type DepartmentRecommendation,
  type DepartmentRecommendationOutcome,
  type DepartmentRecommendationUnavailableReason,
  validateDepartmentCandidates,
  validateGeminiRecommendationDecision,
} from "./department-recommendation-schema";
import {
  type GeminiClientDeps,
  requestGeminiStructuredJson,
} from "./gemini-client";

export type {
  DepartmentRecommendation,
  DepartmentRecommendationOutcome,
  DepartmentRecommendationUnavailableReason,
};

export interface GeminiDepartmentRecommendationDeps extends GeminiClientDeps {
  readonly confidenceThreshold?: number;
  readonly now?: () => string;
}

const DEFAULT_UNAVAILABLE_MESSAGE =
  "AI department recommendation is currently unavailable. Please review the complaint manually.";

/**
 * Generates an advisory, non-binding department recommendation server-side
 * using Gemini and only verified active department candidates. Never throws
 * raw provider errors or secrets and never writes to the database.
 */
export async function recommendDepartmentWithGemini(
  input: {
    readonly title: string;
    readonly description: string;
    readonly submittedCategory?: string;
    readonly candidates: readonly DepartmentCandidate[];
  },
  deps: GeminiDepartmentRecommendationDeps = {},
): Promise<DepartmentRecommendationOutcome> {
  const candidateValidation = validateDepartmentCandidates(input.candidates);
  if (!candidateValidation.ok) {
    const reason: DepartmentRecommendationUnavailableReason =
      candidateValidation.reason === "empty_candidates"
        ? "no_active_departments"
        : candidateValidation.reason === "duplicate_candidate_ids"
          ? "duplicate_candidates"
          : "invalid_candidates";

    console.info("[ai/department-recommendation] Candidate validation blocked call", {
      reason,
    });

    return {
      status: "unavailable",
      reason,
      message:
        reason === "no_active_departments"
          ? "No active campus departments are available to recommend. Please review department configuration."
          : DEFAULT_UNAVAILABLE_MESSAGE,
    };
  }

  const activeCandidates = candidateValidation.candidates;
  const threshold =
    deps.confidenceThreshold ?? AI_RECOMMENDATION_CONFIDENCE_THRESHOLD;

  const systemInstruction =
    buildDepartmentRecommendationSystemInstruction(threshold);
  const userPrompt = buildDepartmentRecommendationUserPrompt({
    title: input.title,
    description: input.description,
    submittedCategory: input.submittedCategory,
    candidates: activeCandidates,
  });

  const providerResult = await requestGeminiStructuredJson(
    {
      input: userPrompt,
      systemInstruction,
      responseSchema: DEPARTMENT_RECOMMENDATION_JSON_SCHEMA,
      maxOutputTokens: 350,
      logScope: "[ai/department-recommendation]",
    },
    deps,
  );

  if (!providerResult.ok) {
    return {
      status: "unavailable",
      reason: providerResult.reason,
      message: DEFAULT_UNAVAILABLE_MESSAGE,
    };
  }

  const insufficient = isComplaintContextInsufficientForRecommendation(
    input.title,
    input.description,
  );

  const decisionValidation = validateGeminiRecommendationDecision(
    providerResult.outputText,
    {
      candidateIds: activeCandidates.map((dept) => dept.id),
      confidenceThreshold: threshold,
      forceNeedsReview: insufficient,
    },
  );

  if (!decisionValidation.ok) {
    const reason: DepartmentRecommendationUnavailableReason =
      decisionValidation.isJsonSyntaxError ? "invalid_json" : "invalid_output";
    console.warn("[ai/department-recommendation] Model response rejected by validator", {
      reason,
      model: providerResult.model,
    });
    return {
      status: "unavailable",
      reason,
      message: DEFAULT_UNAVAILABLE_MESSAGE,
    };
  }

  const enriched = buildServerDepartmentRecommendation(
    decisionValidation.decision,
    {
      model: providerResult.model,
      recommendedAt: (deps.now ?? (() => new Date().toISOString()))(),
    },
  );

  if (!enriched.ok) {
    console.warn("[ai/department-recommendation] Server metadata enrichment failed", {
      reason: "invalid_output",
      model: providerResult.model,
    });
    return {
      status: "unavailable",
      reason: "invalid_output",
      message: DEFAULT_UNAVAILABLE_MESSAGE,
    };
  }

  if (enriched.recommendation.status === "needs_review") {
    return {
      status: "needs_review",
      recommendation: enriched.recommendation,
    };
  }

  return {
    status: "recommended",
    recommendation: enriched.recommendation,
  };
}
