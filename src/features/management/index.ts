export {
  AnalyticsView,
  type AnalyticsViewProps,
} from "./components/analytics-view";
export { CopilotView } from "./components/copilot-view";
export {
  DepartmentsView,
  type DepartmentsViewProps,
} from "./components/departments-view";
export {
  IssuesManagementView,
  type IssuesManagementViewProps,
} from "./components/issues-management-view";
export {
  ManagementDashboardView,
  type ManagementDashboardViewProps,
} from "./components/management-dashboard-view";
export {
  ManagementErrorCard,
  type ManagementErrorCardProps,
} from "./components/management-error-card";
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
export {
  computeLiveDepartmentSummaries,
  computeLiveManagementStats,
  computeLiveStatusDistribution,
  formatManagementDate,
  formatManagementDateTime,
  type LiveManagementStats,
} from "./format";
export type {
  ApplyIssuePriorityResult,
  AskManagementCopilotResult,
  AssignIssueDepartmentResult,
  AssignmentQueueFilter,
  CopilotMessage,
  CopilotReplyEntry,
  DepartmentSummary,
  DepartmentWorkloadFilter,
  DetectDuplicateIssuesResult,
  DistributionBarItem,
  GetIssuePriorityRecommendationResult,
  LiveDepartmentSummary,
  ManagementActivityItem,
  ManagementAnalyticsResult,
  ManagementCopilotAccessResult,
  ManagementCopilotContextResult,
  ManagementDepartmentOption,
  ManagementIssueFilters,
  ManagementIssueRecord,
  ManagementIssueUpdateItem,
  ManagementLiveIssueFilters,
  ManagementOverviewStats,
  ManagementSampleIssue,
  ManagementWorkspaceDataResult,
  RecommendIssueDepartmentResult,
  RecommendedDepartmentSummary,
  TrendPeriodPoint,
  UpdateIssueStatusResult,
} from "./types";
export {
  filterDepartments,
  filterLiveManagementIssues,
  filterManagementIssues,
  isValidManagementUuid,
  validateCopilotMessage,
} from "./validation";
export {
  ALLOWED_STATUS_TRANSITIONS,
  REJECTION_REASON_MIN_LENGTH,
  RESOLUTION_NOTE_MIN_LENGTH,
  STATUS_UPDATE_NOTE_MAX_LENGTH,
  buildDefaultTransitionDescription,
  getAllowedNextStatuses,
  isKnownIssueStatus,
  isTerminalIssueStatus,
  requiresExplanationForStatus,
  validateStatusTransition,
  validateStatusUpdateNote,
} from "./workflow";
