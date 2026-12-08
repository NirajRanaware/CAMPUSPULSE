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
  computeLiveDepartmentSummaries,
  computeLiveManagementStats,
} from "@/features/management/format";
import {
  assignIssueDepartment,
  getManagementWorkspaceData,
} from "@/features/management/service";
import { filterLiveManagementIssues } from "@/features/management/validation";

const ADMIN_UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF_UUID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STUDENT_UUID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ISSUE_UNASSIGNED_UUID = "11111111-1111-4111-8111-111111111111";
const ISSUE_ASSIGNED_UUID = "22222222-2222-4222-8222-222222222222";
const DEPT_IT_UUID = "dddddddd-dddd-4ddd-8ddd-111111111111";
const DEPT_FAC_UUID = "dddddddd-dddd-4ddd-8ddd-222222222222";
const DEPT_INACTIVE_UUID = "dddddddd-dddd-4ddd-8ddd-999999999999";

interface MockDeptRow {
  id: string;
  name: string;
  code: string;
  description: string | null;
  is_active: boolean;
}

interface MockIssueRow {
  id: string;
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
}

interface MockCapture {
  issueUpdatePayloads: Array<Record<string, unknown>>;
  issueSelectEqs: Array<[string, unknown]>;
  touchedDepartments: boolean;
  touchedIssues: boolean;
}

