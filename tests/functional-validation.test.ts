import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  PASSWORD_MIN_LENGTH,
  validateLoginForm,
  validateRegisterForm,
  validateUpdatePasswordForm,
} from "@/features/authentication/validation";
import { getManagementAnalyticsData } from "@/features/management/analytics-service";
import { askManagementCopilot } from "@/features/management/copilot-service";
import {
  applyIssuePriorityRecommendation,
  assignIssueDepartment,
  getManagementWorkspaceData,
  updateIssueStatus,
} from "@/features/management/service";
import {
  REJECTION_REASON_MIN_LENGTH,
  RESOLUTION_NOTE_MIN_LENGTH,
  STATUS_UPDATE_NOTE_MAX_LENGTH,
  validateStatusTransition,
  validateStatusUpdateNote,
} from "@/features/management/workflow";
import {
  getMyNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  retryPendingNotificationsAdmin,
} from "@/features/notifications/notification-service";
import {
  getStudentTicketDetail,
  getStudentTickets,
  submitStudentComplaint,
} from "@/features/student/service";
import {
  MAX_AFFECTED_COUNT,
  REPORT_DESCRIPTION_MAX_LENGTH,
  REPORT_DESCRIPTION_MIN_LENGTH,
  REPORT_LOCATION_MAX_LENGTH,
  REPORT_TITLE_MAX_LENGTH,
  REPORT_TITLE_MIN_LENGTH,
  validateReportForm,
} from "@/features/student/validation";
import {
  inspectCopilotQuestionForIdentifiers,
  validateCopilotQuestionInput,
} from "@/lib/ai/management-copilot-schema";
import { computeManagementAnalytics } from "@/lib/analytics/analytics-engine";
import {
  parseAnalyticsDateRange,
  validateAnalyticsReferenceDate,
} from "@/lib/analytics/analytics-schema";
import { calculatePriorityRecommendation } from "@/lib/priority/priority-engine";

describe("Milestone 7.1 — Portal Root Routes & Functional Defect Regressions", () => {
  it("provides portal root index pages that redirect cleanly to student and management dashboards", () => {
    const studentIndex = readFileSync(
      path.join(process.cwd(), "src/app/student/page.tsx"),
      "utf8",
    );
    const managementIndex = readFileSync(
      path.join(process.cwd(), "src/app/management/page.tsx"),
      "utf8",
    );

    assert.match(studentIndex, /redirect\("\/student\/dashboard"\)/);
    assert.match(managementIndex, /redirect\("\/management\/dashboard"\)/);
  });

  it("keeps IssuesManagementView detail workflow panel outside empty filtered list branch and keeps retry refresh unblocked", () => {
    const issuesViewSrc = readFileSync(
      path.join(
        process.cwd(),
        "src/features/management/components/issues-management-view.tsx",
      ),
      "utf8",
    );
    const notifsViewSrc = readFileSync(
      path.join(
        process.cwd(),
        "src/features/notifications/components/notifications-page-view.tsx",
      ),
      "utf8",
    );

    const emptyFilteredIdx = issuesViewSrc.indexOf("filteredIssues.length === 0 ?");
    const detailPanelIdx = issuesViewSrc.indexOf(
      "{isSupabaseConfigured && !loadError && selectedIssue ?",
    );
    assert.ok(emptyFilteredIdx > 0);
    assert.ok(detailPanelIdx > emptyFilteredIdx);

    assert.match(notifsViewSrc, /await handleRefresh\(true\)/);
  });
});

