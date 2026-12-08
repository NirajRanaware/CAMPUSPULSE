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
  getManagementWorkspaceData,
  updateIssueStatus,
} from "@/features/management/service";
import { getAllowedNextStatuses } from "@/features/management/workflow";
import { getStudentTicketDetail } from "@/features/student/service";

const ADMIN_UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF_IT_UUID = "bbbbbbbb-bbbb-4bbb-8bbb-111111111111";
const STAFF_NO_DEPT_UUID = "bbbbbbbb-bbbb-4bbb-8bbb-999999999999";
const STUDENT_UUID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DEPT_IT_UUID = "dddddddd-dddd-4ddd-8ddd-111111111111";
const DEPT_FAC_UUID = "dddddddd-dddd-4ddd-8ddd-222222222222";
const ISSUE_SUBMITTED_UUID = "11111111-1111-4111-8111-111111111111";
const ISSUE_ASSIGNED_IT_UUID = "22222222-2222-4222-8222-222222222222";
const ISSUE_FAC_UUID = "33333333-3333-4333-8333-333333333333";
const ISSUE_UNDER_REVIEW_UNASSIGNED_UUID = "44444444-4444-4444-8444-444444444444";
const ISSUE_RESOLVED_UUID = "55555555-5555-4555-8555-555555555555";
const ISSUE_REJECTED_UUID = "66666666-6666-4666-8666-666666666666";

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
  reporter_id: string;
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
  actor_id: string | null;
  previous_status: DatabaseIssueStatus | null;
  new_status: DatabaseIssueStatus | null;
  description: string | null;
  created_at: string;
}

interface WorkflowCapture {
  issueUpdatePayloads: Array<Record<string, unknown>>;
  issueUpdateEqs: Array<Array<[string, unknown]>>;
  historyInsertPayloads: Array<Record<string, unknown>>;
  touchedDepartments: boolean;
  touchedIssues: boolean;
  touchedMutations: boolean;
}

