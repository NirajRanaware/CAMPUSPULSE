export const AI_DUPLICATE_DETECTION_TYPE = "duplicate_detection" as const;

export const DUPLICATE_LOOKBACK_DAYS = 90;
export const DUPLICATE_DB_RETRIEVAL_LIMIT = 100;
export const DUPLICATE_MAX_CANDIDATES_FOR_AI = 20;
export const DUPLICATE_MAX_RETURNED_SUGGESTIONS = 5;

/**
 * Demonstration triage thresholds for duplicate candidate confidence.
 * Explicitly treated as heuristic similarity indicators, never as statistically
 * calibrated probabilities or proof of duplication.
 */
export const DUPLICATE_STRONG_MATCH_THRESHOLD = 0.85;
export const DUPLICATE_POSSIBLE_MATCH_THRESHOLD = 0.7;

export const DUPLICATE_EXPLANATION_MIN_LENGTH = 5;
export const DUPLICATE_EXPLANATION_MAX_LENGTH = 280;

export const DUPLICATE_REASONS = [
  "same_location_and_problem",
  "same_underlying_incident",
  "strong_description_similarity",
  "possible_related_issue",
] as const;

export type DuplicateReason = (typeof DUPLICATE_REASONS)[number];

export type DuplicateOverallStatus =
  | "matches_found"
  | "no_matches"
  | "needs_review";

export type DuplicateMatchTier =
  | "strong_potential_match"
  | "possible_match"
  | "needs_review";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "have",
  "has",
  "are",
  "was",
  "were",
  "been",
  "will",
  "not",
  "but",
  "can",
  "cannot",
  "cant",
  "unable",
  "please",
  "help",
  "issue",
  "problem",
  "complaint",
  "campus",
  "students",
  "student",
  "very",
  "there",
  "here",
  "near",
]);

export interface DuplicateSourceIssue {
  readonly id: string;
  readonly ticketNumber: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly location: string | null;
  readonly status: string;
  readonly createdAt: string;
}

export interface GeminiDuplicateCandidate {
  readonly issue_id: string;
  readonly confidence: number;
  readonly explanation: string;
  readonly duplicate_reason: DuplicateReason;
}

export interface GeminiDuplicateDecision {
  readonly candidates: readonly GeminiDuplicateCandidate[];
  readonly overall_status: DuplicateOverallStatus;
}

export interface DuplicateCandidateSuggestion {
  readonly issue_id: string;
  readonly ticket_number: string;
  readonly title: string;
  readonly category: string;
  readonly location: string | null;
  readonly status: string;
  readonly created_at: string;
  readonly confidence: number;
  readonly match_tier: DuplicateMatchTier;
  readonly explanation: string;
  readonly duplicate_reason: DuplicateReason;
}

export interface DuplicateDetectionResult {
  readonly type: typeof AI_DUPLICATE_DETECTION_TYPE;
  readonly current_issue_id: string;
  readonly candidates: readonly DuplicateCandidateSuggestion[];
  readonly status: DuplicateOverallStatus;
  readonly model: string;
  readonly detected_at: string;
}

export type DuplicateDetectionUnavailableReason =
  | "missing_api_key"
  | "timeout"
  | "rate_limited"
  | "provider_auth_error"
  | "network_error"
  | "empty_response"
  | "provider_error"
  | "no_candidates"
  | "invalid_json"
  | "invalid_output";

export type DuplicateDetectionOutcome =
  | {
      readonly status: "completed";
      readonly result: DuplicateDetectionResult;
    }
  | {
      readonly status: "unavailable";
      readonly reason: DuplicateDetectionUnavailableReason;
      readonly message: string;
    };

export type GeminiDuplicateDecisionValidationResult =
  | {
      readonly ok: true;
      readonly decision: GeminiDuplicateDecision;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly isJsonSyntaxError?: boolean;
    };

export type DuplicateDetectionResultValidationResult =
  | {
      readonly ok: true;
      readonly result: DuplicateDetectionResult;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly isJsonSyntaxError?: boolean;
    };

