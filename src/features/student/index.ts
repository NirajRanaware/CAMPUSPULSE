export { StudentAssistantView } from "./components/assistant-view";
export { MyReportsView } from "./components/my-reports-view";
export { PreviewModeBanner, type PreviewModeBannerProps } from "./components/preview-mode-banner";
export { ReportIssueForm } from "./components/report-issue-form";
export { IssuePriorityBadge, IssueStatusBadge } from "./components/status-priority-badges";
export { StudentDashboardView } from "./components/student-dashboard-view";
export {
  StudentPortalShell,
  type StudentPortalShellProps,
} from "./components/student-portal-shell";
export {
  STUDENT_FILTERABLE_STATUSES,
  STUDENT_PORTAL_NAV_ITEMS,
  STUDENT_PORTAL_PREVIEW_NOTICE,
  STUDENT_REPORT_CATEGORIES,
} from "./constants";
export {
  ASSISTANT_INITIAL_MESSAGES,
  ASSISTANT_PREDEFINED_REPLIES,
  DEMO_STUDENT_PROFILE,
  REPORTING_GUIDANCE_TIPS,
  SAMPLE_ACTIVITY_FEED,
  SAMPLE_STUDENT_REPORTS,
  getOverviewStatsFromReports,
  getPredefinedAssistantReply,
  getReportStatusBreakdown,
  type ReportStatusBreakdown,
} from "./data/sample-data";
export type {
  AssistantMessage,
  AssistantReplyEntry,
  IllustrativeAiPreview,
  ReportFilters,
  ReportFormValues,
  ReportValidationErrors,
  SampleActivityItem,
  SampleStudentReport,
  StudentOverviewStat,
  StudentReportCategory,
} from "./types";
export {
  ASSISTANT_MESSAGE_MAX_LENGTH,
  MAX_AFFECTED_COUNT,
  REPORT_DESCRIPTION_MIN_LENGTH,
  REPORT_TITLE_MIN_LENGTH,
  filterSampleReports,
  getIllustrativeAiPreview,
  isValidStudentReportCategory,
  validateAssistantMessage,
  validateReportForm,
} from "./validation";
