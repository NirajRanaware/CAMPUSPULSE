import { ISSUE_STATUS_META } from "@/config";
import {
  DATABASE_ISSUE_STATUSES,
  type DatabaseIssueStatus,
} from "@/types/database";

export const RESOLUTION_NOTE_MIN_LENGTH = 10;
export const REJECTION_REASON_MIN_LENGTH = 10;
export const STATUS_UPDATE_NOTE_MAX_LENGTH = 2000;

export const ALLOWED_STATUS_TRANSITIONS: Readonly<
  Record<DatabaseIssueStatus, readonly DatabaseIssueStatus[]>
> = {
  submitted: ["under_review", "assigned", "rejected"],
  under_review: ["assigned", "in_progress", "rejected"],
  assigned: ["in_progress", "rejected"],
  in_progress: ["resolved", "rejected"],
  resolved: [],
  rejected: [],
};

export function isKnownIssueStatus(
  value: unknown,
): value is DatabaseIssueStatus {
  return (
    typeof value === "string" &&
    (DATABASE_ISSUE_STATUSES as readonly string[]).includes(value)
  );
}

export function isTerminalIssueStatus(status: DatabaseIssueStatus): boolean {
  return status === "resolved" || status === "rejected";
}

export function requiresExplanationForStatus(
  targetStatus: DatabaseIssueStatus,
): boolean {
  return targetStatus === "resolved" || targetStatus === "rejected";
}

export function getAllowedNextStatuses(
  currentStatus: DatabaseIssueStatus,
  departmentId: string | null,
): readonly DatabaseIssueStatus[] {
  const candidates = ALLOWED_STATUS_TRANSITIONS[currentStatus] ?? [];
  return candidates.filter((next) => {
    if (next === "assigned" && departmentId === null) {
      return false;
    }
    return true;
  });
}

export function validateStatusTransition(
  currentStatus: DatabaseIssueStatus,
  nextStatus: DatabaseIssueStatus,
  departmentId: string | null,
): { valid: boolean; error?: string } {
  if (currentStatus === nextStatus) {
    return {
      valid: false,
      error: `Complaint is already in ${ISSUE_STATUS_META[currentStatus].label} status.`,
    };
  }

  if (isTerminalIssueStatus(currentStatus)) {
    return {
      valid: false,
      error: `Complaints marked ${ISSUE_STATUS_META[currentStatus].label} cannot be moved to another workflow state.`,
    };
  }

  const candidates = ALLOWED_STATUS_TRANSITIONS[currentStatus] ?? [];
  if (!candidates.includes(nextStatus)) {
    return {
      valid: false,
      error: `Transition from ${ISSUE_STATUS_META[currentStatus].label} to ${ISSUE_STATUS_META[nextStatus].label} is not permitted.`,
    };
  }

  if (nextStatus === "assigned" && departmentId === null) {
    return {
      valid: false,
      error: "Assign a campus department before setting status to Assigned.",
    };
  }

  return { valid: true };
}

export function validateStatusUpdateNote(
  targetStatus: DatabaseIssueStatus,
  rawNote: string | undefined,
): { valid: boolean; normalized: string; error?: string } {
  const normalized = typeof rawNote === "string" ? rawNote.trim() : "";

  if (normalized.length > STATUS_UPDATE_NOTE_MAX_LENGTH) {
    return {
      valid: false,
      normalized,
      error: `Update explanation must be ${STATUS_UPDATE_NOTE_MAX_LENGTH} characters or fewer.`,
    };
  }

  if (
    targetStatus === "resolved" &&
    normalized.length < RESOLUTION_NOTE_MIN_LENGTH
  ) {
    return {
      valid: false,
      normalized,
      error: `Provide a resolution summary of at least ${RESOLUTION_NOTE_MIN_LENGTH} characters before marking resolved.`,
    };
  }

  if (
    targetStatus === "rejected" &&
    normalized.length < REJECTION_REASON_MIN_LENGTH
  ) {
    return {
      valid: false,
      normalized,
      error: `Provide a rejection reason of at least ${REJECTION_REASON_MIN_LENGTH} characters before rejecting a complaint.`,
    };
  }

  return { valid: true, normalized };
}

export function buildDefaultTransitionDescription(
  previousStatus: DatabaseIssueStatus,
  nextStatus: DatabaseIssueStatus,
): string {
  return `Status updated from ${ISSUE_STATUS_META[previousStatus].label} to ${ISSUE_STATUS_META[nextStatus].label}.`;
}
