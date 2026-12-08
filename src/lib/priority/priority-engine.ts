import { STUDENT_REPORT_CATEGORIES } from "@/features/student/constants";
import type { DatabaseIssuePriority, DatabaseIssueStatus } from "@/types/database";

export const PRIORITY_ENGINE_VERSION = "1.0.0" as const;

export const PRIORITY_WEIGHTS = {
  urgency: 0.35,
  impact: 0.3,
  affectedPopulation: 0.2,
  duration: 0.15,
} as const;

export const PRIORITY_BANDS = {
  lowMax: 24,
  mediumMax: 49,
  highMax: 74,
  criticalMax: 100,
} as const;

export const DEFAULT_AFFECTED_COUNT_FALLBACK = 1;
export const AFFECTED_POPULATION_LOG_BASE_PLUS_ONE = 5001;
export const DURATION_MAX_DAYS_FOR_FULL_SCORE = 30;
const MS_PER_DAY = 86_400_000;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ACTIVE_ELIGIBLE_STATUSES = new Set<DatabaseIssueStatus>([
  "submitted",
  "under_review",
  "assigned",
  "in_progress",
]);

const KNOWN_DB_STATUSES = new Set<string>([
  "submitted",
  "under_review",
  "assigned",
  "in_progress",
  "resolved",
  "rejected",
]);

/**
 * Initial demonstration urgency baselines (0..100) per canonical category.
 * Not official campus policy or ML-calibrated weights.
 */
export const CATEGORY_URGENCY_BASELINES: Readonly<Record<string, number>> = {
  Safety: 100,
  Electricity: 70,
  "Water Supply": 65,
  Infrastructure: 55,
  Laboratory: 55,
  Hostel: 50,
  "Internet / Wi-Fi": 45,
  Classroom: 40,
  Cleanliness: 35,
  Other: 30,
};

/**
 * Separate initial demonstration impact baselines (0..100) measuring potential
 * seriousness rather than time-criticality.
 */
export const CATEGORY_IMPACT_BASELINES: Readonly<Record<string, number>> = {
  Safety: 100,
  Electricity: 80,
  "Water Supply": 75,
  Infrastructure: 70,
  Laboratory: 70,
  Hostel: 60,
  Classroom: 55,
  "Internet / Wi-Fi": 50,
  Cleanliness: 45,
  Other: 40,
};

interface EscalationRule {
  readonly id: string;
  readonly boost: number;
  readonly label: string;
  readonly patterns: readonly RegExp[];
}

// Objective urgency escalation indicators (never triggered by all-caps or
// punctuation like "URGENT!!!" alone).
const URGENCY_ESCALATION_RULES: readonly EscalationRule[] = [
  {
    id: "immediate_life_safety",
    boost: 25,
    label: "immediate safety or blocked emergency access indicator",
    patterns: [
      /\bfire\b/i,
      /\bsmoke\b/i,
      /\bgas leak\b/i,
      /\bblocked emergency\b/i,
      /\bemergency exit\b/i,
      /\bstructural collapse\b/i,
    ],
  },
  {
    id: "electrical_or_flood_hazard",
    boost: 20,
    label: "electrical shock/sparking or active flooding indicator",
    patterns: [
      /\bsparking\b/i,
      /\bshort circuit\b/i,
      /\bexposed live wire\b/i,
      /\blive wire\b/i,
      /\bflooding\b/i,
      /\bburst pipe\b/i,
    ],
  },
  {
    id: "essential_service_outage",
    boost: 15,
    label: "complete essential service outage indicator",
    patterns: [
      /\bcomplete outage\b/i,
      /\btotal outage\b/i,
      /\bblackout\b/i,
      /\bpower outage\b/i,
      /\bno water supply\b/i,
    ],
  },
];

// Separate impact consequence rules measuring potential scope/seriousness.
const IMPACT_ESCALATION_RULES: readonly EscalationRule[] = [
  {
    id: "campus_or_exam_disruption",
    boost: 20,
    label: "multi-building, exam, or hazardous-material disruption indicator",
    patterns: [
      /\bentire campus\b/i,
      /\bmultiple buildings\b/i,
      /\bexam hall\b/i,
      /\bexamination\b/i,
      /\bhazardous material\b/i,
      /\bchemical spill\b/i,
    ],
  },
  {
    id: "health_or_equipment_damage",
    boost: 15,
    label: "health, contamination, injury, or major equipment damage indicator",
    patterns: [
      /\bequipment damage\b/i,
      /\bsewage overflow\b/i,
      /\bcontamination\b/i,
      /\binjury risk\b/i,
      /\bslip hazard\b/i,
    ],
  },
];

