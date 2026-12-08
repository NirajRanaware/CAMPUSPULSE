import type { ComplaintClassification } from "@/lib/ai/classification-schema";
import type { DepartmentRecommendationOutcome } from "@/lib/ai/department-recommendation-schema";
import type { DuplicateDetectionOutcome } from "@/lib/ai/duplicate-detection-schema";
import type {
  ManagementCopilotContext,
  ManagementCopilotOutcome,
} from "@/lib/ai/management-copilot-schema";
import type { ManagementAnalyticsPayload } from "@/lib/analytics/analytics-schema";
import type {
  PriorityCalculationFailureReason,
  PriorityRecommendation,
} from "@/lib/priority/priority-engine";
import type {
  DepartmentName,
  IssueCategory,
  IssuePriority,
  IssueStatus,
} from "@/types/common";
import type {
  DatabaseIssuePriority,
  DatabaseIssueStatus,
  DatabaseUserRole,
} from "@/types/database";

export interface ManagementSampleIssue {
  readonly ticketId: string;
  readonly title: string;
  readonly description: string;
  readonly reporterLabel: string;
  readonly category: IssueCategory;
  readonly department: DepartmentName;
  readonly location: string;
  readonly submittedAt: string;
  readonly updatedAt: string;
  readonly status: IssueStatus;
  readonly priority: IssuePriority;
  readonly affectedCount: number;
  readonly triageNote: string;
}

export interface ManagementOverviewStats {
  readonly total: number;
  readonly open: number;
  readonly criticalOrHigh: number;
  readonly resolved: number;
  readonly submitted: number;
  readonly underReview: number;
  readonly assigned: number;
  readonly inProgress: number;
  readonly rejected: number;
}

export interface ManagementIssueFilters {
  query: string;
  status: "all" | IssueStatus;
  priority: "all" | IssuePriority;
  category: "all" | IssueCategory;
  department: "all" | DepartmentName;
}

export interface DepartmentSummary {
  readonly name: DepartmentName;
  readonly description: string;
  readonly totalIssues: number;
  readonly openCount: number;
  readonly inProgressCount: number;
  readonly resolvedCount: number;
  readonly resolutionRatePercent: number;
  readonly targetWindowLabel: string;
}

export type DepartmentWorkloadFilter = "all" | "active" | "clear";

export interface ManagementActivityItem {
  readonly id: string;
  readonly ticketId: string;
  readonly summary: string;
  readonly timestamp: string;
  readonly status: IssueStatus;
}

export interface DistributionBarItem {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  readonly percentage: number;
}

export interface TrendPeriodPoint {
  readonly period: string;
  readonly reported: number;
  readonly resolved: number;
}

export interface CopilotMessage {
  readonly id: string;
  readonly sender: "coordinator" | "copilot";
  readonly text: string;
  readonly timestampLabel: string;
}

export interface CopilotReplyEntry {
  readonly question: string;
  readonly keywords: readonly string[];
  readonly answer: string;
}

/* ============================================================================
 * Milestone 4.3 Live Database Management & Assignment Types
 * ============================================================================ */

export interface ManagementDepartmentOption {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly description: string | null;
  readonly isActive: boolean;
}

export interface ManagementIssueRecord {
  readonly id: string;
  readonly ticketNumber: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly location: string;
  readonly priority: DatabaseIssuePriority;
  readonly status: DatabaseIssueStatus;
  readonly affectedCount: number;
  readonly departmentId: string | null;
  readonly departmentName: string | null;
  readonly departmentCode: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly resolvedAt: string | null;
  readonly aiClassification?: ComplaintClassification | null;
}

export interface ManagementIssueUpdateItem {
  readonly id: string;
  readonly issueId: string;
  readonly previousStatus: DatabaseIssueStatus | null;
  readonly newStatus: DatabaseIssueStatus | null;
  readonly description: string | null;
  readonly createdAt: string;
  readonly actorLabel: string | null;
}

export type AssignmentQueueFilter = "all" | "unassigned" | "assigned";

export interface ManagementLiveIssueFilters {
  query: string;
  assignment: AssignmentQueueFilter;
  status: "all" | DatabaseIssueStatus;
  priority: "all" | DatabaseIssuePriority;
  category: "all" | string;
  departmentId: "all" | "unassigned" | string;
}

export interface LiveDepartmentSummary {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly description: string | null;
  readonly isActive: boolean;
  readonly totalIssues: number;
  readonly openCount: number;
  readonly inProgressCount: number;
  readonly resolvedCount: number;
  readonly resolutionRatePercent: number;
}

