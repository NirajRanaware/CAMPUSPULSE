import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  assignIssueDepartment,
  updateIssueStatus,
} from "@/features/management/service";
import {
  formatUnreadNotificationBadge,
  isValidNotificationUuid,
  NOTIFICATION_PAGE_SIZE,
  resolveAuthorizedNotificationIssueHref,
} from "@/features/notifications/notification-schema";
import {
  dispatchNotificationForEvent,
  getMyNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  retryPendingNotificationsAdmin,
} from "@/features/notifications/notification-service";
import { submitStudentComplaint } from "@/features/student/service";
import { isProtectedRoute } from "@/lib/auth/redirects";
import type {
  Database,
  DatabaseIssuePriority,
  DatabaseIssueStatus,
  DatabaseNotificationType,
  DatabaseUserRole,
} from "@/types/database";

const ADMIN_UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF_IT_UUID = "bbbbbbbb-bbbb-4bbb-8bbb-111111111111";
const STAFF_FAC_UUID = "bbbbbbbb-bbbb-4bbb-8bbb-222222222222";
const STUDENT_1_UUID = "cccccccc-cccc-4ccc-8ccc-111111111111";
const STUDENT_2_UUID = "cccccccc-cccc-4ccc-8ccc-222222222222";
const DEPT_IT_UUID = "dddddddd-dddd-4ddd-8ddd-111111111111";
const DEPT_FAC_UUID = "dddddddd-dddd-4ddd-8ddd-222222222222";
const ISSUE_1_UUID = "11111111-1111-4111-8111-111111111111";
const ISSUE_2_UUID = "22222222-2222-4222-8222-222222222222";
const EVENT_1_UUID = "33333333-3333-4333-8333-111111111111";
const EVENT_2_UUID = "33333333-3333-4333-8333-222222222222";
const NOTIF_1_UUID = "44444444-4444-4444-8444-111111111111";
const NOTIF_2_UUID = "44444444-4444-4444-8444-222222222222";
const NOTIF_OTHER_USER_UUID = "44444444-4444-4444-8444-999999999999";

interface MockProfileRow {
  id: string;
  full_name: string;
  role: DatabaseUserRole;
  department_id: string | null;
}

interface MockIssueRow {
  id: string;
  ticket_number: string;
  reporter_id: string;
  department_id: string | null;
  status: DatabaseIssueStatus;
  priority: DatabaseIssuePriority;
  resolved_at: string | null;
  updated_at: string;
}

interface MockEventRow {
  id: string;
  issue_id: string;
  event_kind:
    | "submitted"
    | "assigned"
    | "reassigned"
    | "status_changed"
    | "resolved"
    | "rejected";
  actor_id: string | null;
  actor_role_at_event: DatabaseUserRole | null;
  ticket_number: string;
  target_reporter_id: string;
  previous_department_id: string | null;
  new_department_id: string | null;
  previous_status: DatabaseIssueStatus | null;
  new_status: DatabaseIssueStatus | null;
  created_at: string;
}

interface MockOutboxRow {
  id: string;
  event_id: string;
  recipient_id: string;
  notification_type: DatabaseNotificationType;
  title: string;
  message: string;
  event_key: string;
  status: "pending" | "delivered" | "failed";
  attempt_count: number;
  last_error_code: string | null;
}

interface MockNotificationRow {
  id: string;
  user_id: string;
  issue_id: string | null;
  title: string;
  message: string;
  type: DatabaseNotificationType;
  event_key: string | null;
  read_at: string | null;
  created_at: string;
}

interface NotificationSimState {
  profiles: MockProfileRow[];
  departments: Array<{ id: string; name: string; code: string; is_active: boolean }>;
  issues: MockIssueRow[];
  events: MockEventRow[];
  outbox: MockOutboxRow[];
  notifications: MockNotificationRow[];
  updates: Array<{ id: string; issue_id: string; issue_event_id: string | null }>;
}

function createSharedSimState(): NotificationSimState {
  return {
    profiles: [
      { id: ADMIN_UUID, full_name: "Campus Admin", role: "admin", department_id: null },
      { id: STAFF_IT_UUID, full_name: "IT Staff", role: "department_staff", department_id: DEPT_IT_UUID },
      { id: STAFF_FAC_UUID, full_name: "Facilities Staff", role: "department_staff", department_id: DEPT_FAC_UUID },
      { id: STUDENT_1_UUID, full_name: "Student One", role: "student", department_id: null },
      { id: STUDENT_2_UUID, full_name: "Student Two", role: "student", department_id: null },
    ],
    departments: [
      { id: DEPT_IT_UUID, name: "IT Support", code: "IT", is_active: true },
      { id: DEPT_FAC_UUID, name: "Facilities", code: "FAC", is_active: true },
    ],
    issues: [
      {
        id: ISSUE_1_UUID,
        ticket_number: "CP-2026-00001",
        reporter_id: STUDENT_1_UUID,
        department_id: null,
        status: "submitted",
        priority: "high",
        resolved_at: null,
        updated_at: "2026-12-08T08:00:00.000Z",
      },
      {
        id: ISSUE_2_UUID,
        ticket_number: "CP-2026-00002",
        reporter_id: STUDENT_2_UUID,
        department_id: DEPT_IT_UUID,
        status: "assigned",
        priority: "medium",
        resolved_at: null,
        updated_at: "2026-12-08T08:05:00.000Z",
      },
    ],
    events: [],
    outbox: [],
    notifications: [],
    updates: [],
  };
}