const ALLOWED_TOP_LEVEL_KEYS = new Set(["candidates", "overall_status"]);
const ALLOWED_CANDIDATE_KEYS = new Set([
  "issue_id",
  "confidence",
  "explanation",
  "duplicate_reason",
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

export function isValidDuplicateIsoTimestamp(value: unknown): value is string {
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

export function isValidDuplicateUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

/**
 * Redacts obvious contact PII (emails and phone numbers) before sending
 * text to external AI providers, without mutating database records or masking
 * typical room/building numbers like "Room 204" or ISO dates like "2026-12-08".
 */
export function redactPotentialContactPii(raw: string): string {
  if (typeof raw !== "string" || raw.length === 0) {
    return "";
  }

  let output = raw.replace(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    "[redacted-email]",
  );

  // Match international/parenthesized phone numbers OR 10+ digit sequences OR
  // delimited 3-3-4 / 3-4-4 patterns (never YYYY-MM-DD dates).
  output = output.replace(
    /(?<!\d)(?:\+\d{1,3}[\s.-]?(?:\(\d{2,4}\)|\d{2,5})(?:[\s.-]?\d{2,5}){1,3}|\(\d{3,4}\)[\s.-]?\d{3,4}[\s.-]?\d{3,4}|\d{3}[\s.-]\d{3}[\s.-]\d{4}|\d{10,15})(?!\d)/g,
    "[redacted-phone]",
  );

  return output;
}

function tokenizeKeywords(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return new Set(words);
}

/**
 * Scores a candidate complaint deterministically against the current issue for
 * bounded prefiltering before sending to Gemini. Category is a light boost, never
 * a hard requirement, so cross-category duplicates remain discoverable.
 */
export function scoreDuplicatePrefilterCandidate(
  currentIssue: DuplicateSourceIssue,
  candidate: DuplicateSourceIssue,
): number {
  let score = 0;

  if (
    currentIssue.category.trim().toLowerCase() ===
    candidate.category.trim().toLowerCase()
  ) {
    score += 2;
  }

  const curLocation = (currentIssue.location ?? "").trim().toLowerCase();
  const candLocation = (candidate.location ?? "").trim().toLowerCase();
  if (curLocation.length > 0 && candLocation.length > 0) {
    if (curLocation === candLocation) {
      score += 5;
    } else if (
      curLocation.includes(candLocation) ||
      candLocation.includes(curLocation)
    ) {
      score += 3;
    } else {
      const curLocTokens = tokenizeKeywords(curLocation);
      const candLocTokens = tokenizeKeywords(candLocation);
      let locOverlap = 0;
      for (const token of curLocTokens) {
        if (candLocTokens.has(token)) {
          locOverlap += 1;
        }
      }
      score += locOverlap * 1.5;
    }
  }

  const curTitleTokens = tokenizeKeywords(currentIssue.title);
  const candTitleTokens = tokenizeKeywords(candidate.title);
  const curDescTokens = tokenizeKeywords(currentIssue.description);
  const candDescTokens = tokenizeKeywords(candidate.description);
  const candAllTokens = new Set([...candTitleTokens, ...candDescTokens]);

  for (const token of curTitleTokens) {
    if (candTitleTokens.has(token)) {
      score += 3;
    } else if (candDescTokens.has(token)) {
      score += 1.5;
    }
  }

  for (const token of curDescTokens) {
    if (candAllTokens.has(token)) {
      score += 1.25;
    }
  }

  return Math.round(score * 100) / 100;
}

/**
 * Filters candidate issues for eligibility (excluding self, rejected items,
 * stale records beyond lookback cutoff, malformed rows, and duplicates),
 * bounds retrieved pool, and selects top candidates deterministically.
 */
export function selectDuplicateCandidatesForAi(
  currentIssue: DuplicateSourceIssue,
  rawPool: readonly DuplicateSourceIssue[],
  options: {
    readonly lookbackDays?: number;
    readonly dbLimit?: number;
    readonly maxCandidatesForAi?: number;
    readonly referenceNowIso?: string;
  } = {},
): readonly DuplicateSourceIssue[] {
  const lookbackDays = options.lookbackDays ?? DUPLICATE_LOOKBACK_DAYS;
  const dbLimit = options.dbLimit ?? DUPLICATE_DB_RETRIEVAL_LIMIT;
  const maxForAi = options.maxCandidatesForAi ?? DUPLICATE_MAX_CANDIDATES_FOR_AI;

  const refNowMs = options.referenceNowIso
    ? Date.parse(options.referenceNowIso)
    : Date.now();
  const safeNowMs = Number.isNaN(refNowMs) ? Date.now() : refNowMs;
  const cutoffMs = safeNowMs - Math.max(1, lookbackDays) * 86_400_000;

  const seenIds = new Set<string>();
  const eligible: Array<{
    candidate: DuplicateSourceIssue;
    score: number;
    createdMs: number;
  }> = [];

  for (const item of rawPool.slice(0, Math.max(0, dbLimit))) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const id = typeof item.id === "string" ? item.id.trim() : "";
    if (!isValidDuplicateUuid(id) || id === currentIssue.id) {
      continue;
    }

    const canonicalId = id.toLowerCase();
    if (seenIds.has(canonicalId)) {
      continue;
    }

    // Documented rule: rejected complaints are excluded as ineligible duplicate targets.
    if (item.status === "rejected") {
      continue;
    }

    const title = typeof item.title === "string" ? normalizePlainText(item.title) : "";
    const description =
      typeof item.description === "string"
        ? normalizePlainText(item.description)
        : "";
    if (title.length === 0 || description.length === 0) {
      continue;
    }

    const createdMs = Date.parse(item.createdAt);
    if (Number.isNaN(createdMs) || createdMs < cutoffMs) {
      continue;
    }

    seenIds.add(canonicalId);

    const normalizedCandidate: DuplicateSourceIssue = {
      id,
      ticketNumber:
        typeof item.ticketNumber === "string" ? item.ticketNumber.trim() : "",
      title,
      description,
      category:
        typeof item.category === "string"
          ? normalizePlainText(item.category)
          : "Other",
      location:
        typeof item.location === "string"
          ? normalizePlainText(item.location) || null
          : null,
      status: typeof item.status === "string" ? item.status.trim() : "submitted",
      createdAt: item.createdAt,
    };

    const score = scoreDuplicatePrefilterCandidate(
      currentIssue,
      normalizedCandidate,
    );

    eligible.push({
      candidate: normalizedCandidate,
      score,
      createdMs,
    });
  }

  eligible.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    if (b.createdMs !== a.createdMs) {
      return b.createdMs - a.createdMs;
    }
    return a.candidate.id.localeCompare(b.candidate.id);
  });

  return eligible
    .slice(0, Math.max(0, maxForAi))
    .map((entry) => entry.candidate);
}

