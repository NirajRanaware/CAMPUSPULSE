import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import {
  authenticateWithPassword,
  registerStudentAccount,
  sendPasswordResetEmail,
  updateAccountPassword,
} from "@/features/authentication/service";
import {
  applyIssuePriorityRecommendation,
  assignIssueDepartment,
  updateIssueStatus,
} from "@/features/management/service";
import {
  markNotificationAsRead,
  retryPendingNotificationsAdmin,
} from "@/features/notifications/notification-service";
import { submitStudentComplaint } from "@/features/student/service";
import { buildClassificationUserPrompt } from "@/lib/ai/classification-prompt";
import { buildDepartmentRecommendationUserPrompt } from "@/lib/ai/department-recommendation-prompt";
import {
  buildLoginPath,
  sanitizeRedirectPath,
} from "@/lib/auth/redirects";

function createMockAdminDeps() {
  const client = {
    auth: {
      async getUser() {
        return {
          data: { user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" } },
          error: null,
        };
      },
    },
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  return {
                    data: {
                      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                      full_name: "Admin",
                      role: "admin",
                      department_id: null,
                    },
                    error: null,
                  };
                },
              };
            },
          };
        },
      };
    },
  } as unknown as SupabaseClient<Database>;

  return {
    isConfigured: () => true,
    getClient: async () => client,
  };
}

describe("Milestone 7.2 — Server Action Input Coercion & Mass-Assignment Hardening", () => {
  it("handles malformed or null non-string auth action inputs gracefully without unhandled TypeErrors", async () => {
    const nullLogin = await authenticateWithPassword(
      null as unknown as { email: string; password: string },
      { isConfigured: () => false },
    );
    assert.equal(nullLogin.ok, false);
    assert.ok(nullLogin.fieldErrors.email);
    assert.ok(nullLogin.fieldErrors.password);

    const numericReg = await registerStudentAccount(
      {
        fullName: 123 as unknown as string,
        email: null as unknown as string,
        password: {} as unknown as string,
        confirmPassword: [] as unknown as string,
        acceptTerms: "yes" as unknown as boolean,
        role: "admin",
      },
      { isConfigured: () => false },
    );
    assert.equal(numericReg.ok, false);
    assert.ok(numericReg.fieldErrors.fullName);
    assert.ok(numericReg.fieldErrors.email);
    assert.ok(numericReg.fieldErrors.password);
    assert.ok(numericReg.fieldErrors.acceptTerms);

    const badReset = await sendPasswordResetEmail(
      undefined as unknown as string,
      { isConfigured: () => false },
    );
    assert.equal(badReset.ok, false);

    const badPasswordUpdate = await updateAccountPassword(
      { password: null as unknown as string, confirmPassword: 42 as unknown as string },
      { isConfigured: () => false },
    );
    assert.equal(badPasswordUpdate.ok, false);
    assert.ok(badPasswordUpdate.fieldErrors.password);
    assert.ok(badPasswordUpdate.fieldErrors.confirmPassword);
  });

  it("handles malformed null complaint and workflow payloads safely without throwing", async () => {
    const nullComplaint = await submitStudentComplaint(
      null as unknown as Parameters<typeof submitStudentComplaint>[0],
      { isConfigured: () => false },
    );
    assert.equal(nullComplaint.ok, false);
    assert.ok(nullComplaint.formError);

    const badAssign = await assignIssueDepartment(
      { issueId: "not-a-uuid", departmentId: "../../etc/passwd" },
      createMockAdminDeps(),
    );
    assert.equal(badAssign.ok, false);
    assert.equal(badAssign.reason, "validation_error");

    const badStatus = await updateIssueStatus(
      { issueId: "bad", targetStatus: "sudo_admin", note: "test" },
      createMockAdminDeps(),
    );
    assert.equal(badStatus.ok, false);
    assert.equal(badStatus.reason, "validation_error");

    const badPriority = await applyIssuePriorityRecommendation(
      { issueId: "bad-id" },
      createMockAdminDeps(),
    );
    assert.equal(badPriority.ok, false);
    assert.equal(badPriority.reason, "validation_error");

    const badNotifRead = await markNotificationAsRead(
      { notificationId: "<script>alert(1)</script>" },
      { isConfigured: () => false },
    );
    assert.equal(badNotifRead.ok, false);
    assert.equal(badNotifRead.reason, "validation_error");

    const badRetryLimit = await retryPendingNotificationsAdmin(
      { limit: 999999 },
      { isConfigured: () => false },
    );
    assert.equal(badRetryLimit.ok, false);
    assert.equal(badRetryLimit.reason, "validation_error");
  });
});

