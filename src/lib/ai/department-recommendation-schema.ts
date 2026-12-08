export const AI_DEPARTMENT_RECOMMENDATION_TYPE =
  "department_recommendation" as const;

/**
 * Heuristic confidence threshold (0..1) below which department recommendations
 * are flagged as `needs_review`. Treated strictly as a demonstration triage
 * heuristic, never as a statistically calibrated probability.
 */
export const AI_RECOMMENDATION_CONFIDENCE_THRESHOLD = 0.7;

export const AI_RECOMMENDATION_EXPLANATION_MIN_LENGTH = 5;
export const AI_RECOMMENDATION_EXPLANATION_MAX_LENGTH = 280;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DepartmentRecommendationStatus = "recommended" | "needs_review";

export interface DepartmentCandidate {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly description: string | null;
  readonly isActive: boolean;
}

export interface ValidatedDepartmentCandidate {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly description: string | null;
}

export interface DepartmentRecommendation {
  readonly type: typeof AI_DEPARTMENT_RECOMMENDATION_TYPE;
  readonly recommended_department_id: string | null;
  readonly confidence: number;
  readonly explanation: string;
  readonly status: DepartmentRecommendationStatus;
  readonly model: string;
  readonly recommended_at: string;
}

export type DepartmentRecommendationUnavailableReason =
  | "missing_api_key"
  | "timeout"
  | "rate_limited"
  | "provider_auth_error"
  | "network_error"
  | "empty_response"
  | "provider_error"
  | "no_active_departments"
  | "invalid_candidates"
  | "duplicate_candidates"
  | "invalid_json"
  | "invalid_output";

export type DepartmentRecommendationOutcome =
  | {
      readonly status: "recommended";
      readonly recommendation: DepartmentRecommendation;
    }
  | {
      readonly status: "needs_review";
      readonly recommendation: DepartmentRecommendation;
    }
  | {
      readonly status: "unavailable";
      readonly reason: DepartmentRecommendationUnavailableReason;
      readonly message: string;
    };

export type CandidateValidationResult =
  | {
      readonly ok: true;
      readonly candidates: readonly ValidatedDepartmentCandidate[];
    }
  | {
      readonly ok: false;
      readonly reason:
        | "empty_candidates"
        | "invalid_candidates"
        | "duplicate_candidate_ids";
      readonly error: string;
    };

export interface GeminiRecommendationDecision {
  readonly recommended_department_id: string | null;
  readonly confidence: number;
  readonly explanation: string;
  readonly status: DepartmentRecommendationStatus;
}

export type GeminiDecisionValidationResult =
  | {
      readonly ok: true;
      readonly decision: GeminiRecommendationDecision;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly isJsonSyntaxError?: boolean;
    };

export type DepartmentRecommendationValidationResult =
  | {
      readonly ok: true;
      readonly recommendation: DepartmentRecommendation;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly isJsonSyntaxError?: boolean;
    };

