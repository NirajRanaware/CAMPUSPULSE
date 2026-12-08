import { STUDENT_REPORT_CATEGORIES } from "@/features/student/constants";
import type { StudentReportCategory } from "@/features/student/types";
import type { Json } from "@/types/database";

export const AI_CLASSIFICATION_TYPE = "complaint_classification" as const;

/**
 * Heuristic confidence threshold (0..1) below which classification results are
 * flagged as `needs_review`. Treated strictly as a demonstration routing heuristic,
 * not a statistically calibrated probability.
 */
export const AI_CLASSIFICATION_CONFIDENCE_THRESHOLD = 0.7;

export const AI_EXPLANATION_MIN_LENGTH = 5;
export const AI_EXPLANATION_MAX_LENGTH = 280;

export type AiClassificationStatus = "completed" | "needs_review";

export interface ComplaintClassification {
  readonly type: typeof AI_CLASSIFICATION_TYPE;
  readonly suggested_category: StudentReportCategory;
  readonly confidence: number;
  readonly explanation: string;
  readonly model: string;
  readonly status: AiClassificationStatus;
  readonly classified_at: string;
}

export type ComplaintClassificationValidationResult =
  | {
      readonly ok: true;
      readonly classification: ComplaintClassification;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

const ALLOWED_RAW_MODEL_KEYS = new Set([
  "type",
  "suggested_category",
  "confidence",
  "explanation",
  "status",
  "model",
  "classified_at",
]);

function isApprovedCategory(value: unknown): value is StudentReportCategory {
  return (
    typeof value === "string" &&
    (STUDENT_REPORT_CATEGORIES as readonly string[]).includes(value)
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizePlainText(raw: string): string {
  // Collapse whitespace cleanly and strip ASCII control characters.
  return raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
}

export function isValidIsoTimestamp(value: unknown): value is string {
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

/**
 * Validates raw model output (JSON string or parsed object) against strict
 * Milestone 5.1 structural, enum, confidence, and safety constraints.
 */
export function validateAiClassificationResponse(
  rawOutput: unknown,
  context: {
    readonly model: string;
    readonly confidenceThreshold?: number;
    readonly classifiedAt?: string;
    readonly forceNeedsReview?: boolean;
  },
): ComplaintClassificationValidationResult {
  const modelName = typeof context.model === "string" ? context.model.trim() : "";
  if (modelName.length === 0 || modelName.length > 100) {
    return {
      ok: false,
      error: "Configured Gemini model name is invalid.",
    };
  }

  const threshold =
    context.confidenceThreshold ?? AI_CLASSIFICATION_CONFIDENCE_THRESHOLD;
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

  const classifiedAt = context.classifiedAt ?? new Date().toISOString();
  if (!isValidIsoTimestamp(classifiedAt)) {
    return {
      ok: false,
      error: "Classification timestamp must be a valid ISO 8601 instant.",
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
    if (!ALLOWED_RAW_MODEL_KEYS.has(key)) {
      return {
        ok: false,
        error: `Unexpected field "${key}" in AI response.`,
      };
    }
  }

  if (
    parsed.type !== undefined &&
    parsed.type !== AI_CLASSIFICATION_TYPE
  ) {
    return {
      ok: false,
      error: "AI classification payload type is invalid.",
    };
  }

  if (!isApprovedCategory(parsed.suggested_category)) {
    return {
      ok: false,
      error: "AI suggested category is missing or unsupported.",
    };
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
  if (explanation.length < AI_EXPLANATION_MIN_LENGTH) {
    return {
      ok: false,
      error: "AI explanation is missing or too short.",
    };
  }

  if (explanation.length > AI_EXPLANATION_MAX_LENGTH) {
    return {
      ok: false,
      error: `AI explanation exceeds ${AI_EXPLANATION_MAX_LENGTH} characters.`,
    };
  }

  if (
    parsed.status !== undefined &&
    parsed.status !== "completed" &&
    parsed.status !== "needs_review"
  ) {
    return {
      ok: false,
      error: "AI classification status must be completed or needs_review.",
    };
  }

  const normalizedConfidence = Math.round(rawConfidence * 1000) / 1000;
  const derivedStatus: AiClassificationStatus =
    context.forceNeedsReview ||
    parsed.status === "needs_review" ||
    normalizedConfidence < threshold
      ? "needs_review"
      : "completed";

  return {
    ok: true,
    classification: {
      type: AI_CLASSIFICATION_TYPE,
      suggested_category: parsed.suggested_category,
      confidence: normalizedConfidence,
      explanation,
      model: modelName,
      status: derivedStatus,
      classified_at: classifiedAt,
    },
  };
}

/**
 * Re-validates a complete persisted ComplaintClassification object immediately
 * prior to database storage or safe UI presentation.
 */
export function parsePersistedComplaintClassification(
  rawJson: unknown,
): ComplaintClassification | null {
  if (!isPlainObject(rawJson)) {
    return null;
  }

  if (
    rawJson.type !== AI_CLASSIFICATION_TYPE ||
    typeof rawJson.model !== "string" ||
    !isValidIsoTimestamp(rawJson.classified_at) ||
    (rawJson.status !== "completed" && rawJson.status !== "needs_review")
  ) {
    return null;
  }

  const validated = validateAiClassificationResponse(rawJson, {
    model: rawJson.model,
    classifiedAt: rawJson.classified_at,
    confidenceThreshold: 0,
  });

  if (!validated.ok) {
    return null;
  }

  return {
    ...validated.classification,
    status: rawJson.status,
  };
}

export function toAiAnalysisJson(
  classification: ComplaintClassification,
): { [key: string]: Json } {
  return {
    type: classification.type,
    suggested_category: classification.suggested_category,
    confidence: classification.confidence,
    explanation: classification.explanation,
    model: classification.model,
    status: classification.status,
    classified_at: classification.classified_at,
  };
}
