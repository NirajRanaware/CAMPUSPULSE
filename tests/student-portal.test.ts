import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { STUDENT_REPORT_CATEGORIES } from "@/features/student/constants";
import {
  ASSISTANT_PREDEFINED_REPLIES,
  SAMPLE_STUDENT_REPORTS,
  getOverviewStatsFromReports,
  getPredefinedAssistantReply,
  getReportStatusBreakdown,
} from "@/features/student/data/sample-data";
import {
  filterSampleReports,
  getIllustrativeAiPreview,
  isValidStudentReportCategory,
  validateAssistantMessage,
  validateReportForm,
} from "@/features/student/validation";

describe("Student Portal validation, filtering, and preview helpers", () => {
  it("computes overview stats consistently and accounts for every sample status", () => {
    const breakdown = getReportStatusBreakdown(SAMPLE_STUDENT_REPORTS);
    const stats = getOverviewStatsFromReports(SAMPLE_STUDENT_REPORTS);
    const total = stats.find((item) => item.id === "total")?.value;
    const pending = stats.find((item) => item.id === "pending")?.value;
    const inProgress = stats.find((item) => item.id === "in_progress")?.value;
    const resolved = stats.find((item) => item.id === "resolved")?.value;

    assert.equal(total, SAMPLE_STUDENT_REPORTS.length);
    assert.equal(pending, 2);
    assert.equal(inProgress, 2);
    assert.equal(resolved, 1);
    assert.equal(breakdown.rejected, 1);
    assert.equal(
      breakdown.pending +
        breakdown.assigned +
        breakdown.inProgress +
        breakdown.resolved +
        breakdown.rejected,
      breakdown.total,
    );
  });

  it("validates report form fields cleanly", () => {
    const empty = validateReportForm({
      title: "",
      description: "",
      category: "",
      location: "",
      affectedCount: "",
    });
    assert.equal(empty.isValid, false);
    assert.ok(empty.errors.title);
    assert.ok(empty.errors.description);
    assert.ok(empty.errors.category);
    assert.ok(empty.errors.location);
    assert.equal(empty.errors.affectedCount, undefined);

    const invalidAffected = validateReportForm({
      title: "Valid issue title",
      description: "Detailed description exceeding fifteen characters easily.",
      category: "Electricity",
      location: "Block A",
      affectedCount: "-5",
    });
    assert.equal(invalidAffected.isValid, false);
    assert.ok(invalidAffected.errors.affectedCount);

    const valid = validateReportForm({
      title: "Wi-Fi router offline in Library",
      description: "No wireless connectivity across second-floor study desks since morning.",
      category: "Internet / Wi-Fi",
      location: "Central Library · Floor 2",
      affectedCount: "35",
    });
    assert.equal(valid.isValid, true);
    assert.deepEqual(valid.errors, {});
    assert.equal(isValidStudentReportCategory("Internet / Wi-Fi"), true);
    assert.equal(STUDENT_REPORT_CATEGORIES.length, 10);
  });

  it("filters sample reports by search query, status, and category", () => {
    const all = filterSampleReports(SAMPLE_STUDENT_REPORTS, {
      query: "",
      status: "all",
      category: "all",
    });
    assert.equal(all.length, SAMPLE_STUDENT_REPORTS.length);

    const byStatus = filterSampleReports(SAMPLE_STUDENT_REPORTS, {
      query: "",
      status: "resolved",
      category: "all",
    });
    assert.equal(byStatus.length, 1);
    assert.equal(byStatus[0]?.ticketId, "SAMPLE-101");

    const byQuery = filterSampleReports(SAMPLE_STUDENT_REPORTS, {
      query: "library",
      status: "all",
      category: "Internet / Wi-Fi",
    });
    assert.equal(byQuery.length, 1);
    assert.equal(byQuery[0]?.ticketId, "SAMPLE-104");

    const empty = filterSampleReports(SAMPLE_STUDENT_REPORTS, {
      query: "nonexistent-building-xyz",
      status: "all",
      category: "all",
    });
    assert.equal(empty.length, 0);
  });

  it("validates assistant messages and returns predefined preview replies", () => {
    const empty = validateAssistantMessage("   ");
    assert.equal(empty.isValid, false);
    assert.ok(empty.error);

    const valid = validateAssistantMessage("  How do I report a campus issue? ");
    assert.equal(valid.isValid, true);
    assert.equal(valid.normalized, "How do I report a campus issue?");

    const exactReply = getPredefinedAssistantReply(
      ASSISTANT_PREDEFINED_REPLIES[0].question,
    );
    assert.ok(exactReply.includes("Report an Issue"));

    const wifiReply = getPredefinedAssistantReply("My wifi is slow");
    assert.ok(wifiReply.includes("IT Department"));

    const fallbackReply = getPredefinedAssistantReply("Unrelated custom question");
    assert.ok(fallbackReply.includes("Frontend Preview Response"));

    const aiPreview = getIllustrativeAiPreview("Safety", "50");
    assert.equal(aiPreview.suggestedPriority, "critical");
    assert.equal(aiPreview.suggestedDepartment, "General Administration");
  });
});