export function classifyDuplicateMatchTier(
  confidence: number,
  possibleThreshold: number = DUPLICATE_POSSIBLE_MATCH_THRESHOLD,
  strongThreshold: number = DUPLICATE_STRONG_MATCH_THRESHOLD,
): DuplicateMatchTier {
  if (confidence >= strongThreshold) {
    return "strong_potential_match";
  }
  if (confidence >= possibleThreshold) {
    return "possible_match";
  }
  return "needs_review";
}

/**
 * Validates strictly Gemini's duplicate comparison output without trusting
 * candidate metadata (title, category, location, status) or server-owned fields.
 */
export function validateGeminiDuplicateDecision(
  rawOutput: unknown,
  context: {
    readonly currentIssueId: string;
    readonly candidateIds: readonly string[];
    readonly possibleThreshold?: number;
    readonly maxReturnedSuggestions?: number;
  },
): GeminiDuplicateDecisionValidationResult {
  if (!isValidDuplicateUuid(context.currentIssueId)) {
    return { ok: false, error: "Current complaint identifier is invalid." };
  }

  const candidateIdSet = new Set(
    (context.candidateIds ?? []).map((id) => id.trim()).filter(Boolean),
  );
  if (candidateIdSet.size === 0) {
    return {
      ok: false,
      error: "Duplicate candidate identifiers are required.",
    };
  }

  const threshold =
    context.possibleThreshold ?? DUPLICATE_POSSIBLE_MATCH_THRESHOLD;
  const maxSuggestions =
    context.maxReturnedSuggestions ?? DUPLICATE_MAX_RETURNED_SUGGESTIONS;

  let parsed: unknown = rawOutput;
  if (typeof rawOutput === "string") {
    const trimmed = rawOutput.trim();
    if (trimmed.length === 0) {
      return { ok: false, error: "AI response was empty." };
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
    return { ok: false, error: "AI response must be a JSON object." };
  }

  for (const key of Object.keys(parsed)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) {
      return {
        ok: false,
        error: `Unexpected top-level field "${key}" in duplicate detection response.`,
      };
    }
  }

  if (
    parsed.overall_status !== "matches_found" &&
    parsed.overall_status !== "no_matches" &&
    parsed.overall_status !== "needs_review"
  ) {
    return {
      ok: false,
      error: "Duplicate detection overall_status is missing or invalid.",
    };
  }

  if (!Array.isArray(parsed.candidates)) {
    return {
      ok: false,
      error: "Duplicate detection candidates must be an array.",
    };
  }

  if (parsed.candidates.length > maxSuggestions) {
    return {
      ok: false,
      error: `Duplicate detection returned more than ${maxSuggestions} candidates.`,
    };
  }

  const seenCandidateIds = new Set<string>();
  const validatedCandidates: GeminiDuplicateCandidate[] = [];

  for (const rawItem of parsed.candidates) {
    if (!isPlainObject(rawItem)) {
      return {
        ok: false,
        error: "Duplicate candidate entry must be an object.",
      };
    }

    for (const key of Object.keys(rawItem)) {
      if (!ALLOWED_CANDIDATE_KEYS.has(key)) {
        return {
          ok: false,
          error: `Unexpected field "${key}" in duplicate candidate object.`,
        };
      }
    }

    const issueId =
      typeof rawItem.issue_id === "string" ? rawItem.issue_id.trim() : "";
    if (!issueId) {
      return { ok: false, error: "Candidate issue_id is missing." };
    }

    if (issueId === context.currentIssueId) {
      return {
        ok: false,
        error: "Current complaint cannot be returned as a duplicate of itself.",
      };
    }

    if (!candidateIdSet.has(issueId)) {
      return {
        ok: false,
        error: "AI returned a candidate issue_id outside the supplied candidate pool.",
      };
    }

    if (seenCandidateIds.has(issueId)) {
      return {
        ok: false,
        error: "Duplicate candidate issue_id repeated in AI response.",
      };
    }
    seenCandidateIds.add(issueId);

    const rawConfidence = rawItem.confidence;
    if (
      typeof rawConfidence !== "number" ||
      !Number.isFinite(rawConfidence) ||
      rawConfidence < 0 ||
      rawConfidence > 1
    ) {
      return {
        ok: false,
        error: "Candidate confidence must be a finite number between 0 and 1.",
      };
    }

    if (typeof rawItem.explanation !== "string") {
      return { ok: false, error: "Candidate explanation is missing." };
    }
    const explanation = normalizePlainText(rawItem.explanation);
    if (
      explanation.length < DUPLICATE_EXPLANATION_MIN_LENGTH ||
      explanation.length > DUPLICATE_EXPLANATION_MAX_LENGTH
    ) {
      return {
        ok: false,
        error: `Candidate explanation must be between ${DUPLICATE_EXPLANATION_MIN_LENGTH} and ${DUPLICATE_EXPLANATION_MAX_LENGTH} characters.`,
      };
    }

    if (
      typeof rawItem.duplicate_reason !== "string" ||
      !(DUPLICATE_REASONS as readonly string[]).includes(rawItem.duplicate_reason)
    ) {
      return {
        ok: false,
        error: "Candidate duplicate_reason is invalid.",
      };
    }

    validatedCandidates.push({
      issue_id: issueId,
      confidence: Math.round(rawConfidence * 1000) / 1000,
      explanation,
      duplicate_reason: rawItem.duplicate_reason as DuplicateReason,
    });
  }

  // Coherent overall_status vs candidate array invariants.
  if (parsed.overall_status === "no_matches" && validatedCandidates.length > 0) {
    return {
      ok: false,
      error: "Duplicate response cannot pair no_matches with candidate items.",
    };
  }

  if (parsed.overall_status === "matches_found" && validatedCandidates.length === 0) {
    return {
      ok: false,
      error: "Duplicate response cannot claim matches_found with empty candidates.",
    };
  }

  // Sort deterministically highest confidence first on the server.
  const sortedCandidates = [...validatedCandidates].sort((a, b) => {
    if (b.confidence !== a.confidence) {
      return b.confidence - a.confidence;
    }
    return a.issue_id.localeCompare(b.issue_id);
  });

  const hasQualifyingMatch = sortedCandidates.some(
    (c) => c.confidence >= threshold,
  );
  const derivedStatus: DuplicateOverallStatus =
    sortedCandidates.length === 0
      ? parsed.overall_status === "needs_review"
        ? "needs_review"
        : "no_matches"
      : parsed.overall_status === "needs_review" || !hasQualifyingMatch
        ? "needs_review"
        : "matches_found";

  return {
    ok: true,
    decision: {
      candidates: sortedCandidates,
      overall_status: derivedStatus,
    },
  };
}