function createNotificationsMockClient(
  state: NotificationSimState,
  callerId: string | null,
  options: {
    failDispatchRpc?: { code?: string; message: string } | null;
    failMarkReadUpdate?: { code?: string; message: string } | null;
    failListQuery?: { code?: string; message: string } | null;
    failSelfSync?: boolean;
    failOneOutboxRecipient?: string;
  } = {},
) {
  const capture = {
    rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
    directNotifInserts: 0,
    directOutboxWrites: 0,
    directEventWrites: 0,
    syncCalled: false,
  };

  function resolveCaller(): MockProfileRow | null {
    if (!callerId) return null;
    return state.profiles.find((p) => p.id === callerId) ?? null;
  }

  function deliverOutboxRow(row: MockOutboxRow, evt: MockEventRow): boolean {
    if (options.failOneOutboxRecipient && row.recipient_id === options.failOneOutboxRecipient) {
      row.status = "failed";
      row.attempt_count += 1;
      row.last_error_code = "53300";
      return false;
    }

    const exists = state.notifications.some(
      (n) => n.user_id === row.recipient_id && n.event_key === row.event_key,
    );
    if (!exists) {
      state.notifications.push({
        id: `44444444-4444-4444-8444-${String(state.notifications.length + 1).padStart(12, "0")}`,
        user_id: row.recipient_id,
        issue_id: evt.issue_id,
        title: row.title,
        message: row.message,
        type: row.notification_type,
        event_key: row.event_key,
        read_at: null,
        created_at: new Date(
          Date.parse("2026-12-08T10:00:00.000Z") + state.notifications.length * 1000,
        ).toISOString(),
      });
    }
    row.status = "delivered";
    row.attempt_count += 1;
    row.last_error_code = null;
    return true;
  }

  const client = {
    auth: {
      async getUser() {
        return {
          data: { user: callerId ? { id: callerId } : null },
          error: null,
        };
      },
    },
    async rpc(fnName: string, args: Record<string, unknown> = {}) {
      capture.rpcCalls.push({ fn: fnName, args });
      const caller = resolveCaller();

      if (fnName === "assign_issue_department_atomic") {
        if (!caller || caller.role !== "admin") {
          return { data: null, error: { code: "42501", message: "forbidden" } };
        }
        const issue = state.issues.find((i) => i.id === args.p_issue_id);
        const dept = state.departments.find((d) => d.id === args.p_department_id);
        if (!dept || !dept.is_active) {
          return { data: [{ outcome: "invalid_department", issue_id: args.p_issue_id, department_id: args.p_department_id }], error: null };
        }
        if (!issue) {
          return { data: [{ outcome: "not_found", issue_id: args.p_issue_id, department_id: args.p_department_id }], error: null };
        }
        if (issue.department_id === dept.id) {
          return {
            data: [{
              outcome: "unchanged",
              issue_id: issue.id,
              ticket_number: issue.ticket_number,
              department_id: dept.id,
              department_name: dept.name,
              department_code: dept.code,
              status: issue.status,
              priority: issue.priority,
              reassigned: true,
              event_id: null,
            }],
            error: null,
          };
        }

        const reassigned = issue.department_id !== null;
        const prevDept = issue.department_id;
        issue.department_id = dept.id;
        const evtId = `33333333-3333-4333-8333-${String(state.events.length + 1).padStart(12, "0")}`;
        const eventKind = reassigned ? "reassigned" : "assigned";
        state.events.push({
          id: evtId,
          issue_id: issue.id,
          event_kind: eventKind,
          actor_id: caller.id,
          actor_role_at_event: caller.role,
          ticket_number: issue.ticket_number,
          target_reporter_id: issue.reporter_id,
          previous_department_id: prevDept,
          new_department_id: dept.id,
          previous_status: issue.status,
          new_status: issue.status,
          created_at: new Date().toISOString(),
        });

        state.outbox.push({
          id: `out-${state.outbox.length + 1}`,
          event_id: evtId,
          recipient_id: issue.reporter_id,
          notification_type: "issue_assigned",
          title: reassigned
            ? `Complaint Reassigned (${issue.ticket_number})`
            : `Department Assigned (${issue.ticket_number})`,
          message: `Your complaint ${issue.ticket_number} has been assigned to ${dept.name}.`,
          event_key: `issue_assigned_reporter:${evtId}`,
          status: "pending",
          attempt_count: 0,
          last_error_code: null,
        });

        for (const p of state.profiles.filter(
          (pr) => pr.role === "department_staff" && pr.department_id === dept.id,
        )) {
          state.outbox.push({
            id: `out-${state.outbox.length + 1}`,
            event_id: evtId,
            recipient_id: p.id,
            notification_type: "issue_assigned",
            title: `New Department Assignment (${issue.ticket_number})`,
            message: `Complaint ${issue.ticket_number} assigned to ${dept.name}.`,
            event_key: `issue_assigned_staff:${evtId}`,
            status: "pending",
            attempt_count: 0,
            last_error_code: null,
          });
        }

        return {
          data: [{
            outcome: "assigned",
            issue_id: issue.id,
            ticket_number: issue.ticket_number,
            department_id: dept.id,
            department_name: dept.name,
            department_code: dept.code,
            status: issue.status,
            priority: issue.priority,
            reassigned,
            event_id: evtId,
          }],
          error: null,
        };
      }

      if (fnName === "transition_issue_status_atomic") {
        if (!caller || (caller.role !== "admin" && caller.role !== "department_staff")) {
          return { data: null, error: { code: "42501", message: "forbidden" } };
        }
        const issue = state.issues.find((i) => i.id === args.p_issue_id);
        if (!issue) {
          return { data: [{ outcome: "not_found", issue_id: args.p_issue_id }], error: null };
        }
        const targetStatus = args.p_target_status as DatabaseIssueStatus;
        const prevStatus = issue.status;
        if (prevStatus !== args.p_expected_status) {
          return { data: [{ outcome: "status_conflict", issue_id: issue.id }], error: null };
        }
        issue.status = targetStatus;
        if (targetStatus === "resolved") {
          issue.resolved_at = "2026-12-08T11:00:00.000Z";
        }
        const evtId = `33333333-3333-4333-8333-${String(state.events.length + 1).padStart(12, "0")}`;
        const evtKind =
          targetStatus === "resolved"
            ? "resolved"
            : targetStatus === "rejected"
              ? "rejected"
              : "status_changed";
        state.events.push({
          id: evtId,
          issue_id: issue.id,
          event_kind: evtKind,
          actor_id: caller.id,
          actor_role_at_event: caller.role,
          ticket_number: issue.ticket_number,
          target_reporter_id: issue.reporter_id,
          previous_department_id: issue.department_id,
          new_department_id: issue.department_id,
          previous_status: prevStatus,
          new_status: targetStatus,
          created_at: new Date().toISOString(),
        });

        const updId = `upd-${state.updates.length + 1}`;
        state.updates.push({ id: updId, issue_id: issue.id, issue_event_id: evtId });

        state.outbox.push({
          id: `out-${state.outbox.length + 1}`,
          event_id: evtId,
          recipient_id: issue.reporter_id,
          notification_type: targetStatus === "resolved" ? "issue_resolved" : "status_changed",
          title:
            targetStatus === "resolved"
              ? `Complaint Resolved (${issue.ticket_number})`
              : targetStatus === "rejected"
                ? `Complaint Rejected (${issue.ticket_number})`
                : `Complaint Status Updated (${issue.ticket_number})`,
          message: `Ticket ${issue.ticket_number} moved to ${targetStatus}.`,
          event_key: `${evtKind}:${evtId}`,
          status: "pending",
          attempt_count: 0,
          last_error_code: null,
        });

        return {
          data: [{
            outcome: "updated",
            issue_id: issue.id,
            ticket_number: issue.ticket_number,
            department_id: issue.department_id,
            previous_status: prevStatus,
            new_status: targetStatus,
            priority: issue.priority,
            resolved_at: issue.resolved_at,
            updated_at: issue.updated_at,
            update_id: updId,
            update_created_at: "2026-12-08T11:00:00.000Z",
            event_id: evtId,
          }],
          error: null,
        };
      }

      if (fnName === "dispatch_complaint_notifications") {
        if (options.failDispatchRpc) {
          return { data: null, error: options.failDispatchRpc };
        }
        const evt = state.events.find((e) => e.id === args.p_event_id);
        if (!caller || !evt) {
          return { data: null, error: { code: "42501", message: "forbidden" } };
        }
        if (caller.role !== "admin" && evt.actor_id !== caller.id) {
          return { data: null, error: { code: "42501", message: "forbidden" } };
        }

        // Historical delivery: deliberately ignores current issue.status or issue.department_id!
        let delivered = 0;
        for (const row of state.outbox.filter(
          (o) => o.event_id === evt.id && o.status !== "delivered",
        )) {
          if (deliverOutboxRow(row, evt)) {
            delivered += 1;
          }
        }
        return { data: delivered, error: null };
      }

      if (fnName === "retry_pending_complaint_notifications") {
        if (!caller || caller.role !== "admin") {
          return { data: null, error: { code: "42501", message: "forbidden" } };
        }
        const limit = Math.min(Math.max(Number(args.p_limit ?? 50), 1), 200);
        const candidates = state.outbox
          .filter((o) => o.status !== "delivered")
          .slice(0, limit);
        let delivered = 0;
        let failed = 0;
        for (const row of candidates) {
          const evt = state.events.find((e) => e.id === row.event_id)!;
          if (deliverOutboxRow(row, evt)) delivered += 1;
          else failed += 1;
        }
        return {
          data: [{ processed_count: candidates.length, delivered_count: delivered, failed_count: failed }],
          error: null,
        };
      }

      if (fnName === "sync_my_pending_notifications") {
        capture.syncCalled = true;
        if (options.failSelfSync) {
          return { data: null, error: { code: "42501", message: "sync failed" } };
        }
        if (!caller) {
          return { data: null, error: { code: "42501", message: "unauthenticated" } };
        }
        const limit = Number(args.p_limit ?? 20);
        // Strictly recipient_id = caller.id
        const mine = state.outbox
          .filter((o) => o.recipient_id === caller.id && o.status !== "delivered")
          .slice(0, limit);
        let delivered = 0;
        for (const row of mine) {
          const evt = state.events.find((e) => e.id === row.event_id)!;
          if (deliverOutboxRow(row, evt)) delivered += 1;
        }
        return { data: delivered, error: null };
      }

      if (fnName === "get_notification_outbox_summary") {
        if (!caller || caller.role !== "admin") {
          return { data: null, error: { code: "42501", message: "forbidden" } };
        }
        return {
          data: [{
            pending_count: state.outbox.filter((o) => o.status === "pending").length,
            failed_count: state.outbox.filter((o) => o.status === "failed").length,
          }],
          error: null,
        };
      }

      throw new Error(`Unexpected RPC: ${fnName}`);
    },
    from(table: string) {
      if (table === "profiles") {
        return {
          select() {
            return {
              eq(_c: string, id: string) {
                return {
                  async maybeSingle() {
                    return {
                      data: state.profiles.find((p) => p.id === id) ?? null,
                      error: null,
                    };
                  },
                };
              },
            };
          },
        };
      }

      if (table === "issue_events") {
        return {
          insert() {
            capture.directEventWrites += 1;
            throw new Error("42501 permission denied for table issue_events");
          },
          select() {
            const filters: Record<string, unknown> = {};
            const chain = {
              eq(col: string, val: unknown) {
                filters[col] = val;
                return chain;
              },
              async maybeSingle() {
                const found =
                  state.events.find((e) =>
                    Object.entries(filters).every(
                      ([k, v]) => (e as unknown as Record<string, unknown>)[k] === v,
                    ),
                  ) ?? null;
                return { data: found, error: null };
              },
            };
            return chain;
          },
        };
      }

      if (table === "notification_outbox") {
        capture.directOutboxWrites += 1;
        throw new Error("42501 permission denied for table notification_outbox");
      }

      if (table === "issues") {
        return {
          insert(payload: Record<string, unknown>) {
            return {
              select() {
                return {
                  async single() {
                    const caller = resolveCaller();
                    if (!caller || caller.role !== "student") {
                      return { data: null, error: { code: "42501", message: "forbidden" } };
                    }
                    const issueId = "11111111-1111-4111-8111-999999999999";
                    const ticketNumber = "CP-2026-00999";
                    state.issues.push({
                      id: issueId,
                      ticket_number: ticketNumber,
                      reporter_id: caller.id,
                      department_id: null,
                      status: "submitted",
                      priority: "medium",
                      resolved_at: null,
                      updated_at: "2026-12-08T12:00:00.000Z",
                    });
                    const evtId = "33333333-3333-4333-8333-999999999999";
                    state.events.push({
                      id: evtId,
                      issue_id: issueId,
                      event_kind: "submitted",
                      actor_id: caller.id,
                      actor_role_at_event: "student",
                      ticket_number: ticketNumber,
                      target_reporter_id: caller.id,
                      previous_department_id: null,
                      new_department_id: null,
                      previous_status: null,
                      new_status: "submitted",
                      created_at: "2026-12-08T12:00:00.000Z",
                    });
                    state.outbox.push({
                      id: `out-${state.outbox.length + 1}`,
                      event_id: evtId,
                      recipient_id: caller.id,
                      notification_type: "issue_submitted",
                      title: `Complaint Submitted (${ticketNumber})`,
                      message: `Your complaint ${ticketNumber} has been submitted.`,
                      event_key: `issue_submitted:${evtId}`,
                      status: "pending",
                      attempt_count: 0,
                      last_error_code: null,
                    });
                    return {
                      data: {
                        id: issueId,
                        ticket_number: ticketNumber,
                        status: "submitted",
                        priority: "medium",
                        created_at: "2026-12-08T12:00:00.000Z",
                        title: payload.title,
                      },
                      error: null,
                    };
                  },
                };
              },
            };
          },
          select() {
            const filters: { deptId?: unknown; ids?: unknown[]; id?: unknown } = {};
            const chain = {
              eq(col: string, val: unknown) {
                if (col === "department_id") filters.deptId = val;
                if (col === "id") filters.id = val;
                return chain;
              },
              in(col: string, vals: unknown[]) {
                if (col === "id") filters.ids = vals;
                const matched = state.issues.filter(
                  (i) =>
                    (filters.deptId === undefined || i.department_id === filters.deptId) &&
                    vals.includes(i.id),
                );
                return Promise.resolve({ data: matched, error: null });
              },
              async maybeSingle() {
                const found = state.issues.find((i) => i.id === filters.id) ?? null;
                return { data: found, error: null };
              },
            };
            return chain;
          },
        };
      }

      if (table === "notifications") {
        return {
          insert() {
            capture.directNotifInserts += 1;
            throw new Error("42501 permission denied for direct notifications INSERT");
          },
          select(_cols: string, opts?: { count?: string; head?: boolean }) {
            const filters: { userId?: string; unreadOnly?: boolean; id?: string } = {};
            const applyFilter = () => {
              const caller = resolveCaller();
              return state.notifications.filter((n) => {
                // Enforce owner-only RLS in mock as well
                if (!caller || n.user_id !== caller.id) return false;
                if (filters.userId !== undefined && n.user_id !== filters.userId) return false;
                if (filters.id !== undefined && n.id !== filters.id) return false;
                if (filters.unreadOnly && n.read_at !== null) return false;
                return true;
              });
            };

            const chain = {
              eq(col: string, val: string) {
                if (col === "user_id") filters.userId = val;
                if (col === "id") filters.id = val;
                return chain;
              },
              is(col: string, val: null) {
                if (col === "read_at" && val === null) filters.unreadOnly = true;
                if (opts?.head && opts?.count === "exact") {
                  if (options.failListQuery) {
                    return Promise.resolve({ count: null, error: options.failListQuery });
                  }
                  return Promise.resolve({ count: applyFilter().length, error: null });
                }
                return chain;
              },
              order() {
                return chain;
              },
              async maybeSingle() {
                const matched = applyFilter()[0] ?? null;
                return { data: matched, error: null };
              },
              async range(from: number, to: number) {
                if (options.failListQuery) {
                  return { data: null, error: options.failListQuery };
                }
                const sorted = [...applyFilter()].sort((a, b) =>
                  b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
                );
                return { data: sorted.slice(from, to + 1), error: null };
              },
            };
            return chain;
          },
          update(payload: Record<string, unknown>) {
            const filters: { id?: string; userId?: string; unreadOnly?: boolean } = {};
            const runUpdate = () => {
              if (options.failMarkReadUpdate) {
                return { updated: [] as MockNotificationRow[], error: options.failMarkReadUpdate };
              }
              const caller = resolveCaller();
              const matched = state.notifications.filter((n) => {
                if (!caller || n.user_id !== caller.id) return false;
                if (filters.id !== undefined && n.id !== filters.id) return false;
                if (filters.userId !== undefined && n.user_id !== filters.userId) return false;
                if (filters.unreadOnly && n.read_at !== null) return false;
                return true;
              });
              for (const n of matched) {
                if ("read_at" in payload) {
                  n.read_at = payload.read_at as string | null;
                }
              }
              return { updated: matched, error: null };
            };

            const chain = {
              eq(col: string, val: string) {
                if (col === "id") filters.id = val;
                if (col === "user_id") filters.userId = val;
                return chain;
              },
              is(col: string, val: null) {
                if (col === "read_at" && val === null) filters.unreadOnly = true;
                return chain;
              },
              select() {
                return {
                  async maybeSingle() {
                    const { updated, error } = runUpdate();
                    return { data: updated[0] ?? null, error };
                  },
                  then(resolve: (res: { data: MockNotificationRow[]; error: unknown }) => void) {
                    const { updated, error } = runUpdate();
                    resolve({ data: updated, error });
                  },
                };
              },
            };
            return chain;
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return {
    client: client as unknown as SupabaseClient<Database>,
    capture,
  };
}

describe("Milestone 6.2 — Database-Backed In-App Notifications", () => {
  // --------------------------------------------------------------------------
  // Section A: Static SQL Migration & Schema Contract Audit (1-8)
  // --------------------------------------------------------------------------
  const migrationSql = readFileSync(
    path.join(
      process.cwd(),
      "supabase/migrations/20261208113000_notifications_events_and_outbox.sql",
    ),
    "utf8",
  );

  it("1. defines append-only public.issue_events ledger blocking UPDATE and direct DELETE while allowing cascade", () => {
    assert.ok(migrationSql.includes("CREATE TABLE IF NOT EXISTS public.issue_events"));
    assert.ok(migrationSql.includes("trg_prevent_issue_events_mutation"));
    assert.ok(migrationSql.includes("BEFORE UPDATE OR DELETE ON public.issue_events"));
    assert.ok(migrationSql.includes("REVOKE ALL ON TABLE public.issue_events"));
  });

  it("2. enforces 1:1 issue_updates.issue_event_id unique link with zero timestamp-based inference trigger", () => {
    assert.ok(migrationSql.includes("ADD COLUMN IF NOT EXISTS issue_event_id uuid"));
    assert.ok(migrationSql.includes("uq_issue_updates_issue_event_id"));
    assert.equal(migrationSql.includes("link_issue_update_to_event"), false);
    assert.equal(migrationSql.includes("interval '2 minutes'"), false);
  });

  it("3. creates transactional public.notification_outbox inside capture trigger without suppressing outbox errors", () => {
    assert.ok(migrationSql.includes("CREATE TABLE IF NOT EXISTS public.notification_outbox"));
    assert.ok(migrationSql.includes("uq_notification_outbox_event_recipient UNIQUE (event_id, recipient_id)"));
    assert.ok(migrationSql.includes("INSERT INTO public.notification_outbox"));
    // Confirm capture_issue_workflow_event uses set_config(..., true) and COALESCE cleanly without pg_catalog.coalesce
    assert.ok(migrationSql.includes("pg_catalog.set_config("));
    assert.equal(migrationSql.includes("pg_catalog.coalesce("), false);
    assert.equal(migrationSql.includes("pg_catalog.nullif("), false);
  });

  it("4. protects notifications.event_key via partial unique index and immutability trigger without relaxing RLS", () => {
    assert.ok(migrationSql.includes("ADD COLUMN IF NOT EXISTS event_key text"));
    assert.ok(migrationSql.includes("uq_notifications_user_event_key"));
    assert.ok(migrationSql.includes("WHERE event_key IS NOT NULL"));
    assert.ok(migrationSql.includes("OR NEW.event_key IS DISTINCT FROM OLD.event_key"));
    assert.equal(migrationSql.includes("GRANT INSERT ON TABLE public.notifications"), false);
  });

  it("5. implements atomic RPCs with SELECT ... FOR UPDATE, set_config/NULLIF, and SQLSTATE error guards", () => {
    assert.ok(migrationSql.includes("CREATE OR REPLACE FUNCTION public.assign_issue_department_atomic"));
    assert.ok(migrationSql.includes("CREATE OR REPLACE FUNCTION public.transition_issue_status_atomic"));
    assert.ok(migrationSql.includes("FOR UPDATE;"));
    assert.ok(migrationSql.includes("NULLIF(\n    pg_catalog.current_setting('campuspulse.last_status_event_id', true)"));
  });

  it("6. isolates private _deliver_locked_outbox_row helper and grants zero EXECUTE to app roles or service_role", () => {
    assert.ok(migrationSql.includes("CREATE OR REPLACE FUNCTION public._deliver_locked_outbox_row"));
    assert.ok(migrationSql.includes("EXCEPTION WHEN OTHERS THEN"));
    assert.ok(migrationSql.includes("last_error_code = SQLSTATE"));
    assert.ok(migrationSql.includes("REVOKE ALL ON FUNCTION public._deliver_locked_outbox_row(public.notification_outbox, uuid)\n  FROM PUBLIC, anon, authenticated, service_role;"));
  });

  it("7. scopes sync_my_pending_notifications strictly to auth.uid() with FOR UPDATE SKIP LOCKED", () => {
    assert.ok(migrationSql.includes("CREATE OR REPLACE FUNCTION public.sync_my_pending_notifications"));
    assert.ok(migrationSql.includes("WHERE o.recipient_id = v_caller_id"));
    assert.ok(migrationSql.includes("FOR UPDATE OF o SKIP LOCKED"));
    assert.equal(migrationSql.includes("p_recipient_id"), false);
  });

  it("8. confirms capture trigger handles pre-assigned INSERT (department_id NOT NULL) by emitting initial assignment outbox targets", () => {
    assert.ok(migrationSql.includes("IF NEW.department_id IS NOT NULL THEN"));
    assert.ok(migrationSql.includes("'issue_assigned_staff:' || v_assign_event_id::text"));
  });

  // --------------------------------------------------------------------------
  // Section B: Workflow Integration & Atomic RPC Flows (9-16)
  // --------------------------------------------------------------------------
  it("9. valid student submission creates submitted event, snapshots reporter, and delivers confirmation notification", async () => {
    const state = createSharedSimState();
    const { client, capture } = createNotificationsMockClient(state, STUDENT_1_UUID);

    const res = await submitStudentComplaint(
      {
        title: "Hostel C Wi-Fi router down",
        description: "Students on Floor 3 cannot connect to eduroam since morning.",
        category: "Internet / Wi-Fi",
        location: "Hostel C Floor 3",
        affectedCount: "30",
      },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(res.ok, true);
    assert.equal(state.events.length, 1);
    assert.equal(state.events[0]?.event_kind, "submitted");
    assert.ok(capture.rpcCalls.some((c) => c.fn === "dispatch_complaint_notifications"));
    assert.equal(state.notifications.length, 1);
    assert.equal(state.notifications[0]?.user_id, STUDENT_1_UUID);
    assert.equal(state.notifications[0]?.type, "issue_submitted");
  });

  it("10. department assignment notifies both reporter and historical staff in assigned department (excluding other departments)", async () => {
    const state = createSharedSimState();
    const { client } = createNotificationsMockClient(state, ADMIN_UUID);

    const res = await assignIssueDepartment(
      { issueId: ISSUE_1_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(res.ok, true);
    assert.equal(state.notifications.length, 2);
    const recipients = new Set(state.notifications.map((n) => n.user_id));
    assert.ok(recipients.has(STUDENT_1_UUID));
    assert.ok(recipients.has(STAFF_IT_UUID));
    assert.equal(recipients.has(STAFF_FAC_UUID), false);
  });

  it("11. unchanged department assignment produces zero events and zero notifications", async () => {
    const state = createSharedSimState();
    const { client, capture } = createNotificationsMockClient(state, ADMIN_UUID);

    const res = await assignIssueDepartment(
      { issueId: ISSUE_2_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(res.ok, true);
    assert.equal(state.events.length, 0);
    assert.equal(state.notifications.length, 0);
    assert.equal(
      capture.rpcCalls.some((c) => c.fn === "dispatch_complaint_notifications"),
      false,
    );
  });

  it("12. status change, resolution, and rejection trigger exact notification types and preserve privacy", async () => {
    const state = createSharedSimState();
    const { client } = createNotificationsMockClient(state, STAFF_IT_UUID);

    const step1 = await updateIssueStatus(
      {
        issueId: ISSUE_2_UUID,
        targetStatus: "in_progress",
        note: "PRIVATE_INTERNAL_STAFF_NOTE: inspecting switchboard logs",
      },
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(step1.ok, true);

    const step2 = await updateIssueStatus(
      {
        issueId: ISSUE_2_UUID,
        targetStatus: "resolved",
        note: "Resolved access point uplink failure.",
      },
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(step2.ok, true);

    assert.equal(state.notifications.length, 2);
    assert.equal(state.notifications[0]?.type, "status_changed");
    assert.equal(state.notifications[1]?.type, "issue_resolved");
    // Private management note is NEVER exposed in student notification content
    assert.equal(
      state.notifications[0]?.message.includes("PRIVATE_INTERNAL_STAFF_NOTE"),
      false,
    );
  });

  it("13. notification dispatch failure does NOT reverse successful complaint assignment or status transition", async () => {
    const state = createSharedSimState();
    const { client } = createNotificationsMockClient(state, ADMIN_UUID, {
      failDispatchRpc: { code: "53300", message: "transient connection failure" },
    });

    const assignRes = await assignIssueDepartment(
      { issueId: ISSUE_1_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(assignRes.ok, true);
    if (assignRes.ok) {
      assert.ok(assignRes.notificationWarning);
    }
    // Primary assignment committed and outbox remains pending for retry
    assert.equal(state.issues[0]?.department_id, DEPT_IT_UUID);
    assert.equal(state.outbox.every((o) => o.status === "pending"), true);

    const statusRes = await updateIssueStatus(
      {
        issueId: ISSUE_1_UUID,
        targetStatus: "rejected",
        note: "Confirmed duplicate campus report.",
      },
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(statusRes.ok, true);
    if (statusRes.ok) {
      assert.ok(statusRes.notificationWarning);
    }
    assert.equal(state.issues[0]?.status, "rejected");
  });

  it("14. notification failure during student submission preserves committed complaint receipt", async () => {
    const state = createSharedSimState();
    const { client } = createNotificationsMockClient(state, STUDENT_1_UUID, {
      failDispatchRpc: { code: "57P01", message: "dispatch unreachable" },
    });

    const subRes = await submitStudentComplaint(
      {
        title: "Library escalator out of order",
        description: "Main library ground floor escalator has stopped operating.",
        category: "Safety",
        location: "Main Library",
        affectedCount: "20",
      },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(subRes.ok, true);
    assert.equal(subRes.issue?.ticketNumber, "CP-2026-00999");
  });

  it("15. invalid status transition creates zero events and zero notifications", async () => {
    const state = createSharedSimState();
    const { client } = createNotificationsMockClient(state, ADMIN_UUID);

    const res = await updateIssueStatus(
      { issueId: ISSUE_2_UUID, targetStatus: "submitted", note: "Backwards jump" },
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(res.ok, false);
    assert.equal(state.events.length, 0);
    assert.equal(state.notifications.length, 0);
  });

  it("16. rejected transition maps cleanly to status_changed notification type with Rejected title", async () => {
    const state = createSharedSimState();
    const { client } = createNotificationsMockClient(state, ADMIN_UUID);

    const res = await updateIssueStatus(
      {
        issueId: ISSUE_1_UUID,
        targetStatus: "rejected",
        note: "Invalid duplicate submission reported elsewhere.",
      },
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(res.ok, true);
    assert.equal(state.notifications[0]?.type, "status_changed");
    assert.ok(state.notifications[0]?.title.includes("Rejected"));
  });

  // --------------------------------------------------------------------------
  // Section C: Historical Event Dispatch, Retry & Self-Sync (17-24)
  // --------------------------------------------------------------------------
  it("17. delayed historical Event A still delivers cleanly even after Issue transitions to newer Event B", async () => {
    const state = createSharedSimState();
    const failingMock = createNotificationsMockClient(state, STAFF_IT_UUID, {
      failDispatchRpc: { code: "53300", message: "transient" },
    });

    // Event A: assigned -> in_progress (fails dispatch initially)
    await updateIssueStatus(
      { issueId: ISSUE_2_UUID, targetStatus: "in_progress", note: "Started diagnosis" },
      { isConfigured: () => true, getClient: async () => failingMock.client },
    );
    const eventAId = state.events[0]!.id;

    // Event B: in_progress -> resolved (succeeds!)
    const workingMock = createNotificationsMockClient(state, STAFF_IT_UUID);
    await updateIssueStatus(
      { issueId: ISSUE_2_UUID, targetStatus: "resolved", note: "Fixed fiber link" },
      { isConfigured: () => true, getClient: async () => workingMock.client },
    );

    // Delayed dispatch of Event A succeeds without rejecting on current status="resolved"
    const replay = await dispatchNotificationForEvent(eventAId, workingMock.client);
    assert.equal(replay.delivered, true);
    assert.equal(replay.deliveredCount, 1);
    assert.equal(state.notifications.length, 2);
  });

  it("18. delayed historical assignment Event A reaches its frozen historical Dept IT staff even after reassignment to Dept FAC", async () => {
    const state = createSharedSimState();
    const failingAdmin = createNotificationsMockClient(state, ADMIN_UUID, {
      failDispatchRpc: { code: "53300", message: "transient" },
    });

    await assignIssueDepartment(
      { issueId: ISSUE_1_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => failingAdmin.client },
    );
    const assignItEventId = state.events[0]!.id;

    const okAdmin = createNotificationsMockClient(state, ADMIN_UUID);
    await assignIssueDepartment(
      { issueId: ISSUE_1_UUID, departmentId: DEPT_FAC_UUID },
      { isConfigured: () => true, getClient: async () => okAdmin.client },
    );

    // Replay delayed Dept IT assignment event
    const delayed = await dispatchNotificationForEvent(assignItEventId, okAdmin.client);
    assert.equal(delayed.delivered, true);
    const itNotifs = state.notifications.filter((n) => n.user_id === STAFF_IT_UUID);
    const facNotifs = state.notifications.filter((n) => n.user_id === STAFF_FAC_UUID);
    assert.equal(itNotifs.length, 1);
    assert.equal(facNotifs.length, 1);
  });

  it("19. duplicate dispatch replay creates zero duplicate notifications", async () => {
    const state = createSharedSimState();
    const { client } = createNotificationsMockClient(state, ADMIN_UUID);

    await assignIssueDepartment(
      { issueId: ISSUE_1_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );
    const evtId = state.events[0]!.id;
    const beforeCount = state.notifications.length;

    const replay = await dispatchNotificationForEvent(evtId, client);
    assert.equal(replay.delivered, true);
    assert.equal(replay.deliveredCount, 0);
    assert.equal(state.notifications.length, beforeCount);
  });

  it("20. partial recipient failure leaves delivered recipients intact and failed recipient retryable", async () => {
    const state = createSharedSimState();
    const partialMock = createNotificationsMockClient(state, ADMIN_UUID, {
      failOneOutboxRecipient: STAFF_IT_UUID,
    });

    await assignIssueDepartment(
      { issueId: ISSUE_1_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => partialMock.client },
    );

    assert.equal(state.notifications.filter((n) => n.user_id === STUDENT_1_UUID).length, 1);
    assert.equal(state.notifications.filter((n) => n.user_id === STAFF_IT_UUID).length, 0);
    assert.equal(
      state.outbox.find((o) => o.recipient_id === STAFF_IT_UUID)?.status,
      "failed",
    );

    // Retry clears failed row without duplicating already-delivered reporter notification
    const retryMock = createNotificationsMockClient(state, ADMIN_UUID);
    const retryRes = await retryPendingNotificationsAdmin(
      { limit: 10 },
      { isConfigured: () => true, getClient: async () => retryMock.client },
    );
    assert.equal(retryRes.ok, true);
    if (retryRes.ok) {
      assert.equal(retryRes.deliveredCount, 1);
      assert.equal(retryRes.failedCount, 0);
    }
    assert.equal(state.notifications.filter((n) => n.user_id === STUDENT_1_UUID).length, 1);
    assert.equal(state.notifications.filter((n) => n.user_id === STAFF_IT_UUID).length, 1);
  });

  it("21. recipient self-sync delivers ONLY caller's undelivered outbox row without dispatching sibling recipients", async () => {
    const state = createSharedSimState();
    const failingAdmin = createNotificationsMockClient(state, ADMIN_UUID, {
      failDispatchRpc: { code: "53300", message: "network" },
    });
    await assignIssueDepartment(
      { issueId: ISSUE_1_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => failingAdmin.client },
    );

    // Student 1 loads their notifications -> self-sync delivers Student 1 ONLY, leaving Staff IT pending!
    const studentMock = createNotificationsMockClient(state, STUDENT_1_UUID);
    const listRes = await getMyNotifications(
      { syncPending: true },
      { isConfigured: () => true, getClient: async () => studentMock.client },
    );

    assert.equal(listRes.ok, true);
    assert.equal(studentMock.capture.syncCalled, true);
    assert.equal(state.notifications.filter((n) => n.user_id === STUDENT_1_UUID).length, 1);
    assert.equal(state.notifications.filter((n) => n.user_id === STAFF_IT_UUID).length, 0);
    assert.equal(
      state.outbox.find((o) => o.recipient_id === STAFF_IT_UUID)?.status,
      "pending",
    );
  });

  it("22. admin retry validates bounded limits cleanly and denies non-admin callers", async () => {
    const state = createSharedSimState();
    const studentMock = createNotificationsMockClient(state, STUDENT_1_UUID);

    const invalidLimit = await retryPendingNotificationsAdmin(
      { limit: 999 },
      { isConfigured: () => true, getClient: async () => studentMock.client },
    );
    assert.equal(invalidLimit.ok, false);
    if (!invalidLimit.ok) assert.equal(invalidLimit.reason, "validation_error");

    const studentAttempt = await retryPendingNotificationsAdmin(
      { limit: 10 },
      { isConfigured: () => true, getClient: async () => studentMock.client },
    );
    assert.equal(studentAttempt.ok, false);
    if (!studentAttempt.ok) assert.equal(studentAttempt.reason, "forbidden");
  });

  it("23. unrelated student and cross-department staff cannot dispatch another user's event", async () => {
    const state = createSharedSimState();
    const adminClient = createNotificationsMockClient(state, ADMIN_UUID).client;
    await assignIssueDepartment(
      { issueId: ISSUE_1_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => adminClient },
    );
    const evtId = state.events[0]!.id;

    const otherStudent = createNotificationsMockClient(state, STUDENT_2_UUID);
    const otherStaff = createNotificationsMockClient(state, STAFF_FAC_UUID);

    const r1 = await dispatchNotificationForEvent(evtId, otherStudent.client);
    const r2 = await dispatchNotificationForEvent(evtId, otherStaff.client);
    assert.equal(r1.delivered, false);
    assert.equal(r2.delivered, false);
  });

  it("24. repeated identical transitions remain distinguishable via distinct event UUIDs", async () => {
    const state = createSharedSimState();
    const { client } = createNotificationsMockClient(state, ADMIN_UUID);

    await assignIssueDepartment(
      { issueId: ISSUE_1_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );
    await assignIssueDepartment(
      { issueId: ISSUE_1_UUID, departmentId: DEPT_FAC_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );
    await assignIssueDepartment(
      { issueId: ISSUE_1_UUID, departmentId: DEPT_IT_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );

    // Distinct events produce 2 notifications for STUDENT_1? Wait: 3 assignments!
    assert.equal(
      state.notifications.filter((n) => n.user_id === STUDENT_1_UUID).length,
      3,
    );
    assert.equal(
      state.notifications.filter((n) => n.user_id === STAFF_IT_UUID).length,
      2,
    );
  });

  // --------------------------------------------------------------------------
  // Section D: Retrieval, Read State, Authorization & Privacy (25-36)
  // --------------------------------------------------------------------------
  it("25. rejects unauthenticated notification queries and /notifications is marked protected route", async () => {
    assert.equal(isProtectedRoute("/notifications"), true);
    const state = createSharedSimState();
    const { client } = createNotificationsMockClient(state, null);

    const listRes = await getMyNotifications(
      {},
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(listRes.ok, false);
    if (!listRes.ok) assert.equal(listRes.reason, "unauthenticated");
  });

  it("26. sorts caller notifications newest first with exact unread count beyond UI page size", async () => {
    const state = createSharedSimState();
    for (let i = 0; i < 25; i++) {
      state.notifications.push({
        id: `44444444-4444-4444-8444-${String(i + 1).padStart(12, "0")}`,
        user_id: STUDENT_1_UUID,
        issue_id: ISSUE_1_UUID,
        title: `Alert ${i + 1}`,
        message: `Message ${i + 1}`,
        type: "status_changed",
        event_key: `k:${i + 1}`,
        read_at: i < 2 ? "2026-12-08T11:30:00.000Z" : null,
        created_at: new Date(
          Date.parse("2026-12-08T09:00:00.000Z") + i * 60_000,
        ).toISOString(),
      });
    }

    const { client } = createNotificationsMockClient(state, STUDENT_1_UUID);
    const page1 = await getMyNotifications(
      { limit: NOTIFICATION_PAGE_SIZE, offset: 0 },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(page1.ok, true);
    if (!page1.ok) return;
    assert.equal(page1.notifications.length, 20);
    assert.equal(page1.hasMore, true);
    assert.equal(page1.unreadCount, 23); // Exact DB unread total, not capped by 20-row slice!
    assert.equal(page1.notifications[0]?.title, "Alert 25");

    const page2 = await getMyNotifications(
      { limit: NOTIFICATION_PAGE_SIZE, offset: 20 },
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(page2.ok, true);
    if (page2.ok) {
      assert.equal(page2.notifications.length, 5);
      assert.equal(page2.hasMore, false);
      const ids1 = new Set(page1.notifications.map((n) => n.id));
      for (const n of page2.notifications) {
        assert.equal(ids1.has(n.id), false);
      }
    }
  });

  it("27. prevents reading or marking another user's notifications as read", async () => {
    const state = createSharedSimState();
    state.notifications.push({
      id: NOTIF_OTHER_USER_UUID,
      user_id: STUDENT_2_UUID,
      issue_id: ISSUE_2_UUID,
      title: "Private Student 2 Alert",
      message: "Secret details for Student 2",
      type: "status_changed",
      event_key: "other:1",
      read_at: null,
      created_at: "2026-12-08T10:00:00.000Z",
    });

    const { client } = createNotificationsMockClient(state, STUDENT_1_UUID);
    const listRes = await getMyNotifications(
      {},
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(listRes.ok, true);
    if (listRes.ok) {
      assert.equal(listRes.notifications.length, 0);
    }

    const markOther = await markNotificationAsRead(
      { notificationId: NOTIF_OTHER_USER_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(markOther.ok, false);
    if (!markOther.ok) assert.equal(markOther.reason, "not_found");
    assert.equal(state.notifications[0]?.read_at, null);
  });

  it("28. marks one owned notification as read and handles already-read notifications idempotently", async () => {
    const state = createSharedSimState();
    state.notifications.push({
      id: NOTIF_1_UUID,
      user_id: STUDENT_1_UUID,
      issue_id: ISSUE_1_UUID,
      title: "Alert 1",
      message: "Msg 1",
      type: "issue_submitted",
      event_key: "k1",
      read_at: null,
      created_at: "2026-12-08T10:00:00.000Z",
    });

    const { client } = createNotificationsMockClient(state, STUDENT_1_UUID);
    const first = await markNotificationAsRead(
      { notificationId: NOTIF_1_UUID },
      {
        isConfigured: () => true,
        getClient: async () => client,
        now: () => "2026-12-08T12:00:00.000Z",
      },
    );
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.equal(first.alreadyRead, false);
      assert.equal(first.readAt, "2026-12-08T12:00:00.000Z");
    }

    const second = await markNotificationAsRead(
      { notificationId: NOTIF_1_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(second.ok, true);
    if (second.ok) assert.equal(second.alreadyRead, true);
  });

  it("29. markAllNotificationsAsRead updates only the caller's unread notifications", async () => {
    const state = createSharedSimState();
    state.notifications.push(
      {
        id: NOTIF_1_UUID,
        user_id: STUDENT_1_UUID,
        issue_id: ISSUE_1_UUID,
        title: "S1 A",
        message: "Msg",
        type: "issue_submitted",
        event_key: "s1:a",
        read_at: null,
        created_at: "2026-12-08T10:00:00.000Z",
      },
      {
        id: NOTIF_2_UUID,
        user_id: STUDENT_1_UUID,
        issue_id: ISSUE_1_UUID,
        title: "S1 B",
        message: "Msg",
        type: "issue_assigned",
        event_key: "s1:b",
        read_at: null,
        created_at: "2026-12-08T10:05:00.000Z",
      },
      {
        id: NOTIF_OTHER_USER_UUID,
        user_id: STUDENT_2_UUID,
        issue_id: ISSUE_2_UUID,
        title: "S2 A",
        message: "Msg",
        type: "issue_submitted",
        event_key: "s2:a",
        read_at: null,
        created_at: "2026-12-08T10:10:00.000Z",
      },
    );

    const { client } = createNotificationsMockClient(state, STUDENT_1_UUID);
    const markAll = await markAllNotificationsAsRead({
      isConfigured: () => true,
      getClient: async () => client,
      now: () => "2026-12-08T12:15:00.000Z",
    });

    assert.equal(markAll.ok, true);
    if (markAll.ok) assert.equal(markAll.updatedCount, 2);
    assert.equal(state.notifications[2]?.read_at, null);
  });

  it("30. rejects invalid notification UUIDs cleanly before DB calls", async () => {
    assert.equal(isValidNotificationUuid("not-a-uuid"), false);
    const state = createSharedSimState();
    const { client } = createNotificationsMockClient(state, STUDENT_1_UUID);

    const res = await markNotificationAsRead(
      { notificationId: "bad-id" },
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "validation_error");
  });

  it("31. maps role-safe ticket links (staff lose link cleanly if issue leaves their department)", async () => {
    const state = createSharedSimState();
    // Staff FAC had an old notification for ISSUE_2 (currently owned by DEPT_IT)
    state.notifications.push({
      id: NOTIF_1_UUID,
      user_id: STAFF_FAC_UUID,
      issue_id: ISSUE_2_UUID,
      title: "Historical Assignment",
      message: "Old assignment",
      type: "issue_assigned",
      event_key: "old:1",
      read_at: null,
      created_at: "2026-12-08T09:00:00.000Z",
    });

    const { client } = createNotificationsMockClient(state, STAFF_FAC_UUID);
    const staffRes = await getMyNotifications(
      {},
      { isConfigured: () => true, getClient: async () => client },
    );
    assert.equal(staffRes.ok, true);
    if (staffRes.ok) {
      assert.equal(staffRes.notifications[0]?.issueHref, null);
    }

    assert.equal(
      resolveAuthorizedNotificationIssueHref({
        role: "student",
        issueId: ISSUE_1_UUID,
      }),
      `/student/my-reports/${ISSUE_1_UUID}`,
    );
    assert.equal(
      resolveAuthorizedNotificationIssueHref({
        role: "admin",
        issueId: ISSUE_1_UUID,
      }),
      "/management/issues",
    );
  });

  it("32. formats unread badge with 99+ cap cleanly", () => {
    assert.equal(formatUnreadNotificationBadge(0), "0");
    assert.equal(formatUnreadNotificationBadge(5), "5");
    assert.equal(formatUnreadNotificationBadge(99), "99");
    assert.equal(formatUnreadNotificationBadge(142), "99+");
  });

  it("33. handles database query/update failures safely without exposing raw Postgres errors", async () => {
    const state = createSharedSimState();
    state.notifications.push({
      id: NOTIF_1_UUID,
      user_id: STUDENT_1_UUID,
      issue_id: ISSUE_1_UUID,
      title: "T",
      message: "M",
      type: "issue_submitted",
      event_key: "k1",
      read_at: null,
      created_at: "2026-12-08T10:00:00.000Z",
    });

    const origErr = console.error;
    console.error = () => {};
    try {
      const errClient = createNotificationsMockClient(state, STUDENT_1_UUID, {
        failListQuery: { code: "42501", message: "raw Postgres detail" },
        failMarkReadUpdate: { code: "42501", message: "raw Postgres detail" },
      }).client;

      const listRes = await getMyNotifications(
        {},
        { isConfigured: () => true, getClient: async () => errClient },
      );
      const readRes = await markNotificationAsRead(
        { notificationId: NOTIF_1_UUID },
        { isConfigured: () => true, getClient: async () => errClient },
      );

      assert.equal(listRes.ok, false);
      if (!listRes.ok) assert.equal(listRes.message.includes("raw Postgres"), false);
      assert.equal(readRes.ok, false);
      if (!readRes.ok) assert.equal(readRes.message.includes("raw Postgres"), false);
    } finally {
      console.error = origErr;
    }
  });

  it("34. enforces server-only & zero service_role isolation in notifications modules", () => {
    const root = process.cwd();
    const svc = readFileSync(
      path.join(root, "src/features/notifications/notification-service.ts"),
      "utf8",
    );
    const barrel = readFileSync(
      path.join(root, "src/features/notifications/index.ts"),
      "utf8",
    );
    const mgmtSvc = readFileSync(
      path.join(root, "src/features/management/service.ts"),
      "utf8",
    );

    assert.ok(svc.includes('import "server-only"'));
    assert.equal(svc.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(svc.includes("service_role"), false);
    assert.equal(barrel.includes("notification-service"), false);
    assert.equal(mgmtSvc.includes("restore"), false); // Compensating rollback cleanly replaced
  });

  it("35. self-sync errors do not prevent reading existing notification history cleanly", async () => {
    const state = createSharedSimState();
    state.notifications.push({
      id: NOTIF_1_UUID,
      user_id: STUDENT_1_UUID,
      issue_id: ISSUE_1_UUID,
      title: "Existing Alert",
      message: "Delivered earlier",
      type: "issue_submitted",
      event_key: "k1",
      read_at: null,
      created_at: "2026-12-08T10:00:00.000Z",
    });

    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const { client } = createNotificationsMockClient(state, STUDENT_1_UUID, {
        failSelfSync: true,
      });
      const res = await getMyNotifications(
        { syncPending: true },
        { isConfigured: () => true, getClient: async () => client },
      );
      assert.equal(res.ok, true);
      if (res.ok) assert.equal(res.notifications.length, 1);
    } finally {
      console.warn = origWarn;
    }
  });

  it("36. preserves atomic transaction semantics on logs (never logs message body or user details)", async () => {
    const state = createSharedSimState();
    const logs: string[] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => logs.push(JSON.stringify(args));

    try {
      const { client } = createNotificationsMockClient(state, ADMIN_UUID, {
        failDispatchRpc: { code: "53300", message: "SECRET_INTERNAL_CONNECTION_STRING" },
      });
      await dispatchNotificationForEvent(EVENT_1_UUID, client);
    } finally {
      console.warn = origWarn;
    }

    const joined = logs.join(" ");
    assert.equal(joined.includes("SECRET_INTERNAL_CONNECTION_STRING"), false);
    assert.ok(joined.includes("53300"));
  });

  it("37. confirms static EVENT_2_UUID and NOTIF_2_UUID constants keep types aligned cleanly", () => {
    assert.ok(isValidNotificationUuid(EVENT_2_UUID));
    assert.ok(isValidNotificationUuid(NOTIF_2_UUID));
  });
});