export interface PriorityFactorScores {
  readonly urgency: number;
  readonly impact: number;
  readonly affectedPopulation: number;
  readonly duration: number;
}

export interface PriorityRecommendation {
  readonly issueId: string;
  readonly score: number;
  readonly recommendedPriority: DatabaseIssuePriority;
  readonly factors: PriorityFactorScores;
  readonly weights: typeof PRIORITY_WEIGHTS;
  readonly explanations: readonly string[];
  readonly calculatedAt: string;
  readonly engineVersion: typeof PRIORITY_ENGINE_VERSION;
}

export interface PriorityCalculationInput {
  readonly issueId: string;
  readonly title: string;
  readonly description: string;
  readonly category: string | null | undefined;
  readonly status: string | null | undefined;
  readonly affectedCount?: number | null;
  readonly createdAt: string;
}

export type PriorityCalculationFailureReason =
  | "invalid_issue_id"
  | "missing_required_fields"
  | "missing_category"
  | "invalid_affected_count"
  | "invalid_timestamp"
  | "inactive_status"
  | "unsupported_status";

export type PriorityCalculationResult =
  | {
      readonly ok: true;
      readonly recommendation: PriorityRecommendation;
    }
  | {
      readonly ok: false;
      readonly reason: PriorityCalculationFailureReason;
      readonly message: string;
    };

function roundTwoDecimals(val: number): number {
  return Math.round(val * 100) / 100;
}

function clamp0To100(val: number): number {
  if (!Number.isFinite(val)) {
    return 0;
  }
  return Math.min(100, Math.max(0, val));
}

function resolveKnownCategoryKey(category: string): {
  readonly canonicalCategory: string;
  readonly isKnownCategory: boolean;
} {
  const trimmed = category.trim();
  const matched = (STUDENT_REPORT_CATEGORIES as readonly string[]).find(
    (item) => item.toLowerCase() === trimmed.toLowerCase(),
  );
  if (matched) {
    return { canonicalCategory: matched, isKnownCategory: true };
  }
  return { canonicalCategory: "Other", isKnownCategory: false };
}

/**
 * Pure Urgency factor scoring (0..100, weight 35%).
 */
export function calculateUrgencyScore(input: {
  readonly category: string;
  readonly title?: string;
  readonly description?: string;
}): {
  readonly score: number;
  readonly explanation: string;
  readonly matchedIndicators: readonly string[];
} {
  const { canonicalCategory, isKnownCategory } = resolveKnownCategoryKey(
    input.category,
  );
  const baseline = CATEGORY_URGENCY_BASELINES[canonicalCategory] ?? 30;
  const text = `${input.title ?? ""} ${input.description ?? ""}`.trim();

  let boost = 0;
  const matchedIndicators: string[] = [];

  for (const rule of URGENCY_ESCALATION_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(text))) {
      boost += rule.boost;
      matchedIndicators.push(rule.label);
    }
  }

  const score = clamp0To100(baseline + boost);
  const categoryClause = isKnownCategory
    ? `${canonicalCategory} category receives an initial baseline urgency of ${baseline}`
    : `Unrecognized category "${input.category.trim()}" falls back conservatively to general baseline ${baseline}`;
  const boostClause =
    matchedIndicators.length > 0
      ? `, adjusted upward for ${matchedIndicators.join("; ")}`
      : "";

  return {
    score: roundTwoDecimals(score),
    explanation: `Urgency (${score}/100): ${categoryClause}${boostClause}.`,
    matchedIndicators,
  };
}

/**
 * Pure Impact factor scoring (0..100, weight 30%).
 */
