/**
 * Planned application-level domain constants for CAMPUSPULSE.
 * These are canonical TypeScript definitions, not live database records.
 */

export const USER_ROLES = ["student", "staff", "admin"] as const;

export const ISSUE_STATUSES = [
  "submitted",
  "under_review",
  "assigned",
  "in_progress",
  "resolved",
  "rejected",
] as const;

export const ISSUE_PRIORITIES = ["low", "medium", "high", "critical"] as const;

export const ISSUE_CATEGORIES = [
  "IT Infrastructure",
  "Classroom Equipment",
  "Electrical",
  "Cleanliness",
  "Water Supply",
  "Library",
  "Facilities",
  "Other",
] as const;

export const DEPARTMENT_NAMES = [
  "IT Department",
  "Electrical Maintenance",
  "Housekeeping",
  "Facilities",
  "Library Administration",
  "General Administration",
] as const;

export const USER_ROLE_LABELS: Readonly<Record<(typeof USER_ROLES)[number], string>> = {
  student: "Student",
  staff: "Campus Staff",
  admin: "Administrator",
};

export interface StatusMetadata {
  readonly label: string;
  readonly description: string;
}

export const ISSUE_STATUS_META: Readonly<
  Record<(typeof ISSUE_STATUSES)[number], StatusMetadata>
> = {
  submitted: {
    label: "Submitted",
    description: "Complaint has been filed and is awaiting initial triage.",
  },
  under_review: {
    label: "Under Review",
    description: "Campus management is reviewing complaint details and routing.",
  },
  assigned: {
    label: "Assigned",
    description: "Ticket has been assigned to a responsible campus department.",
  },
  in_progress: {
    label: "In Progress",
    description: "Assigned team is actively working on resolving the issue.",
  },
  resolved: {
    label: "Resolved",
    description: "Reported campus issue has been resolved.",
  },
  rejected: {
    label: "Rejected",
    description: "Ticket was closed as invalid, duplicate, or out of scope.",
  },
};

export interface PriorityMetadata {
  readonly label: string;
  readonly weight: number;
}

export const ISSUE_PRIORITY_META: Readonly<
  Record<(typeof ISSUE_PRIORITIES)[number], PriorityMetadata>
> = {
  low: { label: "Low", weight: 1 },
  medium: { label: "Medium", weight: 2 },
  high: { label: "High", weight: 3 },
  critical: { label: "Critical", weight: 4 },
};