// Gemini supplies ONLY the four schema-defined decision fields; server-owned
// metadata (`type`, `model`, `recommended_at`) is never accepted from AI output.
const ALLOWED_GEMINI_DECISION_KEYS = new Set([
  "recommended_department_id",
  "confidence",
  "explanation",
  "status",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizePlainText(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isValidRecommendationIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || value.trim().length === 0) {
    return false;
  }
  const isoPattern =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!isoPattern.test(value)) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

export function isValidDepartmentCandidateUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

/**
 * Filters supplied department records down to valid active candidates only,
 * rejecting malformed UUID/metadata records, duplicate IDs, or empty pools.
 */
export function validateDepartmentCandidates(
  rawCandidates: readonly DepartmentCandidate[],
): CandidateValidationResult {
  if (!Array.isArray(rawCandidates)) {
    return {
      ok: false,
      reason: "invalid_candidates",
      error: "Department candidate list must be an array.",
    };
  }

  const seenActiveIds = new Set<string>();
  const validCandidates: ValidatedDepartmentCandidate[] = [];

  for (const item of rawCandidates) {
    if (!item || typeof item !== "object") {
      return {
        ok: false,
        reason: "invalid_candidates",
        error: "Department candidate record is invalid.",
      };
    }

    if (item.isActive !== true) {
      continue;
    }

    const id = typeof item.id === "string" ? item.id.trim() : "";
    const name = typeof item.name === "string" ? normalizePlainText(item.name) : "";
    const code = typeof item.code === "string" ? normalizePlainText(item.code) : "";

    if (!isValidDepartmentCandidateUuid(id) || name.length === 0 || code.length === 0) {
      return {
        ok: false,
        reason: "invalid_candidates",
        error: "Active department candidate has an invalid UUID, name, or code.",
      };
    }

    const canonicalKey = id.toLowerCase();
    if (seenActiveIds.has(canonicalKey)) {
      return {
        ok: false,
        reason: "duplicate_candidate_ids",
        error: "Duplicate active department candidate identifier detected.",
      };
    }

    seenActiveIds.add(canonicalKey);

    const description =
      typeof item.description === "string"
        ? normalizePlainText(item.description) || null
        : null;

    validCandidates.push({
      id,
      name,
      code,
      description,
    });
  }

  if (validCandidates.length === 0) {
    return {
      ok: false,
      reason: "empty_candidates",
      error: "No active campus departments are available for recommendation.",
    };
  }

  return {
    ok: true,
    candidates: validCandidates,
  };
}

/**
 * Validates strictly the decision fields returned by Gemini
 * (`recommended_department_id`, `confidence`, `explanation`, `status`).
 * Rejects any unexpected key including fabricated `model` or `recommended_at`.
 */
export function validateGeminiRecommendationDecision(
  rawOutput: unknown,
  context: {
    readonly candidateIds: readonly string[];
    readonly confidenceThreshold?: number;
    readonly forceNeedsReview?: boolean;
  },
): GeminiDecisionValidationResult {
  if (!Array.isArray(context.candidateIds) || context.candidateIds.length === 0) {
    return {
      ok: false,
      error: "Active department candidate identifiers are required.",
    };
  }

  const candidateIdSet = new Set(
    context.candidateIds.map((id) => id.trim()).filter(Boolean),
  );
  if (candidateIdSet.size === 0) {
    return {
      ok: false,
      error: "Active department candidate identifiers are required.",
    };
  }

  const threshold =
    context.confidenceThreshold ?? AI_RECOMMENDATION_CONFIDENCE_THRESHOLD;
  if (
    typeof threshold !== "number" ||
    !Number.isFinite(threshold) ||
    threshold < 0 ||
    threshold > 1
  ) {
    return {
      ok: false,
      error: "Configured confidence threshold is invalid.",
    };
  }

  let parsed: unknown = rawOutput;
  if (typeof rawOutput === "string") {
    const trimmed = rawOutput.trim();
    if (trimmed.length === 0) {
      return {
        ok: false,
        error: "AI response was empty.",
      };
    }

    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {
        ok: false,
        error: "AI response was not valid JSON.",
        isJsonSyntaxError: true,
      };
    }
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      error: "AI response must be a JSON object.",
    };
  }

  for (const key of Object.keys(parsed)) {
    if (!ALLOWED_GEMINI_DECISION_KEYS.has(key)) {
      return {
        ok: false,
        error: `Unexpected field "${key}" in AI recommendation response.`,
      };
    }
  }

  if (parsed.recommended_department_id === undefined) {
    return {
      ok: false,
      error: "AI recommended_department_id field is missing.",
    };
  }

  let resolvedDepartmentId: string | null = null;
  if (parsed.recommended_department_id !== null) {
    if (typeof parsed.recommended_department_id !== "string") {
      return {
        ok: false,
        error: "AI recommended_department_id must be a string UUID or null.",
      };
    }
    const candidateId = parsed.recommended_department_id.trim();
    if (!candidateIdSet.has(candidateId)) {
      return {
        ok: false,
        error: "AI recommended department ID does not belong to active candidates.",
      };
    }
    resolvedDepartmentId = candidateId;
  }

  const rawConfidence = parsed.confidence;
  if (
    typeof rawConfidence !== "number" ||
    !Number.isFinite(rawConfidence) ||
    rawConfidence < 0 ||
    rawConfidence > 1
  ) {
    return {
      ok: false,
      error: "AI confidence score must be a finite number between 0 and 1.",
    };
  }

  if (typeof parsed.explanation !== "string") {
    return {
      ok: false,
      error: "AI explanation is missing.",
    };
  }

  const explanation = normalizePlainText(parsed.explanation);
  if (explanation.length < AI_RECOMMENDATION_EXPLANATION_MIN_LENGTH) {
    return {
      ok: false,
      error: "AI explanation is missing or too short.",
    };
  }
  if (explanation.length > AI_RECOMMENDATION_EXPLANATION_MAX_LENGTH) {
    return {
      ok: false,
      error: `AI explanation exceeds ${AI_RECOMMENDATION_EXPLANATION_MAX_LENGTH} characters.`,
    };
  }

  if (
    parsed.status !== undefined &&
    parsed.status !== "recommended" &&
    parsed.status !== "needs_review"
  ) {
    return {
      ok: false,
      error: "AI recommendation status must be recommended or needs_review.",
    };
  }

  if (resolvedDepartmentId === null && parsed.status === "recommended") {
    return {
      ok: false,
      error:
        "AI recommendation cannot use recommended status without an active department ID.",
    };
  }

  const normalizedConfidence = Math.round(rawConfidence * 1000) / 1000;
  const derivedStatus: DepartmentRecommendationStatus =
    context.forceNeedsReview ||
    resolvedDepartmentId === null ||
    parsed.status === "needs_review" ||
    normalizedConfidence < threshold
      ? "needs_review"
      : "recommended";

  return {
    ok: true,
    decision: {
      recommended_department_id: resolvedDepartmentId,
      confidence: normalizedConfidence,
      explanation,
      status: derivedStatus,
    },
  };
}