/**
 * Enriches validated AI duplicate decisions strictly using trusted DB
 * candidate records and server-owned metadata (`type`, `model`, `detected_at`).
 */
export function buildServerDuplicateDetectionResult(
  decision: GeminiDuplicateDecision,
  context: {
    readonly currentIssueId: string;
    readonly trustedCandidatesById: ReadonlyMap<string, DuplicateSourceIssue>;
    readonly model: string;
    readonly detectedAt?: string;
    readonly possibleThreshold?: number;
    readonly strongThreshold?: number;
  },
): DuplicateDetectionResultValidationResult {
  const modelName = typeof context.model === "string" ? context.model.trim() : "";
  if (modelName.length === 0 || modelName.length > 100) {
    return { ok: false, error: "Configured Gemini model name is invalid." };
  }

  const detectedAt = context.detectedAt ?? new Date().toISOString();
  if (!isValidDuplicateIsoTimestamp(detectedAt)) {
    return {
      ok: false,
      error: "Detection timestamp must be a valid ISO 8601 instant.",
    };
  }

  const possibleThreshold =
    context.possibleThreshold ?? DUPLICATE_POSSIBLE_MATCH_THRESHOLD;
  const strongThreshold =
    context.strongThreshold ?? DUPLICATE_STRONG_MATCH_THRESHOLD;

  const enrichedCandidates: DuplicateCandidateSuggestion[] = [];
  for (const item of decision.candidates) {
    const trusted = context.trustedCandidatesById.get(item.issue_id);
    if (!trusted) {
      return {
        ok: false,
        error: "Validated candidate could not be matched to trusted DB records.",
      };
    }

    enrichedCandidates.push({
      issue_id: trusted.id,
      ticket_number: trusted.ticketNumber,
      title: trusted.title,
      category: trusted.category,
      location: trusted.location,
      status: trusted.status,
      created_at: trusted.createdAt,
      confidence: item.confidence,
      match_tier: classifyDuplicateMatchTier(
        item.confidence,
        possibleThreshold,
        strongThreshold,
      ),
      explanation: item.explanation,
      duplicate_reason: item.duplicate_reason,
    });
  }

  return {
    ok: true,
    result: {
      type: AI_DUPLICATE_DETECTION_TYPE,
      current_issue_id: context.currentIssueId,
      candidates: enrichedCandidates,
      status: decision.overall_status,
      model: modelName,
      detected_at: detectedAt,
    },
  };
}