function createWorkflowMockClient(options: {
  user?: { id: string; email?: string } | null;
  profile?: {
    id: string;
    full_name: string;
    role: DatabaseUserRole;
    department_id: string | null;
  } | null;
  departments?: MockDeptRow[];
  issues?: MockIssueRow[];
  updates?: MockUpdateRow[];
  issueUpdateError?: { code?: string; message: string } | null;
  historyInsertError?: { code?: string; message: string } | null;
  rollbackUpdateError?: { code?: string; message: string } | null;
  throwOnRollbackUpdate?: boolean;
  concurrentStatusBeforeRollback?: {
    issueId: string;
    concurrentStatus: DatabaseIssueStatus;
  };
  concurrentUpdatedAtBeforeRollback?: {
    issueId: string;
    concurrentUpdatedAt: string;
  };
}) {
  const capture: WorkflowCapture = {
    issueUpdatePayloads: [],
    issueUpdateEqs: [],
    historyInsertPayloads: [],
    touchedDepartments: false,
    touchedIssues: false,
    touchedMutations: false,
  };

  const issuesStore = (options.issues ?? []).map((item) => ({ ...item }));
  const updatesStore = (options.updates ?? []).map((item) => ({ ...item }));
  let issueUpdateCallCount = 0;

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
      if (fnName === "transition_issue_status_atomic") {
        capture.touchedMutations = true;
        const pIssueId = args.p_issue_id as string;
        const pExpectedStatus = args.p_expected_status as DatabaseIssueStatus;
        const pTargetStatus = args.p_target_status as DatabaseIssueStatus;
        const pDescription = args.p_description as string;

        if (options.throwOnRollbackUpdate) {
          throw new Error('PostgreSQL atomic RPC exception on "issues"');
        }
        if (options.issueUpdateError) {
          return { data: null, error: options.issueUpdateError };
        }
        if (options.historyInsertError) {
          // Atomic PostgreSQL transaction rollback: neither issues nor issue_updates changes.
          return { data: null, error: options.historyInsertError };
        }

        const target = issuesStore.find((row) => row.id === pIssueId);
        if (!target) {
          return { data: [{ outcome: "not_found", issue_id: pIssueId }], error: null };
        }

        if (
          options.concurrentStatusBeforeRollback &&
          options.concurrentStatusBeforeRollback.issueId === pIssueId
        ) {
          target.status = options.concurrentStatusBeforeRollback.concurrentStatus;
        }
        if (
          options.concurrentUpdatedAtBeforeRollback &&
          options.concurrentUpdatedAtBeforeRollback.issueId === pIssueId
        ) {
          target.updated_at =
            options.concurrentUpdatedAtBeforeRollback.concurrentUpdatedAt;
        }

        if (target.status !== pExpectedStatus) {
          return {
            data: [
              {
                outcome: "status_conflict",
                issue_id: target.id,
                ticket_number: target.ticket_number,
                department_id: target.department_id,
                previous_status: target.status,
                new_status: pTargetStatus,
                priority: target.priority,
                resolved_at: target.resolved_at,
                updated_at: target.updated_at,
                update_id: null,
                update_created_at: null,
                event_id: null,
              },
            ],
            error: null,
          };
        }

        const prevStatus = target.status;
        const resolvedAt =
          pTargetStatus === "resolved"
            ? target.resolved_at ?? "2026-12-08T10:00:00.000Z"
            : target.resolved_at;
        const updatedAt = "2026-12-08T10:00:00.000Z";
        const eventId = `77777777-7777-4777-8777-${String(updatesStore.length + 1).padStart(12, "0")}`;

        target.status = pTargetStatus;
        target.resolved_at = resolvedAt;
        target.updated_at = updatedAt;

        const updatePayload: Record<string, unknown> = {
          status: pTargetStatus,
        };
        if (pTargetStatus === "resolved") {
          updatePayload.resolved_at = resolvedAt;
        }
        capture.issueUpdatePayloads.push(updatePayload);
        capture.issueUpdateEqs.push([
          ["id", pIssueId],
          ["status", prevStatus],
        ]);

        const entry: MockUpdateRow = {
          id: `upd-${updatesStore.length + 1}`,
          issue_id: pIssueId,
          actor_id: options.profile?.id ?? null,
          previous_status: prevStatus,
          new_status: pTargetStatus,
          description: pDescription,
          created_at: "2026-12-08T10:00:05.000Z",
        };
        capture.historyInsertPayloads.push({
          issue_id: pIssueId,
          actor_id: options.profile?.id ?? null,
          previous_status: prevStatus,
          new_status: pTargetStatus,
          description: pDescription,
          issue_event_id: eventId,
        });
        updatesStore.push(entry);

        return {
          data: [
            {
              outcome: "updated",
              issue_id: target.id,
              ticket_number: target.ticket_number,
              department_id: target.department_id,
              previous_status: prevStatus,
              new_status: pTargetStatus,
              priority: target.priority,
              resolved_at: resolvedAt,
              updated_at: updatedAt,
              update_id: entry.id,
              update_created_at: entry.created_at,
              event_id: eventId,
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
              in() {
                return {
                  async then(
                    resolve: (value: { data: unknown[]; error: null }) => void,
                  ) {
                    resolve({
                      data: options.profile ? [options.profile] : [],
                      error: null,
                    });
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
            return {
              eq(_col: string, val: unknown) {
                return {
                  async maybeSingle() {
                    const dept =
                      (options.departments ?? []).find((d) => d.id === val) ??
                      null;
                    return { data: dept ? { ...dept } : null, error: null };
                  },
                };
              },
              async order() {
                return {
                  data: (options.departments ?? []).map((d) => ({ ...d })),
                  error: null,
                };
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
                eqFilters[col] = val;
                return chain;
              },
              async order() {
                const matched = issuesStore
                  .filter((row) =>
                    Object.entries(eqFilters).every(
                      ([k, v]) =>
                        (row as unknown as Record<string, unknown>)[k] === v,
                    ),
                  )
                  .map((row) => ({ ...row }));
                return { data: matched, error: null };
              },
              async maybeSingle() {
                const matched =
                  issuesStore.find((row) =>
                    Object.entries(eqFilters).every(
                      ([k, v]) =>
                        (row as unknown as Record<string, unknown>)[k] === v,
                    ),
                  ) ?? null;
                return { data: matched ? { ...matched } : null, error: null };
              },
            };
            return chain;
          },
          update(payload: Record<string, unknown>) {
            issueUpdateCallCount += 1;
            const callIndex = issueUpdateCallCount;
            capture.touchedMutations = true;
            capture.issueUpdatePayloads.push(payload);

            const eqList: Array<[string, unknown]> = [];
            capture.issueUpdateEqs.push(eqList);
            const eqFilters: Record<string, unknown> = {};

            const applyUpdate = () => {
              const target = issuesStore.find((row) =>
                Object.entries(eqFilters).every(
                  ([k, v]) =>
                    (row as unknown as Record<string, unknown>)[k] === v,
                ),
              );
              if (!target) {
                return null;
              }
              if (typeof payload.status === "string") {
                target.status = payload.status as DatabaseIssueStatus;
              }
              if ("resolved_at" in payload) {
                target.resolved_at = payload.resolved_at as string | null;
              }
              target.updated_at = "2026-12-08T10:00:00.000Z";
              return { ...target };
            };

            const chain = {
              eq(col: string, val: unknown) {
                eqFilters[col] = val;
                eqList.push([col, val]);
                return chain;
              },
              select() {
                return {
                  async single() {
                    if (options.issueUpdateError) {
                      return { data: null, error: options.issueUpdateError };
                    }
                    const updated = applyUpdate();
                    if (!updated) {
                      return {
                        data: null,
                        error: { code: "PGRST116", message: "No rows found" },
                      };
                    }
                    return { data: updated, error: null };
                  },
                  async maybeSingle() {
                    const isRollbackCall = callIndex >= 2;
                    if (isRollbackCall && options.throwOnRollbackUpdate) {
                      throw new Error(
                        'PostgreSQL driver error during rollback on table "issues"',
                      );
                    }
                    if (isRollbackCall && options.rollbackUpdateError) {
                      return { data: null, error: options.rollbackUpdateError };
                    }
                    const updated = applyUpdate();
                    return { data: updated, error: null };
                  },
                };
              },
            };
            return chain;
          },
        };
      }

      if (table === "issue_updates") {
        return {
          select() {
            const filters: { issueIds?: unknown[]; issueId?: unknown } = {};
            const chain = {
              eq(col: string, val: unknown) {
                if (col === "issue_id") filters.issueId = val;
                return chain;
              },
              in(col: string, vals: unknown[]) {
                if (col === "issue_id") filters.issueIds = vals;
                return chain;
              },
              async order() {
                const matched = updatesStore
                  .filter((row) => {
                    if (filters.issueId !== undefined) {
                      return row.issue_id === filters.issueId;
                    }
                    if (filters.issueIds !== undefined) {
                      return filters.issueIds.includes(row.issue_id);
                    }
                    return true;
                  })
                  .map((row) => ({ ...row }));
                return { data: matched, error: null };
              },
            };
            return chain;
          },
          insert(payload: Record<string, unknown>) {
            capture.touchedMutations = true;
            capture.historyInsertPayloads.push(payload);
            return {
              select() {
                return {
                  async single() {
                    if (options.concurrentStatusBeforeRollback) {
                      const target = issuesStore.find(
                        (r) =>
                          r.id ===
                          options.concurrentStatusBeforeRollback?.issueId,
                      );
                      if (target) {
                        target.status =
                          options.concurrentStatusBeforeRollback.concurrentStatus;
                      }
                    }

                    if (options.concurrentUpdatedAtBeforeRollback) {
                      const target = issuesStore.find(
                        (r) =>
                          r.id ===
                          options.concurrentUpdatedAtBeforeRollback?.issueId,
                      );
                      if (target) {
                        target.updated_at =
                          options.concurrentUpdatedAtBeforeRollback.concurrentUpdatedAt;
                      }
                    }

                    if (options.historyInsertError) {
                      return { data: null, error: options.historyInsertError };
                    }
                    const entry: MockUpdateRow = {
                      id: `upd-${updatesStore.length + 1}`,
                      issue_id: payload.issue_id as string,
                      actor_id: (payload.actor_id as string | null) ?? null,
                      previous_status:
                        (payload.previous_status as DatabaseIssueStatus | null) ??
                        null,
                      new_status:
                        (payload.new_status as DatabaseIssueStatus | null) ??
                        null,
                      description: (payload.description as string | null) ?? null,
                      created_at: "2026-12-08T10:00:05.000Z",
                    };
                    updatesStore.push(entry);
                    return { data: { ...entry }, error: null };
                  },
                };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return {
    client: client as unknown as SupabaseClient<Database>,
    capture,
    issuesStore,
    updatesStore,
  };
}

const DEPARTMENTS: MockDeptRow[] = [
  {
    id: DEPT_IT_UUID,
    name: "IT Services",
    code: "IT",
    description: "Campus Wi-Fi and IT support.",
    is_active: true,
  },
  {
    id: DEPT_FAC_UUID,
    name: "Campus Facilities",
    code: "FAC",
    description: "Buildings and utilities maintenance.",
    is_active: true,
  },
];

function createSampleIssues(): MockIssueRow[] {
  return [
    {
      id: ISSUE_SUBMITTED_UUID,
      ticket_number: "CMP-2026-00031",
      reporter_id: STUDENT_UUID,
      title: "Unassigned library light outage",
      description: "Study bay lights flicker intermittently on Floor 2.",
      category: "Electrical",
      location: "Central Library Floor 2",
      priority: "medium",
      status: "submitted",
      affected_count: 15,
      department_id: null,
      created_at: "2026-12-08T08:00:00.000Z",
      updated_at: "2026-12-08T08:00:00.000Z",
      resolved_at: null,
    },
    {
      id: ISSUE_ASSIGNED_IT_UUID,
      ticket_number: "CMP-2026-00032",
      reporter_id: STUDENT_UUID,
      title: "Hostel Eduroam gateway drop",
      description: "Wi-Fi drops every 15 minutes in Hostel Block B.",
      category: "IT & Network",
      location: "Hostel Block B",
      priority: "high",
      status: "assigned",
      affected_count: 85,
      department_id: DEPT_IT_UUID,
      created_at: "2026-12-08T08:15:00.000Z",
      updated_at: "2026-12-08T08:30:00.000Z",
      resolved_at: null,
    },
    {
      id: ISSUE_FAC_UUID,
      ticket_number: "CMP-2026-00033",
      reporter_id: STUDENT_UUID,
      title: "Chemistry hall leaking pipe",
      description: "Water leaking beside Lab 104 entrance.",
      category: "Plumbing & Water",
      location: "Chemistry Wing 104",
      priority: "critical",
      status: "in_progress",
      affected_count: 30,
      department_id: DEPT_FAC_UUID,
      created_at: "2026-12-08T07:45:00.000Z",
      updated_at: "2026-12-08T09:00:00.000Z",
      resolved_at: null,
    },
    {
      id: ISSUE_UNDER_REVIEW_UNASSIGNED_UUID,
      ticket_number: "CMP-2026-00034",
      reporter_id: STUDENT_UUID,
      title: "Gym locker door latch bent",
      description: "Locker row 4 latch cannot close.",
      category: "Academic Facilities",
      location: "Sports Complex",
      priority: "low",
      status: "under_review",
      affected_count: 4,
      department_id: null,
      created_at: "2026-12-08T07:15:00.000Z",
      updated_at: "2026-12-08T07:20:00.000Z",
      resolved_at: null,
    },
    {
      id: ISSUE_RESOLVED_UUID,
      ticket_number: "CMP-2026-00035",
      reporter_id: STUDENT_UUID,
      title: "Resolved auditorium mic battery door",
      description: "Replaced spare wireless unit battery compartment.",
      category: "Academic Facilities",
      location: "Main Auditorium",
      priority: "low",
      status: "resolved",
      affected_count: 20,
      department_id: DEPT_IT_UUID,
      created_at: "2026-12-07T08:00:00.000Z",
      updated_at: "2026-12-07T12:00:00.000Z",
      resolved_at: "2026-12-07T12:00:00.000Z",
    },
    {
      id: ISSUE_REJECTED_UUID,
      ticket_number: "CMP-2026-00036",
      reporter_id: STUDENT_UUID,
      title: "Duplicate cafeteria complaint",
      description: "Duplicate ticket already closed earlier.",
      category: "Other",
      location: "North Cafeteria",
      priority: "low",
      status: "rejected",
      affected_count: 1,
      department_id: null,
      created_at: "2026-12-07T09:00:00.000Z",
      updated_at: "2026-12-07T09:30:00.000Z",
      resolved_at: null,
    },
  ];
}

describe("Milestone 4.4 — Complaint Status & Resolution Workflow (Mocked Supabase)", () => {
  it("allows admin to progress an unassigned submitted issue through under_review, in_progress, and resolved", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: DEPARTMENTS,
      issues: createSampleIssues(),
    });
    const deps = { isConfigured: () => true, getClient: async () => mock.client };

    const s1 = await updateIssueStatus(
      { issueId: ISSUE_SUBMITTED_UUID, targetStatus: "under_review" },
      deps,
    );
    const s2 = await updateIssueStatus(
      { issueId: ISSUE_SUBMITTED_UUID, targetStatus: "in_progress" },
      deps,
    );
    const s3 = await updateIssueStatus(
      {
        issueId: ISSUE_SUBMITTED_UUID,
        targetStatus: "resolved",
        note: "Replaced faulty ballast across Central Library Floor 2 study bay.",
      },
      deps,
    );

    assert.equal(s1.ok, true);
    assert.equal(s2.ok, true);
    assert.equal(s3.ok, true);
    if (!s3.ok) return;
    assert.equal(s3.newStatus, "resolved");
    assert.ok(s3.resolvedAt);
    assert.equal(mock.issuesStore[0]?.status, "resolved");
  });

  it("allows admin to progress complaints across multiple departments campus-wide", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: DEPARTMENTS,
      issues: createSampleIssues(),
    });
    const deps = { isConfigured: () => true, getClient: async () => mock.client };

    const itAdvance = await updateIssueStatus(
      {
        issueId: ISSUE_ASSIGNED_IT_UUID,
        targetStatus: "in_progress",
        note: "Admin verified IT dispatch.",
      },
      deps,
    );
    const facResolve = await updateIssueStatus(
      {
        issueId: ISSUE_FAC_UUID,
        targetStatus: "resolved",
        note: "Campus Facilities shut-off valve replaced cleanly.",
      },
      deps,
    );

    assert.equal(itAdvance.ok, true);
    assert.equal(facResolve.ok, true);
    assert.equal(mock.updatesStore.length, 2);
  });

  it("allows department_staff to progress and resolve an issue assigned to their own department", async () => {
    const mock = createWorkflowMockClient({
      user: { id: STAFF_IT_UUID },
      profile: {
        id: STAFF_IT_UUID,
        full_name: "Ravi Menon",
        role: "department_staff",
        department_id: DEPT_IT_UUID,
      },
      departments: DEPARTMENTS,
      issues: createSampleIssues(),
    });
    const deps = { isConfigured: () => true, getClient: async () => mock.client };

    const inProg = await updateIssueStatus(
      { issueId: ISSUE_ASSIGNED_IT_UUID, targetStatus: "in_progress" },
      deps,
    );
    const resolved = await updateIssueStatus(
      {
        issueId: ISSUE_ASSIGNED_IT_UUID,
        targetStatus: "resolved",
        note: "Replaced Hostel B controller transceiver and confirmed full uplink stability.",
      },
      deps,
    );

    assert.equal(inProg.ok, true);
    assert.equal(resolved.ok, true);
    if (!resolved.ok) return;
    assert.equal(resolved.newStatus, "resolved");
    assert.ok(resolved.resolvedAt);
    assert.equal(mock.updatesStore[0]?.actor_id, STAFF_IT_UUID);
  });

  it("rejects department_staff attempting to update an issue belonging to another department", async () => {
    const mock = createWorkflowMockClient({
      user: { id: STAFF_IT_UUID },
      profile: {
        id: STAFF_IT_UUID,
        full_name: "Ravi Menon",
        role: "department_staff",
        department_id: DEPT_IT_UUID,
      },
      departments: DEPARTMENTS,
      issues: createSampleIssues(),
    });

    const res = await updateIssueStatus(
      {
        issueId: ISSUE_FAC_UUID,
        targetStatus: "resolved",
        note: "Attempted unauthorized resolution outside assigned department.",
      },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "forbidden");
    assert.equal(mock.capture.touchedMutations, false);
  });

  it("rejects department_staff with null department_id cleanly before querying issues", async () => {
    const mock = createWorkflowMockClient({
      user: { id: STAFF_NO_DEPT_UUID },
      profile: {
        id: STAFF_NO_DEPT_UUID,
        full_name: "Unassigned Staff",
        role: "department_staff",
        department_id: null,
      },
      departments: DEPARTMENTS,
      issues: createSampleIssues(),
    });

    const res = await updateIssueStatus(
      { issueId: ISSUE_ASSIGNED_IT_UUID, targetStatus: "in_progress" },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "forbidden");
    assert.equal(mock.capture.touchedIssues, false);
    assert.equal(mock.capture.touchedMutations, false);
  });

  it("rejects students attempting any complaint status update", async () => {
    const mock = createWorkflowMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Aarav Student",
        role: "student",
        department_id: null,
      },
      issues: createSampleIssues(),
    });

    const res = await updateIssueStatus(
      { issueId: ISSUE_SUBMITTED_UUID, targetStatus: "under_review" },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "forbidden");
    assert.equal(mock.capture.touchedIssues, false);
    assert.equal(mock.capture.touchedMutations, false);
  });

  it("rejects unauthenticated callers cleanly without touching database tables", async () => {
    const mock = createWorkflowMockClient({
      user: null,
      issues: createSampleIssues(),
    });

    const res = await updateIssueStatus(
      { issueId: ISSUE_SUBMITTED_UUID, targetStatus: "under_review" },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "unauthenticated");
    assert.equal(mock.capture.touchedIssues, false);
    assert.equal(mock.capture.touchedMutations, false);
  });

  it("rejects invalid issue UUID cleanly without database queries", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      issues: createSampleIssues(),
    });

    const res = await updateIssueStatus(
      { issueId: "not-a-valid-uuid", targetStatus: "under_review" },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "validation_error");
    assert.equal(mock.capture.touchedIssues, false);
    assert.equal(mock.capture.touchedMutations, false);
  });

  it("returns not_found cleanly when target issue does not exist", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      issues: createSampleIssues(),
    });

    const res = await updateIssueStatus(
      {
        issueId: "99999999-9999-4999-8999-999999999999",
        targetStatus: "under_review",
      },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "not_found");
    assert.equal(mock.capture.touchedMutations, false);
  });

  it("rejects unknown target status outside the database issue_status enum", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      issues: createSampleIssues(),
    });

    const res = await updateIssueStatus(
      { issueId: ISSUE_SUBMITTED_UUID, targetStatus: "closed_arbitrarily" },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "invalid_status");
    assert.equal(mock.capture.touchedMutations, false);
  });

  it("rejects same-status no-op transitions", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      issues: createSampleIssues(),
    });

    const res = await updateIssueStatus(
      { issueId: ISSUE_SUBMITTED_UUID, targetStatus: "submitted" },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "invalid_transition");
    assert.equal(mock.capture.touchedMutations, false);
  });

  it("rejects backward status transitions and transitions out of terminal states", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      issues: createSampleIssues(),
    });
    const deps = { isConfigured: () => true, getClient: async () => mock.client };

    const backFromInProgress = await updateIssueStatus(
      { issueId: ISSUE_FAC_UUID, targetStatus: "under_review" },
      deps,
    );
    const reopenResolved = await updateIssueStatus(
      { issueId: ISSUE_RESOLVED_UUID, targetStatus: "in_progress" },
      deps,
    );
    const reopenRejected = await updateIssueStatus(
      { issueId: ISSUE_REJECTED_UUID, targetStatus: "submitted" },
      deps,
    );

    assert.equal(backFromInProgress.ok, false);
    if (!backFromInProgress.ok) {
      assert.equal(backFromInProgress.reason, "invalid_transition");
    }
    assert.equal(reopenResolved.ok, false);
    if (!reopenResolved.ok) {
      assert.equal(reopenResolved.reason, "invalid_transition");
    }
    assert.equal(reopenRejected.ok, false);
    if (!reopenRejected.ok) {
      assert.equal(reopenRejected.reason, "invalid_transition");
    }
    assert.equal(mock.capture.touchedMutations, false);
    assert.deepEqual(getAllowedNextStatuses("resolved", DEPT_IT_UUID), []);
    assert.deepEqual(getAllowedNextStatuses("rejected", null), []);
  });

  it("rejects invalid forward transitions skipping required triage stages", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      issues: createSampleIssues(),
    });
    const deps = { isConfigured: () => true, getClient: async () => mock.client };

    const skipToInProgress = await updateIssueStatus(
      { issueId: ISSUE_SUBMITTED_UUID, targetStatus: "in_progress" },
      deps,
    );
    const skipToResolved = await updateIssueStatus(
      {
        issueId: ISSUE_SUBMITTED_UUID,
        targetStatus: "resolved",
        note: "Trying to skip directly to resolved without triage.",
      },
      deps,
    );

    assert.equal(skipToInProgress.ok, false);
    if (!skipToInProgress.ok) {
      assert.equal(skipToInProgress.reason, "invalid_transition");
    }
    assert.equal(skipToResolved.ok, false);
    if (!skipToResolved.ok) {
      assert.equal(skipToResolved.reason, "invalid_transition");
    }
    assert.equal(mock.capture.touchedMutations, false);
  });

  it("rejects transitioning to assigned when issue has no assigned department", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      issues: createSampleIssues(),
    });

    const res = await updateIssueStatus(
      {
        issueId: ISSUE_UNDER_REVIEW_UNASSIGNED_UUID,
        targetStatus: "assigned",
      },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "invalid_transition");
    assert.equal(mock.capture.touchedMutations, false);
    assert.deepEqual(getAllowedNextStatuses("under_review", null), [
      "in_progress",
      "rejected",
    ]);
  });

  it("rejects missing, whitespace-only, and too-short resolution explanations", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      issues: createSampleIssues(),
    });
    const deps = { isConfigured: () => true, getClient: async () => mock.client };

    for (const badNote of [undefined, "   ", "done"]) {
      const res = await updateIssueStatus(
        {
          issueId: ISSUE_FAC_UUID,
          targetStatus: "resolved",
          note: badNote,
        },
        deps,
      );
      assert.equal(res.ok, false);
      if (!res.ok) assert.equal(res.reason, "validation_error");
    }
    assert.equal(mock.capture.touchedMutations, false);
  });

  it("rejects missing, whitespace-only, and too-short rejection reasons and records valid rejections", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      issues: createSampleIssues(),
    });
    const deps = { isConfigured: () => true, getClient: async () => mock.client };

    for (const badReason of [undefined, "   ", "nope"]) {
      const res = await updateIssueStatus(
        {
          issueId: ISSUE_SUBMITTED_UUID,
          targetStatus: "rejected",
          note: badReason,
        },
        deps,
      );
      assert.equal(res.ok, false);
      if (!res.ok) assert.equal(res.reason, "validation_error");
    }
    assert.equal(mock.capture.touchedMutations, false);

    const validReject = await updateIssueStatus(
      {
        issueId: ISSUE_SUBMITTED_UUID,
        targetStatus: "rejected",
        note: "Duplicate submission already resolved under ticket CMP-2026-00018.",
      },
      deps,
    );
    assert.equal(validReject.ok, true);
    if (!validReject.ok) return;
    assert.equal(validReject.newStatus, "rejected");
    assert.equal(mock.updatesStore[0]?.new_status, "rejected");
  });

  it("persists issue_updates audit record with previous_status, new_status, verified actor_id, and description", async () => {
    const mock = createWorkflowMockClient({
      user: { id: STAFF_IT_UUID },
      profile: {
        id: STAFF_IT_UUID,
        full_name: "Ravi Menon",
        role: "department_staff",
        department_id: DEPT_IT_UUID,
      },
      departments: DEPARTMENTS,
      issues: createSampleIssues(),
    });

    const res = await updateIssueStatus(
      {
        issueId: ISSUE_ASSIGNED_IT_UUID,
        targetStatus: "in_progress",
        note: "Network team inspected access switch port diagnostics.",
      },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(mock.capture.historyInsertPayloads[0]?.issue_id, ISSUE_ASSIGNED_IT_UUID);
    assert.equal(mock.capture.historyInsertPayloads[0]?.actor_id, STAFF_IT_UUID);
    assert.equal(mock.capture.historyInsertPayloads[0]?.previous_status, "assigned");
    assert.equal(mock.capture.historyInsertPayloads[0]?.new_status, "in_progress");
    assert.equal(
      mock.capture.historyInsertPayloads[0]?.description,
      "Network team inspected access switch port diagnostics.",
    );
    assert.ok(typeof mock.capture.historyInsertPayloads[0]?.issue_event_id === "string");
    assert.equal(res.updateEntry.previousStatus, "assigned");
    assert.equal(res.updateEntry.newStatus, "in_progress");
    assert.equal(
      res.updateEntry.description,
      "Network team inspected access switch port diagnostics.",
    );
  });

  it("rolls back status and resolved_at atomically when audit insertion fails inside transition_issue_status_atomic", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: DEPARTMENTS,
      issues: createSampleIssues(),
      historyInsertError: {
        code: "23514",
        message: 'check violation on "issue_updates"',
      },
    });

    const res = await updateIssueStatus(
      {
        issueId: ISSUE_FAC_UUID,
        targetStatus: "resolved",
        note: "Pipe valve sealed cleanly and floor dried.",
      },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.reason, "database_error");
      assert.equal(res.message.includes("issue_updates"), false);
    }
    assert.equal(mock.issuesStore[2]?.status, "in_progress");
    assert.equal(mock.issuesStore[2]?.resolved_at, null);
    assert.equal(mock.updatesStore.length, 0);
  });

  it("detects concurrent status conflict cleanly inside atomic transition RPC without overwriting state", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: DEPARTMENTS,
      issues: createSampleIssues(),
      concurrentStatusBeforeRollback: {
        issueId: ISSUE_FAC_UUID,
        concurrentStatus: "rejected",
      },
    });

    const res = await updateIssueStatus(
      {
        issueId: ISSUE_FAC_UUID,
        targetStatus: "resolved",
        note: "Pipe valve sealed cleanly and floor dried.",
      },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.reason, "database_error");
      assert.ok(res.message.includes("changed concurrently"));
    }
    assert.equal(mock.issuesStore[2]?.status, "rejected");
    assert.equal(mock.updatesStore.length, 0);
  });

  it("handles RPC database exceptions safely without leaking raw SQL errors", async () => {
    const mock = createWorkflowMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Dr. Meera Nair",
        role: "admin",
        department_id: null,
      },
      departments: DEPARTMENTS,
      issues: createSampleIssues(),
      throwOnRollbackUpdate: true,
    });

    const throwRes = await updateIssueStatus(
      {
        issueId: ISSUE_FAC_UUID,
        targetStatus: "resolved",
        note: "Pipe valve sealed cleanly and floor dried.",
      },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(throwRes.ok, false);
    if (!throwRes.ok) {
      assert.equal(throwRes.reason, "database_error");
      assert.equal(throwRes.message.includes("PostgreSQL"), false);
    }
  });

  it("ignores forged client role, userId, actorId, previousStatus, and resolvedAt payloads", async () => {
    const mock = createWorkflowMockClient({
      user: { id: STAFF_IT_UUID },
      profile: {
        id: STAFF_IT_UUID,
        full_name: "Ravi Menon",
        role: "department_staff",
        department_id: DEPT_IT_UUID,
      },
      departments: DEPARTMENTS,
      issues: createSampleIssues(),
    });

    const forgedInput = {
      issueId: ISSUE_ASSIGNED_IT_UUID,
      targetStatus: "in_progress",
      note: "Investigating Hostel B access point controller logs.",
      userId: ADMIN_UUID,
      actorId: ADMIN_UUID,
      role: "admin",
      previousStatus: "submitted",
      resolvedAt: "2026-01-01T00:00:00.000Z",
    };

    const res = await updateIssueStatus(
      forgedInput as { issueId: string; targetStatus: string; note?: string },
      { isConfigured: () => true, getClient: async () => mock.client },
    );

    assert.equal(res.ok, true);
    assert.equal(mock.capture.historyInsertPayloads[0]?.actor_id, STAFF_IT_UUID);
    assert.equal(mock.capture.historyInsertPayloads[0]?.previous_status, "assigned");
    assert.equal("resolved_at" in (mock.capture.issueUpdatePayloads[0] ?? {}), false);
  });

  it("keeps student /student/my-reports/[id] read-only, exposes chronological updates without actor_id, and avoids service-role bypasses", async () => {
    const sharedIssues = createSampleIssues();
    const sharedUpdates: MockUpdateRow[] = [];

    const staffMock = createWorkflowMockClient({
      user: { id: STAFF_IT_UUID },
      profile: {
        id: STAFF_IT_UUID,
        full_name: "Ravi Menon",
        role: "department_staff",
        department_id: DEPT_IT_UUID,
      },
      departments: DEPARTMENTS,
      issues: sharedIssues,
      updates: sharedUpdates,
    });

    await updateIssueStatus(
      {
        issueId: ISSUE_ASSIGNED_IT_UUID,
        targetStatus: "in_progress",
        note: "Controller swap scheduled with network operations.",
      },
      { isConfigured: () => true, getClient: async () => staffMock.client },
    );

    const workspace = await getManagementWorkspaceData({
      isConfigured: () => true,
      getClient: async () => staffMock.client,
    });
    assert.equal(workspace.ok, true);
    if (workspace.ok) {
      assert.equal(
        workspace.updatesByIssueId?.[ISSUE_ASSIGNED_IT_UUID]?.length,
        1,
      );
    }

    const studentClient = createWorkflowMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Aarav Student",
        role: "student",
        department_id: null,
      },
      departments: DEPARTMENTS,
      issues: staffMock.issuesStore,
      updates: staffMock.updatesStore,
    });

    const studentDetail = await getStudentTicketDetail(ISSUE_ASSIGNED_IT_UUID, {
      isConfigured: () => true,
      getClient: async () => studentClient.client,
    });

    assert.equal(studentDetail.ok, true);
    if (!studentDetail.ok) return;
    assert.equal(studentDetail.ticket.status, "in_progress");
    assert.equal(studentDetail.updates.length, 1);
    assert.equal("actorId" in (studentDetail.updates[0] ?? {}), false);
    assert.equal("actor_id" in (studentDetail.updates[0] ?? {}), false);

    const mgmtService = readFileSync(
      path.join(process.cwd(), "src/features/management/service.ts"),
      "utf8",
    );
    const mgmtActions = readFileSync(
      path.join(process.cwd(), "src/features/management/actions.ts"),
      "utf8",
    );
    const studentDetailView = readFileSync(
      path.join(
        process.cwd(),
        "src/features/student/components/ticket-detail-view.tsx",
      ),
      "utf8",
    );

    assert.ok(mgmtService.includes('import "server-only";'));
    assert.ok(mgmtActions.includes('"use server";'));
    assert.equal(mgmtService.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(mgmtService.includes("service_role"), false);
    assert.equal(mgmtActions.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(studentDetailView.includes("updateIssueStatus"), false);
    assert.equal(studentDetailView.includes("<form"), false);
  });
});