/**
 * Enriches a validated AI decision strictly with server-owned metadata
 * (`type`, server-configured `model`, and server-clock `recommended_at`).
 */
export function buildServerDepartmentRecommendation(
  decision: GeminiRecommendationDecision,
  serverMeta: {
    readonly model: string;
    readonly recommendedAt?: string;
  },
): DepartmentRecommendationValidationResult {
  const modelName =
    typeof serverMeta.model === "string" ? serverMeta.model.trim() : "";
  if (modelName.length === 0 || modelName.length > 100) {
    return {
      ok: false,
      error: "Configured Gemini model name is invalid.",
    };
  }

  const recommendedAt = serverMeta.recommendedAt ?? new Date().toISOString();
  if (!isValidRecommendationIsoTimestamp(recommendedAt)) {
    return {
      ok: false,
      error: "Recommendation timestamp must be a valid ISO 8601 instant.",
    };
  }

  return {
    ok: true,
    recommendation: {
      type: AI_DEPARTMENT_RECOMMENDATION_TYPE,
      recommended_department_id: decision.recommended_department_id,
      confidence: decision.confidence,
      explanation: decision.explanation,
      status: decision.status,
      model: modelName,
      recommended_at: recommendedAt,
    },
  };
}

/**
 * Validates raw Gemini decision fields and enriches them with server-owned
 * metadata (`type`, configured `model`, and server-generated `recommended_at`).
 */
export function validateDepartmentRecommendationResponse(
  rawOutput: unknown,
  context: {
    readonly candidateIds: readonly string[];
    readonly model: string;
    readonly confidenceThreshold?: number;
    readonly recommendedAt?: string;
    readonly forceNeedsReview?: boolean;
  },
): DepartmentRecommendationValidationResult {
  const decisionResult = validateGeminiRecommendationDecision(rawOutput, {
    candidateIds: context.candidateIds,
    confidenceThreshold: context.confidenceThreshold,
    forceNeedsReview: context.forceNeedsReview,
  });

  if (!decisionResult.ok) {
    return decisionResult;
  }

  return buildServerDepartmentRecommendation(decisionResult.decision, {
    model: context.model,
    recommendedAt: context.recommendedAt,
  });
}