export function calculateImpactScore(input: {
  readonly category: string;
  readonly title?: string;
  readonly description?: string;
}): {
  readonly score: number;
  readonly explanation: string;
  readonly matchedIndicators: readonly string[];
} {
  const { canonicalCategory, isKnownCategory } = resolveKnownCategoryKey(
    input.category,
  );
  const baseline = CATEGORY_IMPACT_BASELINES[canonicalCategory] ?? 40;
  const text = `${input.title ?? ""} ${input.description ?? ""}`.trim();

  let boost = 0;
  const matchedIndicators: string[] = [];

  for (const rule of IMPACT_ESCALATION_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(text))) {
      boost += rule.boost;
      matchedIndicators.push(rule.label);
    }
  }

  const score = clamp0To100(baseline + boost);
  const categoryClause = isKnownCategory
    ? `${canonicalCategory} category has a baseline seriousness score of ${baseline}`
    : `Unrecognized category "${input.category.trim()}" falls back conservatively to impact baseline ${baseline}`;
  const boostClause =
    matchedIndicators.length > 0
      ? `, increased for ${matchedIndicators.join("; ")}`
      : "";

  return {
    score: roundTwoDecimals(score),
    explanation: `Impact (${score}/100): ${categoryClause}${boostClause}.`,
    matchedIndicators,
  };
}

/**
 * Logarithmic affected-population score (0..100, weight 20%):
 *   A = min(100, 100 * log10(affected_count + 1) / log10(5001))
 */
export function calculateAffectedPopulationScore(
  rawAffectedCount?: number | null,
):
  | {
      readonly ok: true;
      readonly score: number;
      readonly usedDefault: boolean;
      readonly normalizedCount: number;
      readonly explanation: string;
    }
  | {
      readonly ok: false;
      readonly error: string;
    } {
  let count: number;
  let usedDefault = false;

  if (rawAffectedCount === null || rawAffectedCount === undefined) {
    count = DEFAULT_AFFECTED_COUNT_FALLBACK;
    usedDefault = true;
  } else {
    if (
      typeof rawAffectedCount !== "number" ||
      !Number.isFinite(rawAffectedCount) ||
      !Number.isInteger(rawAffectedCount) ||
      rawAffectedCount < 1
    ) {
      return {
        ok: false,
        error: "Affected count must be a positive whole integer.",
      };
    }
    count = rawAffectedCount;
  }

  const rawScore =
    (100 * Math.log10(count + 1)) /
    Math.log10(AFFECTED_POPULATION_LOG_BASE_PLUS_ONE);
  const score = roundTwoDecimals(clamp0To100(rawScore));

  return {
    ok: true,
    score,
    usedDefault,
    normalizedCount: count,
    explanation: usedDefault
      ? `Affected population (${score}/100): Affected count was omitted, using conservative default of ${count}.`
      : `Affected population (${score}/100): Logarithmic score from ${count} reported affected person(s).`,
  };
}

/**
 * Unresolved duration score (0..100, weight 15%), capped at 30 days:
 *   D = min(100, (age_in_days / 30) * 100)
 */
export function calculateDurationScore(
  createdAtIso: string,
  nowIso: string = new Date().toISOString(),
):
  | {
      readonly ok: true;
      readonly score: number;
      readonly ageDays: number;
      readonly isFutureClamped: boolean;
      readonly explanation: string;
    }
  | {
      readonly ok: false;
      readonly error: string;
    } {
  if (typeof createdAtIso !== "string" || createdAtIso.trim().length === 0) {
    return { ok: false, error: "Complaint creation timestamp is required." };
  }

  const createdMs = Date.parse(createdAtIso);
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(createdMs) || Number.isNaN(nowMs)) {
    return { ok: false, error: "Invalid UTC timestamp for duration calculation." };
  }

  const isFutureClamped = createdMs > nowMs;
  const ageDays = Math.max(0, (nowMs - createdMs) / MS_PER_DAY);
  const rawScore = (ageDays / DURATION_MAX_DAYS_FOR_FULL_SCORE) * 100;
  const score = roundTwoDecimals(clamp0To100(rawScore));
  const displayDays = Math.round(ageDays * 10) / 10;

  return {
    ok: true,
    score,
    ageDays: displayDays,
    isFutureClamped,
    explanation: isFutureClamped
      ? `Duration (${score}/100): Timestamp is not in the past; unresolved age clamped conservatively to 0 days.`
      : `Duration (${score}/100): Unresolved for ${displayDays} day(s) relative to 30-day maximum scale.`,
  };
}

/**
 * Shared weighted calculation:
 *   P = (0.35 * U) + (0.30 * I) + (0.20 * A) + (0.15 * D)
 */
