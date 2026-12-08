import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Database,
  DatabaseIssuePriority,
  DatabaseIssueStatus,
  DatabaseUserRole,
} from "@/types/database";
import { submitStudentComplaint } from "@/features/student/service";
import type { ReportFormValues } from "@/features/student/types";

function createSubmissionMockClient(options: {
  user?: { id: string; email?: string } | null;
  profile?: {
    id: string;
    full_name: string;
    role: DatabaseUserRole;
    department_id: string | null;
  } | null;
  insertError?: { code?: string; message: string } | null;
  returnedIssue?: {
    id: string;
    ticket_number: string;
    status: DatabaseIssueStatus;
    priority: DatabaseIssuePriority;
    created_at: string;
  } | null;
  onInsert?: (payload: Record<string, unknown>) => void;
}) {
  return {
    auth: {
      async getUser() {
        return {
          data: { user: options.user ?? null },
          error: null,
        };
      },
    },
    from(table: string) {
      if (table === "profiles") {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: options.profile ?? null, error: null };
                  },
                };
              },
            };
          },
        };
      }

      if (table === "issues") {
        return {
          insert(payload: Record<string, unknown>) {
            options.onInsert?.(payload);
            return {
              select() {
                return {
                  async single() {
                    if (options.insertError) {
                      return { data: null, error: options.insertError };
                    }
                    return {
                      data: options.returnedIssue ?? {
                        id: "issue-uuid-1",
                        ticket_number: "CP-2026-00001",
                        status: "submitted",
                        priority: "medium",
                        created_at: "2026-12-08T09:15:00.000Z",
                      },
                      error: null,
                    };
                  },
                };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected mock table: ${table}`);
    },
  } as unknown as SupabaseClient<Database>;
}

const VALID_INPUT: ReportFormValues = {
  title: "  Broken water cooler on Block B floor 2  ",
  description: "  The corridor drinking water cooler has been leaking and uncooled since yesterday morning.  ",
  category: "Water Supply",
  location: "  Academic Block B · Floor 2  ",
  affectedCount: "25",
};

describe("Milestone 4.1 — Student Complaint Submission (Mocked Supabase)", () => {
  it("persists a valid student complaint and returns the database-generated ticket number", async () => {
    let insertedPayload: Record<string, unknown> | undefined;

    const studentClient = createSubmissionMockClient({
      user: { id: "student-uuid-123", email: "student@campus.edu" },
      profile: {
        id: "student-uuid-123",
        full_name: "Aarav Sharma",
        role: "student",
        department_id: null,
      },
      returnedIssue: {
        id: "issue-uuid-42",
        ticket_number: "CP-2026-00042",
        status: "submitted",
        priority: "medium",
        created_at: "2026-12-08T09:20:00.000Z",
      },
      onInsert: (payload) => {
        insertedPayload = payload;
      },
    });

    const result = await submitStudentComplaint(VALID_INPUT, {
      isConfigured: () => true,
      getClient: async () => studentClient,
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.fieldErrors, {});
    assert.equal(result.issue?.ticketNumber, "CP-2026-00042");
    assert.equal(result.issue?.status, "submitted");
    assert.equal(result.issue?.priority, "medium");

    assert.deepEqual(insertedPayload, {
      reporter_id: "student-uuid-123",
      title: "Broken water cooler on Block B floor 2",
      description:
        "The corridor drinking water cooler has been leaking and uncooled since yesterday morning.",
      category: "Water Supply",
      location: "Academic Block B · Floor 2",
      affected_count: 25,
    });

    // Empty affectedCount cleanly defaults to 1
    let defaultCountPayload: Record<string, unknown> | undefined;
    const defaultClient = createSubmissionMockClient({
      user: { id: "student-uuid-123" },
      profile: {
        id: "student-uuid-123",
        full_name: "Aarav Sharma",
        role: "student",
        department_id: null,
      },
      onInsert: (payload) => {
        defaultCountPayload = payload;
      },
    });
    const optionalResult = await submitStudentComplaint(
      { ...VALID_INPUT, affectedCount: "  " },
      { isConfigured: () => true, getClient: async () => defaultClient },
    );
    assert.equal(optionalResult.ok, true);
    assert.equal(defaultCountPayload?.affected_count, 1);
  });

  it("rejects unauthenticated and unconfigured submissions cleanly", async () => {
    const unconfigured = await submitStudentComplaint(VALID_INPUT, {
      isConfigured: () => false,
    });
    assert.equal(unconfigured.ok, false);
    assert.match(unconfigured.formError ?? "", /not configured/i);

    let insertCalled = false;
    const unauthClient = createSubmissionMockClient({
      user: null,
      onInsert: () => {
        insertCalled = true;
      },
    });
    const unauthResult = await submitStudentComplaint(VALID_INPUT, {
      isConfigured: () => true,
      getClient: async () => unauthClient,
    });
    assert.equal(unauthResult.ok, false);
    assert.equal(insertCalled, false);
    assert.match(unauthResult.formError ?? "", /signed in|expired/i);
  });

  it("rejects non-student roles (department_staff and admin)", async () => {
    for (const forbiddenRole of ["department_staff", "admin"] as const) {
      let insertCalled = false;
      const client = createSubmissionMockClient({
        user: { id: `user-${forbiddenRole}` },
        profile: {
          id: `user-${forbiddenRole}`,
          full_name: "Non Student",
          role: forbiddenRole,
          department_id: forbiddenRole === "department_staff" ? "dept-it" : null,
        },
        onInsert: () => {
          insertCalled = true;
        },
      });

      const res = await submitStudentComplaint(VALID_INPUT, {
        isConfigured: () => true,
        getClient: async () => client,
      });
      assert.equal(res.ok, false);
      assert.equal(insertCalled, false);
      assert.match(res.formError ?? "", /only student accounts/i);
    }
  });

  it("rejects missing, whitespace-only, over-length, and invalid affectedCount inputs server-side", async () => {
    let insertCount = 0;
    const studentClient = createSubmissionMockClient({
      user: { id: "stu-1" },
      profile: {
        id: "stu-1",
        full_name: "Student One",
        role: "student",
        department_id: null,
      },
      onInsert: () => {
        insertCount += 1;
      },
    });
    const deps = { isConfigured: () => true, getClient: async () => studentClient };

    const missing = await submitStudentComplaint(
      { title: "", description: "", category: "", location: "", affectedCount: "" },
      deps,
    );
    assert.equal(missing.ok, false);
    assert.ok(missing.fieldErrors.title);
    assert.ok(missing.fieldErrors.description);
    assert.ok(missing.fieldErrors.category);
    assert.ok(missing.fieldErrors.location);

    const whitespaceOnly = await submitStudentComplaint(
      {
        title: "     ",
        description: "               ",
        category: "Infrastructure",
        location: "   ",
        affectedCount: "",
      },
      deps,
    );
    assert.equal(whitespaceOnly.ok, false);
    assert.ok(whitespaceOnly.fieldErrors.title);
    assert.ok(whitespaceOnly.fieldErrors.description);
    assert.ok(whitespaceOnly.fieldErrors.location);

    const overMaxTitle = await submitStudentComplaint(
      { ...VALID_INPUT, title: "A".repeat(201) },
      deps,
    );
    assert.equal(overMaxTitle.ok, false);
    assert.ok(overMaxTitle.fieldErrors.title);

    for (const badCount of ["0", "-2", "3.5", "abc", "5001"]) {
      const badAffected = await submitStudentComplaint(
        { ...VALID_INPUT, affectedCount: badCount },
        deps,
      );
      assert.equal(badAffected.ok, false);
      assert.ok(
        badAffected.fieldErrors.affectedCount,
        `Expected invalid affectedCount error for "${badCount}"`,
      );
    }

    assert.equal(insertCount, 0);
  });

  it("strips client-supplied reporter_id and protected workflow fields cleanly", async () => {
    let capturedPayload: Record<string, unknown> | undefined;
    const studentClient = createSubmissionMockClient({
      user: { id: "verified-student-uid" },
      profile: {
        id: "verified-student-uid",
        full_name: "Verified Student",
        role: "student",
        department_id: null,
      },
      onInsert: (payload) => {
        capturedPayload = payload;
      },
    });

    const roguePayload = {
      ...VALID_INPUT,
      reporter_id: "spoofed-other-user",
      reporterId: "spoofed-other-user",
      id: "spoofed-issue-id",
      ticket_number: "CP-9999-99999",
      status: "resolved",
      priority: "critical",
      department_id: "dept-it",
      duplicate_of: "issue-other",
      ai_analysis: { summary: "spoofed" },
      resolved_at: "2026-12-08T00:00:00.000Z",
    } as unknown as ReportFormValues;

    const result = await submitStudentComplaint(roguePayload, {
      isConfigured: () => true,
      getClient: async () => studentClient,
    });

    assert.equal(result.ok, true);
    assert.ok(capturedPayload);
    assert.equal(capturedPayload.reporter_id, "verified-student-uid");
    assert.deepEqual(Object.keys(capturedPayload).sort(), [
      "affected_count",
      "category",
      "description",
      "location",
      "reporter_id",
      "title",
    ]);
  });

  it("handles database insertion and permission failures safely without leaking SQL details", async () => {
    const rlsFailClient = createSubmissionMockClient({
      user: { id: "stu-1" },
      profile: {
        id: "stu-1",
        full_name: "Student One",
        role: "student",
        department_id: null,
      },
      insertError: {
        code: "42501",
        message: 'new row violates row-level security policy for table "issues"',
      },
    });

    const rlsRes = await submitStudentComplaint(VALID_INPUT, {
      isConfigured: () => true,
      getClient: async () => rlsFailClient,
    });
    assert.equal(rlsRes.ok, false);
    assert.equal(rlsRes.issue, undefined);
    assert.match(rlsRes.formError ?? "", /not authorized|security policies/i);
    assert.equal((rlsRes.formError ?? "").includes("row-level security policy"), false);
  });

  it("enforces server-only boundaries and avoids service_role bypasses", () => {
    const serviceSrc = readFileSync(
      path.join(process.cwd(), "src/features/student/service.ts"),
      "utf8",
    );
    const actionsSrc = readFileSync(
      path.join(process.cwd(), "src/features/student/actions.ts"),
      "utf8",
    );
    const formSrc = readFileSync(
      path.join(
        process.cwd(),
        "src/features/student/components/report-issue-form.tsx",
      ),
      "utf8",
    );

    assert.equal(serviceSrc.includes('import "server-only";'), true);
    assert.equal(serviceSrc.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(serviceSrc.includes("service_role"), false);
    assert.equal(actionsSrc.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(formSrc.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  });
});
