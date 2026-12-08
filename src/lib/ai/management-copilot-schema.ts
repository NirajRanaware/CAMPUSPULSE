import { redactPotentialContactPii } from "./duplicate-detection-schema";
import type { DatabaseIssuePriority, DatabaseIssueStatus } from "@/types/database";

export const COPILOT_DB_ISSUE_LIMIT = 500;
export const COPILOT_RECENT_COMPLAINTS_LIMIT = 30;
export const COPILOT_CRITICAL_LIST_LIMIT = 20;
export const COPILOT_AGING_LIST_LIMIT = 20;
export const COPILOT_TREND_LOOKBACK_DAYS = 90;
export const COPILOT_QUESTION_MAX_LENGTH = 500;
export const COPILOT_ANSWER_MAX_LENGTH = 2500;
export const COPILOT_MAX_KEY_INSIGHTS = 6;
export const COPILOT_MAX_LIMITATIONS = 5;
export const COPILOT_BULLET_ITEM_MAX_LENGTH = 240;

const MS_PER_DAY = 86_400_000;

export const COPILOT_ANSWER_TYPES = [
  "summary",
  "statistics",
  "department_analysis",
  "priority_analysis",
  "aging_analysis",
  "general",
] as const;

export type CopilotAnswerType = (typeof COPILOT_ANSWER_TYPES)[number];

export interface CopilotIssueRecord {
  readonly id?: string;
  readonly ticketNumber: string;
  readonly title?: string;
  readonly category: string;
  readonly priority: DatabaseIssuePriority;
  readonly status: DatabaseIssueStatus;
  readonly departmentId: string | null;
  readonly createdAt: string;
}

export interface CopilotDepartmentRecord {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly isActive: boolean;
}

export interface CopilotDepartmentBreakdownItem {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly totalAssigned: number;
  readonly unresolved: number;
  readonly resolved: number;
  readonly criticalCount: number;
  readonly highCount: number;
}

export interface CopilotCategoryBreakdownItem {
  readonly category: string;
  readonly total: number;
  readonly unresolved: number;
}

export interface CopilotComplaintSnapshotItem {
  readonly ticketNumber: string;
  readonly category: string;
  readonly priority: DatabaseIssuePriority;
  readonly status: DatabaseIssueStatus;
  readonly departmentName: string | null;
  readonly createdAt: string;
  readonly ageDays: number;
}

export interface ManagementCopilotContext {
  readonly generatedAt: string;
  readonly dbIssueLimit: number;
  readonly retrievedIssueCount: number;
  readonly isBoundedDataset: boolean;
  readonly trendLookbackDays: number;
  readonly overallStats: {
    readonly total: number;
    readonly submitted: number;
    readonly underReview: number;
    readonly assigned: number;
    readonly inProgress: number;
    readonly resolved: number;
    readonly rejected: number;
    readonly unresolved: number;
    readonly unassigned: number;
  };
  readonly priorityBreakdown: {
    readonly low: number;
    readonly medium: number;
    readonly high: number;
    readonly critical: number;
    readonly unresolvedCritical: number;
  };
  readonly departmentBreakdown: readonly CopilotDepartmentBreakdownItem[];
  readonly categoryBreakdown: readonly CopilotCategoryBreakdownItem[];
  readonly agingUnresolved: {
    readonly over3Days: number;
    readonly over7Days: number;
    readonly over14Days: number;
    readonly over30Days: number;
    readonly oldestTickets: readonly CopilotComplaintSnapshotItem[];
  };
  readonly trendSummary: {
    readonly last30DaysCreated: number;
    readonly previous30DaysCreated: number;
    readonly within90DaysTotal: number;
  };
  readonly criticalUnresolvedTickets: readonly CopilotComplaintSnapshotItem[];
  readonly recentComplaints: readonly CopilotComplaintSnapshotItem[];
}

export interface GeminiCopilotDecision {
  readonly answer: string;
  readonly answerType: CopilotAnswerType;
  readonly keyInsights: readonly string[];
  readonly limitations: readonly string[];
}

export interface ManagementCopilotResult extends GeminiCopilotDecision {
  readonly model: string;
  readonly generatedAt: string;
  readonly isBoundedDataset: boolean;
  readonly isDeterministicFallback: boolean;
}

