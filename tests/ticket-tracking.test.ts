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
import {
  computeStudentTicketBreakdown,
  formatTicketDate,
  formatTicketDateTime,
} from "@/features/student/format";
import {
  getStudentTicketDetail,
  getStudentTickets,
  isValidUuid,
} from "@/features/student/service";
import type { StudentTicketSummary } from "@/features/student/types";
import { filterTicketRecords } from "@/features/student/validation";

const STUDENT_UUID = "11111111-1111-4111-8111-111111111111";
const OTHER_STUDENT_UUID = "22222222-2222-4222-8222-222222222222";
const ISSUE_UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ISSUE_UUID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const DEPT_UUID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

interface MockIssueRow {
  id: string;
  reporter_id: string;
  ticket_number: string;
  title: string;
  description: string;
  category: string;
  location: string;
  priority: DatabaseIssuePriority;
  status: DatabaseIssueStatus;
  affected_count: number;
  department_id: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

interface MockUpdateRow {
  id: string;
  issue_id: string;
  previous_status: DatabaseIssueStatus | null;
  new_status: DatabaseIssueStatus;
  description: string;
  created_at: string;
}

interface QueryCapture {
  issuesSelects: string[];
  issuesEqs: Array<[string, unknown]>;
  issuesOrders: Array<[string, { ascending?: boolean } | undefined]>;
  updatesSelects: string[];
  updatesEqs: Array<[string, unknown]>;
  updatesOrders: Array<[string, { ascending?: boolean } | undefined]>;
  touchedIssues: boolean;
}

function createTrackingMockClient(options: {
  user?: { id: string; email?: string } | null;
  profile?: {
    id: string;
    full_name: string;
    role: DatabaseUserRole;
    department_id: string | null;
  } | null;
  issues?: MockIssueRow[];
  department?: { id: string; name: string; code: string } | null;
  updates?: MockUpdateRow[];
  issuesError?: { code?: string; message: string } | null;
  updatesError?: { code?: string; message: string } | null;
  throwOnIssues?: boolean;
}) {
  const capture: QueryCapture = {
    issuesSelects: [],
    issuesEqs: [],
    issuesOrders: [],
    updatesSelects: [],
    updatesEqs: [],
    updatesOrders: [],
    touchedIssues: false,
  };

  const client = {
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
        capture.touchedIssues = true;
        if (options.throwOnIssues) {
          throw new Error("Connection reset by PostgreSQL peer");
        }

        return {
          select(columns: string) {
            capture.issuesSelects.push(columns);
            const eqFilters: Record<string, unknown> = {};

            const filterRows = () =>
              (options.issues ?? []).filter((row) =>
                Object.entries(eqFilters).every(
                  ([key, value]) => (row as unknown as Record<string, unknown>)[key] === value,
                ),
              );

            const chain = {
              eq(column: string, value: unknown) {
                capture.issuesEqs.push([column, value]);
                eqFilters[column] = value;
                return chain;
              },
              async order(column: string, opts?: { ascending?: boolean }) {
                capture.issuesOrders.push([column, opts]);
                if (options.issuesError) {
                  return { data: null, error: options.issuesError };
                }
                return { data: filterRows(), error: null };
              },
              async maybeSingle() {
                if (options.issuesError) {
                  return { data: null, error: options.issuesError };
                }
                const matched = filterRows();
                return { data: matched[0] ?? null, error: null };
              },
            };

            return chain;
          },
        };
      }

      if (table === "departments") {
        return {
          select() {
            return {
              eq(_col: string, val: unknown) {
                return {
                  async maybeSingle() {
                    if (options.department && options.department.id === val) {
                      return { data: options.department, error: null };
                    }
                    return { data: null, error: null };
                  },
                };
              },
            };
          },
        };
      }

      if (table === "issue_updates") {
        return {
          select(columns: string) {
            capture.updatesSelects.push(columns);
            const eqFilters: Record<string, unknown> = {};

            return {
              eq(column: string, value: unknown) {
                capture.updatesEqs.push([column, value]);
                eqFilters[column] = value;
                return {
                  async order(orderCol: string, opts?: { ascending?: boolean }) {
                    capture.updatesOrders.push([orderCol, opts]);
                    if (options.updatesError) {
                      return { data: null, error: options.updatesError };
                    }
                    const rows = (options.updates ?? []).filter(
                      (u) => u.issue_id === eqFilters.issue_id,
                    );
                    return { data: rows, error: null };
                  },
                };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected table queried: ${table}`);
    },
  };

  return {
    client: client as unknown as SupabaseClient<Database>,
    capture,
  };
}

const SAMPLE_DB_ISSUES: MockIssueRow[] = [
  {
    id: ISSUE_UUID,
    reporter_id: STUDENT_UUID,
    ticket_number: "CMP-2026-00010",
    title: "Library HVAC blowing warm air",
    description: "Air conditioning on Floor 3 East Wing stopped cooling since morning.",
    category: "HVAC / Utilities",
    location: "Central Library Floor 3",
    priority: "high",
    status: "in_progress",
    affected_count: 14,
    department_id: DEPT_UUID,
    created_at: "2026-12-08T08:00:00.000Z",
    updated_at: "2026-12-08T09:15:00.000Z",
    resolved_at: null,
  },
  {
    id: OTHER_ISSUE_UUID,
    reporter_id: OTHER_STUDENT_UUID,
    ticket_number: "CMP-2026-00011",
    title: "Another student private complaint",
    description: "Should never be returned to STUDENT_UUID.",
    category: "IT & Network",
    location: "Science Block 201",
    priority: "medium",
    status: "submitted",
    affected_count: 2,
    department_id: null,
    created_at: "2026-12-08T07:00:00.000Z",
    updated_at: "2026-12-08T07:00:00.000Z",
    resolved_at: null,
  },
];

describe("Milestone 4.2 — Student Ticket Tracking & History", () => {
  it("retrieves only the authenticated student's tickets ordered newest first without exposing reporter_id", async () => {
    const { client, capture } = createTrackingMockClient({
      user: { id: STUDENT_UUID, email: "aarav@campus.edu" },
      profile: {
        id: STUDENT_UUID,
        full_name: "Aarav Sharma",
        role: "student",
        department_id: null,
      },
      issues: SAMPLE_DB_ISSUES,
    });

    const result = await getStudentTickets({
      isConfigured: () => true,
      getClient: async () => client,
    });

    assert.equal(result.ok, true);
    assert.equal(result.tickets.length, 1);
    assert.equal(result.tickets[0]?.ticketNumber, "CMP-2026-00010");
    assert.equal("reporter_id" in (result.tickets[0] ?? {}), false);
    assert.equal("reporterId" in (result.tickets[0] ?? {}), false);
    assert.deepEqual(capture.issuesEqs, [["reporter_id", STUDENT_UUID]]);
    assert.deepEqual(capture.issuesOrders, [["created_at", { ascending: false }]]);
    assert.equal(capture.issuesSelects[0]?.includes("reporter_id"), false);
  });

  it("handles an empty student ticket list cleanly", async () => {
    const { client } = createTrackingMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "New Student",
        role: "student",
        department_id: null,
      },
      issues: [],
    });

    const result = await getStudentTickets({
      isConfigured: () => true,
      getClient: async () => client,
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.tickets, []);
  });

  it("retrieves authorized student ticket detail with department metadata and chronological updates", async () => {
    const { client, capture } = createTrackingMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Aarav Sharma",
        role: "student",
        department_id: null,
      },
      issues: SAMPLE_DB_ISSUES,
      department: {
        id: DEPT_UUID,
        name: "Campus Facilities",
        code: "FAC",
      },
      updates: [
        {
          id: "u1",
          issue_id: ISSUE_UUID,
          previous_status: "submitted",
          new_status: "assigned",
          description: "Routed to Campus Facilities engineering team.",
          created_at: "2026-12-08T08:30:00.000Z",
        },
        {
          id: "u2",
          issue_id: ISSUE_UUID,
          previous_status: "assigned",
          new_status: "in_progress",
          description: "Technician inspecting chilled-water valve.",
          created_at: "2026-12-08T09:15:00.000Z",
        },
      ],
    });

    const result = await getStudentTicketDetail(ISSUE_UUID, {
      isConfigured: () => true,
      getClient: async () => client,
    });

    assert.equal(result.ok, true);
    if (!result.ok) return;

    assert.equal(result.ticket.ticketNumber, "CMP-2026-00010");
    assert.equal(result.ticket.departmentAssigned, true);
    assert.equal(result.ticket.departmentName, "Campus Facilities");
    assert.equal(result.ticket.departmentCode, "FAC");
    assert.equal(result.updates.length, 2);
    assert.equal(result.updates[0]?.newStatus, "assigned");
    assert.equal(result.updates[1]?.newStatus, "in_progress");
    assert.equal(result.updatesWarning, undefined);

    assert.deepEqual(capture.issuesEqs, [
      ["id", ISSUE_UUID],
      ["reporter_id", STUDENT_UUID],
    ]);
    assert.deepEqual(capture.updatesOrders, [["created_at", { ascending: true }]]);
    assert.equal(capture.updatesSelects[0]?.includes("actor_id"), false);
  });

  it("handles assigned inactive/unavailable department without failing ticket detail", async () => {
    const { client } = createTrackingMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Aarav Sharma",
        role: "student",
        department_id: null,
      },
      issues: SAMPLE_DB_ISSUES,
      department: null,
      updates: [],
    });

    const result = await getStudentTicketDetail(ISSUE_UUID, {
      isConfigured: () => true,
      getClient: async () => client,
    });

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.ticket.departmentAssigned, true);
    assert.equal(result.ticket.departmentName, null);
    assert.equal(result.ticket.departmentCode, null);
  });

  it("preserves ticket details with a safe updatesWarning when update history fails", async () => {
    const { client } = createTrackingMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Aarav Sharma",
        role: "student",
        department_id: null,
      },
      issues: SAMPLE_DB_ISSUES,
      updatesError: { code: "42501", message: "permission denied for table issue_updates" },
    });

    const result = await getStudentTicketDetail(ISSUE_UUID, {
      isConfigured: () => true,
      getClient: async () => client,
    });

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.ticket.ticketNumber, "CMP-2026-00010");
    assert.deepEqual(result.updates, []);
    assert.ok(result.updatesWarning?.includes("temporarily unavailable"));
  });

  it("returns indistinguishable not_found for another student's ticket, non-existent UUID, and malformed UUID", async () => {
    const { client } = createTrackingMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Aarav Sharma",
        role: "student",
        department_id: null,
      },
      issues: SAMPLE_DB_ISSUES,
    });

    const deps = { isConfigured: () => true, getClient: async () => client };
    const otherStudentResult = await getStudentTicketDetail(OTHER_ISSUE_UUID, deps);
    const missingUuidResult = await getStudentTicketDetail(
      "99999999-9999-4999-8999-999999999999",
      deps,
    );
    const malformedResult = await getStudentTicketDetail("not-a-valid-uuid", deps);

    for (const res of [otherStudentResult, missingUuidResult, malformedResult]) {
      assert.equal(res.ok, false);
      if (res.ok) return;
      assert.equal(res.reason, "not_found");
    }

    assert.equal(
      !otherStudentResult.ok ? otherStudentResult.errorMessage : "",
      !missingUuidResult.ok ? missingUuidResult.errorMessage : "",
    );
    assert.equal(
      !otherStudentResult.ok ? otherStudentResult.errorMessage : "",
      !malformedResult.ok ? malformedResult.errorMessage : "",
    );
  });

  it("rejects unauthenticated requests for both ticket list and detail", async () => {
    const { client, capture } = createTrackingMockClient({ user: null });
    const deps = { isConfigured: () => true, getClient: async () => client };

    const listResult = await getStudentTickets(deps);
    const detailResult = await getStudentTicketDetail(ISSUE_UUID, deps);

    assert.equal(listResult.ok, false);
    assert.equal(listResult.reason, "unauthenticated");
    assert.equal(detailResult.ok, false);
    if (!detailResult.ok) {
      assert.equal(detailResult.reason, "unauthenticated");
    }
    assert.equal(capture.touchedIssues, false);
  });

  it("rejects non-student roles (department_staff and admin) before querying issues", async () => {
    for (const role of ["department_staff", "admin"] as const) {
      const { client, capture } = createTrackingMockClient({
        user: { id: STUDENT_UUID },
        profile: {
          id: STUDENT_UUID,
          full_name: "Staff User",
          role,
          department_id: DEPT_UUID,
        },
      });
      const deps = { isConfigured: () => true, getClient: async () => client };

      const listResult = await getStudentTickets(deps);
      const detailResult = await getStudentTicketDetail(ISSUE_UUID, deps);

      assert.equal(listResult.ok, false);
      assert.equal(listResult.reason, "forbidden");
      assert.equal(detailResult.ok, false);
      if (!detailResult.ok) {
        assert.equal(detailResult.reason, "forbidden");
      }
      assert.equal(capture.touchedIssues, false);
    }
  });

  it("handles database errors and unexpected exceptions safely without exposing raw SQL details", async () => {
    const permissionClient = createTrackingMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Aarav Sharma",
        role: "student",
        department_id: null,
      },
      issuesError: {
        code: "42501",
        message: 'permission denied for relation "issues" in schema public',
      },
    });

    const missingTableClient = createTrackingMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Aarav Sharma",
        role: "student",
        department_id: null,
      },
      issuesError: {
        code: "42P01",
        message: 'relation "public.issues" does not exist',
      },
    });

    const crashingClient = createTrackingMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Aarav Sharma",
        role: "student",
        department_id: null,
      },
      throwOnIssues: true,
    });

    const r1 = await getStudentTickets({
      isConfigured: () => true,
      getClient: async () => permissionClient.client,
    });
    const r2 = await getStudentTicketDetail(ISSUE_UUID, {
      isConfigured: () => true,
      getClient: async () => missingTableClient.client,
    });
    const r3 = await getStudentTickets({
      isConfigured: () => true,
      getClient: async () => crashingClient.client,
    });

    assert.equal(r1.ok, false);
    if (!r1.ok) {
      assert.equal(r1.reason, "database_error");
      assert.equal(r1.errorMessage?.includes("relation"), false);
    }

    assert.equal(r2.ok, false);
    if (!r2.ok) {
      assert.equal(r2.reason, "database_error");
      assert.equal(r2.errorMessage.includes("public.issues"), false);
    }

    assert.equal(r3.ok, false);
    if (!r3.ok) {
      assert.equal(r3.reason, "database_error");
      assert.equal(r3.errorMessage?.includes("PostgreSQL peer"), false);
    }
  });

  it("computes status breakdowns, filters tickets accurately, and formats timestamps deterministically", () => {
    const sampleTickets: StudentTicketSummary[] = [
      {
        id: "1",
        ticketNumber: "CMP-2026-00001",
        title: "Broken lab projector",
        category: "Academic Facilities",
        location: "Block A",
        priority: "medium",
        status: "submitted",
        affectedCount: 5,
        createdAt: "2026-12-08T10:00:00.000Z",
        updatedAt: "2026-12-08T10:00:00.000Z",
      },
      {
        id: "2",
        ticketNumber: "CMP-2026-00002",
        title: "Hostel Wi-Fi offline",
        category: "IT & Network",
        location: "Hostel C",
        priority: "high",
        status: "under_review",
        affectedCount: 20,
        createdAt: "2026-12-08T11:00:00.000Z",
        updatedAt: "2026-12-08T11:30:00.000Z",
      },
      {
        id: "3",
        ticketNumber: "CMP-2026-00003",
        title: "Water cooler leakage",
        category: "Plumbing & Water",
        location: "Admin Wing",
        priority: "critical",
        status: "assigned",
        affectedCount: 12,
        createdAt: "2026-12-08T12:00:00.000Z",
        updatedAt: "2026-12-08T12:15:00.000Z",
      },
      {
        id: "4",
        ticketNumber: "CMP-2026-00004",
        title: "Auditorium AC repair",
        category: "HVAC / Utilities",
        location: "Main Auditorium",
        priority: "high",
        status: "in_progress",
        affectedCount: 50,
        createdAt: "2026-12-08T13:00:00.000Z",
        updatedAt: "2026-12-08T13:45:00.000Z",
      },
      {
        id: "5",
        ticketNumber: "CMP-2026-00005",
        title: "Streetlight outage fixed",
        category: "Campus Lighting & Safety",
        location: "North Path",
        priority: "medium",
        status: "resolved",
        affectedCount: 8,
        createdAt: "2026-12-08T14:00:00.000Z",
        updatedAt: "2026-12-08T15:00:00.000Z",
      },
      {
        id: "6",
        ticketNumber: "CMP-2026-00006",
        title: "Duplicate parking report",
        category: "Other",
        location: "West Gate",
        priority: "low",
        status: "rejected",
        affectedCount: 1,
        createdAt: "2026-12-08T16:00:00.000Z",
        updatedAt: "2026-12-08T16:10:00.000Z",
      },
    ];

    const breakdown = computeStudentTicketBreakdown(sampleTickets);
    assert.equal(breakdown.total, 6);
    assert.equal(breakdown.pendingCount, 2);
    assert.equal(breakdown.activeCount, 2);
    assert.equal(breakdown.resolved, 1);
    assert.equal(breakdown.rejected, 1);

    assert.equal(
      filterTicketRecords(sampleTickets, {
        query: "CMP-2026-00004",
        status: "all",
        category: "all",
      }).length,
      1,
    );
    assert.equal(
      filterTicketRecords(sampleTickets, {
        query: "",
        status: "assigned",
        category: "all",
      })[0]?.id,
      "3",
    );

    assert.equal(isValidUuid(ISSUE_UUID), true);
    assert.equal(isValidUuid("bad-id"), false);
    assert.ok(formatTicketDate("2026-12-08T08:00:00.000Z").includes("2026"));
    assert.ok(formatTicketDateTime("2026-12-08T08:00:00.000Z").includes("UTC"));
    assert.equal(formatTicketDate("not-a-date"), "Date unavailable");
    assert.equal(formatTicketDateTime("not-a-date"), "Timestamp unavailable");
  });

  it("enforces server-only isolation, avoids service_role, and removes sample data from live tracking screens", () => {
    const serviceSource = readFileSync(
      path.join(process.cwd(), "src/features/student/service.ts"),
      "utf8",
    );
    const dashboardSource = readFileSync(
      path.join(process.cwd(), "src/features/student/components/student-dashboard-view.tsx"),
      "utf8",
    );
    const myReportsSource = readFileSync(
      path.join(process.cwd(), "src/features/student/components/my-reports-view.tsx"),
      "utf8",
    );

    assert.ok(serviceSource.includes('import "server-only";'));
    assert.equal(serviceSource.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(serviceSource.includes("service_role"), false);
    assert.equal(dashboardSource.includes("SAMPLE_STUDENT_REPORTS"), false);
    assert.equal(dashboardSource.includes("SAMPLE_ACTIVITY_FEED"), false);
    assert.equal(myReportsSource.includes("SAMPLE_STUDENT_REPORTS"), false);
  });
});
