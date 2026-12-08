import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getManagementAnalyticsData } from "@/features/management/analytics-service";
import { askManagementCopilot } from "@/features/management/copilot-service";
import {
  applyIssuePriorityRecommendation,
  assignIssueDepartment,
  detectDuplicateIssues,
  getManagementWorkspaceData,
  recommendIssueDepartment,
  updateIssueStatus,
} from "@/features/management/service";
import {
  getMyNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from "@/features/notifications/notification-service";
import {
  getStudentTicketDetail,
  getStudentTickets,
  submitStudentComplaint,
} from "@/features/student/service";
import {
  buildLoginPath,
  isAllowedRouteForRole,
  isProtectedRoute,
} from "@/lib/auth/redirects";
import {
  DATABASE_ISSUE_PRIORITIES,
  DATABASE_ISSUE_STATUSES,
  DATABASE_NOTIFICATION_TYPES,
  DATABASE_USER_ROLES,
  type Database,
  type DatabaseIssuePriority,
  type DatabaseIssueStatus,
  type DatabaseNotificationType,
  type DatabaseUserRole,
} from "@/types/database";

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF_IT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-111111111111";
const STAFF_FAC_ID = "bbbbbbbb-bbbb-4bbb-8bbb-222222222222";
const STUDENT_1_ID = "cccccccc-cccc-4ccc-8ccc-111111111111";
const STUDENT_2_ID = "cccccccc-cccc-4ccc-8ccc-222222222222";
const DEPT_IT_ID = "dddddddd-dddd-4ddd-8ddd-111111111111";
const DEPT_FAC_ID = "dddddddd-dddd-4ddd-8ddd-222222222222";
const DEPT_INACTIVE_ID = "dddddddd-dddd-4ddd-8ddd-999999999999";
const ISSUE_1_ID = "11111111-1111-4111-8111-111111111111";
const ISSUE_2_ID = "22222222-2222-4222-8222-222222222222";
const EVENT_1_ID = "33333333-3333-4333-8333-111111111111";
const EVENT_2_ID = "33333333-3333-4333-8333-222222222222";
const EVENT_3_ID = "33333333-3333-4333-8333-333333333333";

interface SimProfile {
  id: string;
  full_name: string;
  role: DatabaseUserRole;
  department_id: string | null;
}

interface SimDept {
  id: string;
  name: string;
  code: string;
  description: string | null;
  is_active: boolean;
}

interface SimIssue {
  id: string;
  ticket_number: string;
  reporter_id: string;
  department_id: string | null;
  title: string;
  description: string;
  category: string;
  location: string;
  priority: DatabaseIssuePriority;
  status: DatabaseIssueStatus;
  affected_count: number;
  duplicate_of: string | null;
  ai_analysis: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

interface SimUpdate {
  id: string;
  issue_id: string;
  actor_id: string | null;
  previous_status: DatabaseIssueStatus | null;
  new_status: DatabaseIssueStatus | null;
  description: string | null;
  issue_event_id: string | null;
  created_at: string;
}

interface SimEvent {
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

interface SimOutbox {
  id: string;
  event_id: string;
  recipient_id: string;
  notification_type: DatabaseNotificationType;
  title: string;
  message: string;
  event_key: string;
  status: "pending" | "delivered" | "failed";
  attempt_count: number;
}

interface SimNotification {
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

class IntegratedWorld {
  profiles: SimProfile[] = [
    { id: ADMIN_ID, full_name: "Dr. Meera Admin", role: "admin", department_id: null },
    { id: STAFF_IT_ID, full_name: "Rohan IT", role: "department_staff", department_id: DEPT_IT_ID },
    { id: STAFF_FAC_ID, full_name: "Kavya Facilities", role: "department_staff", department_id: DEPT_FAC_ID },
    { id: STUDENT_1_ID, full_name: "Aarav Student", role: "student", department_id: null },
    { id: STUDENT_2_ID, full_name: "Neha Peer", role: "student", department_id: null },
  ];

  departments: SimDept[] = [
    { id: DEPT_IT_ID, name: "IT & Networks", code: "IT", description: "Campus Wi-Fi and AV", is_active: true },
    { id: DEPT_FAC_ID, name: "Facilities", code: "FAC", description: "Buildings and utilities", is_active: true },
    { id: DEPT_INACTIVE_ID, name: "Legacy Print", code: "OLD", description: "Retired", is_active: false },
  ];

  issues: SimIssue[] = [];
  updates: SimUpdate[] = [];
  events: SimEvent[] = [];
  outbox: SimOutbox[] = [];
  notifications: SimNotification[] = [];
  private seq = 1;
  failNextDispatch = false;

  private nextEventUuid(): string {
    if (this.seq === 1) {
      this.seq++;
      return EVENT_1_ID;
    }
    if (this.seq === 2) {
      this.seq++;
      return EVENT_2_ID;
    }
    if (this.seq === 3) {
      this.seq++;
      return EVENT_3_ID;
    }
    const suffix = String(this.seq++).padStart(12, "0");
    return `33333333-3333-4333-8333-${suffix}`;
  }

  private deliverOutboxRow(row: SimOutbox, issueId: string): boolean {
    if (this.failNextDispatch) {
      row.status = "failed";
      row.attempt_count += 1;
      return false;
    }
    const dup = this.notifications.some(
      (n) => n.user_id === row.recipient_id && n.event_key === row.event_key,
    );
    if (!dup) {
      this.notifications.push({
        id: `44444444-4444-4444-8444-${String(this.notifications.length + 1).padStart(12, "0")}`,
        user_id: row.recipient_id,
        issue_id: issueId,
        title: row.title,
        message: row.message,
        type: row.notification_type,
        event_key: row.event_key,
        read_at: null,
        created_at: new Date(Date.UTC(2026, 11, 8, 12, this.notifications.length, 0)).toISOString(),
      });
    }
    row.status = "delivered";
    row.attempt_count += 1;
    return true;
  }

  asClient(callerId: string | null): SupabaseClient<Database> {
    const callerProfile = callerId
      ? this.profiles.find((p) => p.id === callerId) ?? null
      : null;

    const visibleIssues = (): SimIssue[] => {
      if (!callerProfile) return [];
      if (callerProfile.role === "admin") return [...this.issues];
      if (callerProfile.role === "student") {
        return this.issues.filter((i) => i.reporter_id === callerProfile.id);
      }
      if (callerProfile.role === "department_staff" && callerProfile.department_id) {
        return this.issues.filter((i) => i.department_id === callerProfile.department_id);
      }
      return [];
    };

    function applyFilters(rows: Record<string, unknown>[], filters: Array<{ op: string; col: string; val: unknown }>) {
      return rows.filter((row) =>
        filters.every((f) => {
          if (f.op === "eq") return row[f.col] === f.val;
          if (f.op === "neq") return row[f.col] !== f.val;
          if (f.op === "is") return row[f.col] === f.val;
          if (f.op === "gte") return String(row[f.col] ?? "") >= String(f.val);
          if (f.op === "lte") return String(row[f.col] ?? "") <= String(f.val);
          if (f.op === "in") return (f.val as unknown[]).includes(row[f.col]);
          return true;
        }),
      );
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
      from: (table: string) => {
        const filters: Array<{ op: string; col: string; val: unknown }> = [];
        let rangeWindow: [number, number] | null = null;
        let maxLimit: number | null = null;
        let selectOpts: { head?: boolean; count?: string } | undefined;

        const baseRows = (): Record<string, unknown>[] => {
          if (table === "profiles") {
            return (
              callerProfile?.role === "admin"
                ? this.profiles
                : this.profiles.filter((p) => p.id === callerId)
            ) as unknown as Record<string, unknown>[];
          }
          if (table === "departments") {
            return (callerProfile ? this.departments : []) as unknown as Record<string, unknown>[];
          }
          if (table === "issues") {
            return visibleIssues() as unknown as Record<string, unknown>[];
          }
          if (table === "issue_updates") {
            const allowedIds = new Set(visibleIssues().map((i) => i.id));
            return this.updates.filter((u) => allowedIds.has(u.issue_id)) as unknown as Record<string, unknown>[];
          }
          if (table === "issue_events") {
            return (
              callerProfile?.role === "admin"
                ? this.events
                : this.events.filter((e) => e.actor_id === callerId)
            ) as unknown as Record<string, unknown>[];
          }
          if (table === "notifications") {
            return (
              callerProfile
                ? this.notifications.filter((n) => n.user_id === callerProfile.id)
                : []
            ) as unknown as Record<string, unknown>[];
          }
          return [];
        };

        const runSelect = () => {
          let rows = applyFilters(baseRows(), filters);
          rows = rows.sort((a, b) =>
            String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")),
          );
          if (selectOpts?.head) {
            return { data: null, count: rows.length, error: null };
          }
          if (rangeWindow) {
            rows = rows.slice(rangeWindow[0], rangeWindow[1] + 1);
          } else if (maxLimit !== null) {
            rows = rows.slice(0, maxLimit);
          }
          return { data: rows, count: rows.length, error: null };
        };

        const builder: Record<string, unknown> = {
          select(_cols?: string, opts?: { head?: boolean; count?: string }) {
            selectOpts = opts;
            return builder;
          },
          eq(col: string, val: unknown) {
            filters.push({ op: "eq", col, val });
            return builder;
          },
          neq(col: string, val: unknown) {
            filters.push({ op: "neq", col, val });
            return builder;
          },
          is(col: string, val: unknown) {
            filters.push({ op: "is", col, val });
            return builder;
          },
          gte(col: string, val: unknown) {
            filters.push({ op: "gte", col, val });
            return builder;
          },
          lte(col: string, val: unknown) {
            filters.push({ op: "lte", col, val });
            return builder;
          },
          in(col: string, val: unknown[]) {
            filters.push({ op: "in", col, val });
            return builder;
          },
          order() {
            return builder;
          },
          range(from: number, to: number) {
            rangeWindow = [from, to];
            return builder;
          },
          limit(n: number) {
            maxLimit = n;
            return builder;
          },
          async maybeSingle() {
            const res = runSelect();
            return { data: (res.data?.[0] as unknown) ?? null, error: null };
          },
          async single() {
            const res = runSelect();
            return { data: (res.data?.[0] as unknown) ?? null, error: null };
          },
          then(resolve: (v: unknown) => void) {
            resolve(runSelect());
          },
          insert: (payload: Record<string, unknown>) => {
            return {
              select: () => {
                return {
                  single: async () => {
                    if (table !== "issues" || callerProfile?.role !== "student") {
                      return { data: null, error: { code: "42501", message: "Forbidden" } };
                    }
                    const issueId = this.issues.length === 0 ? ISSUE_1_ID : ISSUE_2_ID;
                    const created: SimIssue = {
                      id: issueId,
                      ticket_number: `CP-2026-0000${this.issues.length + 1}`,
                      reporter_id: callerProfile.id,
                      department_id: null,
                      title: String(payload.title),
                      description: String(payload.description),
                      category: String(payload.category),
                      location: String(payload.location),
                      priority: "medium",
                      status: "submitted",
                      affected_count: Number(payload.affected_count ?? 1),
                      duplicate_of: null,
                      ai_analysis: null,
                      created_at: new Date().toISOString(),
                      updated_at: new Date().toISOString(),
                      resolved_at: null,
                    };
                    this.issues.push(created);

                    const eventId = this.nextEventUuid();
                    this.events.push({
                      id: eventId,
                      issue_id: created.id,
                      event_kind: "submitted",
                      actor_id: callerProfile.id,
                      actor_role_at_event: "student",
                      ticket_number: created.ticket_number,
                      target_reporter_id: created.reporter_id,
                      previous_department_id: null,
                      new_department_id: null,
                      previous_status: null,
                      new_status: "submitted",
                      created_at: created.created_at,
                    });
                    this.outbox.push({
                      id: `outbox-${eventId}-reporter`,
                      event_id: eventId,
                      recipient_id: created.reporter_id,
                      notification_type: "issue_submitted",
                      title: `Complaint Submitted (${created.ticket_number})`,
                      message: `Your complaint ${created.ticket_number} has been submitted.`,
                      event_key: `issue_submitted:${eventId}`,
                      status: "pending",
                      attempt_count: 0,
                    });
                    return { data: created, error: null };
                  },
                };
              },
            };
          },
          update: (patch: Record<string, unknown>) => {
            const updateFilters: Array<{ op: string; col: string; val: unknown }> = [];
            const updateBuilder: Record<string, unknown> = {
              eq(col: string, val: unknown) {
                updateFilters.push({ op: "eq", col, val });
                return updateBuilder;
              },
              is(col: string, val: unknown) {
                updateFilters.push({ op: "is", col, val });
                return updateBuilder;
              },
              select() {
                return updateBuilder;
              },
              async maybeSingle() {
                const res = updateExec();
                return { data: res.data[0] ?? null, error: res.error };
              },
              async single() {
                const res = updateExec();
                return { data: res.data[0] ?? null, error: res.error };
              },
              then(resolve: (v: unknown) => void) {
                resolve(updateExec());
              },
            };

            const updateExec = () => {
              if (table === "notifications") {
                if (!callerProfile) return { data: [], error: { code: "42501" } };
                const matched = applyFilters(
                  this.notifications.filter((n) => n.user_id === callerProfile.id) as unknown as Record<string, unknown>[],
                  updateFilters,
                ) as unknown as SimNotification[];
                for (const item of matched) {
                  item.read_at = String(patch.read_at ?? new Date().toISOString());
                }
                return { data: matched, error: null };
              }
              if (table === "issues") {
                if (callerProfile?.role !== "admin") {
                  return { data: [], error: { code: "42501" } };
                }
                const matched = applyFilters(
                  this.issues as unknown as Record<string, unknown>[],
                  updateFilters,
                ) as unknown as SimIssue[];
                for (const item of matched) {
                  if (typeof patch.priority === "string") {
                    item.priority = patch.priority as DatabaseIssuePriority;
                  }
                }
                return { data: matched, error: null };
              }
              return { data: [], error: { code: "42501" } };
            };

            return updateBuilder;
          },
        };
        return builder;
      },
      rpc: async (fnName: string, args?: Record<string, unknown>) => {
        if (!callerProfile) {
          return { data: null, error: { code: "42501", message: "Auth required" } };
        }
        if (fnName === "assign_issue_department_atomic") {
          if (callerProfile.role !== "admin") {
            return { data: null, error: { code: "42501", message: "Admin only" } };
          }
          const dept = this.departments.find((d) => d.id === args?.p_department_id);
          if (!dept || !dept.is_active) {
            return { data: [{ outcome: "invalid_department" }], error: null };
          }
          const issue = this.issues.find((i) => i.id === args?.p_issue_id);
          if (!issue) {
            return { data: [{ outcome: "not_found" }], error: null };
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
                reassigned: false,
                event_id: null,
              }],
              error: null,
            };
          }
          const prevDept = issue.department_id;
          issue.department_id = dept.id;
          const eventId = this.nextEventUuid();
          this.events.push({
            id: eventId,
            issue_id: issue.id,
            event_kind: prevDept ? "reassigned" : "assigned",
            actor_id: callerProfile.id,
            actor_role_at_event: callerProfile.role,
            ticket_number: issue.ticket_number,
            target_reporter_id: issue.reporter_id,
            previous_department_id: prevDept,
            new_department_id: dept.id,
            previous_status: issue.status,
            new_status: issue.status,
            created_at: new Date().toISOString(),
          });
          this.outbox.push({
            id: `outbox-${eventId}-reporter`,
            event_id: eventId,
            recipient_id: issue.reporter_id,
            notification_type: "issue_assigned",
            title: `Department Assigned (${issue.ticket_number})`,
            message: `Assigned to ${dept.name}.`,
            event_key: `issue_assigned_reporter:${eventId}`,
            status: "pending",
            attempt_count: 0,
          });
          for (const staff of this.profiles.filter(
            (p) => p.role === "department_staff" && p.department_id === dept.id && p.id !== issue.reporter_id,
          )) {
            this.outbox.push({
              id: `outbox-${eventId}-${staff.id}`,
              event_id: eventId,
              recipient_id: staff.id,
              notification_type: "issue_assigned",
              title: `New Department Assignment (${issue.ticket_number})`,
              message: `Ticket ${issue.ticket_number} assigned to ${dept.name}.`,
              event_key: `issue_assigned_staff:${eventId}`,
              status: "pending",
              attempt_count: 0,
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
              reassigned: prevDept !== null,
              event_id: eventId,
            }],
            error: null,
          };
        }
        if (fnName === "transition_issue_status_atomic") {
          const issue = this.issues.find((i) => i.id === args?.p_issue_id);
          if (!issue) return { data: [{ outcome: "not_found" }], error: null };
          if (
            callerProfile.role === "department_staff" &&
            issue.department_id !== callerProfile.department_id
          ) {
            return { data: null, error: { code: "42501", message: "Outside department" } };
          }
          if (issue.status !== args?.p_expected_status) {
            return { data: [{ outcome: "status_conflict", issue_id: issue.id }], error: null };
          }
          const prevStatus = issue.status;
          const nextStatus = args?.p_target_status as DatabaseIssueStatus;
          issue.status = nextStatus;
          if (nextStatus === "resolved") {
            issue.resolved_at = new Date().toISOString();
          }
          const eventId = this.nextEventUuid();
          this.events.push({
            id: eventId,
            issue_id: issue.id,
            event_kind:
              nextStatus === "resolved"
                ? "resolved"
                : nextStatus === "rejected"
                  ? "rejected"
                  : "status_changed",
            actor_id: callerProfile.id,
            actor_role_at_event: callerProfile.role,
            ticket_number: issue.ticket_number,
            target_reporter_id: issue.reporter_id,
            previous_department_id: issue.department_id,
            new_department_id: issue.department_id,
            previous_status: prevStatus,
            new_status: nextStatus,
            created_at: new Date().toISOString(),
          });
          const updateId = `upd-${eventId}`;
          this.updates.push({
            id: updateId,
            issue_id: issue.id,
            actor_id: callerProfile.id,
            previous_status: prevStatus,
            new_status: nextStatus,
            description: String(args?.p_description ?? ""),
            issue_event_id: eventId,
            created_at: new Date().toISOString(),
          });
          this.outbox.push({
            id: `outbox-${eventId}-reporter`,
            event_id: eventId,
            recipient_id: issue.reporter_id,
            notification_type: nextStatus === "resolved" ? "issue_resolved" : "status_changed",
            title: nextStatus === "resolved" ? `Complaint Resolved (${issue.ticket_number})` : `Status Updated (${issue.ticket_number})`,
            message: `Ticket ${issue.ticket_number} transitioned to ${nextStatus}.`,
            event_key: `${nextStatus === "resolved" ? "resolved" : nextStatus === "rejected" ? "rejected" : "status_changed"}:${eventId}`,
            status: "pending",
            attempt_count: 0,
          });
          return {
            data: [{
              outcome: "updated",
              issue_id: issue.id,
              ticket_number: issue.ticket_number,
              department_id: issue.department_id,
              previous_status: prevStatus,
              new_status: nextStatus,
              priority: issue.priority,
              resolved_at: issue.resolved_at,
              updated_at: issue.updated_at,
              update_id: updateId,
              update_created_at: new Date().toISOString(),
              event_id: eventId,
            }],
            error: null,
          };
        }
        if (fnName === "dispatch_complaint_notifications") {
          if (this.failNextDispatch) {
            return { data: null, error: { code: "53300", message: "Simulated dispatch error" } };
          }
          const ev = this.events.find((e) => e.id === args?.p_event_id);
          if (!ev) return { data: null, error: { code: "42501" } };
          if (
            callerProfile.role !== "admin" &&
            !(ev.actor_id === callerProfile.id && ev.actor_role_at_event === callerProfile.role)
          ) {
            return { data: null, error: { code: "42501" } };
          }
          if (["status_changed", "resolved", "rejected"].includes(ev.event_kind)) {
            const linked = this.updates.some((u) => u.issue_event_id === ev.id);
            if (!linked) return { data: null, error: { code: "42501" } };
          }
          let count = 0;
          for (const row of this.outbox.filter((o) => o.event_id === ev.id && o.status !== "delivered")) {
            if (this.deliverOutboxRow(row, ev.issue_id)) count++;
          }
          return { data: count, error: null };
        }
        if (fnName === "sync_my_pending_notifications") {
          let count = 0;
          for (const row of this.outbox.filter((o) => o.recipient_id === callerProfile.id && o.status !== "delivered")) {
            const ev = this.events.find((e) => e.id === row.event_id);
            if (ev && this.deliverOutboxRow(row, ev.issue_id)) count++;
          }
          return { data: count, error: null };
        }
        return { data: null, error: { code: "42883", message: `Unknown RPC ${fnName}` } };
      },
    };

    return client as unknown as SupabaseClient<Database>;
  }
}

describe("Milestone 6.3 — Full System Integration & End-to-End Validation", () => {
  it("integrates student submission (with AI failure isolation), admin triage/AI advisory/priority/assignment, staff resolution, notifications, analytics, and copilot across roles", async () => {
    const world = new IntegratedWorld();

    // 1. Route & redirect integration check for protected /notifications deep-link
    assert.equal(isProtectedRoute("/notifications"), true);
    assert.equal(
      buildLoginPath({ reason: "auth_required", redirectTo: "/notifications" }),
      "/login?reason=auth_required&redirectTo=%2Fnotifications",
    );
    assert.equal(isAllowedRouteForRole("/management/analytics", "student"), false);
    assert.equal(isAllowedRouteForRole("/student/report", "department_staff"), false);

    // 2. Student submits complaint while AI classification fails gracefully
    const submission = await submitStudentComplaint(
      {
        title: "Main Lecture Hall electrical sparking near projector",
        description:
          "There is visible sparking near the projector power socket inside Main Lecture Hall Room 204 affecting the class.",
        category: "Electricity",
        location: "Main Lecture Hall Room 204",
        affectedCount: "80",
      },
      {
        isConfigured: () => true,
        getClient: async () => world.asClient(STUDENT_1_ID),
        classifyComplaint: async () => ({
          status: "unavailable",
          reason: "timeout",
          message: "Timed out",
        }),
      },
    );
    assert.equal(submission.ok, true);
    assert.ok(submission.issue);
    assert.equal(submission.aiClassification?.availability, "unavailable");

    // 3. Student sees ticket in history + receives submission notification
    const studentList = await getStudentTickets({
      isConfigured: () => true,
      getClient: async () => world.asClient(STUDENT_1_ID),
    });
    assert.equal(studentList.ok, true);
    assert.equal(studentList.tickets.length, 1);

    const studentNotifsInitial = await getMyNotifications(
      {},
      { isConfigured: () => true, getClient: async () => world.asClient(STUDENT_1_ID) },
    );
    assert.equal(studentNotifsInitial.ok, true);
    if (studentNotifsInitial.ok) {
      assert.equal(studentNotifsInitial.unreadCount, 1);
      assert.equal(studentNotifsInitial.notifications[0]?.type, "issue_submitted");
      assert.equal(
        studentNotifsInitial.notifications[0]?.issueHref,
        `/student/my-reports/${ISSUE_1_ID}`,
      );
    }

    // 4. Another student cannot read Student 1's ticket or mark Student 1's notification
    const otherStudentTicket = await getStudentTicketDetail(ISSUE_1_ID, {
      isConfigured: () => true,
      getClient: async () => world.asClient(STUDENT_2_ID),
    });
    assert.equal(otherStudentTicket.ok, false);
    if (studentNotifsInitial.ok) {
      const crossMark = await markNotificationAsRead(
        { notificationId: studentNotifsInitial.notifications[0]!.id },
        { isConfigured: () => true, getClient: async () => world.asClient(STUDENT_2_ID) },
      );
      assert.equal(crossMark.ok, false);
    }

    // 5. Advisory Dept Recommendation & Duplicate Detection remain non-mutating
    const deptRec = await recommendIssueDepartment(
      { issueId: ISSUE_1_ID },
      {
        isConfigured: () => true,
        getClient: async () => world.asClient(ADMIN_ID),
        recommendDepartment: async ({ candidates }) => {
          // Inactive department is never included in candidates
          assert.equal(candidates.some((c) => c.id === DEPT_INACTIVE_ID), false);
          return {
            status: "recommended",
            recommendation: {
              type: "department_recommendation",
              recommended_department_id: DEPT_IT_ID,
              confidence: 0.89,
              explanation: "AV & projector wiring issue belongs to IT & Networks.",
              status: "recommended",
              model: "mock-gemini",
              recommended_at: new Date().toISOString(),
            },
          };
        },
      },
    );
    assert.equal(deptRec.ok, true);
    assert.equal(world.issues[0]?.department_id, null);

    const dupCheck = await detectDuplicateIssues(
      { issueId: ISSUE_1_ID },
      {
        isConfigured: () => true,
        getClient: async () => world.asClient(ADMIN_ID),
        detectDuplicates: async () => ({
          status: "unavailable",
          reason: "no_candidates",
          message: "No eligible recent complaints",
        }),
      },
    );
    assert.equal(dupCheck.ok, true);
    assert.equal(world.issues[0]?.duplicate_of, null);

    // 6. Priority Engine calculates deterministically & applies strictly issues.priority
    const prioApply = await applyIssuePriorityRecommendation(
      { issueId: ISSUE_1_ID },
      { isConfigured: () => true, getClient: async () => world.asClient(ADMIN_ID) },
    );
    assert.equal(prioApply.ok, true);
    if (prioApply.ok) {
      assert.equal(prioApply.priority, "high");
    }

    // 7. Admin assigns active IT department -> IT staff & reporter both get notifications
    const assignRes = await assignIssueDepartment(
      { issueId: ISSUE_1_ID, departmentId: DEPT_IT_ID },
      { isConfigured: () => true, getClient: async () => world.asClient(ADMIN_ID) },
    );
    assert.equal(assignRes.ok, true);

    const itStaffNotifs = await getMyNotifications(
      {},
      { isConfigured: () => true, getClient: async () => world.asClient(STAFF_IT_ID) },
    );
    assert.equal(itStaffNotifs.ok, true);
    if (itStaffNotifs.ok) {
      assert.equal(itStaffNotifs.unreadCount, 1);
      assert.equal(itStaffNotifs.notifications[0]?.issueHref, "/management/issues");
    }

    // Facilities staff cannot see or update IT issue
    const facWorkspace = await getManagementWorkspaceData({
      isConfigured: () => true,
      getClient: async () => world.asClient(STAFF_FAC_ID),
    });
    assert.equal(facWorkspace.ok, true);
    if (facWorkspace.ok) {
      assert.equal(facWorkspace.issues.length, 0);
    }

    // 8. IT staff advances workflow submitted -> under_review -> in_progress -> resolved
    const step1 = await updateIssueStatus(
      { issueId: ISSUE_1_ID, targetStatus: "under_review", note: "IT technician inspecting." },
      { isConfigured: () => true, getClient: async () => world.asClient(STAFF_IT_ID) },
    );
    assert.equal(step1.ok, true);

    const step2 = await updateIssueStatus(
      { issueId: ISSUE_1_ID, targetStatus: "in_progress", note: "Replacing damaged wall socket." },
      { isConfigured: () => true, getClient: async () => world.asClient(STAFF_IT_ID) },
    );
    assert.equal(step2.ok, true);

    // Secondary dispatch failure does NOT roll back resolution
    world.failNextDispatch = true;
    const step3 = await updateIssueStatus(
      {
        issueId: ISSUE_1_ID,
        targetStatus: "resolved",
        note: "Replaced projector breaker and tested AV unit safely.",
      },
      { isConfigured: () => true, getClient: async () => world.asClient(STAFF_IT_ID) },
    );
    assert.equal(step3.ok, true);
    if (step3.ok) {
      assert.equal(step3.newStatus, "resolved");
      assert.ok(step3.notificationWarning);
    }

    // Student self-sync delivers missed resolution notification when client loads notifications
    world.failNextDispatch = false;
    const studentNotifsAfterResolve = await getMyNotifications(
      {},
      { isConfigured: () => true, getClient: async () => world.asClient(STUDENT_1_ID) },
    );
    assert.equal(studentNotifsAfterResolve.ok, true);
    if (studentNotifsAfterResolve.ok) {
      assert.equal(studentNotifsAfterResolve.unreadCount, 5);
      assert.equal(
        studentNotifsAfterResolve.notifications[0]?.type,
        "issue_resolved",
      );
    }

    // Mark all read sets unread count to 0 cleanly
    const markAll = await markAllNotificationsAsRead({
      isConfigured: () => true,
      getClient: async () => world.asClient(STUDENT_1_ID),
    });
    assert.equal(markAll.ok, true);
    const afterMarkAll = await getMyNotifications(
      {},
      { isConfigured: () => true, getClient: async () => world.asClient(STUDENT_1_ID) },
    );
    assert.equal(afterMarkAll.ok, true);
    if (afterMarkAll.ok) {
      assert.equal(afterMarkAll.unreadCount, 0);
    }

    // 9. Management Analytics reflects real resolved count & isolates departments
    const adminAnalytics = await getManagementAnalyticsData(
      { dateRange: "all" },
      { isConfigured: () => true, getClient: async () => world.asClient(ADMIN_ID) },
    );
    assert.equal(adminAnalytics.ok, true);
    if (adminAnalytics.ok) {
      assert.equal(adminAnalytics.analytics.summary.totalComplaints, 1);
      assert.equal(adminAnalytics.analytics.summary.resolvedComplaints, 1);
      assert.equal(adminAnalytics.analytics.summary.highPriorityComplaints, 1);
    }

    const facAnalytics = await getManagementAnalyticsData(
      { dateRange: "all" },
      { isConfigured: () => true, getClient: async () => world.asClient(STAFF_FAC_ID) },
    );
    assert.equal(facAnalytics.ok, true);
    if (facAnalytics.ok) {
      assert.equal(facAnalytics.analytics.summary.totalComplaints, 0);
    }

    // 10. Copilot blocks staff, runs read-only for admin without complaint titles
    const staffCopilot = await askManagementCopilot(
      { question: "Summarize campus issues" },
      { isConfigured: () => true, getClient: async () => world.asClient(STAFF_IT_ID) },
    );
    assert.equal(staffCopilot.ok, false);

    let receivedPrompt = "";
    const adminCopilot = await askManagementCopilot(
      { question: "Give me a status summary" },
      {
        isConfigured: () => true,
        getClient: async () => world.asClient(ADMIN_ID),
        generateResponse: async (_question, context) => {
          receivedPrompt = JSON.stringify(context);
          return {
            status: "unavailable",
            reason: "missing_api_key",
            message: "No key",
            deterministicFallback: {
              answer: "1 total issue (1 resolved).",
              answerType: "summary",
              keyInsights: ["Resolved: 1"],
              limitations: ["Mocked"],
              model: "deterministic-fallback",
              generatedAt: new Date().toISOString(),
              isBoundedDataset: false,
              isDeterministicFallback: true,
            },
          };
        },
      },
    );
    assert.equal(adminCopilot.ok, true);
    assert.equal(
      receivedPrompt.includes("Main Lecture Hall electrical sparking"),
      false,
    );
  });

  it("verifies database migrations and TypeScript schema enum alignment", () => {
    const initialSql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261207224500_initial_database_schema.sql"),
      "utf8",
    );
    const rlsSql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261208084500_rbac_and_rls_policies.sql"),
      "utf8",
    );
    const aiSql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261208103000_ai_analysis_write_once_helper.sql"),
      "utf8",
    );
    const notifSql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20261208113000_notifications_events_and_outbox.sql"),
      "utf8",
    );

    for (const role of DATABASE_USER_ROLES) {
      assert.match(initialSql, new RegExp(`'${role}'`));
    }
    for (const prio of DATABASE_ISSUE_PRIORITIES) {
      assert.match(initialSql, new RegExp(`'${prio}'`));
    }
    for (const status of DATABASE_ISSUE_STATUSES) {
      assert.match(initialSql, new RegExp(`'${status}'`));
    }
    for (const type of DATABASE_NOTIFICATION_TYPES) {
      assert.match(initialSql, new RegExp(`'${type}'`));
    }

    assert.match(rlsSql, /ENABLE ROW LEVEL SECURITY/);
    assert.match(aiSql, /CREATE OR REPLACE FUNCTION public\.record_initial_issue_ai_analysis/);
    assert.match(notifSql, /CREATE OR REPLACE FUNCTION public\.assign_issue_department_atomic/);
    assert.match(notifSql, /CREATE OR REPLACE FUNCTION public\.transition_issue_status_atomic/);
    assert.match(notifSql, /CREATE OR REPLACE FUNCTION public\.dispatch_complaint_notifications/);
    assert.match(notifSql, /CREATE OR REPLACE FUNCTION public\.sync_my_pending_notifications/);
  });
});