export type ManagementCopilotUnavailableReason =
  | "missing_api_key"
  | "timeout"
  | "rate_limited"
  | "provider_auth_error"
  | "network_error"
  | "empty_response"
  | "provider_error"
  | "invalid_json"
  | "invalid_output"
  | "privacy_blocked";

export type CopilotIdentifierCategory =
  | "email"
  | "phone"
  | "uuid"
  | "student_id"
  | "person_name";

export interface CopilotQuestionPrivacyInspection {
  readonly hasIdentifyingInfo: boolean;
  readonly detectedCategories: readonly CopilotIdentifierCategory[];
}

export const COPILOT_PRIVACY_REPHRASE_MESSAGE =
  "For privacy protection, please rephrase your question without personal details (such as names, email addresses, phone numbers, or user/student IDs). You can query by ticket number, category, priority, status, or department.";

export type ManagementCopilotOutcome =
  | {
      readonly status: "completed";
      readonly source: "gemini";
      readonly response: ManagementCopilotResult;
    }
  | {
      readonly status: "unavailable";
      readonly reason: ManagementCopilotUnavailableReason;
      readonly message: string;
      readonly deterministicFallback?: ManagementCopilotResult;
    };

export type GeminiCopilotValidationResult =
  | {
      readonly ok: true;
      readonly decision: GeminiCopilotDecision;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly isJsonSyntaxError?: boolean;
    };

export interface CopilotHistoryTurn {
  readonly role: "coordinator" | "copilot";
  readonly text: string;
}

const ALLOWED_COPILOT_KEYS = new Set([
  "answer",
  "answerType",
  "keyInsights",
  "limitations",
]);

const COPILOT_EMAIL_PATTERN =
  /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const COPILOT_PHONE_PATTERN =
  /(?<!\d)(?:\+\d{1,3}[\s.-]?(?:\(\d{2,4}\)|\d{2,5})(?:[\s.-]?\d{2,5}){1,3}|\(\d{3,4}\)[\s.-]?\d{3,4}[\s.-]?\d{3,4}|\d{3}[.\s-]\d{3}[.\s-]\d{4}|\d{10,15})(?!\d)/;
