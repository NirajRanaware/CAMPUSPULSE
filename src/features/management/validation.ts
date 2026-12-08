import { COPILOT_MESSAGE_MAX_LENGTH } from "./constants";
import type {
  DepartmentWorkloadFilter,
  LiveDepartmentSummary,
  ManagementIssueFilters,
  ManagementIssueRecord,
  ManagementLiveIssueFilters,
  ManagementSampleIssue,
} from "./types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidManagementUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

export function filterManagementIssues(
  issues: readonly ManagementSampleIssue[],
  filters: ManagementIssueFilters,
): readonly ManagementSampleIssue[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  return issues.filter((issue) => {
    if (filters.status !== "all" && issue.status !== filters.status) {
      return false;
    }

    if (filters.priority !== "all" && issue.priority !== filters.priority) {
      return false;
    }

    if (filters.category !== "all" && issue.category !== filters.category) {
      return false;
    }

    if (filters.department !== "all" && issue.department !== filters.department) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const searchable = [
        issue.ticketId,
        issue.title,
        issue.location,
        issue.reporterLabel,
      ]
        .join(" ")
        .toLowerCase();

      if (!searchable.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });
}

export function filterLiveManagementIssues(
  issues: readonly ManagementIssueRecord[],
  filters: ManagementLiveIssueFilters,
): readonly ManagementIssueRecord[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  return issues.filter((issue) => {
    if (filters.assignment === "unassigned" && issue.departmentId !== null) {
      return false;
    }

    if (filters.assignment === "assigned" && issue.departmentId === null) {
      return false;
    }

    if (filters.status !== "all" && issue.status !== filters.status) {
      return false;
    }

    if (filters.priority !== "all" && issue.priority !== filters.priority) {
      return false;
    }

    if (filters.category !== "all" && issue.category !== filters.category) {
      return false;
    }

    if (filters.departmentId === "unassigned") {
      if (issue.departmentId !== null) {
        return false;
      }
    } else if (
      filters.departmentId !== "all" &&
      issue.departmentId !== filters.departmentId
    ) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const searchable = [
        issue.ticketNumber,
        issue.title,
        issue.location,
        issue.category,
        issue.departmentName ?? "",
        issue.departmentCode ?? "",
      ]
        .join(" ")
        .toLowerCase();

      if (!searchable.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });
}

export function filterDepartments<
  T extends {
    readonly name: string;
    readonly description: string | null;
    readonly openCount: number;
  },
>(
  departments: readonly T[],
  query: string,
  workload: DepartmentWorkloadFilter,
): readonly T[] {
  const normalizedQuery = query.trim().toLowerCase();

  return departments.filter((dept) => {
    if (workload === "active" && dept.openCount === 0) {
      return false;
    }

    if (workload === "clear" && dept.openCount > 0) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const searchable = `${dept.name} ${dept.description ?? ""}`.toLowerCase();
      if (!searchable.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });
}

export function validateCopilotMessage(rawMessage: string): {
  isValid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = rawMessage.trim();
  if (normalized.length === 0) {
    return {
      isValid: false,
      normalized,
      error: "Please enter a management question or pick a suggested prompt.",
    };
  }

  if (normalized.length > COPILOT_MESSAGE_MAX_LENGTH) {
    return {
      isValid: false,
      normalized,
      error: `Please keep your preview question under ${COPILOT_MESSAGE_MAX_LENGTH} characters.`,
    };
  }

  return {
    isValid: true,
    normalized,
  };
}

export type { LiveDepartmentSummary };
