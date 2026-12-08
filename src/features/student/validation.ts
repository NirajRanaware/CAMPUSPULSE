import { STUDENT_REPORT_CATEGORIES } from "./constants";
import type {
  IllustrativeAiPreview,
  ReportFilters,
  ReportFormValues,
  ReportValidationErrors,
  SampleStudentReport,
  StudentReportCategory,
} from "./types";

export const REPORT_TITLE_MIN_LENGTH = 5;
export const REPORT_TITLE_MAX_LENGTH = 200;
export const REPORT_DESCRIPTION_MIN_LENGTH = 15;
export const REPORT_DESCRIPTION_MAX_LENGTH = 4000;
export const REPORT_LOCATION_MIN_LENGTH = 2;
export const REPORT_LOCATION_MAX_LENGTH = 160;
export const MAX_AFFECTED_COUNT = 5000;
export const ASSISTANT_MESSAGE_MAX_LENGTH = 500;

export function isValidStudentReportCategory(
  value: string,
): value is StudentReportCategory {
  return (STUDENT_REPORT_CATEGORIES as readonly string[]).includes(value);
}

export function validateReportForm(values: ReportFormValues): {
  isValid: boolean;
  errors: ReportValidationErrors;
} {
  const errors: ReportValidationErrors = {};
  const trimmedTitle = values.title.trim();
  const trimmedDescription = values.description.trim();
  const trimmedLocation = values.location.trim();
  const trimmedAffected = values.affectedCount.trim();

  if (trimmedTitle.length === 0) {
    errors.title = "Issue title is required.";
  } else if (trimmedTitle.length < REPORT_TITLE_MIN_LENGTH) {
    errors.title = `Issue title must be at least ${REPORT_TITLE_MIN_LENGTH} characters.`;
  } else if (trimmedTitle.length > REPORT_TITLE_MAX_LENGTH) {
    errors.title = `Issue title must be ${REPORT_TITLE_MAX_LENGTH} characters or fewer.`;
  }

  if (!isValidStudentReportCategory(values.category)) {
    errors.category = "Please select a valid issue category.";
  }

  if (trimmedLocation.length === 0) {
    errors.location = "Campus location or building is required.";
  } else if (trimmedLocation.length < REPORT_LOCATION_MIN_LENGTH) {
    errors.location = "Please provide a clearer building or room location.";
  } else if (trimmedLocation.length > REPORT_LOCATION_MAX_LENGTH) {
    errors.location = `Location must be ${REPORT_LOCATION_MAX_LENGTH} characters or fewer.`;
  }

  if (trimmedDescription.length === 0) {
    errors.description = "Issue description is required.";
  } else if (trimmedDescription.length < REPORT_DESCRIPTION_MIN_LENGTH) {
    errors.description = `Please describe the issue in at least ${REPORT_DESCRIPTION_MIN_LENGTH} characters.`;
  } else if (trimmedDescription.length > REPORT_DESCRIPTION_MAX_LENGTH) {
    errors.description = `Description must be ${REPORT_DESCRIPTION_MAX_LENGTH} characters or fewer.`;
  }

  if (trimmedAffected.length > 0) {
    const parsed = Number(trimmedAffected);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_AFFECTED_COUNT) {
      errors.affectedCount = `Enter a whole number between 1 and ${MAX_AFFECTED_COUNT}, or leave blank.`;
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateAssistantMessage(rawMessage: string): {
  isValid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = rawMessage.trim();
  if (normalized.length === 0) {
    return {
      isValid: false,
      normalized,
      error: "Please enter a question or choose a suggested prompt.",
    };
  }

  if (normalized.length > ASSISTANT_MESSAGE_MAX_LENGTH) {
    return {
      isValid: false,
      normalized,
      error: `Please keep your preview question under ${ASSISTANT_MESSAGE_MAX_LENGTH} characters.`,
    };
  }

  return {
    isValid: true,
    normalized,
  };
}

export function filterTicketRecords<
  T extends {
    readonly title: string;
    readonly category: string;
    readonly location: string;
    readonly status: string;
    readonly ticketNumber?: string;
    readonly ticketId?: string;
  },
>(tickets: readonly T[], filters: ReportFilters): readonly T[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  return tickets.filter((ticket) => {
    if (filters.status !== "all" && ticket.status !== filters.status) {
      return false;
    }

    if (filters.category !== "all" && ticket.category !== filters.category) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const ticketIdentifier = ticket.ticketNumber ?? ticket.ticketId ?? "";
      const searchable = [
        ticketIdentifier,
        ticket.title,
        ticket.category,
        ticket.location,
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

export function filterSampleReports(
  reports: readonly SampleStudentReport[],
  filters: ReportFilters,
): readonly SampleStudentReport[] {
  return filterTicketRecords(reports, filters);
}

/**
 * Deterministic frontend-only preview mapping for the /student/report AI preview card.
 * Never calls Gemini or any external AI service.
 */
export function getIllustrativeAiPreview(
  category: string,
  affectedCount: string,
): IllustrativeAiPreview {
  const resolvedCategory: StudentReportCategory = isValidStudentReportCategory(category)
    ? category
    : "Infrastructure";

  const departmentByCategory: Readonly<
    Record<StudentReportCategory, IllustrativeAiPreview["suggestedDepartment"]>
  > = {
    Infrastructure: "Facilities",
    Electricity: "Electrical Maintenance",
    "Water Supply": "Facilities",
    Cleanliness: "Housekeeping",
    "Internet / Wi-Fi": "IT Department",
    Classroom: "IT Department",
    Laboratory: "Facilities",
    Hostel: "Facilities",
    Safety: "General Administration",
    Other: "General Administration",
  };

  const parsedCount = Number(affectedCount.trim());
  const isHighImpact = Number.isFinite(parsedCount) && parsedCount >= 25;

  const suggestedPriority =
    resolvedCategory === "Safety"
      ? "critical"
      : resolvedCategory === "Electricity" ||
          resolvedCategory === "Water Supply" ||
          isHighImpact
        ? "high"
        : "medium";

  return {
    suggestedCategory: resolvedCategory,
    suggestedDepartment: departmentByCategory[resolvedCategory],
    suggestedPriority,
    rationale:
      "Static illustrative preview based on selected category and impact count. Live Gemini AI classification will run in Phase 5.",
  };
}