const COPILOT_LABELED_PHONE_PATTERN =
  /\b(?:phone|mobile|cell|tel|telephone|contact)\s*(?:no|num|number|#|:)?\s*[:#-]?\s*\+?\d[\d\s.-]{5,15}\d\b/i;
const COPILOT_UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const COPILOT_PREFIXED_ID_PATTERN =
  /\b(?:STU|STUD|MATRIC|ROLLNO|REGNO|UID)[-_]?(?:\d{2,4}[-_]?)?[a-zA-Z0-9]{0,4}\d{3,10}\b/i;
const COPILOT_LABELED_ID_PATTERN =
  /\b(?:student|reporter|user|person|employee|staff|faculty|author|submitter|applicant|candidate|matric|enrollment|enrolment|admission|roll|registration|national|passport|ssn|aadhaar|aadhar)\s+(?:id|no|num|number|code)\s*(?:is|=|:|#|-)?\s*(?=[a-z0-9\-_/]*\d)[a-z0-9][a-z0-9\-_/]{2,24}\b/i;
const COPILOT_COMPACT_LABELED_ID_PATTERN =
  /\b(?:student|reporter|user|roll|matric|ssn|aadhaar|aadhar)\s*(?:#|:)\s*(?=[a-z0-9\-_/]*\d)[a-z0-9][a-z0-9\-_/]{2,24}\b/i;
const COPILOT_ROLE_CODE_ID_PATTERN =
  /\b(?:student|reporter|user)\s+(?=[a-z0-9\-_]*\d)[a-z]{0,4}\d{3,12}[a-z0-9\-_]*\b/i;
const COPILOT_SSN_PATTERN = /\b\d{3}-\d{2}-\d{4}\b/;
const COPILOT_SALUTATION_NAME_PATTERN =
  /\b(?:Mr|Mrs|Ms|Miss|Dr|Prof)\.?\s+[A-Z][a-z]{1,25}(?:\s+[A-Z][a-z]{1,25})?\b/;

// Words common in campus administration questions so legitimate queries like
// "Main Library", "Facilities Maintenance", or "student complaints" pass cleanly.
const NON_PERSON_ENGLISH_OR_CAMPUS_WORDS = new Set([
  "academic",
  "active",
  "admin",
  "administrators",
  "admissions",
  "affairs",
  "aging",
  "ai",
  "all",
  "analytics",
  "and",
  "any",
  "april",
  "are",
  "assigned",
  "august",
  "auditorium",
  "available",
  "average",
  "block",
  "body",
  "boys",
  "building",
  "campus",
  "campuspulse",
  "canteen",
  "categories",
  "category",
  "center",
  "central",
  "centre",
  "civil",
  "classroom",
  "classrooms",
  "cleanliness",
  "clinic",
  "closed",
  "college",
  "common",
  "complaint",
  "complaints",
  "completed",
  "computer",
  "copilot",
  "council",
  "count",
  "counts",
  "critical",
  "current",
  "dashboard",
  "data",
  "date",
  "days",
  "december",
  "department",
  "departments",
  "desk",
  "details",
  "dining",
  "distribution",
  "dorm",
  "dormitory",
  "electrical",
  "electronics",
  "engineering",
  "equipment",
  "estate",
  "facilities",
  "faculty",
  "february",
  "feedback",
  "fees",
  "finance",
  "floor",
  "food",
  "for",
  "friday",
  "from",
  "general",
  "girls",
  "ground",
  "group",
  "groups",
  "gym",
  "hall",
  "health",
  "help",
  "helpdesk",
  "high",
  "history",
  "hostel",
  "hostels",
  "housekeeping",
  "housing",
  "how",
  "human",
  "infrastructure",
  "internet",
  "in",
  "inquiries",
  "intake",
  "issue",
  "issues",
  "it",
  "january",
  "july",
  "june",
  "lab",
  "labs",
  "laboratories",
  "laboratory",
  "last",
  "late",
  "latest",
  "library",
  "life",
  "low",
  "main",
  "maintenance",
  "management",
  "march",
  "may",
  "mechanical",
  "medical",
  "medium",
  "mess",
  "monday",
  "month",
  "months",
  "more",
  "morning",
  "most",
  "need",
  "network",
  "new",
  "next",
  "night",
  "north",
  "notes",
  "november",
  "october",
  "of",
  "office",
  "oldest",
  "on",
  "open",
  "operations",
  "other",
  "our",
  "outage",
  "overall",
  "overdue",
  "over",
  "parking",
  "past",
  "pending",
  "people",
  "personnel",
  "plumbing",
  "portal",
  "previous",
  "priorities",
  "priority",
  "problems",
  "profile",
  "profiles",
  "progress",
  "project",
  "pulse",
  "query",
  "queue",
  "rate",
  "rates",
  "ratio",
  "recent",
  "records",
  "registration",
  "rejected",
  "related",
  "report",
  "reported",
  "reporter",
  "reporters",
  "reports",
  "residents",
  "resolution",
  "resolved",
  "resources",
  "review",
  "room",
  "rooms",
  "rules",
  "safety",
  "sanitation",
  "saturday",
  "science",
  "security",
  "semester",
  "september",
  "service",
  "services",
  "session",
  "severity",
  "show",
  "since",
  "south",
  "sports",
  "sql",
  "staff",
  "statistics",
  "stats",
  "status",
  "statuses",
  "student",
  "students",
  "submitted",
  "summary",
  "sunday",
  "supply",
  "support",
  "system",
  "team",
  "technical",
  "the",
  "their",
  "these",
  "this",
  "those",
  "thursday",
  "ticket",
  "tickets",
  "today",
  "top",
  "total",
  "totals",
  "transport",
  "transportation",
  "trend",
  "trends",
  "tuesday",
  "unassigned",
  "under",
  "union",
  "university",
  "unknown",
  "unresolved",
  "update",
  "updates",
  "urgent",
  "user",
  "users",
  "utilities",
  "water",
  "wednesday",
  "week",
  "weeks",
  "welfare",
  "west",
  "what",
  "which",
  "wifi",
  "wi-fi",
  "with",
  "without",
  "workload",
  "workloads",
  "year",
  "years",
  "yesterday",
]);

function looksLikeNonStopwordPersonPhrase(phrase: string): boolean {
  const words = phrase
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-zA-Z]+|[^a-zA-Z'-]+$/g, "").toLowerCase())
    .filter((w) => w.length >= 2);

  if (words.length === 0) {
    return false;
  }

  return words.every((w) => !NON_PERSON_ENGLISH_OR_CAMPUS_WORDS.has(w));
}

/**
 * Screens free-text Copilot input for obvious personal identifiers and contact
 * details before forwarding questions to Gemini. Does not claim exhaustive
 * detection of every possible natural-language PII form.
 */
export function inspectCopilotQuestionForIdentifiers(
  rawText: string,
): CopilotQuestionPrivacyInspection {
  if (typeof rawText !== "string" || rawText.trim().length === 0) {
    return { hasIdentifyingInfo: false, detectedCategories: [] };
  }

  const normalized = rawText.replace(/\s+/g, " ").trim();
  const categories = new Set<CopilotIdentifierCategory>();

  if (COPILOT_EMAIL_PATTERN.test(normalized)) {
    categories.add("email");
  }

  if (
    COPILOT_PHONE_PATTERN.test(normalized) ||
    COPILOT_LABELED_PHONE_PATTERN.test(normalized)
  ) {
    categories.add("phone");
  }

  if (COPILOT_UUID_PATTERN.test(normalized)) {
    categories.add("uuid");
  }

  if (
    COPILOT_PREFIXED_ID_PATTERN.test(normalized) ||
    COPILOT_LABELED_ID_PATTERN.test(normalized) ||
    COPILOT_COMPACT_LABELED_ID_PATTERN.test(normalized) ||
    COPILOT_ROLE_CODE_ID_PATTERN.test(normalized) ||
    COPILOT_SSN_PATTERN.test(normalized)
  ) {
    categories.add("student_id");
  }

  if (COPILOT_SALUTATION_NAME_PATTERN.test(normalized)) {
    categories.add("person_name");
  } else {
    const attributionRegex =
      /\b(?:submitted\s+by|reported\s+by|filed\s+by|raised\s+by|created\s+by|student\s+named|person\s+named|named|called|reporter|student)\s+([a-zA-Z][a-zA-Z'-]{1,24}(?:\s+[a-zA-Z][a-zA-Z'-]{1,24})?)/gi;
    let match: RegExpExecArray | null;
    while ((match = attributionRegex.exec(normalized)) !== null) {
      if (match[1] && looksLikeNonStopwordPersonPhrase(match[1])) {
        categories.add("person_name");
        break;
      }
    }

    if (!categories.has("person_name")) {
      const titledPairRegex =
        /\b([A-Z][a-z]{1,20}\s+[A-Z][a-z]{1,20})\b/g;
      while ((match = titledPairRegex.exec(normalized)) !== null) {
        if (match[1] && looksLikeNonStopwordPersonPhrase(match[1])) {
          categories.add("person_name");
          break;
        }
      }
    }
  }

  return {
    hasIdentifyingInfo: categories.size > 0,
    detectedCategories: Array.from(categories),
  };
}

/**
 * Redacts obvious contact details, UUIDs, and explicit prefixed IDs inside
 * prompt-bound text segments before XML escaping.
 */
export function redactCopilotIdentifiers(raw: string): string {
  if (typeof raw !== "string" || raw.length === 0) {
    return "";
  }

  let output = redactPotentialContactPii(raw);
  output = output.replace(
    new RegExp(COPILOT_UUID_PATTERN.source, "gi"),
    "[redacted-uuid]",
  );
  output = output.replace(
    new RegExp(COPILOT_PREFIXED_ID_PATTERN.source, "gi"),
    "[redacted-id]",
  );
  output = output.replace(
    new RegExp(COPILOT_SSN_PATTERN.source, "g"),
    "[redacted-id]",
  );
  return output;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeControlChars(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, " ")
    .trim();
}

export function isValidCopilotIsoTimestamp(value: unknown): value is string {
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

export function validateCopilotQuestionInput(rawQuestion: unknown):
  | { readonly ok: true; readonly question: string }
  | { readonly ok: false; readonly error: string } {
  if (typeof rawQuestion !== "string") {
    return { ok: false, error: "Question must be a non-empty text string." };
  }
  const normalized = rawQuestion
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (normalized.length === 0) {
    return {
      ok: false,
      error: "Please enter a management question or choose a prompt above.",
    };
  }
  if (normalized.length > COPILOT_QUESTION_MAX_LENGTH) {
    return {
      ok: false,
      error: `Please keep your question under ${COPILOT_QUESTION_MAX_LENGTH} characters.`,
    };
  }
  return { ok: true, question: normalized };
}

/**
 * Deterministically aggregates bounded PostgreSQL complaint and active
 * department records in TypeScript without reporter PII or SQL generation.
 */
export function aggregateManagementCopilotContext(
  rawIssues: readonly CopilotIssueRecord[],
  rawDepartments: readonly CopilotDepartmentRecord[],
  options: {
    readonly dbLimit?: number;
    readonly hasMoreRecordsBeyondLimit?: boolean;
    readonly recentLimit?: number;
    readonly nowIso?: string;
  } = {},
): ManagementCopilotContext {
  const dbLimit = options.dbLimit ?? COPILOT_DB_ISSUE_LIMIT;
  const recentLimit = options.recentLimit ?? COPILOT_RECENT_COMPLAINTS_LIMIT;
  const generatedAt = options.nowIso ?? new Date().toISOString();
  const nowMsRaw = Date.parse(generatedAt);
  const nowMs = Number.isNaN(nowMsRaw) ? Date.now() : nowMsRaw;

  const isBoundedDataset =
    Boolean(options.hasMoreRecordsBeyondLimit) || rawIssues.length > dbLimit;
  const boundedIssues = rawIssues.slice(0, dbLimit);

  const deptById = new Map(rawDepartments.map((d) => [d.id, d]));

  let submitted = 0;
  let underReview = 0;
  let assigned = 0;
  let inProgress = 0;
  let resolved = 0;
  let rejected = 0;
  let unassigned = 0;

  let low = 0;
  let medium = 0;
  let high = 0;
  let critical = 0;
  let unresolvedCritical = 0;

  let over3Days = 0;
  let over7Days = 0;
  let over14Days = 0;
  let over30Days = 0;

  let last30DaysCreated = 0;
  let previous30DaysCreated = 0;
  let within90DaysTotal = 0;

  const deptAccumulators = new Map<
    string,
    {
      id: string;
      name: string;
      code: string;
      totalAssigned: number;
      unresolved: number;
      resolved: number;
      criticalCount: number;
      highCount: number;
    }
  >();

  for (const dept of rawDepartments) {
    if (dept.isActive) {
      deptAccumulators.set(dept.id, {
        id: dept.id,
        name: dept.name,
        code: dept.code,
        totalAssigned: 0,
        unresolved: 0,
        resolved: 0,
        criticalCount: 0,
        highCount: 0,
      });
    }
  }

  const categoryAccumulators = new Map<
    string,
    { category: string; total: number; unresolved: number }
  >();

  const snapshots: Array<{
    item: CopilotComplaintSnapshotItem;
    createdMs: number;
  }> = [];

  for (const issue of boundedIssues) {
    const isResolved = issue.status === "resolved";
    const isRejected = issue.status === "rejected";
    const isUnresolved = !isResolved && !isRejected;

    switch (issue.status) {
      case "submitted":
        submitted += 1;
        break;
      case "under_review":
        underReview += 1;
        break;
      case "assigned":
        assigned += 1;
        break;
      case "in_progress":
        inProgress += 1;
        break;
      case "resolved":
        resolved += 1;
        break;
      case "rejected":
        rejected += 1;
        break;
    }

    switch (issue.priority) {
      case "low":
        low += 1;
        break;
      case "medium":
        medium += 1;
        break;
      case "high":
        high += 1;
        break;
      case "critical":
        critical += 1;
        if (isUnresolved) {
          unresolvedCritical += 1;
        }
        break;
    }

    if (issue.departmentId === null) {
      unassigned += 1;
    } else {
      const deptAcc = deptAccumulators.get(issue.departmentId);
      if (deptAcc) {
        deptAcc.totalAssigned += 1;
        if (isUnresolved) {
          deptAcc.unresolved += 1;
        } else if (isResolved) {
          deptAcc.resolved += 1;
        }
        if (issue.priority === "critical") {
          deptAcc.criticalCount += 1;
        } else if (issue.priority === "high") {
          deptAcc.highCount += 1;
        }
      }
    }

    const catAcc = categoryAccumulators.get(issue.category) ?? {
      category: issue.category,
      total: 0,
      unresolved: 0,
    };
    catAcc.total += 1;
    if (isUnresolved) {
      catAcc.unresolved += 1;
    }
    categoryAccumulators.set(issue.category, catAcc);

    const parsedCreated = Date.parse(issue.createdAt);
    const createdMs = Number.isNaN(parsedCreated) ? nowMs : parsedCreated;
    const ageDays = Math.max(
      0,
      Math.round(((nowMs - createdMs) / MS_PER_DAY) * 10) / 10,
    );

    if (isUnresolved) {
      if (ageDays > 3) over3Days += 1;
      if (ageDays > 7) over7Days += 1;
      if (ageDays > 14) over14Days += 1;
      if (ageDays > 30) over30Days += 1;
    }

    if (!Number.isNaN(parsedCreated)) {
      const exactDays = (nowMs - parsedCreated) / MS_PER_DAY;
      if (exactDays >= 0 && exactDays <= 30) {
        last30DaysCreated += 1;
      } else if (exactDays > 30 && exactDays <= 60) {
        previous30DaysCreated += 1;
      }
      if (exactDays >= 0 && exactDays <= COPILOT_TREND_LOOKBACK_DAYS) {
        within90DaysTotal += 1;
      }
    }

    snapshots.push({
      createdMs,
      item: {
        ticketNumber: issue.ticketNumber,
        category: issue.category,
        priority: issue.priority,
        status: issue.status,
        departmentName: issue.departmentId
          ? deptById.get(issue.departmentId)?.name ?? null
          : null,
        createdAt: issue.createdAt,
        ageDays,
      },
    });
  }

  const departmentBreakdown = Array.from(deptAccumulators.values()).sort(
    (a, b) =>
      b.unresolved - a.unresolved ||
      b.totalAssigned - a.totalAssigned ||
      a.name.localeCompare(b.name),
  );

  const categoryBreakdown = Array.from(categoryAccumulators.values()).sort(
    (a, b) => b.total - a.total || a.category.localeCompare(b.category),
  );

  const unresolvedSnapshots = snapshots.filter(
    (s) => s.item.status !== "resolved" && s.item.status !== "rejected",
  );

  const oldestTickets = [...unresolvedSnapshots]
    .sort((a, b) => a.createdMs - b.createdMs)
    .slice(0, COPILOT_AGING_LIST_LIMIT)
    .map((s) => s.item);

  const criticalUnresolvedTickets = [...unresolvedSnapshots]
    .filter((s) => s.item.priority === "critical")
    .sort((a, b) => b.createdMs - a.createdMs)
    .slice(0, COPILOT_CRITICAL_LIST_LIMIT)
    .map((s) => s.item);

  const recentComplaints = [...snapshots]
    .sort((a, b) => b.createdMs - a.createdMs)
    .slice(0, Math.min(recentLimit, COPILOT_RECENT_COMPLAINTS_LIMIT))
    .map((s) => s.item);

  return {
    generatedAt,
    dbIssueLimit: dbLimit,
    retrievedIssueCount: boundedIssues.length,
    isBoundedDataset,
    trendLookbackDays: COPILOT_TREND_LOOKBACK_DAYS,
    overallStats: {
      total: boundedIssues.length,
      submitted,
      underReview,
      assigned,
      inProgress,
      resolved,
      rejected,
      unresolved: submitted + underReview + assigned + inProgress,
      unassigned,
    },
    priorityBreakdown: {
      low,
      medium,
      high,
      critical,
      unresolvedCritical,
    },
    departmentBreakdown,
    categoryBreakdown,
    agingUnresolved: {
      over3Days,
      over7Days,
      over14Days,
      over30Days,
      oldestTickets,
    },
    trendSummary: {
      last30DaysCreated,
      previous30DaysCreated,
      within90DaysTotal,
    },
    criticalUnresolvedTickets,
    recentComplaints,
  };
}

/**
 * Validates structured Gemini Copilot JSON output against strict schema,
 * bounds, and key-allowlist rules without allowing arbitrary SQL or actions.
 */
export function validateGeminiCopilotResponse(
  rawOutput: unknown,
): GeminiCopilotValidationResult {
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
    if (!ALLOWED_COPILOT_KEYS.has(key)) {
      return {
        ok: false,
        error: `Unexpected field "${key}" in Copilot response.`,
      };
    }
  }

  if (typeof parsed.answer !== "string") {
    return { ok: false, error: "Copilot answer is missing." };
  }
  const answer = normalizeControlChars(parsed.answer);
  if (answer.length === 0) {
    return { ok: false, error: "Copilot answer cannot be empty." };
  }
  if (answer.length > COPILOT_ANSWER_MAX_LENGTH) {
    return {
      ok: false,
      error: `Copilot answer exceeds ${COPILOT_ANSWER_MAX_LENGTH} characters.`,
    };
  }

  if (
    typeof parsed.answerType !== "string" ||
    !(COPILOT_ANSWER_TYPES as readonly string[]).includes(parsed.answerType)
  ) {
    return { ok: false, error: "Copilot answerType is invalid." };
  }

  if (!Array.isArray(parsed.keyInsights)) {
    return { ok: false, error: "Copilot keyInsights must be an array." };
  }
  if (parsed.keyInsights.length > COPILOT_MAX_KEY_INSIGHTS) {
    return {
      ok: false,
      error: `Copilot keyInsights exceeds maximum of ${COPILOT_MAX_KEY_INSIGHTS} items.`,
    };
  }
  const keyInsights: string[] = [];
  for (const item of parsed.keyInsights) {
    if (typeof item !== "string") {
      return { ok: false, error: "All keyInsights entries must be strings." };
    }
    const clean = normalizeControlChars(item);
    if (clean.length === 0 || clean.length > COPILOT_BULLET_ITEM_MAX_LENGTH) {
      return {
        ok: false,
        error: `keyInsights items must be between 1 and ${COPILOT_BULLET_ITEM_MAX_LENGTH} characters.`,
      };
    }
    keyInsights.push(clean);
  }

  if (!Array.isArray(parsed.limitations)) {
    return { ok: false, error: "Copilot limitations must be an array." };
  }
  if (parsed.limitations.length > COPILOT_MAX_LIMITATIONS) {
    return {
      ok: false,
      error: `Copilot limitations exceeds maximum of ${COPILOT_MAX_LIMITATIONS} items.`,
    };
  }
  const limitations: string[] = [];
  for (const item of parsed.limitations) {
    if (typeof item !== "string") {
      return { ok: false, error: "All limitations entries must be strings." };
    }
    const clean = normalizeControlChars(item);
    if (clean.length === 0 || clean.length > COPILOT_BULLET_ITEM_MAX_LENGTH) {
      return {
        ok: false,
        error: `limitations items must be between 1 and ${COPILOT_BULLET_ITEM_MAX_LENGTH} characters.`,
      };
    }
    limitations.push(clean);
  }

  return {
    ok: true,
    decision: {
      answer,
      answerType: parsed.answerType as CopilotAnswerType,
      keyInsights,
      limitations,
    },
  };
}

export function buildServerCopilotReply(
  decision: GeminiCopilotDecision,
  serverMeta: {
    readonly model: string;
    readonly generatedAt: string;
    readonly isBoundedDataset: boolean;
    readonly dbIssueLimit: number;
    readonly isDeterministicFallback?: boolean;
  },
): ManagementCopilotResult {
  const limitations = [...decision.limitations];
  const completenessNotice = `Analysis reflects the latest ${serverMeta.dbIssueLimit} retrieved records rather than an unbounded historical query.`;

  if (
    serverMeta.isBoundedDataset &&
    !limitations.some((line) => line.toLowerCase().includes("latest")) &&
    limitations.length < COPILOT_MAX_LIMITATIONS
  ) {
    limitations.push(completenessNotice);
  }

  return {
    ...decision,
    limitations,
    model: serverMeta.model,
    generatedAt: serverMeta.generatedAt,
    isBoundedDataset: serverMeta.isBoundedDataset,
    isDeterministicFallback: Boolean(serverMeta.isDeterministicFallback),
  };
}

/**
 * Produces accurate server-calculated statistical summaries when Gemini is
 * unavailable so core management intelligence stays operational.
 */
export function buildDeterministicCopilotFallback(
  question: string,
  context: ManagementCopilotContext,
): ManagementCopilotResult {
  const q = question.toLowerCase();
  const s = context.overallStats;
  const p = context.priorityBreakdown;
  const topDept = context.departmentBreakdown[0];
  const topCat = context.categoryBreakdown[0];

  let answerType: CopilotAnswerType = "summary";
  let answer = "";
  const keyInsights: string[] = [];

  if (q.includes("department") || q.includes("workload")) {
    answerType = "department_analysis";
    answer = topDept
      ? `Based on retrieved database records, ${topDept.name} (${topDept.code}) currently has the highest unresolved workload with ${topDept.unresolved} unresolved ticket(s) out of ${topDept.totalAssigned} total assigned. ${s.unassigned} complaint(s) remain unassigned across campus.`
      : `There are currently ${s.unassigned} unassigned complaint(s) and no active assigned department workloads in the retrieved dataset.`;
    for (const d of context.departmentBreakdown.slice(0, 4)) {
      keyInsights.push(
        `${d.name}: ${d.unresolved} unresolved, ${d.resolved} resolved (${d.criticalCount} critical, ${d.highCount} high).`,
      );
    }
  } else if (q.includes("critical") || q.includes("priority")) {
    answerType = "priority_analysis";
    answer = `Across ${s.total} retrieved complaint(s), ${p.critical} are Critical (${p.unresolvedCritical} unresolved), ${p.high} are High, ${p.medium} are Medium, and ${p.low} are Low priority.`;
    for (const c of context.criticalUnresolvedTickets.slice(0, 4)) {
      keyInsights.push(
        `${c.ticketNumber} (${c.category}) — status ${c.status}${c.departmentName ? `, ${c.departmentName}` : ", unassigned"}.`,
      );
    }
  } else if (
    q.includes("old") ||
    q.includes("aging") ||
    q.includes("days") ||
    q.includes("7")
  ) {
    answerType = "aging_analysis";
    const a = context.agingUnresolved;
    answer = `Currently ${s.unresolved} complaint(s) remain unresolved: ${a.over3Days} older than 3 days, ${a.over7Days} older than 7 days, ${a.over14Days} older than 14 days, and ${a.over30Days} older than 30 days.`;
    for (const t of a.oldestTickets.slice(0, 4)) {
      keyInsights.push(
        `${t.ticketNumber} (${t.category}) — ${t.ageDays} day(s) unresolved (${t.priority} priority${t.departmentName ? `, ${t.departmentName}` : ""}).`,
      );
    }
  } else if (q.includes("categor")) {
    answerType = "statistics";
    answer = topCat
      ? `The most common complaint category in retrieved records is ${topCat.category} (${topCat.total} total, ${topCat.unresolved} unresolved) across ${s.total} complaints.`
      : `No categorized complaints were found in the retrieved dataset.`;
    for (const cat of context.categoryBreakdown.slice(0, 4)) {
      keyInsights.push(
        `${cat.category}: ${cat.total} total (${cat.unresolved} unresolved).`,
      );
    }
  } else {
    answerType = "summary";
    answer = `Campus summary (${s.total} retrieved complaint(s)): ${s.unresolved} unresolved (${s.submitted} submitted, ${s.underReview} under review, ${s.assigned} assigned, ${s.inProgress} in progress), ${s.resolved} resolved, and ${s.rejected} rejected. Last 30 days recorded ${context.trendSummary.last30DaysCreated} complaint(s) vs ${context.trendSummary.previous30DaysCreated} in the prior 30-day window.`;
    keyInsights.push(
      `Priority breakdown: ${p.critical} Critical (${p.unresolvedCritical} unresolved), ${p.high} High, ${p.medium} Medium, ${p.low} Low.`,
    );
    if (topDept) {
      keyInsights.push(
        `Highest unresolved department queue: ${topDept.name} (${topDept.unresolved} unresolved).`,
      );
    }
    if (topCat) {
      keyInsights.push(
        `Top category: ${topCat.category} (${topCat.total} complaints).`,
      );
    }
  }

  const limitations: string[] = [
    "Generated from deterministic TypeScript database aggregates while Gemini explanation service is unavailable.",
  ];
  if (context.isBoundedDataset) {
    limitations.push(
      `Statistics reflect only the latest ${context.dbIssueLimit} retrieved records.`,
    );
  }

  return {
    answer,
    answerType,
    keyInsights: keyInsights.slice(0, COPILOT_MAX_KEY_INSIGHTS),
    limitations: limitations.slice(0, COPILOT_MAX_LIMITATIONS),
    model: "deterministic-fallback",
    generatedAt: context.generatedAt,
    isBoundedDataset: context.isBoundedDataset,
    isDeterministicFallback: true,
  };
}
