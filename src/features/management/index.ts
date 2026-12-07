export { AnalyticsView } from "./components/analytics-view";
export { CopilotView } from "./components/copilot-view";
export { DepartmentsView } from "./components/departments-view";
export { IssuesManagementView } from "./components/issues-management-view";
export { ManagementDashboardView } from "./components/management-dashboard-view";
export { ManagementPortalShell } from "./components/management-portal-shell";
export {
  COPILOT_MESSAGE_MAX_LENGTH,
  MANAGEMENT_PORTAL_NAV_ITEMS,
  MANAGEMENT_PORTAL_PREVIEW_NOTICE,
} from "./constants";
export {
  COPILOT_INITIAL_MESSAGES,
  COPILOT_SUGGESTED_PROMPTS,
  DEMO_MANAGEMENT_PROFILE,
  MANAGEMENT_ACTIVITY_FEED,
  MANAGEMENT_SAMPLE_ISSUES,
  SAMPLE_ISSUE_TREND_SERIES,
  getCategoryDistribution,
  getDepartmentSummaries,
  getManagementOverviewStats,
  getPredefinedCopilotReply,
  getPriorityDistribution,
  getStatusDistribution,
} from "./data/sample-data";
export type {
  CopilotMessage,
  CopilotReplyEntry,
  DepartmentSummary,
  DepartmentWorkloadFilter,
  DistributionBarItem,
  ManagementActivityItem,
  ManagementIssueFilters,
  ManagementOverviewStats,
  ManagementSampleIssue,
  TrendPeriodPoint,
} from "./types";
export {
  filterDepartments,
  filterManagementIssues,
  validateCopilotMessage,
} from "./validation";
