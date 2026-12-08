import type { ComplaintClassification } from "@/lib/ai/classification-schema";
import type { DepartmentName, IssuePriority, IssueStatus } from "@/types/common";
import type { STUDENT_REPORT_CATEGORIES } from "./constants";

export type StudentReportCategory = (typeof STUDENT_REPORT_CATEGORIES)[number];

export interface SampleStudentReport {
  readonly ticketId: string;
  readonly title: string;
  readonly description: string;
  readonly category: StudentReportCategory;
  readonly location: string;
  readonly submittedAt: string;
  readonly status: IssueStatus;
  readonly priority: IssuePriority;
  readonly suggestedDepartment: DepartmentName;
  readonly latestUpdate: string;
}

export interface StudentOverviewStat {
  readonly id: "total" | "pending" | "in_progress" | "resolved";
  readonly label: string;
  readonly value: number;
  readonly caption: string;
}

export interface SampleActivityItem {
  readonly id: string;
  readonly ticketId: string;
  readonly summary: string;
  readonly timestamp: string;
  readonly status: IssueStatus;
}

export interface ReportFormValues {
  title: string;
  description: string;
  category: string;
  location: string;
  affectedCount: string;
}

export interface ReportValidationErrors {
  title?: string;
  description?: string;
  category?: string;
  location?: string;
  affectedCount?: string;
}

export interface ReportFilters {
  query: string;
  status: "all" | IssueStatus;
  category: "all" | StudentReportCategory | string;
}

export interface StudentTicketSummary {
  readonly id: string;
  readonly ticketNumber: string;
  readonly title: string;
  readonly category: string;
  readonly location: string;
  readonly priority: IssuePriority;
  readonly status: IssueStatus;
  readonly affectedCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface StudentTicketUpdateItem {
  readonly id: string;
  readonly previousStatus: IssueStatus | null;
  readonly newStatus: IssueStatus | null;
  readonly description: string | null;
  readonly createdAt: string;
}

export interface StudentTicketDetail extends StudentTicketSummary {
  readonly description: string;
  readonly resolvedAt: string | null;
  readonly departmentName: string | null;
  readonly departmentCode: string | null;
  readonly departmentAssigned: boolean;
  readonly aiClassification?: ComplaintClassification | null;
}

export interface IllustrativeAiPreview {
  readonly suggestedCategory: StudentReportCategory;
  readonly suggestedDepartment: DepartmentName;
  readonly suggestedPriority: IssuePriority;
  readonly rationale: string;
}

export interface AssistantMessage {
  readonly id: string;
  readonly sender: "student" | "assistant";
  readonly text: string;
  readonly timestampLabel: string;
}

export interface AssistantReplyEntry {
  readonly question: string;
  readonly keywords: readonly string[];
  readonly answer: string;
}