function createAssignmentMockClient(options: {
  user?: { id: string; email?: string } | null;
  profile?: {
    id: string;
    full_name: string;
    role: DatabaseUserRole;
    department_id: string | null;
  } | null;
  departments?: MockDeptRow[];
  issues?: MockIssueRow[];
  updateError?: { code?: string; message: string } | null;
  throwOnUpdate?: boolean;
  overrideReturnedDepartmentId?: string | null;
}) {
  const capture: MockCapture = {
    issueUpdatePayloads: [],
    issueSelectEqs: [],
    touchedDepartments: false,
    touchedIssues: false,
  };

  const issuesStore = (options.issues ?? []).map((item) => ({ ...item }));

  const client = {
    auth: {
      async getUser() {
        return {
          data: { user: options.user ?? null },
          error: null,
        };
      },
    },
    async rpc(fnName: string, args: Record<string, unknown>) {
      if (fnName === "assign_issue_department_atomic") {
        capture.touchedDepartments = true;
        capture.touchedIssues = true;
        const pIssueId = args.p_issue_id as string;
        const pDeptId = args.p_department_id as string;

        if (options.throwOnUpdate) {
          throw new Error('PostgreSQL error: relation "issues" lock failure');
        }
        if (options.updateError) {
          return { data: null, error: options.updateError };
        }

        const dept = (options.departments ?? []).find((d) => d.id === pDeptId);
        if (!dept || !dept.is_active) {
          return {
            data: [{ outcome: "invalid_department", issue_id: pIssueId, department_id: pDeptId }],
            error: null,
          };
        }

        const target = issuesStore.find((row) => row.id === pIssueId);
        if (!target) {
          return {
            data: [{ outcome: "not_found", issue_id: pIssueId, department_id: pDeptId }],
            error: null,
          };
        }

        if (options.overrideReturnedDepartmentId !== undefined) {
          return {
            data: [
              {
                outcome: "assigned",
                issue_id: target.id,
                ticket_number: target.ticket_number,
                department_id: options.overrideReturnedDepartmentId ?? pDeptId,
                department_name:
                  options.overrideReturnedDepartmentId === null ? null : dept.name,
                department_code: dept.code,
                status: target.status,
                priority: target.priority,
                reassigned: target.department_id !== null,
                event_id: "evt-assign-1",
              },
            ],
            error: null,
          };
        }

        const reassigned = target.department_id !== null;
        if (target.department_id === dept.id) {
          return {
            data: [
              {
                outcome: "unchanged",
                issue_id: target.id,
                ticket_number: target.ticket_number,
                department_id: dept.id,
                department_name: dept.name,
                department_code: dept.code,
                status: target.status,
                priority: target.priority,
                reassigned,
                event_id: null,
              },
            ],
            error: null,
          };
        }

        capture.issueUpdatePayloads.push({ department_id: dept.id });
        target.department_id = dept.id;
        return {
          data: [
            {
              outcome: "assigned",
              issue_id: target.id,
              ticket_number: target.ticket_number,
              department_id: dept.id,
              department_name: dept.name,
              department_code: dept.code,
              status: target.status,
              priority: target.priority,
              reassigned,
              event_id: "55555555-5555-4555-8555-555555555551",
            },
          ],
          error: null,
        };
      }

      if (fnName === "dispatch_complaint_notifications") {
        return { data: 1, error: null };
      }

      throw new Error(`Unexpected RPC: ${fnName}`);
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

      if (table === "departments") {
        capture.touchedDepartments = true;
        return {
          select() {
            const filters: Record<string, unknown> = {};
            return {
              eq(col: string, val: unknown) {
                filters[col] = val;
                return {
                  async maybeSingle() {
                    const found =
                      (options.departments ?? []).find((d) => d.id === val) ??
                      null;
                    return { data: found, error: null };
                  },
                };
              },
              async order() {
                return { data: options.departments ?? [], error: null };
              },
            };
          },
        };
      }

      if (table === "issues") {
        capture.touchedIssues = true;
        return {
          select() {
            const eqFilters: Record<string, unknown> = {};
            const chain = {
              eq(col: string, val: unknown) {
                capture.issueSelectEqs.push([col, val]);
                eqFilters[col] = val;
                return chain;
              },
              async order() {
                const filtered = issuesStore.filter((row) =>
                  Object.entries(eqFilters).every(
                    ([k, v]) =>
                      (row as unknown as Record<string, unknown>)[k] === v,
                  ),
                );
                return { data: filtered, error: null };
              },
              async maybeSingle() {
                const found =
                  issuesStore.find((row) =>
                    Object.entries(eqFilters).every(
                      ([k, v]) =>
                        (row as unknown as Record<string, unknown>)[k] === v,
                    ),
                  ) ?? null;
                return { data: found, error: null };
              },
            };
            return chain;
          },
          update(payload: Record<string, unknown>) {
            capture.issueUpdatePayloads.push(payload);
            if (options.throwOnUpdate) {
              throw new Error('PostgreSQL error: relation "issues" lock failure');
            }
            return {
              eq(col: string, val: unknown) {
                return {
                  select() {
                    return {
                      async single() {
                        if (options.updateError) {
                          return { data: null, error: options.updateError };
                        }
                        const target = issuesStore.find(
                          (row) =>
                            (row as unknown as Record<string, unknown>)[col] ===
                            val,
                        );
                        if (!target) {
                          return {
                            data: null,
                            error: { code: "PGRST116", message: "No rows" },
                          };
                        }

                        if ("department_id" in payload) {
                          target.department_id =
                            options.overrideReturnedDepartmentId !== undefined
                              ? options.overrideReturnedDepartmentId
                              : (payload.department_id as string | null);
                        }

                        return {
                          data: {
                            id: target.id,
                            ticket_number: target.ticket_number,
                            department_id: target.department_id,
                            status: target.status,
                            priority: target.priority,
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
        };
      }

      throw new Error(`Unexpected table access: ${table}`);
    },
  };

  return {
    client: client as unknown as SupabaseClient<Database>,
    capture,
    issuesStore,
  };
}

const SAMPLE_DEPARTMENTS: MockDeptRow[] = [
  {
    id: DEPT_IT_UUID,
    name: "IT Services",
    code: "IT",
    description: "Campus Wi-Fi and portal support.",
    is_active: true,
  },
  {
    id: DEPT_FAC_UUID,
    name: "Campus Facilities",
    code: "FAC",
    description: "HVAC, plumbing, and civil maintenance.",
    is_active: true,
  },
  {
    id: DEPT_INACTIVE_UUID,
    name: "Legacy Archive",
    code: "OLD",
    description: "Retired department.",
    is_active: false,
  },
];

function createSampleIssues(): MockIssueRow[] {
  return [
    {
      id: ISSUE_UNASSIGNED_UUID,
      ticket_number: "CMP-2026-00021",
      title: "Science wing projector lamp dead",
      description: "Classroom B102 projector does not turn on before lectures.",
      category: "Academic Facilities",
      location: "Science Block B102",
      priority: "high",
      status: "submitted",
      affected_count: 45,
      department_id: null,
      created_at: "2026-12-08T08:00:00.000Z",
      updated_at: "2026-12-08T08:00:00.000Z",
    },
    {
      id: ISSUE_ASSIGNED_UUID,
      ticket_number: "CMP-2026-00022",
      title: "Campus Wi-Fi authentication latency",
      description: "Students disconnected on 5GHz Eduroam in Library.",
      category: "IT & Network",
      location: "Central Library",
      priority: "critical",
      status: "under_review",
      affected_count: 120,
      department_id: DEPT_IT_UUID,
      created_at: "2026-12-08T07:30:00.000Z",
      updated_at: "2026-12-08T07:45:00.000Z",
    },
  ];
}

describe("Milestone 4.3 — Department Assignment & Management Workflow (Mocked Supabase)", () => {
  it("allows an authenticated admin to assign an unassigned complaint while preserving status and priority", async () => {
    const { client, capture, issuesStore } = createAssignmentMockClient({
      user: { id: ADMIN_UUID, email: "admin@campus.edu" },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
    });

    const result = await assignIssueDepartment(
      {
        issueId: ISSUE_UNASSIGNED_UUID,
        departmentId: DEPT_FAC_UUID,
      },
      {
        isConfigured: () => true,
        getClient: async () => client,
      },
    );

    assert.equal(result.ok, true);
    if (!result.ok) return;

    assert.equal(result.issueId, ISSUE_UNASSIGNED_UUID);
    assert.equal(result.ticketNumber, "CMP-2026-00021");
    assert.equal(result.departmentId, DEPT_FAC_UUID);
    assert.equal(result.departmentName, "Campus Facilities");
    assert.equal(result.departmentCode, "FAC");
    assert.equal(result.reassigned, false);
    assert.equal(result.status, "submitted");
    assert.equal(result.priority, "high");

    assert.deepEqual(capture.issueUpdatePayloads, [
      { department_id: DEPT_FAC_UUID },
    ]);
    assert.equal(issuesStore[0]?.status, "submitted");
    assert.equal(issuesStore[0]?.priority, "high");
  });

  it("allows an authenticated admin to reassign an already-assigned complaint without changing status or priority", async () => {
    const { client, capture } = createAssignmentMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
    });

    const result = await assignIssueDepartment(
      {
        issueId: ISSUE_ASSIGNED_UUID,
        departmentId: DEPT_FAC_UUID,
      },
      {
        isConfigured: () => true,
        getClient: async () => client,
      },
    );

    assert.equal(result.ok, true);
    if (!result.ok) return;

    assert.equal(result.reassigned, true);
    assert.equal(result.departmentId, DEPT_FAC_UUID);
    assert.equal(result.status, "under_review");
    assert.equal(result.priority, "critical");
    assert.deepEqual(capture.issueUpdatePayloads, [
      { department_id: DEPT_FAC_UUID },
    ]);
  });

  it("rejects students, department_staff, and unauthenticated callers from assigning departments", async () => {
    const unauth = createAssignmentMockClient({
      user: null,
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
    });
    const student = createAssignmentMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Aarav Student",
        role: "student",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
    });
    const staff = createAssignmentMockClient({
      user: { id: STAFF_UUID },
      profile: {
        id: STAFF_UUID,
        full_name: "Ravi Staff",
        role: "department_staff",
        department_id: DEPT_IT_UUID,
      },
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
    });

    const unauthRes = await assignIssueDepartment(
      { issueId: ISSUE_UNASSIGNED_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => unauth.client },
    );
    const studentRes = await assignIssueDepartment(
      { issueId: ISSUE_UNASSIGNED_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => student.client },
    );
    const staffRes = await assignIssueDepartment(
      { issueId: ISSUE_ASSIGNED_UUID, departmentId: DEPT_FAC_UUID },
      { isConfigured: () => true, getClient: async () => staff.client },
    );

    assert.equal(unauthRes.ok, false);
    if (!unauthRes.ok) assert.equal(unauthRes.reason, "unauthenticated");
    assert.equal(unauth.capture.touchedIssues, false);

    assert.equal(studentRes.ok, false);
    if (!studentRes.ok) assert.equal(studentRes.reason, "forbidden");
    assert.equal(student.capture.touchedIssues, false);

    assert.equal(staffRes.ok, false);
    if (!staffRes.ok) assert.equal(staffRes.reason, "forbidden");
    assert.equal(staff.capture.touchedIssues, false);
  });

  it("rejects invalid issue UUIDs, invalid department UUIDs, missing issues, and missing/inactive departments", async () => {
    const mock = createAssignmentMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
    });
    const deps = { isConfigured: () => true, getClient: async () => mock.client };

    const badIssue = await assignIssueDepartment(
      { issueId: "bad-issue-id", departmentId: DEPT_IT_UUID },
      deps,
    );
    const badDept = await assignIssueDepartment(
      { issueId: ISSUE_UNASSIGNED_UUID, departmentId: "bad-dept-id" },
      deps,
    );
    const inactiveDept = await assignIssueDepartment(
      { issueId: ISSUE_UNASSIGNED_UUID, departmentId: DEPT_INACTIVE_UUID },
      deps,
    );
    const missingDept = await assignIssueDepartment(
      {
        issueId: ISSUE_UNASSIGNED_UUID,
        departmentId: "99999999-9999-4999-8999-999999999999",
      },
      deps,
    );
    const missingIssue = await assignIssueDepartment(
      {
        issueId: "99999999-9999-4999-8999-999999999998",
        departmentId: DEPT_IT_UUID,
      },
      deps,
    );

    assert.equal(badIssue.ok, false);
    if (!badIssue.ok) assert.equal(badIssue.reason, "validation_error");

    assert.equal(badDept.ok, false);
    if (!badDept.ok) assert.equal(badDept.reason, "validation_error");

    assert.equal(inactiveDept.ok, false);
    if (!inactiveDept.ok) assert.equal(inactiveDept.reason, "invalid_department");

    assert.equal(missingDept.ok, false);
    if (!missingDept.ok) assert.equal(missingDept.reason, "invalid_department");

    assert.equal(missingIssue.ok, false);
    if (!missingIssue.ok) assert.equal(missingIssue.reason, "not_found");

    assert.equal(mock.capture.issueUpdatePayloads.length, 0);
  });

  it("ignores client-supplied extra fields and fails safely when DB persistence fails or returns unconfirmed values", async () => {
    const forgedPayload = {
      issueId: ISSUE_UNASSIGNED_UUID,
      departmentId: DEPT_IT_UUID,
      userId: STAFF_UUID,
      role: "admin",
      status: "resolved",
      priority: "low",
    };

    const staffSpoofingMock = createAssignmentMockClient({
      user: { id: STAFF_UUID },
      profile: {
        id: STAFF_UUID,
        full_name: "Ravi Staff",
        role: "department_staff",
        department_id: DEPT_IT_UUID,
      },
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
    });

    const spoofAttempt = await assignIssueDepartment(
      forgedPayload as { issueId: string; departmentId: string },
      {
        isConfigured: () => true,
        getClient: async () => staffSpoofingMock.client,
      },
    );
    assert.equal(spoofAttempt.ok, false);
    if (!spoofAttempt.ok) assert.equal(spoofAttempt.reason, "forbidden");

    const dbErrMock = createAssignmentMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
      updateError: {
        code: "42501",
        message: 'permission denied for relation "issues" in schema public',
      },
    });
    const dbErrRes = await assignIssueDepartment(
      { issueId: ISSUE_UNASSIGNED_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => dbErrMock.client },
    );
    assert.equal(dbErrRes.ok, false);
    if (!dbErrRes.ok) {
      assert.ok(dbErrRes.reason === "database_error" || dbErrRes.reason === "forbidden");
      assert.equal(dbErrRes.message.includes("relation"), false);
    }

    const unconfirmedMock = createAssignmentMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
      overrideReturnedDepartmentId: null,
    });
    const unconfirmedRes = await assignIssueDepartment(
      { issueId: ISSUE_UNASSIGNED_UUID, departmentId: DEPT_IT_UUID },
      {
        isConfigured: () => true,
        getClient: async () => unconfirmedMock.client,
      },
    );
    assert.equal(unconfirmedRes.ok, false);
    if (!unconfirmedRes.ok) {
      assert.equal(unconfirmedRes.reason, "database_error");
    }

    const throwingMock = createAssignmentMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
      throwOnUpdate: true,
    });
    const throwRes = await assignIssueDepartment(
      { issueId: ISSUE_UNASSIGNED_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => throwingMock.client },
    );
    assert.equal(throwRes.ok, false);
    if (!throwRes.ok) {
      assert.equal(throwRes.reason, "database_error");
      assert.equal(throwRes.message.includes("PostgreSQL"), false);
    }
  });

  it("scopes workspace queries strictly to staff department and rejects students cleanly", async () => {
    const staffMock = createAssignmentMockClient({
      user: { id: STAFF_UUID },
      profile: {
        id: STAFF_UUID,
        full_name: "Ravi Staff",
        role: "department_staff",
        department_id: DEPT_IT_UUID,
      },
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
    });

    const staffRes = await getManagementWorkspaceData({
      isConfigured: () => true,
      getClient: async () => staffMock.client,
    });

    assert.equal(staffRes.ok, true);
    if (!staffRes.ok) return;

    assert.equal(staffRes.role, "department_staff");
    assert.equal(staffRes.issues.length, 1);
    assert.equal(staffRes.issues[0]?.id, ISSUE_ASSIGNED_UUID);
    assert.equal(staffRes.activeDepartments.length, 0);
    assert.deepEqual(staffMock.capture.issueSelectEqs, [
      ["department_id", DEPT_IT_UUID],
    ]);

    const adminMock = createAssignmentMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS,
      issues: createSampleIssues(),
    });

    const adminRes = await getManagementWorkspaceData({
      isConfigured: () => true,
      getClient: async () => adminMock.client,
    });
    assert.equal(adminRes.ok, true);
    if (!adminRes.ok) return;
    assert.equal(adminRes.issues.length, 2);
    assert.equal(adminRes.activeDepartments.length, 2);

    const unassignedFiltered = filterLiveManagementIssues(adminRes.issues, {
      query: "",
      assignment: "unassigned",
      status: "all",
      priority: "all",
      category: "all",
      departmentId: "all",
    });
    assert.equal(unassignedFiltered.length, 1);
    assert.equal(unassignedFiltered[0]?.id, ISSUE_UNASSIGNED_UUID);

    const stats = computeLiveManagementStats(adminRes.issues);
    assert.equal(stats.unassigned, 1);
    assert.equal(stats.withDepartment, 1);

    const deptSummaries = computeLiveDepartmentSummaries(
      adminRes.activeDepartments,
      adminRes.issues,
    );
    assert.equal(deptSummaries.find((d) => d.id === DEPT_IT_UUID)?.totalIssues, 1);
    assert.equal(deptSummaries.find((d) => d.id === DEPT_FAC_UUID)?.totalIssues, 0);
  });

  it("enforces server-only boundaries, avoids service-role clients, and removes sample queues from live screens", () => {
    const serviceSource = readFileSync(
      path.join(process.cwd(), "src/features/management/service.ts"),
      "utf8",
    );
    const actionsSource = readFileSync(
      path.join(process.cwd(), "src/features/management/actions.ts"),
      "utf8",
    );
    const issuesUiSource = readFileSync(
      path.join(
        process.cwd(),
        "src/features/management/components/issues-management-view.tsx",
      ),
      "utf8",
    );
    const dashboardUiSource = readFileSync(
      path.join(
        process.cwd(),
        "src/features/management/components/management-dashboard-view.tsx",
      ),
      "utf8",
    );
    const departmentsUiSource = readFileSync(
      path.join(
        process.cwd(),
        "src/features/management/components/departments-view.tsx",
      ),
      "utf8",
    );

    assert.ok(serviceSource.includes('import "server-only";'));
    assert.ok(actionsSource.includes('"use server";'));
    assert.equal(serviceSource.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(serviceSource.includes("service_role"), false);
    assert.equal(actionsSource.includes("SUPABASE_SERVICE_ROLE_KEY"), false);

    for (const ui of [issuesUiSource, dashboardUiSource, departmentsUiSource]) {
      assert.equal(ui.includes("MANAGEMENT_SAMPLE_ISSUES"), false);
      assert.equal(ui.includes("DEPARTMENT_NAMES"), false);
    }
  });
});