export type AssignIssueDepartmentResult =
  | {
      readonly ok: true;
      readonly issueId: string;
      readonly ticketNumber: string;
      readonly departmentId: string;
      readonly departmentName: string;
      readonly departmentCode: string;
      readonly status: DatabaseIssueStatus;
      readonly priority: DatabaseIssuePriority;
      readonly reassigned: boolean;
      readonly notificationWarning?: string;
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "validation_error"
        | "not_found"
        | "invalid_department"
        | "database_error";
      readonly message: string;
    };

export type UpdateIssueStatusResult =
  | {
      readonly ok: true;
      readonly issueId: string;
      readonly ticketNumber: string;
      readonly previousStatus: DatabaseIssueStatus;
      readonly newStatus: DatabaseIssueStatus;
      readonly resolvedAt: string | null;
      readonly updatedAt: string;
      readonly updateEntry: ManagementIssueUpdateItem;
      readonly notificationWarning?: string;
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "validation_error"
        | "invalid_status"
        | "invalid_transition"
        | "not_found"
        | "database_error";
      readonly message: string;
    };

export type ManagementWorkspaceDataResult =
  | {
      readonly ok: true;
      readonly role: Extract<DatabaseUserRole, "admin" | "department_staff">;
      readonly actorName: string;
      readonly staffDepartmentId: string | null;
      readonly staffDepartmentName: string | null;
      readonly issues: readonly ManagementIssueRecord[];
      readonly activeDepartments: readonly ManagementDepartmentOption[];
      readonly allDepartments: readonly ManagementDepartmentOption[];
      readonly updatesByIssueId?: Readonly<
        Record<string, readonly ManagementIssueUpdateItem[]>
      >;
      readonly updatesWarning?: string;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "missing_department"
        | "database_error";
      readonly errorMessage: string;
    };

export interface RecommendedDepartmentSummary {
  readonly id: string;
  readonly name: string;
  readonly code: string;
}

export type RecommendIssueDepartmentResult =
  | {
      readonly ok: true;
      readonly issueId: string;
      readonly outcome: DepartmentRecommendationOutcome;
      readonly recommendedDepartment: RecommendedDepartmentSummary | null;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "validation_error"
        | "not_found"
        | "database_error";
      readonly message: string;
    };

export type DetectDuplicateIssuesResult =
  | {
      readonly ok: true;
      readonly issueId: string;
      readonly outcome: DuplicateDetectionOutcome;
      readonly lookbackDays: number;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "validation_error"
        | "not_found"
        | "database_error";
      readonly message: string;
    };

export type GetIssuePriorityRecommendationResult =
  | {
      readonly ok: true;
      readonly issueId: string;
      readonly currentPriority: DatabaseIssuePriority;
      readonly recommendation: PriorityRecommendation;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "validation_error"
        | "not_found"
        | "database_error"
        | PriorityCalculationFailureReason;
      readonly message: string;
    };

export type ApplyIssuePriorityResult =
  | {
      readonly ok: true;
      readonly issueId: string;
      readonly ticketNumber: string;
      readonly previousPriority: DatabaseIssuePriority;
      readonly priority: DatabaseIssuePriority;
      readonly recommendation?: PriorityRecommendation;
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "validation_error"
        | "not_found"
        | "database_error"
        | PriorityCalculationFailureReason;
      readonly message: string;
    };

export type ManagementCopilotAccessResult =
  | {
      readonly ok: true;
      readonly actorName: string;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "database_error";
      readonly message: string;
    };

export type ManagementCopilotContextResult =
  | {
      readonly ok: true;
      readonly context: ManagementCopilotContext;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "database_error";
      readonly message: string;
    };

export type AskManagementCopilotResult =
  | {
      readonly ok: true;
      readonly question: string;
      readonly outcome: ManagementCopilotOutcome;
      readonly contextSummary: {
        readonly retrievedIssueCount: number;
        readonly unresolvedCount: number;
        readonly isBoundedDataset: boolean;
        readonly dbIssueLimit: number;
      };
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "validation_error"
        | "database_error";
      readonly message: string;
    };

export type ManagementAnalyticsResult =
  | {
      readonly ok: true;
      readonly analytics: ManagementAnalyticsPayload;
      readonly actorName: string;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "unconfigured"
        | "unauthenticated"
        | "forbidden"
        | "missing_department"
        | "validation_error"
        | "database_error";
      readonly message: string;
    };
