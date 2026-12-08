export { StudentAssistantView } from "./components/assistant-view";
export {
  MyReportsView,
  type MyReportsViewProps,
} from "./components/my-reports-view";
export {
  IssuePriorityBadge,
  IssueStatusBadge,
  PreviewModeBanner,
  type PreviewModeBannerProps,
} from "@/components/shared";
export {
  ReportIssueForm,
  type ReportIssueFormProps,
} from "./components/report-issue-form";
export {
  StudentDashboardView,
  type StudentDashboardViewProps,
} from "./components/student-dashboard-view";
export {
  StudentPortalShell,
  type StudentPortalShellProps,
} from "./components/student-portal-shell";
export {
  TicketDetailView,
  type TicketDetailViewProps,
} from "./components/ticket-detail-view";
export {
  TicketErrorCard,
  type TicketErrorCardProps,
} from "./components/ticket-error-card";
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
export {
  computeStudentTicketBreakdown,
  formatTicketDate,
  formatTicketDateTime,
  type StudentTicketBreakdown,
} from "./format";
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
  StudentTicketDetail,
  StudentTicketSummary,
  StudentTicketUpdateItem,
} from "./types";
export {
  ASSISTANT_MESSAGE_MAX_LENGTH,
  MAX_AFFECTED_COUNT,
  REPORT_DESCRIPTION_MAX_LENGTH,
  REPORT_DESCRIPTION_MIN_LENGTH,
  REPORT_LOCATION_MAX_LENGTH,
  REPORT_LOCATION_MIN_LENGTH,
  REPORT_TITLE_MAX_LENGTH,
  REPORT_TITLE_MIN_LENGTH,
  filterSampleReports,
  filterTicketRecords,
  getIllustrativeAiPreview,
  isValidStudentReportCategory,
  validateAssistantMessage,
  validateReportForm,
} from "./validation";