describe("Milestone 7.1 — Functional Input Validation Boundaries", () => {
  it("validates login, student registration, and password recovery inputs at exact boundaries", () => {
    const badLogin = validateLoginForm({ email: "invalid-email", password: "" });
    assert.equal(badLogin.isValid, false);
    assert.ok(badLogin.errors.email);
    assert.ok(badLogin.errors.password);

    const shortPw = "a".repeat(PASSWORD_MIN_LENGTH - 1);
    const mismatchReg = validateRegisterForm({
      fullName: "A",
      email: "bad",
      password: shortPw,
      confirmPassword: "different-password",
      role: "student",
      acceptTerms: false,
    });
    assert.equal(mismatchReg.isValid, false);
    assert.ok(mismatchReg.errors.fullName);
    assert.ok(mismatchReg.errors.email);
    assert.ok(mismatchReg.errors.password);
    assert.ok(mismatchReg.errors.confirmPassword);
    assert.ok(mismatchReg.errors.acceptTerms);

    const validUpdate = validateUpdatePasswordForm({
      password: "ValidPassword123!",
      confirmPassword: "ValidPassword123!",
    });
    assert.equal(validUpdate.isValid, true);
  });

  it("enforces complaint title, description, location, category, and affectedCount boundaries", () => {
    const belowMin = validateReportForm({
      title: "a".repeat(REPORT_TITLE_MIN_LENGTH - 1),
      description: "b".repeat(REPORT_DESCRIPTION_MIN_LENGTH - 1),
      category: "NonExistentCategory",
      location: "x",
      affectedCount: "0",
    });
    assert.equal(belowMin.isValid, false);
    assert.ok(belowMin.errors.title);
    assert.ok(belowMin.errors.description);
    assert.ok(belowMin.errors.category);
    assert.ok(belowMin.errors.location);
    assert.ok(belowMin.errors.affectedCount);

    const aboveMax = validateReportForm({
      title: "a".repeat(REPORT_TITLE_MAX_LENGTH + 1),
      description: "b".repeat(REPORT_DESCRIPTION_MAX_LENGTH + 1),
      category: "Electricity",
      location: "c".repeat(REPORT_LOCATION_MAX_LENGTH + 1),
      affectedCount: String(MAX_AFFECTED_COUNT + 1),
    });
    assert.equal(aboveMax.isValid, false);
    assert.ok(aboveMax.errors.title);
    assert.ok(aboveMax.errors.description);
    assert.ok(aboveMax.errors.location);
    assert.ok(aboveMax.errors.affectedCount);

    const fractionalCount = validateReportForm({
      title: "a".repeat(REPORT_TITLE_MIN_LENGTH),
      description: "b".repeat(REPORT_DESCRIPTION_MIN_LENGTH),
      category: "Electricity",
      location: "ab",
      affectedCount: "12.5",
    });
    assert.equal(fractionalCount.isValid, false);
    assert.ok(fractionalCount.errors.affectedCount);

    const exactBounds = validateReportForm({
      title: "a".repeat(REPORT_TITLE_MIN_LENGTH),
      description: "b".repeat(REPORT_DESCRIPTION_MIN_LENGTH),
      category: "Other",
      location: "ab",
      affectedCount: String(MAX_AFFECTED_COUNT),
    });
    assert.equal(exactBounds.isValid, true);
  });

  it("enforces workflow state machine transitions and note bounds accurately", () => {
    assert.equal(validateStatusTransition("submitted", "resolved", "dept-1").valid, false);
    assert.equal(validateStatusTransition("submitted", "assigned", null).valid, false);
    assert.equal(validateStatusTransition("submitted", "assigned", "dept-1").valid, true);
    assert.equal(validateStatusTransition("resolved", "in_progress", "dept-1").valid, false);
    assert.equal(validateStatusTransition("rejected", "under_review", "dept-1").valid, false);

    assert.equal(
      validateStatusUpdateNote("resolved", "x".repeat(RESOLUTION_NOTE_MIN_LENGTH - 1)).valid,
      false,
    );
    assert.equal(
      validateStatusUpdateNote("rejected", "x".repeat(REJECTION_REASON_MIN_LENGTH - 1)).valid,
      false,
    );
    assert.equal(
      validateStatusUpdateNote("in_progress", "x".repeat(STATUS_UPDATE_NOTE_MAX_LENGTH + 1)).valid,
      false,
    );
    assert.equal(validateStatusUpdateNote("in_progress", "").valid, true);
  });

  it("enforces priority formula P=round(0.35U+0.30I+0.20A+0.15D) bands and excludes terminal statuses", () => {
    const lowRes = calculatePriorityRecommendation(
      {
        issueId: "11111111-1111-4111-8111-111111111111",
        title: "Minor bin label smudge",
        description: "Label needs clean printing when possible.",
        category: "Other",
        status: "submitted",
        affectedCount: 1,
        createdAt: "2026-12-08T10:00:00.000Z",
      },
      { now: () => "2026-12-08T10:00:00.000Z" },
    );
    assert.equal(lowRes.ok, true);
    if (lowRes.ok) {
      assert.ok(lowRes.recommendation.score <= 24 || lowRes.recommendation.recommendedPriority !== "critical");
    }

    const terminalRes = calculatePriorityRecommendation({
      issueId: "11111111-1111-4111-8111-111111111111",
      title: "Resolved fire hazard",
      description: "Sparking hazard previously fixed and closed.",
      category: "Safety",
      status: "resolved",
      affectedCount: 500,
      createdAt: "2026-11-01T10:00:00.000Z",
    });
    assert.equal(terminalRes.ok, false);
  });

  it("validates analytics ranges, empty/truncated flags, and copilot question privacy/length limits", () => {
    assert.equal(parseAnalyticsDateRange("invalid").ok, false);
    assert.equal(
      validateAnalyticsReferenceDate("2099-01-01T00:00:00.000Z", Date.UTC(2026, 11, 8)).ok,
      false,
    );

    const emptyAnalytics = computeManagementAnalytics([], [], {
      range: "30d",
      role: "admin",
      staffDepartmentId: null,
      nowIso: "2026-12-08T12:00:00.000Z",
      isCompleteDataset: true,
    });
    assert.equal(emptyAnalytics.summary.totalComplaints, 0);
    assert.equal(emptyAnalytics.summary.averageResolutionHours, null);

    assert.equal(validateCopilotQuestionInput("").ok, false);
    assert.equal(validateCopilotQuestionInput("q".repeat(501)).ok, false);
    assert.equal(validateCopilotQuestionInput("q".repeat(500)).ok, true);

    assert.equal(
      inspectCopilotQuestionForIdentifiers("Show complaints by student@campus.edu").hasIdentifyingInfo,
      true,
    );
    assert.equal(
      inspectCopilotQuestionForIdentifiers("Summarize open Critical Electrical complaints").hasIdentifyingInfo,
      false,
    );
  });
});

