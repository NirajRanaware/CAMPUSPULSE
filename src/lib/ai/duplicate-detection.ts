import "server-only";
import {
  buildDuplicateDetectionSystemInstruction,
  buildDuplicateDetectionUserPrompt,
  DUPLICATE_DETECTION_JSON_SCHEMA,
} from "./duplicate-detection-prompt";
import {
  buildServerDuplicateDetectionResult,
  DUPLICATE_DB_RETRIEVAL_LIMIT,
  DUPLICATE_LOOKBACK_DAYS,
  DUPLICATE_MAX_CANDIDATES_FOR_AI,
  DUPLICATE_MAX_RETURNED_SUGGESTIONS,
  DUPLICATE_POSSIBLE_MATCH_THRESHOLD,
  DUPLICATE_STRONG_MATCH_THRESHOLD,
  type DuplicateDetectionOutcome,
  type DuplicateDetectionResult,
  type DuplicateDetectionUnavailableReason,
  type DuplicateSourceIssue,
  selectDuplicateCandidatesForAi,
  validateGeminiDuplicateDecision,
} from "./duplicate-detection-schema";
import {
  type GeminiClientDeps,
  requestGeminiStructuredJson,
} from "./gemini-client";

export type { DuplicateDetectionOutcome, DuplicateDetectionResult };

export interface GeminiDuplicateDetectionDeps extends GeminiClientDeps {
  readonly lookbackDays?: number;
  readonly dbLimit?: number;
  readonly maxCandidatesForAi?: number;
  readonly maxReturnedSuggestions?: number;
  readonly possibleThreshold?: number;
  readonly strongThreshold?: number;
  readonly now?: () => string;
}

const DEFAULT_UNAVAILABLE_MESSAGE =
  "AI duplicate detection is currently unavailable. Please review existing complaints manually.";

/**
 * Compares a current complaint against a bounded, deterministically
 * prefiltered pool of eligible recent complaints using Gemini (`store: false`).
 * Never trusts client-supplied candidates, never leaks secrets or raw complaint
 * bodies in logs, and performs zero database mutations.
 */
export async function detectDuplicatesWithGemini(
  input: {
    readonly currentIssue: DuplicateSourceIssue;
    readonly candidatePool: readonly DuplicateSourceIssue[];
  },
  deps: GeminiDuplicateDetectionDeps = {},
): Promise<DuplicateDetectionOutcome> {
  const referenceNowIso = (deps.now ?? (() => new Date().toISOString()))();
  const possibleThreshold =
    deps.possibleThreshold ?? DUPLICATE_POSSIBLE_MATCH_THRESHOLD;
  const strongThreshold =
    deps.strongThreshold ?? DUPLICATE_STRONG_MATCH_THRESHOLD;
  const maxReturnedSuggestions =
    deps.maxReturnedSuggestions ?? DUPLICATE_MAX_RETURNED_SUGGESTIONS;

  const selectedCandidates = selectDuplicateCandidatesForAi(
    input.currentIssue,
    input.candidatePool,
    {
      lookbackDays: deps.lookbackDays ?? DUPLICATE_LOOKBACK_DAYS,
      dbLimit: deps.dbLimit ?? DUPLICATE_DB_RETRIEVAL_LIMIT,
      maxCandidatesForAi:
        deps.maxCandidatesForAi ?? DUPLICATE_MAX_CANDIDATES_FOR_AI,
      referenceNowIso,
    },
  );

  if (selectedCandidates.length === 0) {
    console.info("[ai/duplicate-detection] No eligible candidates after prefilter", {
      reason: "no_candidates",
    });
    return {
      status: "unavailable",
      reason: "no_candidates",
      message:
        "No eligible recent complaints were found within the comparison window.",
    };
  }

  const trustedById = new Map(
    selectedCandidates.map((cand) => [cand.id, cand]),
  );

  const systemInstruction =
    buildDuplicateDetectionSystemInstruction(possibleThreshold);
  const userPrompt = buildDuplicateDetectionUserPrompt({
    currentIssue: input.currentIssue,
    candidates: selectedCandidates,
  });

  const providerResult = await requestGeminiStructuredJson(
    {
      input: userPrompt,
      systemInstruction,
      responseSchema: DUPLICATE_DETECTION_JSON_SCHEMA,
      maxOutputTokens: 900,
      logScope: "[ai/duplicate-detection]",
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

  const decisionValidation = validateGeminiDuplicateDecision(
    providerResult.outputText,
    {
      currentIssueId: input.currentIssue.id,
      candidateIds: selectedCandidates.map((cand) => cand.id),
      possibleThreshold,
      maxReturnedSuggestions,
    },
  );

  if (!decisionValidation.ok) {
    const reason: DuplicateDetectionUnavailableReason =
      decisionValidation.isJsonSyntaxError ? "invalid_json" : "invalid_output";
    console.warn("[ai/duplicate-detection] Model response rejected by validator", {
      reason,
      model: providerResult.model,
    });
    return {
      status: "unavailable",
      reason,
      message: DEFAULT_UNAVAILABLE_MESSAGE,
    };
  }

  const enriched = buildServerDuplicateDetectionResult(
    decisionValidation.decision,
    {
      currentIssueId: input.currentIssue.id,
      trustedCandidatesById: trustedById,
      model: providerResult.model,
      detectedAt: (deps.now ?? (() => referenceNowIso))(),
      possibleThreshold,
      strongThreshold,
    },
  );

  if (!enriched.ok) {
    console.warn("[ai/duplicate-detection] Server enrichment failed", {
      reason: "invalid_output",
      model: providerResult.model,
    });
    return {
      status: "unavailable",
      reason: "invalid_output",
      message: DEFAULT_UNAVAILABLE_MESSAGE,
    };
  }

  return {
    status: "completed",
    result: enriched.result,
  };
}
