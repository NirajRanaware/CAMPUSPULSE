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
import { getManagementAnalyticsData } from "@/features/management/analytics-service";
import { computeManagementAnalytics } from "@/lib/analytics/analytics-engine";
import {
  ANALYTICS_PAGE_SIZE,
  type AnalyticsDepartmentInput,
  type AnalyticsIssueInput,
  computeAnalyticsWindowBounds,
  parseAnalyticsDateRange,
  validateAnalyticsReferenceDate,
} from "@/lib/analytics/analytics-schema";

const ADMIN_UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF_IT_UUID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STUDENT_UUID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DEPT_IT_UUID = "dddddddd-dddd-4ddd-8ddd-111111111111";
const DEPT_MAINT_UUID = "dddddddd-dddd-4ddd-8ddd-222222222222";
const NOW_ISO = "2026-12-08T12:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);

function hoursBefore(hours: number, baseMs: number = NOW_MS): string {
  return new Date(baseMs - hours * 3_600_000).toISOString();
}

function daysBefore(days: number, baseMs: number = NOW_MS): string {
  return new Date(baseMs - days * 86_400_000).toISOString();
}

const SAMPLE_DEPARTMENTS: readonly AnalyticsDepartmentInput[] = [
  { id: DEPT_IT_UUID, name: "IT Support", code: "IT", isActive: true },
  {
    id: DEPT_MAINT_UUID,
    name: "Facilities Maintenance",
    code: "MAINT",
    isActive: true,
  },
];

const SAMPLE_ISSUES: readonly AnalyticsIssueInput[] = [
  {
    ticketNumber: "CP-2026-00001",
    category: "Internet / Wi-Fi",
    priority: "critical",
    status: "assigned",
    departmentId: DEPT_IT_UUID,
    createdAt: daysBefore(5),
    resolvedAt: null,
  },
  {
    ticketNumber: "CP-2026-00002",
    category: "Classroom",
    priority: "high",
    status: "in_progress",
    departmentId: DEPT_IT_UUID,
    createdAt: daysBefore(10),
    resolvedAt: null,
  },
  {
    ticketNumber: "CP-2026-00003",
    category: "Water Supply",
    priority: "medium",
    status: "resolved",
    departmentId: DEPT_MAINT_UUID,
    createdAt: daysBefore(12),
    // Resolved 24 hours after creation.
    resolvedAt: daysBefore(11),
  },
  {
    ticketNumber: "CP-2026-00004",
    category: "Safety",
    priority: "critical",
    status: "submitted",
    departmentId: null,
    createdAt: daysBefore(2),
    resolvedAt: null,
  },
  {
    ticketNumber: "CP-2026-00005",
    category: "Legacy Lab Infrastructure",
    priority: "low",
    status: "rejected",
    departmentId: DEPT_MAINT_UUID,
    createdAt: daysBefore(4),
    resolvedAt: null,
  },
  {
    ticketNumber: "CP-2026-00006",
    category: "Hostel Maintenance",
    priority: "high",
    status: "under_review",
    departmentId: DEPT_MAINT_UUID,
    createdAt: daysBefore(20),
    resolvedAt: null,
  },
  {
    ticketNumber: "CP-2026-00007",
    category: "Security",
    priority: "medium",
    status: "resolved",
    departmentId: DEPT_IT_UUID,
    createdAt: daysBefore(40),
    // Resolved 48 hours after creation.
    resolvedAt: daysBefore(38),
  },
  {
    ticketNumber: "CP-2026-00008",
    category: "Electricity",
    priority: "low",
    status: "submitted",
    departmentId: null,
    createdAt: daysBefore(120),
    resolvedAt: null,
  },
];

interface MockDbRow {
  id: string;
  ticket_number: string;
  category: string;
  priority: DatabaseIssuePriority;
  status: DatabaseIssueStatus;
  department_id: string | null;
  created_at: string;
  resolved_at: string | null;
  reporter_id?: string;
  title?: string;
  description?: string;
}