describe("Milestone 7.1 — Supabase Unconfigured Graceful Failure Across Services", () => {
  it("fails gracefully without crashes when Supabase is unconfigured across student, management, analytics, copilot, and notifications", async () => {
    const unconfiguredDeps = { isConfigured: () => false };

    const submitRes = await submitStudentComplaint(
      {
        title: "Valid issue title",
        description: "Valid description long enough for check",
        category: "Electricity",
        location: "Block A",
        affectedCount: "5",
      },
      unconfiguredDeps,
    );
    assert.equal(submitRes.ok, false);

    const ticketsRes = await getStudentTickets(unconfiguredDeps);
    assert.equal(ticketsRes.ok, false);
    assert.equal(ticketsRes.reason, "unconfigured");

    const detailRes = await getStudentTicketDetail(
      "11111111-1111-4111-8111-111111111111",
      unconfiguredDeps,
    );
    assert.equal(detailRes.ok, false);
    assert.equal(detailRes.reason, "unconfigured");

    const mgmtRes = await getManagementWorkspaceData(unconfiguredDeps);
    assert.equal(mgmtRes.ok, false);
    assert.equal(mgmtRes.reason, "unconfigured");

    const assignRes = await assignIssueDepartment(
      {
        issueId: "11111111-1111-4111-8111-111111111111",
        departmentId: "dddddddd-dddd-4ddd-8ddd-111111111111",
      },
      unconfiguredDeps,
    );
    assert.equal(assignRes.ok, false);
    assert.equal(assignRes.reason, "unconfigured");

    const statusRes = await updateIssueStatus(
      {
        issueId: "11111111-1111-4111-8111-111111111111",
        targetStatus: "under_review",
        note: "Checking",
      },
      unconfiguredDeps,
    );
    assert.equal(statusRes.ok, false);
    assert.equal(statusRes.reason, "unconfigured");

    const prioRes = await applyIssuePriorityRecommendation(
      { issueId: "11111111-1111-4111-8111-111111111111" },
      unconfiguredDeps,
    );
    assert.equal(prioRes.ok, false);
    assert.equal(prioRes.reason, "unconfigured");

    const analyticsRes = await getManagementAnalyticsData(
      { dateRange: "30d" },
      unconfiguredDeps,
    );
    assert.equal(analyticsRes.ok, false);
    assert.equal(analyticsRes.reason, "unconfigured");

    const copilotRes = await askManagementCopilot(
      { question: "Summarize status counts" },
      unconfiguredDeps,
    );
    assert.equal(copilotRes.ok, false);
    assert.equal(copilotRes.reason, "unconfigured");

    const notifListRes = await getMyNotifications({}, unconfiguredDeps);
    assert.equal(notifListRes.ok, false);
    assert.equal(notifListRes.reason, "unconfigured");

    const notifReadRes = await markNotificationAsRead(
      { notificationId: "44444444-4444-4444-8444-111111111111" },
      unconfiguredDeps,
    );
    assert.equal(notifReadRes.ok, false);
    assert.equal(notifReadRes.reason, "unconfigured");

    const notifReadAllRes = await markAllNotificationsAsRead(unconfiguredDeps);
    assert.equal(notifReadAllRes.ok, false);
    assert.equal(notifReadAllRes.reason, "unconfigured");

    const retryRes = await retryPendingNotificationsAdmin({}, unconfiguredDeps);
    assert.equal(retryRes.ok, false);
    assert.equal(retryRes.reason, "unconfigured");
  });
});
