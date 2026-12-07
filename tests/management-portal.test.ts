import assert from "node:assert/strict";
import test from "node:test";
import {
  DEPARTMENT_NAMES,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
} from "@/config/domain";
import {
  COPILOT_MESSAGE_MAX_LENGTH,
  MANAGEMENT_PORTAL_NAV_ITEMS,
} from "@/features/management/constants";
import {
  COPILOT_INITIAL_MESSAGES,
  COPILOT_SUGGESTED_PROMPTS,
  MANAGEMENT_SAMPLE_ISSUES,
  SAMPLE_ISSUE_TREND_SERIES,
  getCategoryDistribution,
  getDepartmentSummaries,
  getManagementOverviewStats,
  getPredefinedCopilotReply,
  getPriorityDistribution,
  getStatusDistribution,
} from "@/features/management/data/sample-data";
import {
  filterDepartments,
  filterManagementIssues,
  validateCopilotMessage,
} from "@/features/management/validation";

test("Management portal navigation covers all five planned routes", () => {
  assert.deepEqual(
    MANAGEMENT_PORTAL_NAV_ITEMS.map((item) => item.href),
    [
      "/management/dashboard",
      "/management/issues",
      "/management/departments",
      "/management/analytics",
      "/management/copilot",
    ],
  );
});

test("Management overview stats reconcile across all six lifecycle statuses", () => {
  const stats = getManagementOverviewStats(MANAGEMENT_SAMPLE_ISSUES);

  assert.equal(stats.total, 9);
  assert.equal(stats.submitted, 1);
  assert.equal(stats.underReview, 1);
  assert.equal(stats.assigned, 2);
  assert.equal(stats.inProgress, 2);
  assert.equal(stats.resolved, 2);
  assert.equal(stats.rejected, 1);

  assert.equal(
    stats.submitted +
      stats.underReview +
      stats.assigned +
      stats.inProgress +
      stats.resolved +
      stats.rejected,
    stats.total,
  );
  assert.equal(stats.open, 6);
  assert.equal(stats.criticalOrHigh, 3);
});

test("Department summaries cover all six domain departments and sum to total issues", () => {
  const summaries = getDepartmentSummaries(MANAGEMENT_SAMPLE_ISSUES);

  assert.equal(summaries.length, DEPARTMENT_NAMES.length);
  assert.deepEqual(
    summaries.map((item) => item.name),
    [...DEPARTMENT_NAMES],
  );

  const totalAcrossDepartments = summaries.reduce(
    (sum, item) => sum + item.totalIssues,
    0,
  );
  assert.equal(totalAcrossDepartments, MANAGEMENT_SAMPLE_ISSUES.length);
});

test("Analytics distributions cover all domain statuses, priorities, categories, and trend points", () => {
  const statusDist = getStatusDistribution(MANAGEMENT_SAMPLE_ISSUES);
  const priorityDist = getPriorityDistribution(MANAGEMENT_SAMPLE_ISSUES);
  const categoryDist = getCategoryDistribution(MANAGEMENT_SAMPLE_ISSUES);

  assert.equal(statusDist.length, ISSUE_STATUSES.length);
  assert.equal(priorityDist.length, ISSUE_PRIORITIES.length);
  assert.equal(categoryDist.length, ISSUE_CATEGORIES.length);

  assert.equal(
    statusDist.reduce((sum, item) => sum + item.count, 0),
    MANAGEMENT_SAMPLE_ISSUES.length,
  );
  assert.equal(
    priorityDist.reduce((sum, item) => sum + item.count, 0),
    MANAGEMENT_SAMPLE_ISSUES.length,
  );
  assert.equal(
    categoryDist.reduce((sum, item) => sum + item.count, 0),
    MANAGEMENT_SAMPLE_ISSUES.length,
  );
  assert.equal(SAMPLE_ISSUE_TREND_SERIES.length, 6);
});

test("filterManagementIssues filters by status, priority, category, department, and query", () => {
  const byStatus = filterManagementIssues(MANAGEMENT_SAMPLE_ISSUES, {
    query: "",
    status: "in_progress",
    priority: "all",
    category: "all",
    department: "all",
  });
  assert.equal(byStatus.length, 2);

  const byDeptAndPriority = filterManagementIssues(MANAGEMENT_SAMPLE_ISSUES, {
    query: "",
    status: "all",
    priority: "critical",
    category: "all",
    department: "Electrical Maintenance",
  });
  assert.equal(byDeptAndPriority.length, 1);
  assert.equal(byDeptAndPriority[0]?.ticketId, "MGMT-SAMPLE-207");

  const byQuery = filterManagementIssues(MANAGEMENT_SAMPLE_ISSUES, {
    query: "central library",
    status: "all",
    priority: "all",
    category: "all",
    department: "all",
  });
  assert.equal(byQuery.length, 2);

  const noMatch = filterManagementIssues(MANAGEMENT_SAMPLE_ISSUES, {
    query: "nonexistent-ticket-999",
    status: "all",
    priority: "all",
    category: "all",
    department: "all",
  });
  assert.equal(noMatch.length, 0);
});

test("filterDepartments filters by search query and workload filter", () => {
  const summaries = getDepartmentSummaries(MANAGEMENT_SAMPLE_ISSUES);

  const activeOnly = filterDepartments(summaries, "", "active");
  assert.equal(activeOnly.every((item) => item.openCount > 0), true);
  assert.equal(activeOnly.length, 5);

  const clearOnly = filterDepartments(summaries, "", "clear");
  assert.equal(clearOnly.length, 1);
  assert.equal(clearOnly[0]?.name, "Library Administration");

  const byQuery = filterDepartments(summaries, "housekeeping", "all");
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0]?.name, "Housekeeping");
});

test("Copilot validation and predefined responses work deterministically", () => {
  assert.equal(COPILOT_INITIAL_MESSAGES.length, 1);
  assert.equal(COPILOT_SUGGESTED_PROMPTS.length, 5);

  const emptyResult = validateCopilotMessage("   ");
  assert.equal(emptyResult.isValid, false);
  assert.ok(emptyResult.error);

  const overLimit = validateCopilotMessage("a".repeat(COPILOT_MESSAGE_MAX_LENGTH + 1));
  assert.equal(overLimit.isValid, false);
  assert.ok(overLimit.error);

  const valid = validateCopilotMessage("  Which departments have open workloads?  ");
  assert.equal(valid.isValid, true);
  assert.equal(valid.normalized, "Which departments have open workloads?");

  const exactReply = getPredefinedCopilotReply(COPILOT_SUGGESTED_PROMPTS[0]!.question);
  assert.equal(exactReply, COPILOT_SUGGESTED_PROMPTS[0]!.answer);

  const fallbackReply = getPredefinedCopilotReply("Hello from campus management");
  assert.match(fallbackReply, /Frontend Copilot Preview/);
});