function createAnalyticsMockClient(options: {
  user?: { id: string } | null;
  profile?: {
    id: string;
    full_name: string;
    role: DatabaseUserRole;
    department_id: string | null;
  } | null;
  departments?: Array<{
    id: string;
    name: string;
    code: string;
    is_active: boolean;
  }>;
  issues?: MockDbRow[];
  issuesError?: { code?: string; message: string } | null;
  departmentsError?: { code?: string; message: string } | null;
}) {
  const capture = {
    queriedTables: [] as string[],
    selectedIssueCols: [] as string[],
    deptFilters: [] as Array<{ col: string; val: unknown }>,
    issueEqFilters: [] as Array<{ col: string; val: unknown }>,
    issueGteFilters: [] as Array<{ col: string; val: string }>,
    issueLteFilters: [] as Array<{ col: string; val: string }>,
    issueRanges: [] as Array<[number, number]>,
    mutatedAnyTable: false,
    usedRpc: false,
  };

  const client = {
    auth: {
      async getUser() {
        return { data: { user: options.user ?? null }, error: null };
      },
    },
    async rpc() {
      capture.usedRpc = true;
      return { data: null, error: null };
    },
    from(table: string) {
      capture.queriedTables.push(table);
      const mutateSpy = () => {
        capture.mutatedAnyTable = true;
        throw new Error(`Unexpected DB write on ${table}`);
      };

      if (table === "profiles") {
        return {
          insert: mutateSpy,
          update: mutateSpy,
          delete: mutateSpy,
          upsert: mutateSpy,
          select() {
            return {
              eq(_col: string, id: string) {
                return {
                  async maybeSingle() {
                    if (!options.profile || options.profile.id !== id) {
                      return { data: null, error: null };
                    }
                    return { data: options.profile, error: null };
                  },
                };
              },
            };
          },
        };
      }

      if (table === "departments") {
        return {
          insert: mutateSpy,
          update: mutateSpy,
          delete: mutateSpy,
          upsert: mutateSpy,
          select() {
            let filterDeptId: string | null = null;
            const chain = {
              eq(col: string, val: unknown) {
                capture.deptFilters.push({ col, val });
                if (col === "id" && typeof val === "string") {
                  filterDeptId = val;
                }
                return chain;
              },
              async order() {
                if (options.departmentsError) {
                  return { data: null, error: options.departmentsError };
                }
                const list = (options.departments ?? []).filter(
                  (d) => filterDeptId === null || d.id === filterDeptId,
                );
                return { data: list, error: null };
              },
            };
            return chain;
          },
        };
      }

      if (table === "issues") {
        return {
          insert: mutateSpy,
          update: mutateSpy,
          delete: mutateSpy,
          upsert: mutateSpy,
          select(cols: string) {
            capture.selectedIssueCols.push(cols);
            let filterDeptId: string | null = null;
            let gteCreated: string | null = null;
            let lteCreated: string | null = null;

            const chain = {
              eq(col: string, val: unknown) {
                capture.issueEqFilters.push({ col, val });
                if (col === "department_id" && typeof val === "string") {
                  filterDeptId = val;
                }
                return chain;
              },
              gte(col: string, val: string) {
                capture.issueGteFilters.push({ col, val });
                if (col === "created_at") gteCreated = val;
                return chain;
              },
              lte(col: string, val: string) {
                capture.issueLteFilters.push({ col, val });
                if (col === "created_at") lteCreated = val;
                return chain;
              },
              order() {
                return chain;
              },
              async range(from: number, to: number) {
                capture.issueRanges.push([from, to]);
                if (options.issuesError) {
                  return { data: null, error: options.issuesError };
                }

                const filtered = (options.issues ?? []).filter((row) => {
                  if (
                    filterDeptId !== null &&
                    row.department_id !== filterDeptId
                  ) {
                    return false;
                  }
                  if (gteCreated !== null && row.created_at < gteCreated) {
                    return false;
                  }
                  if (lteCreated !== null && row.created_at > lteCreated) {
                    return false;
                  }
                  return true;
                });

                return {
                  data: filtered.slice(from, to + 1),
                  error: null,
                };
              },
            };
            return chain;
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

function toMockRows(issues: readonly AnalyticsIssueInput[]): MockDbRow[] {
  return issues.map((issue, idx) => ({
    id: `00000000-0000-4000-8000-${String(idx).padStart(12, "0")}`,
    ticket_number: issue.ticketNumber,
    category: issue.category,
    priority: issue.priority,
    status: issue.status,
    department_id: issue.departmentId,
    created_at: issue.createdAt,
    resolved_at: issue.resolvedAt,
    reporter_id: STUDENT_UUID,
    title: "Sensitive Title Must Not Appear",
    description: "Sensitive Description Must Not Appear",
  }));
}

describe("Milestone 6.1 — Management Analytics Dashboard (Mocked DB)", () => {
  // --------------------------------------------------------------------------
  // Section A: Aggregation tests (1-15)
  // --------------------------------------------------------------------------
  it("1. computes correct total complaint count in all-time scope", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    assert.equal(analytics.summary.totalComplaints, 8);
  });

  it("2. computes correct unresolved complaint count (excludes resolved and rejected)", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    // assigned(1) + in_progress(1) + submitted(2) + under_review(1) = 5 unresolved
    assert.equal(analytics.summary.unresolvedComplaints, 5);
  });

  it("3. computes correct resolved complaint count", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    assert.equal(analytics.summary.resolvedComplaints, 2);
  });

  it("4. does NOT count rejected complaints as resolved or unresolved", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    assert.equal(analytics.summary.rejectedComplaints, 1);
    assert.equal(
      analytics.summary.unresolvedComplaints +
        analytics.summary.resolvedComplaints +
        analytics.summary.rejectedComplaints,
      analytics.summary.totalComplaints,
    );
  });

  it("5. computes correct critical complaint count", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    assert.equal(analytics.summary.criticalComplaints, 2);
  });

  it("6. computes correct high-priority complaint count", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    assert.equal(analytics.summary.highPriorityComplaints, 2);
  });

  it("7. computes exact status distribution across all six database workflow enums", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    const byKey = new Map(analytics.statusDistribution.map((s) => [s.key, s.count]));
    assert.equal(byKey.get("submitted"), 2);
    assert.equal(byKey.get("under_review"), 1);
    assert.equal(byKey.get("assigned"), 1);
    assert.equal(byKey.get("in_progress"), 1);
    assert.equal(byKey.get("resolved"), 2);
    assert.equal(byKey.get("rejected"), 1);
  });

  it("8. computes exact priority distribution using stored issue priorities", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    const byKey = new Map(analytics.priorityDistribution.map((p) => [p.key, p.count]));
    assert.equal(byKey.get("low"), 2);
    assert.equal(byKey.get("medium"), 2);
    assert.equal(byKey.get("high"), 2);
    assert.equal(byKey.get("critical"), 2);
  });

  it("9. computes dynamic category distribution including historical DB categories", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    const legacy = analytics.categoryDistribution.find(
      (c) => c.key === "Legacy Lab Infrastructure",
    );
    assert.ok(legacy);
    assert.equal(legacy.count, 1);
  });

  it("10. computes exact department workload breakdown for administrators", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    const it = analytics.departmentWorkload.find((d) => d.id === DEPT_IT_UUID);
    const maint = analytics.departmentWorkload.find(
      (d) => d.id === DEPT_MAINT_UUID,
    );
    assert.deepEqual(it, {
      id: DEPT_IT_UUID,
      name: "IT Support",
      code: "IT",
      isActive: true,
      totalAssigned: 3,
      unresolved: 2,
      resolved: 1,
      criticalCount: 1,
      highCount: 1,
    });
    assert.deepEqual(maint, {
      id: DEPT_MAINT_UUID,
      name: "Facilities Maintenance",
      code: "MAINT",
      isActive: true,
      totalAssigned: 3,
      unresolved: 1,
      resolved: 1,
      criticalCount: 0,
      highCount: 1,
    });
    assert.equal(analytics.summary.unassignedComplaints, 2);
  });

  it("11. aggregates submission trend strictly into chronological UTC daily buckets without fabricating dates", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "30d",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    // In 30d window: 2d, 4d, 5d, 10d, 12d, 20d => 6 distinct UTC submission dates.
    assert.equal(analytics.submissionTrend.length, 6);
    const dates = analytics.submissionTrend.map((pt) => pt.date);
    const sortedDates = [...dates].sort((a, b) => a.localeCompare(b));
    assert.deepEqual(dates, sortedDates);
    assert.equal(
      analytics.submissionTrend.reduce((acc, p) => acc + p.count, 0),
      6,
    );
  });

  it("12. computes exact average resolution time using created_at and resolved_at", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    // Ticket 3 = 24h, Ticket 7 = 48h -> average = 36h (1.5 days).
    assert.equal(analytics.resolutionPerformance.validTimedCount, 2);
    assert.equal(analytics.resolutionPerformance.averageResolutionHours, 36);
    assert.equal(analytics.resolutionPerformance.averageResolutionDays, 1.5);
    assert.equal(analytics.summary.averageResolutionHours, 36);
  });

  it("13. excludes invalid or pre-creation resolved_at timestamps without throwing", () => {
    const issuesWithBadResolved: AnalyticsIssueInput[] = [
      {
        ticketNumber: "CP-2026-00021",
        category: "Safety",
        priority: "medium",
        status: "resolved",
        departmentId: DEPT_IT_UUID,
        createdAt: daysBefore(5),
        resolvedAt: null, // missing resolved_at
      },
      {
        ticketNumber: "CP-2026-00022",
        category: "Safety",
        priority: "medium",
        status: "resolved",
        departmentId: DEPT_IT_UUID,
        createdAt: daysBefore(5),
        resolvedAt: daysBefore(6), // before created_at!
      },
      {
        ticketNumber: "CP-2026-00023",
        category: "Safety",
        priority: "medium",
        status: "resolved",
        departmentId: DEPT_IT_UUID,
        createdAt: daysBefore(5),
        resolvedAt: "not-a-timestamp",
      },
      {
        ticketNumber: "CP-2026-00024",
        category: "Safety",
        priority: "medium",
        status: "resolved",
        departmentId: DEPT_IT_UUID,
        createdAt: daysBefore(5),
        resolvedAt: hoursBefore(120 - 10), // 10h after createdAt
      },
    ];

    const analytics = computeManagementAnalytics(
      issuesWithBadResolved,
      SAMPLE_DEPARTMENTS,
      {
        range: "30d",
        role: "admin",
        staffDepartmentId: null,
        nowIso: NOW_ISO,
      },
    );

    assert.equal(analytics.resolutionPerformance.resolvedCount, 4);
    assert.equal(analytics.resolutionPerformance.validTimedCount, 1);
    assert.equal(analytics.resolutionPerformance.excludedInvalidResolvedCount, 3);
    assert.equal(analytics.resolutionPerformance.averageResolutionHours, 10);
    assert.ok(
      analytics.metadata.warnings.some((w) => w.includes("excluded from average resolution time")),
    );
  });

  it("14. calculates overlapping unresolved aging thresholds (>3d, >7d, >14d, >30d) accurately", () => {
    const agingSample: AnalyticsIssueInput[] = [
      // Unresolved 2d -> none
      {
        ticketNumber: "CP-2026-00031",
        category: "Other",
        priority: "low",
        status: "submitted",
        departmentId: null,
        createdAt: daysBefore(2),
        resolvedAt: null,
      },
      // Unresolved 5d -> >3
      {
        ticketNumber: "CP-2026-00032",
        category: "Other",
        priority: "low",
        status: "under_review",
        departmentId: null,
        createdAt: daysBefore(5),
        resolvedAt: null,
      },
      // Unresolved 10d -> >3, >7
      {
        ticketNumber: "CP-2026-00033",
        category: "Other",
        priority: "low",
        status: "assigned",
        departmentId: null,
        createdAt: daysBefore(10),
        resolvedAt: null,
      },
      // Unresolved 20d -> >3, >7, >14
      {
        ticketNumber: "CP-2026-00034",
        category: "Other",
        priority: "low",
        status: "in_progress",
        departmentId: null,
        createdAt: daysBefore(20),
        resolvedAt: null,
      },
      // Unresolved 45d -> >3, >7, >14, >30
      {
        ticketNumber: "CP-2026-00035",
        category: "Other",
        priority: "low",
        status: "submitted",
        departmentId: null,
        createdAt: daysBefore(45),
        resolvedAt: null,
      },
      // Resolved 45d -> excluded from unresolved aging
      {
        ticketNumber: "CP-2026-00036",
        category: "Other",
        priority: "low",
        status: "resolved",
        departmentId: null,
        createdAt: daysBefore(45),
        resolvedAt: daysBefore(44),
      },
    ];

    const analytics = computeManagementAnalytics(agingSample, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });

    assert.equal(analytics.agingMetrics.isOverlappingThresholds, true);
    assert.equal(analytics.agingMetrics.over3Days, 4);
    assert.equal(analytics.agingMetrics.over7Days, 3);
    assert.equal(analytics.agingMetrics.over14Days, 2);
    assert.equal(analytics.agingMetrics.over30Days, 1);
  });

  it("15. handles empty datasets gracefully without division-by-zero or fake values", () => {
    const analytics = computeManagementAnalytics([], SAMPLE_DEPARTMENTS, {
      range: "30d",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });

    assert.equal(analytics.summary.totalComplaints, 0);
    assert.equal(analytics.summary.averageResolutionHours, null);
    assert.equal(analytics.submissionTrend.length, 0);
    assert.equal(analytics.categoryDistribution.length, 0);
    assert.ok(
      analytics.metadata.unavailableMetrics.includes("Average Resolution Time"),
    );
  });

  // --------------------------------------------------------------------------
  // Section B: Date-range tests (16-22)
  // --------------------------------------------------------------------------
  it("16. filters records accurately for Last 7 days (7d)", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "7d",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    // Issues within 7d: 2d, 4d, 5d => 3 total.
    assert.equal(analytics.summary.totalComplaints, 3);
    assert.equal(analytics.metadata.dateRange, "7d");
  });

  it("17. filters records accurately for Last 30 days (30d)", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "30d",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    // Issues within 30d: 2d, 4d, 5d, 10d, 12d, 20d => 6 total.
    assert.equal(analytics.summary.totalComplaints, 6);
    assert.equal(analytics.metadata.dateRange, "30d");
  });

  it("18. filters records accurately for Last 90 days (90d)", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "90d",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    // Issues within 90d: everything except 120d => 7 total.
    assert.equal(analytics.summary.totalComplaints, 7);
    assert.equal(analytics.metadata.dateRange, "90d");
  });

  it("19. returns unbounded historical window for all-time (all)", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });
    assert.equal(analytics.summary.totalComplaints, 8);
    assert.equal(analytics.metadata.windowStartIso, null);
  });

  it("20. rejects invalid date ranges and future reference dates before touching DB", async () => {
    const badRange = parseAnalyticsDateRange("365d");
    assert.equal(badRange.ok, false);

    const futureDate = validateAnalyticsReferenceDate(
      new Date(NOW_MS + 86_400_000).toISOString(),
      NOW_MS,
    );
    assert.equal(futureDate.ok, false);

    let queriedDb = false;
    const svcRes = await getManagementAnalyticsData(
      { dateRange: "invalid_range" },
      {
        isConfigured: () => true,
        getClient: async () => {
          queriedDb = true;
          throw new Error("Should not query DB on validation error");
        },
      },
    );

    assert.equal(svcRes.ok, false);
    if (!svcRes.ok) assert.equal(svcRes.reason, "validation_error");
    assert.equal(queriedDb, false);
  });

  it("21. enforces exact UTC boundary inclusivity and consistent UTC date bucketing", () => {
    const bounds = computeAnalyticsWindowBounds("7d", NOW_MS);
    assert.ok(bounds.windowStartMs !== null);
    const exactStartIso = bounds.windowStartIso!;
    const oneMsBeforeStartIso = new Date(bounds.windowStartMs! - 1).toISOString();

    const boundaryIssues: AnalyticsIssueInput[] = [
      {
        ticketNumber: "CP-2026-00051",
        category: "Safety",
        priority: "medium",
        status: "submitted",
        departmentId: null,
        createdAt: exactStartIso,
        resolvedAt: null,
      },
      {
        ticketNumber: "CP-2026-00052",
        category: "Safety",
        priority: "medium",
        status: "submitted",
        departmentId: null,
        createdAt: oneMsBeforeStartIso,
        resolvedAt: null,
      },
      {
        // UTC late evening timestamp stays on Dec 7 UTC cleanly.
        ticketNumber: "CP-2026-00053",
        category: "Safety",
        priority: "low",
        status: "submitted",
        departmentId: null,
        createdAt: "2026-12-07T23:55:00.000Z",
        resolvedAt: null,
      },
    ];

    const analytics = computeManagementAnalytics(boundaryIssues, SAMPLE_DEPARTMENTS, {
      range: "7d",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });

    assert.equal(analytics.summary.totalComplaints, 2);
    assert.ok(
      analytics.submissionTrend.some((pt) => pt.date === "2026-12-07"),
    );
    assert.equal(analytics.metadata.timezone, "UTC");
  });

  it("22. excludes future-dated or corrupted created_at timestamps cleanly with warnings", () => {
    const futureAndBad: AnalyticsIssueInput[] = [
      {
        ticketNumber: "CP-2026-00061",
        category: "Safety",
        priority: "medium",
        status: "submitted",
        departmentId: null,
        createdAt: new Date(NOW_MS + 3_600_000).toISOString(),
        resolvedAt: null,
      },
      {
        ticketNumber: "CP-2026-00062",
        category: "Safety",
        priority: "medium",
        status: "submitted",
        departmentId: null,
        createdAt: "invalid-date",
        resolvedAt: null,
      },
    ];

    const analytics = computeManagementAnalytics(futureAndBad, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
    });

    assert.equal(analytics.summary.totalComplaints, 0);
    assert.equal(analytics.metadata.excludedInvalidCreatedCount, 2);
  });

  // --------------------------------------------------------------------------
  // Section C: Authorization and privacy tests (23-30)
  // --------------------------------------------------------------------------
  it("23. rejects unauthenticated requests before protected DB queries", async () => {
    const { client, capture } = createAnalyticsMockClient({ user: null });

    const res = await getManagementAnalyticsData(
      { dateRange: "30d" },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "unauthenticated");
    assert.equal(capture.queriedTables.includes("issues"), false);
  });

  it("24. rejects student users before querying management analytics", async () => {
    const { client, capture } = createAnalyticsMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Student User",
        role: "student",
        department_id: null,
      },
    });

    const res = await getManagementAnalyticsData(
      { dateRange: "30d" },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "forbidden");
    assert.equal(capture.queriedTables.includes("issues"), false);
    assert.equal(capture.queriedTables.includes("departments"), false);
  });

  it("25. rejects department_staff users lacking a persisted department_id", async () => {
    const { client, capture } = createAnalyticsMockClient({
      user: { id: STAFF_IT_UUID },
      profile: {
        id: STAFF_IT_UUID,
        full_name: "Unlinked Staff",
        role: "department_staff",
        department_id: null,
      },
    });

    const res = await getManagementAnalyticsData(
      { dateRange: "30d" },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "missing_department");
    assert.equal(capture.queriedTables.includes("issues"), false);
  });

  it("26. restricts department_staff strictly to their own assigned department in DB filters and output", async () => {
    const { client, capture } = createAnalyticsMockClient({
      user: { id: STAFF_IT_UUID },
      profile: {
        id: STAFF_IT_UUID,
        full_name: "IT Staff",
        role: "department_staff",
        department_id: DEPT_IT_UUID,
      },
      departments: SAMPLE_DEPARTMENTS.map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        is_active: d.isActive,
      })),
      issues: toMockRows(SAMPLE_ISSUES),
    });

    const res = await getManagementAnalyticsData(
      { dateRange: "all" },
      { isConfigured: () => true, getClient: async () => client, now: () => NOW_ISO },
    );

    assert.equal(res.ok, true);
    assert.ok(
      capture.issueEqFilters.some(
        (f) => f.col === "department_id" && f.val === DEPT_IT_UUID,
      ),
    );
    assert.ok(
      capture.deptFilters.some((f) => f.col === "id" && f.val === DEPT_IT_UUID),
    );
    if (res.ok) {
      assert.equal(res.analytics.metadata.scopeRole, "department_staff");
      assert.equal(res.analytics.metadata.scopedDepartmentName, "IT Support");
      assert.equal(res.analytics.summary.totalComplaints, 3);
      assert.equal(res.analytics.departmentWorkload.length, 1);
      assert.equal(res.analytics.departmentWorkload[0]?.id, DEPT_IT_UUID);
      assert.equal(
        JSON.stringify(res.analytics).includes("Facilities Maintenance"),
        false,
      );
    }
  });

  it("27. grants verified admin campus-wide analytics across departments and unassigned complaints", async () => {
    const { client, capture } = createAnalyticsMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Campus Admin",
        role: "admin",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS.map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        is_active: d.isActive,
      })),
      issues: toMockRows(SAMPLE_ISSUES),
    });

    const res = await getManagementAnalyticsData(
      { dateRange: "all" },
      { isConfigured: () => true, getClient: async () => client, now: () => NOW_ISO },
    );

    assert.equal(res.ok, true);
    assert.equal(
      capture.issueEqFilters.some((f) => f.col === "department_id"),
      false,
    );
    if (res.ok) {
      assert.equal(res.analytics.metadata.scopeRole, "admin");
      assert.equal(res.analytics.summary.totalComplaints, 8);
      assert.equal(res.analytics.departmentWorkload.length, 2);
    }
  });

  it("28. excludes reporter_id, titles, descriptions, comments, and student profile data from DB SELECT and output", async () => {
    const { client, capture } = createAnalyticsMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Campus Admin",
        role: "admin",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS.map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        is_active: d.isActive,
      })),
      issues: toMockRows(SAMPLE_ISSUES),
    });

    const res = await getManagementAnalyticsData(
      { dateRange: "all" },
      { isConfigured: () => true, getClient: async () => client, now: () => NOW_ISO },
    );

    assert.equal(res.ok, true);
    for (const cols of capture.selectedIssueCols) {
      const list = cols.split(",").map((c) => c.trim());
      assert.equal(list.includes("reporter_id"), false);
      assert.equal(list.includes("title"), false);
      assert.equal(list.includes("description"), false);
      assert.equal(list.includes("ai_analysis"), false);
      assert.equal(list.includes("location"), false);
      assert.equal(list.includes("updated_at"), false);
    }
    assert.equal(capture.queriedTables.includes("issue_comments"), false);

    if (res.ok) {
      const serialized = JSON.stringify(res.analytics);
      assert.equal(serialized.includes(STUDENT_UUID), false);
      assert.equal(serialized.includes("Sensitive Title"), false);
      assert.equal(serialized.includes("Sensitive Description"), false);
    }
  });

  it("29. confirms zero service_role access and enforces server-only & barrel isolation", () => {
    const root = process.cwd();
    const svc = readFileSync(
      path.join(root, "src/features/management/analytics-service.ts"),
      "utf8",
    );
    const barrel = readFileSync(
      path.join(root, "src/features/management/index.ts"),
      "utf8",
    );

    assert.ok(svc.includes('import "server-only"'));
    assert.equal(svc.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(svc.includes("service_role"), false);
    assert.equal(barrel.includes("analytics-service"), false);
    assert.equal(barrel.includes("getManagementAnalyticsData"), false);
  });

  it("30. guarantees zero database mutations or RPC calls during analytics execution", async () => {
    const { client, capture } = createAnalyticsMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Campus Admin",
        role: "admin",
        department_id: null,
      },
      departments: [],
      issues: toMockRows(SAMPLE_ISSUES),
    });

    await getManagementAnalyticsData(
      { dateRange: "30d" },
      { isConfigured: () => true, getClient: async () => client, now: () => NOW_ISO },
    );

    assert.equal(capture.mutatedAnyTable, false);
    assert.equal(capture.usedRpc, false);
  });

  // --------------------------------------------------------------------------
  // Section D: Pagination, data quality & failure tests (31-36)
  // --------------------------------------------------------------------------
  it("31. retrieves multiple pages deterministically across bounded batches", async () => {
    const twelveIssues: AnalyticsIssueInput[] = Array.from(
      { length: 12 },
      (_, idx) => ({
        ticketNumber: `CP-2026-${String(idx + 1).padStart(5, "0")}`,
        category: "Safety",
        priority: "medium",
        status: "submitted",
        departmentId: DEPT_IT_UUID,
        createdAt: daysBefore(idx % 4),
        resolvedAt: null,
      }),
    );

    const { client, capture } = createAnalyticsMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Admin",
        role: "admin",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS.map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        is_active: d.isActive,
      })),
      issues: toMockRows(twelveIssues),
    });

    const res = await getManagementAnalyticsData(
      { dateRange: "30d" },
      {
        isConfigured: () => true,
        getClient: async () => client,
        now: () => NOW_ISO,
        pageSize: 5,
        maxRecords: 20,
      },
    );

    assert.equal(res.ok, true);
    assert.deepEqual(capture.issueRanges, [
      [0, 4],
      [5, 9],
      [10, 14],
    ]);
    if (res.ok) {
      assert.equal(res.analytics.summary.totalComplaints, 12);
      assert.equal(res.analytics.metadata.isCompleteDataset, true);
    }
  });

  it("32. detects query-limit truncation using maxRecords + 1 and flags dataset as incomplete", async () => {
    const twentyFiveIssues: AnalyticsIssueInput[] = Array.from(
      { length: 25 },
      (_, idx) => ({
        ticketNumber: `CP-2026-${String(idx + 1).padStart(5, "0")}`,
        category: "Classroom",
        priority: "high",
        status: "assigned",
        departmentId: DEPT_IT_UUID,
        createdAt: daysBefore(2),
        resolvedAt: null,
      }),
    );

    const { client } = createAnalyticsMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Admin",
        role: "admin",
        department_id: null,
      },
      departments: SAMPLE_DEPARTMENTS.map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        is_active: d.isActive,
      })),
      issues: toMockRows(twentyFiveIssues),
    });

    const res = await getManagementAnalyticsData(
      { dateRange: "30d" },
      {
        isConfigured: () => true,
        getClient: async () => client,
        now: () => NOW_ISO,
        pageSize: 10,
        maxRecords: 20,
      },
    );

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.analytics.summary.totalComplaints, 20);
      assert.equal(res.analytics.metadata.isCompleteDataset, false);
      assert.ok(
        res.analytics.metadata.warnings.some((w) => w.includes("truncated")),
      );
    }
  });

  it("33. omits proportional percentages and department rankings when dataset is incomplete", () => {
    const analytics = computeManagementAnalytics(SAMPLE_ISSUES, SAMPLE_DEPARTMENTS, {
      range: "all",
      role: "admin",
      staffDepartmentId: null,
      nowIso: NOW_ISO,
      isCompleteDataset: false,
      dbMaxLimit: 8,
    });

    for (const s of analytics.statusDistribution) {
      assert.equal(s.percentage, null);
    }
    for (const p of analytics.priorityDistribution) {
      assert.equal(p.percentage, null);
    }
    for (const c of analytics.categoryDistribution) {
      assert.equal(c.percentage, null);
    }
    // Sorted alphabetically rather than ranked by workload when truncated.
    assert.deepEqual(
      analytics.departmentWorkload.map((d) => d.name),
      ["Facilities Maintenance", "IT Support"],
    );
  });

  it("34. handles Supabase query errors cleanly without exposing raw Postgres messages", async () => {
    const origErr = console.error;
    console.error = () => {};
    try {
      const { client } = createAnalyticsMockClient({
        user: { id: ADMIN_UUID },
        profile: {
          id: ADMIN_UUID,
          full_name: "Admin",
          role: "admin",
          department_id: null,
        },
        departments: [],
        issuesError: { code: "42501", message: "raw PostgreSQL policy breach" },
      });

      const res = await getManagementAnalyticsData(
        { dateRange: "30d" },
        { isConfigured: () => true, getClient: async () => client },
      );

      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.equal(res.reason, "database_error");
        assert.equal(res.message.includes("raw PostgreSQL"), false);
      }
    } finally {
      console.error = origErr;
    }
  });

  it("35. marks average resolution time as unavailable (null) when resolved complaints lack valid resolved_at", () => {
    const resolvedWithoutTimestamps: AnalyticsIssueInput[] = [
      {
        ticketNumber: "CP-2026-00091",
        category: "Safety",
        priority: "medium",
        status: "resolved",
        departmentId: DEPT_IT_UUID,
        createdAt: daysBefore(5),
        resolvedAt: null,
      },
    ];

    const analytics = computeManagementAnalytics(
      resolvedWithoutTimestamps,
      SAMPLE_DEPARTMENTS,
      {
        range: "30d",
        role: "admin",
        staffDepartmentId: null,
        nowIso: NOW_ISO,
      },
    );

    assert.equal(analytics.summary.resolvedComplaints, 1);
    assert.equal(analytics.summary.averageResolutionHours, null);
    assert.ok(
      analytics.metadata.unavailableMetrics.includes("Average Resolution Time"),
    );
  });

  it("36. confirms default analytics page size matches service constant (500) and logs only error codes", async () => {
    assert.equal(ANALYTICS_PAGE_SIZE, 500);
    const logs: string[] = [];
    const origErr = console.error;
    console.error = (...args: unknown[]) => logs.push(JSON.stringify(args));

    try {
      const { client } = createAnalyticsMockClient({
        user: { id: ADMIN_UUID },
        profile: {
          id: ADMIN_UUID,
          full_name: "Admin",
          role: "admin",
          department_id: null,
        },
        departmentsError: {
          code: "42P01",
          message: "SECRET_SCHEMA_DETAIL_NEVER_LOG",
        },
      });

      await getManagementAnalyticsData(
        { dateRange: "30d" },
        { isConfigured: () => true, getClient: async () => client },
      );
    } finally {
      console.error = origErr;
    }

    const joined = logs.join(" ");
    assert.equal(joined.includes("SECRET_SCHEMA_DETAIL_NEVER_LOG"), false);
    assert.ok(joined.includes("42P01"));
  });
});
