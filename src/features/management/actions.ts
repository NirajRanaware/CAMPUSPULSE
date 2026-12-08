"use server";

import { revalidatePath } from "next/cache";
import type { CopilotHistoryTurn } from "@/lib/ai/management-copilot-schema";
import type { AnalyticsDateRange } from "@/lib/analytics/analytics-schema";
import { getManagementAnalyticsData } from "./analytics-service";
import { askManagementCopilot } from "./copilot-service";
import {
  applyIssuePriorityRecommendation,
  assignIssueDepartment,
  detectDuplicateIssues,
  getIssuePriorityRecommendation,
  recommendIssueDepartment,
  setManualIssuePriority,
  updateIssueStatus,
} from "./service";
import type {
  ApplyIssuePriorityResult,
  AskManagementCopilotResult,
  AssignIssueDepartmentResult,
  DetectDuplicateIssuesResult,
  GetIssuePriorityRecommendationResult,
  ManagementAnalyticsResult,
  RecommendIssueDepartmentResult,
  UpdateIssueStatusResult,
} from "./types";

function revalidateIssueRelatedPaths(issueId: string): void {
  revalidatePath("/management/issues");
  revalidatePath("/management/departments");
  revalidatePath("/management/dashboard");
  revalidatePath("/management/analytics");
  revalidatePath("/student/my-reports");
  revalidatePath(`/student/my-reports/${issueId}`);
  revalidatePath("/student/dashboard");
  revalidatePath("/notifications");
}

export async function assignIssueDepartmentAction(input: {
  issueId: string;
  departmentId: string;
}): Promise<AssignIssueDepartmentResult> {
  const result = await assignIssueDepartment({
    issueId: input?.issueId ?? "",
    departmentId: input?.departmentId ?? "",
  });

  if (result.ok) {
    revalidateIssueRelatedPaths(result.issueId);
  }

  return result;
}

export async function updateIssueStatusAction(input: {
  issueId: string;
  targetStatus: string;
  note?: string;
}): Promise<UpdateIssueStatusResult> {
  const result = await updateIssueStatus({
    issueId: input?.issueId ?? "",
    targetStatus: input?.targetStatus ?? "",
    note: typeof input?.note === "string" ? input.note : "",
  });

  if (result.ok) {
    revalidateIssueRelatedPaths(result.issueId);
  }

  return result;
}

export async function recommendIssueDepartmentAction(input: {
  issueId: string;
}): Promise<RecommendIssueDepartmentResult> {
  return recommendIssueDepartment({
    issueId: input?.issueId ?? "",
  });
}

export async function detectDuplicateIssuesAction(input: {
  issueId: string;
}): Promise<DetectDuplicateIssuesResult> {
  return detectDuplicateIssues({
    issueId: input?.issueId ?? "",
  });
}

export async function getIssuePriorityRecommendationAction(input: {
  issueId: string;
}): Promise<GetIssuePriorityRecommendationResult> {
  return getIssuePriorityRecommendation({
    issueId: input?.issueId ?? "",
  });
}

export async function applyIssuePriorityRecommendationAction(input: {
  issueId: string;
}): Promise<ApplyIssuePriorityResult> {
  const result = await applyIssuePriorityRecommendation({
    issueId: input?.issueId ?? "",
  });

  if (result.ok) {
    revalidateIssueRelatedPaths(result.issueId);
  }

  return result;
}

export async function setManualIssuePriorityAction(input: {
  issueId: string;
  priority: string;
}): Promise<ApplyIssuePriorityResult> {
  const result = await setManualIssuePriority({
    issueId: input?.issueId ?? "",
    priority: input?.priority ?? "",
  });

  if (result.ok) {
    revalidateIssueRelatedPaths(result.issueId);
  }

  return result;
}

export async function askManagementCopilotAction(input: {
  question: string;
  recentHistory?: readonly CopilotHistoryTurn[];
}): Promise<AskManagementCopilotResult> {
  return askManagementCopilot({
    question: input?.question ?? "",
    recentHistory: input?.recentHistory,
  });
}

export async function getManagementAnalyticsAction(input: {
  dateRange: AnalyticsDateRange;
}): Promise<ManagementAnalyticsResult> {
  return getManagementAnalyticsData({
    dateRange: input?.dateRange,
  });
}