export function computeWeightedPriorityScore(
  factors: PriorityFactorScores,
): number {
  const u = clamp0To100(factors.urgency);
  const i = clamp0To100(factors.impact);
  const a = clamp0To100(factors.affectedPopulation);
  const d = clamp0To100(factors.duration);

  const weighted =
    PRIORITY_WEIGHTS.urgency * u +
    PRIORITY_WEIGHTS.impact * i +
    PRIORITY_WEIGHTS.affectedPopulation * a +
    PRIORITY_WEIGHTS.duration * d;

  return Math.round(clamp0To100(weighted));
}

/**
 * Maps final integer score (0..100) to exact database priority enum:
 *   0-24 Low, 25-49 Medium, 50-74 High, 75-100 Critical
 */
export function mapScoreToPriority(score: number): DatabaseIssuePriority {
  const clamped = Math.round(clamp0To100(score));
  if (clamped <= PRIORITY_BANDS.lowMax) {
    return "low";
  }
  if (clamped <= PRIORITY_BANDS.mediumMax) {
    return "medium";
  }
  if (clamped <= PRIORITY_BANDS.highMax) {
    return "high";
  }
  return "critical";
}

/**
 * Validates complaint inputs safely and calculates a deterministic, reproducible
 * advisory priority recommendation without mutating state or invoking Gemini.
 */
export function calculatePriorityRecommendation(
  input: PriorityCalculationInput,
  options: { readonly now?: () => string } = {},
): PriorityCalculationResult {
  const issueId = typeof input?.issueId === "string" ? input.issueId.trim() : "";
  if (!UUID_PATTERN.test(issueId)) {
    return {
      ok: false,
      reason: "invalid_issue_id",
      message: "Invalid complaint identifier for priority calculation.",
    };
  }

  const title = typeof input?.title === "string" ? input.title.trim() : "";
  const description =
    typeof input?.description === "string" ? input.description.trim() : "";
  if (title.length === 0 || description.length === 0) {
    return {
      ok: false,
      reason: "missing_required_fields",
      message:
        "Complaint title and description are required to evaluate priority.",
    };
  }

  const category =
    typeof input?.category === "string" ? input.category.trim() : "";
  if (category.length === 0) {
    return {
      ok: false,
      reason: "missing_category",
      message: "Complaint category is required to evaluate priority.",
    };
  }

  const status = typeof input?.status === "string" ? input.status.trim() : "";
  if (!KNOWN_DB_STATUSES.has(status)) {
    return {
      ok: false,
      reason: "unsupported_status",
      message: "Complaint has an unrecognized workflow status.",
    };
  }

  if (!ACTIVE_ELIGIBLE_STATUSES.has(status as DatabaseIssueStatus)) {
    return {
      ok: false,
      reason: "inactive_status",
      message:
        "Resolved or rejected complaints do not receive active priority recommendations.",
    };
  }

  const affectedRes = calculateAffectedPopulationScore(input.affectedCount);
  if (!affectedRes.ok) {
    return {
      ok: false,
      reason: "invalid_affected_count",
      message: affectedRes.error,
    };
  }

  const calculatedAt = (options.now ?? (() => new Date().toISOString()))();
  if (
    typeof calculatedAt !== "string" ||
    Number.isNaN(Date.parse(calculatedAt))
  ) {
    return {
      ok: false,
      reason: "invalid_timestamp",
      message: "Server calculation timestamp is invalid.",
    };
  }

  const durationRes = calculateDurationScore(input.createdAt, calculatedAt);
  if (!durationRes.ok) {
    return {
      ok: false,
      reason: "invalid_timestamp",
      message: durationRes.error,
    };
  }

  const urgencyRes = calculateUrgencyScore({
    category,
    title,
    description,
  });
  const impactRes = calculateImpactScore({
    category,
    title,
    description,
  });

  const factors: PriorityFactorScores = {
    urgency: urgencyRes.score,
    impact: impactRes.score,
    affectedPopulation: affectedRes.score,
    duration: durationRes.score,
  };

  const score = computeWeightedPriorityScore(factors);
  const recommendedPriority = mapScoreToPriority(score);

  return {
    ok: true,
    recommendation: {
      issueId,
      score,
      recommendedPriority,
      factors,
      weights: PRIORITY_WEIGHTS,
      explanations: [
        urgencyRes.explanation,
        impactRes.explanation,
        affectedRes.explanation,
        durationRes.explanation,
      ],
      calculatedAt,
      engineVersion: PRIORITY_ENGINE_VERSION,
    },
  };
}
