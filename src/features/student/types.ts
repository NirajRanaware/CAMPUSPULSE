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
  category: "all" | StudentReportCategory;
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