describe("Milestone 7.2 — AI Prompt PII Redaction & Redirect Security", () => {
  it("redacts contact PII and escapes XML tags consistently in classification & department recommendation prompts", () => {
    const classPrompt = buildClassificationUserPrompt({
      title: "Power socket issue <override>",
      description:
        "Contact student.private@campus.edu or +1 (555) 234-5678 in Lab 3 & check now.",
      submittedCategory: "Electricity",
    });
    assert.equal(classPrompt.includes("student.private@campus.edu"), false);
    assert.equal(classPrompt.includes("234-5678"), false);
    assert.ok(classPrompt.includes("&lt;override&gt;"));

    const deptPrompt = buildDepartmentRecommendationUserPrompt({
      title: "Leak near Dorm <hack> on 2026-12-08 (CP-2026-00001)",
      description:
        "Email me at urgent.user@campus.edu or call 987-654-3210 immediately.",
      submittedCategory: "Water Supply",
      candidates: [
        {
          id: "dddddddd-dddd-4ddd-8ddd-111111111111",
          name: "Facilities",
          code: "FAC",
          description: "Water utilities",
        },
      ],
    });
    assert.equal(deptPrompt.includes("urgent.user@campus.edu"), false);
    assert.equal(deptPrompt.includes("987-654-3210"), false);
    assert.ok(deptPrompt.includes("2026-12-08"));
    assert.ok(deptPrompt.includes("CP-2026-00001"));
    assert.ok(deptPrompt.includes("&lt;hack&gt;"));
  });

  it("blocks open redirects, CRLF/backslash tricks, and auth loop redirects", () => {
    assert.equal(
      sanitizeRedirectPath("//evil.example/steal", "/student/dashboard"),
      "/student/dashboard",
    );
    assert.equal(
      sanitizeRedirectPath("/\revil.example", "/student/dashboard"),
      "/student/dashboard",
    );
    assert.equal(
      sanitizeRedirectPath("/login?next=/student", "/student/dashboard"),
      "/student/dashboard",
    );
    assert.equal(
      buildLoginPath({ redirectTo: "/update-password" }),
      "/login",
    );
    assert.equal(
      buildLoginPath({ redirectTo: "/notifications" }),
      "/login?redirectTo=%2Fnotifications",
    );
  });

  it("verifies SQL privilege boundaries across migrations and live RLS test script", () => {
    const rlsSql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261208084500_rbac_and_rls_policies.sql"),
      "utf8",
    );
    const notifSql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261208113000_notifications_events_and_outbox.sql"),
      "utf8",
    );
    const liveRlsScript = readFileSync(
      path.join(process.cwd(), "supabase/verification/live_rls_security_checks.sql"),
      "utf8",
    );

    assert.match(rlsSql, /REVOKE ALL ON TABLE[\s\S]*FROM PUBLIC, anon, authenticated/);
    assert.match(notifSql, /REVOKE ALL ON TABLE public\.notification_outbox[\s\S]*FROM PUBLIC, anon, authenticated, service_role/);
    assert.match(notifSql, /REVOKE ALL ON FUNCTION public\._deliver_locked_outbox_row[\s\S]*FROM PUBLIC, anon, authenticated, service_role/);
    assert.match(liveRlsScript, /BEGIN;/);
    assert.match(liveRlsScript, /ROLLBACK;/);
  });
});
