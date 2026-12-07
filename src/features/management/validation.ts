import { COPILOT_MESSAGE_MAX_LENGTH } from "./constants";
import type {
  DepartmentSummary,
  DepartmentWorkloadFilter,
  ManagementIssueFilters,
  ManagementSampleIssue,
} from "./types";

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

export function filterDepartments(
  departments: readonly DepartmentSummary[],
  query: string,
  workload: DepartmentWorkloadFilter,
): readonly DepartmentSummary[] {
  const normalizedQuery = query.trim().toLowerCase();

  return departments.filter((dept) => {
    if (workload === "active" && dept.openCount === 0) {
      return false;
    }

    if (workload === "clear" && dept.openCount > 0) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const searchable = `${dept.name} ${dept.description}`.toLowerCase();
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
