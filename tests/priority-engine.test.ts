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
  applyIssuePriorityRecommendation,
  getIssuePriorityRecommendation,
  setManualIssuePriority,
} from "@/features/management/service";
import {
  calculateAffectedPopulationScore,
  calculateDurationScore,
  calculateImpactScore,
  calculatePriorityRecommendation,
  calculateUrgencyScore,
  computeWeightedPriorityScore,
  DEFAULT_AFFECTED_COUNT_FALLBACK,
  mapScoreToPriority,
  PRIORITY_ENGINE_VERSION,
  PRIORITY_WEIGHTS,
} from "@/lib/priority/priority-engine";

const ADMIN_UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF_UUID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STUDENT_UUID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ISSUE_UUID = "11111111-1111-4111-8111-111111111111";
const DEPT_IT_UUID = "dddddddd-dddd-4ddd-8ddd-111111111111";
const NOW_ISO = "2026-12-08T11:00:00.000Z";

interface MockPriorityIssueRow {
  id: string;
  ticket_number: string;
  title: string;
  description: string;
  category: string;
  status: DatabaseIssueStatus;
  priority: DatabaseIssuePriority;
  affected_count: number;
  department_id: string | null;
  duplicate_of: string | null;
  ai_analysis: Record<string, unknown> | null;
  created_at: string;
}

function createPriorityMockClient(options: {
  user?: { id: string; email?: string } | null;
  profile?: {
    id: string;
    full_name: string;
    role: DatabaseUserRole;
    department_id: string | null;
  } | null;
  issues?: MockPriorityIssueRow[];
  updateError?: { code?: string; message: string } | null;
}) {
  const capture = {
    queriedTables: [] as string[],
    updatePayloads: [] as Array<Record<string, unknown>>,
    touchedUpdatesTable: false,
    usedRpc: false,
  };

  const issuesStore = (options.issues ?? []).map((row) => ({ ...row }));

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

      if (table === "profiles") {
        return {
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

      if (table === "issue_updates") {
        capture.touchedUpdatesTable = true;
      }

      if (table === "issues") {
        return {
          select() {
            return {
              eq(_col: string, id: string) {
                return {
                  async maybeSingle() {
                    const found = issuesStore.find((row) => row.id === id) ?? null;
                    return { data: found ? { ...found } : null, error: null };
                  },
                };
              },
            };
          },
          update(payload: Record<string, unknown>) {
            capture.updatePayloads.push(payload);
            return {
              eq(_col: string, id: string) {
                return {
                  select() {
                    return {
                      async single() {
                        if (options.updateError) {
                          return { data: null, error: options.updateError };
                        }
                        const row = issuesStore.find((item) => item.id === id);
                        if (!row) {
                          return {
                            data: null,
                            error: { code: "PGRST116", message: "Not found" },
                          };
                        }
                        if (typeof payload.priority === "string") {
                          row.priority = payload.priority as DatabaseIssuePriority;
                        }
                        return { data: { ...row }, error: null };
                      },
                    };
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
    issuesStore,
  };
}

describe("Milestone 5.4 — Deterministic Priority Engine", () => {
  // --------------------------------------------------------------------------
  // Section A: Formula & priority band boundaries
  // --------------------------------------------------------------------------
  it("1. computes the exact weighted formula P = 0.35*U + 0.30*I + 0.20*A + 0.15*D", () => {
    assert.deepEqual(PRIORITY_WEIGHTS, {
      urgency: 0.35,
      impact: 0.3,
      affectedPopulation: 0.2,
      duration: 0.15,
    });
    // 0.35*80 + 0.30*60 + 0.20*50 + 0.15*40 = 28 + 18 + 10 + 6 = 62
    assert.equal(
      computeWeightedPriorityScore({
        urgency: 80,
        impact: 60,
        affectedPopulation: 50,
        duration: 40,
      }),
      62,
    );
  });

  it("2. returns 0 and low priority when all factors are zero", () => {
    const score = computeWeightedPriorityScore({
      urgency: 0,
      impact: 0,
      affectedPopulation: 0,
      duration: 0,
    });
    assert.equal(score, 0);
    assert.equal(mapScoreToPriority(score), "low");
  });

  it("3. returns 100 and critical priority when all factors are 100", () => {
    const score = computeWeightedPriorityScore({
      urgency: 100,
      impact: 100,
      affectedPopulation: 100,
      duration: 100,
    });
    assert.equal(score, 100);
    assert.equal(mapScoreToPriority(score), "critical");
  });

  it("4. rounds weighted decimal results to the nearest integer", () => {
    // 0.35*51 + 0.30*51 + 0.20*51 + 0.15*52 = 17.85 + 15.3 + 10.2 + 7.8 = 51.15 -> 51
    assert.equal(
      computeWeightedPriorityScore({
        urgency: 51,
        impact: 51,
        affectedPopulation: 51,
        duration: 52,
      }),
      51,
    );
    // 0.35*51 + 0.30*52 + 0.20*52 + 0.15*52 = 17.85 + 15.6 + 10.4 + 7.8 = 51.65 -> 52
    assert.equal(
      computeWeightedPriorityScore({
        urgency: 51,
        impact: 52,
        affectedPopulation: 52,
        duration: 52,
      }),
      52,
    );
  });

  it("5. maps 0-24 accurately to low priority", () => {
    assert.equal(mapScoreToPriority(0), "low");
    assert.equal(mapScoreToPriority(24), "low");
  });

  it("6. maps 25-49 accurately to medium priority", () => {
    assert.equal(mapScoreToPriority(25), "medium");
    assert.equal(mapScoreToPriority(49), "medium");
  });

  it("7. maps 50-74 accurately to high priority", () => {
    assert.equal(mapScoreToPriority(50), "high");
    assert.equal(mapScoreToPriority(74), "high");
  });

  it("8. maps 75-100 accurately to critical priority", () => {
    assert.equal(mapScoreToPriority(75), "critical");
    assert.equal(mapScoreToPriority(100), "critical");
  });

  // --------------------------------------------------------------------------
  // Section B: Factor calculations
  // --------------------------------------------------------------------------
  it("9. assigns Safety urgency baseline of 100", () => {
    const res = calculateUrgencyScore({
      category: "Safety",
      title: "Broken railing",
      description: "Corridor handrail loose.",
    });
    assert.equal(res.score, 100);
  });

  it("10. assigns Other urgency baseline of 30", () => {
    const res = calculateUrgencyScore({
      category: "Other",
      title: "Suggestion box",
      description: "Need spare pens at reception.",
    });
    assert.equal(res.score, 30);
  });

  it("11. applies objective urgency escalation indicators while ignoring emotional punctuation/caps", () => {
    const emotionalOnly = calculateUrgencyScore({
      category: "Other",
      title: "URGENT FIX IMMEDIATELY!!!!",
      description: "THIS IS SO ANNOYING PLEASE DO IT RIGHT NOW!!!",
    });
    assert.equal(emotionalOnly.score, 30);
    assert.equal(emotionalOnly.matchedIndicators.length, 0);

    const actualHazard = calculateUrgencyScore({
      category: "Electricity",
      title: "Sparks coming out",
      description: "Visible sparking and short circuit near stair panel.",
    });
    assert.equal(actualHazard.score, 90);
    assert.equal(actualHazard.matchedIndicators.length, 1);
  });

  it("12. caps urgency score cleanly at 100", () => {
    const capped = calculateUrgencyScore({
      category: "Electricity",
      title: "Fire and sparking power outage",
      description: "Smoke, exposed live wire, and complete outage across wing.",
    });
    assert.equal(capped.score, 100);
  });

  it("13. assigns Safety impact baseline of 100", () => {
    const res = calculateImpactScore({
      category: "Safety",
      title: "Emergency exit blocked",
      description: "Boxes stacked near staircase exit.",
    });
    assert.equal(res.score, 100);
  });

  it("14. assigns Other impact baseline of 40 independently from urgency", () => {
    const urgencyRes = calculateUrgencyScore({
      category: "Other",
      title: "Spilled material",
      description: "Chemical spill reported in storage.",
    });
    const impactRes = calculateImpactScore({
      category: "Other",
      title: "Spilled material",
      description: "Chemical spill reported in storage.",
    });
    assert.equal(urgencyRes.score, 30);
    assert.equal(impactRes.score, 60);
  });

  it("15. normalizes affected_count = 1 using exact logarithmic formula", () => {
    const res = calculateAffectedPopulationScore(1);
    assert.equal(res.ok, true);
    if (res.ok) {
      const expected =
        Math.round(((100 * Math.log10(2)) / Math.log10(5001)) * 100) / 100;
      assert.equal(res.score, expected);
      assert.equal(res.usedDefault, false);
    }
  });

  it("16. scales affected population logarithmically across larger counts", () => {
    const small = calculateAffectedPopulationScore(5);
    const medium = calculateAffectedPopulationScore(50);
    const large = calculateAffectedPopulationScore(500);
    assert.equal(small.ok && medium.ok && large.ok, true);
    if (small.ok && medium.ok && large.ok) {
      assert.ok(small.score < medium.score);
      assert.ok(medium.score < large.score);
      assert.ok(large.score < 100);
    }
  });

  it("17. caps affected population score cleanly at 100 for very large counts", () => {
    const at5000 = calculateAffectedPopulationScore(5000);
    const extreme = calculateAffectedPopulationScore(5_000_000);
    assert.equal(at5000.ok && extreme.ok, true);
    if (at5000.ok && extreme.ok) {
      assert.equal(at5000.score, 100);
      assert.equal(extreme.score, 100);
    }
  });

  it("18. uses documented conservative default (1) when affected_count is missing", () => {
    assert.equal(DEFAULT_AFFECTED_COUNT_FALLBACK, 1);
    const missing = calculateAffectedPopulationScore(null);
    const explicitOne = calculateAffectedPopulationScore(1);
    assert.equal(missing.ok && explicitOne.ok, true);
    if (missing.ok && explicitOne.ok) {
      assert.equal(missing.usedDefault, true);
      assert.equal(missing.score, explicitOne.score);
    }
  });

  it("19. returns 0 duration score for a brand new complaint", () => {
    const res = calculateDurationScore(NOW_ISO, NOW_ISO);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.score, 0);
      assert.equal(res.ageDays, 0);
    }
  });

  it("20. computes accurate unresolved duration score after 7 days", () => {
    const sevenDaysAgo = new Date(
      Date.parse(NOW_ISO) - 7 * 86_400_000,
    ).toISOString();
    const res = calculateDurationScore(sevenDaysAgo, NOW_ISO);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.score, 23.33);
      assert.equal(res.ageDays, 7);
    }
  });

  it("21. reaches duration score 100 at 30 unresolved days", () => {
    const thirtyDaysAgo = new Date(
      Date.parse(NOW_ISO) - 30 * 86_400_000,
    ).toISOString();
    const res = calculateDurationScore(thirtyDaysAgo, NOW_ISO);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.score, 100);
    }
  });

  it("22. caps duration score cleanly at 100 beyond 30 days", () => {
    const ninetyDaysAgo = new Date(
      Date.parse(NOW_ISO) - 90 * 86_400_000,
    ).toISOString();
    const res = calculateDurationScore(ninetyDaysAgo, NOW_ISO);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.score, 100);
    }
  });

  it("23. clamps future creation timestamps safely to 0 without negative duration", () => {
    const futureIso = new Date(
      Date.parse(NOW_ISO) + 2 * 86_400_000,
    ).toISOString();
    const res = calculateDurationScore(futureIso, NOW_ISO);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.isFutureClamped, true);
      assert.equal(res.score, 0);
      assert.equal(res.ageDays, 0);
    }
  });

  it("24. rejects invalid timestamps cleanly without crashing", () => {
    const res = calculateDurationScore("not-a-valid-date", NOW_ISO);
    assert.equal(res.ok, false);
  });

  // --------------------------------------------------------------------------
  // Section C: Validation & determinism tests
  // --------------------------------------------------------------------------
  it("25. handles unknown category safely using conservative baseline (never Critical)", () => {
    const res = calculatePriorityRecommendation(
      {
        issueId: ISSUE_UUID,
        title: "Book return desk broken",
        description: "Scanner cable detached at circulation counter.",
        category: "Library",
        status: "submitted",
        affectedCount: 1,
        createdAt: NOW_ISO,
      },
      { now: () => NOW_ISO },
    );
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.recommendation.factors.urgency, 30);
      assert.equal(res.recommendation.factors.impact, 40);
      assert.notEqual(res.recommendation.recommendedPriority, "critical");
    }
  });

  it("26. rejects missing or blank category cleanly with missing_category", () => {
    const res = calculatePriorityRecommendation(
      {
        issueId: ISSUE_UUID,
        title: "Projector issue",
        description: "No display on screen.",
        category: "   ",
        status: "submitted",
        affectedCount: 1,
        createdAt: NOW_ISO,
      },
      { now: () => NOW_ISO },
    );
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.reason, "missing_category");
    }
  });

  it("27. rejects negative and zero affected counts cleanly", () => {
    for (const badCount of [-5, 0]) {
      const res = calculatePriorityRecommendation(
        {
          issueId: ISSUE_UUID,
          title: "Wi-Fi slow",
          description: "Packet loss in lab.",
          category: "Internet / Wi-Fi",
          status: "submitted",
          affectedCount: badCount,
          createdAt: NOW_ISO,
        },
        { now: () => NOW_ISO },
      );
      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.equal(res.reason, "invalid_affected_count");
      }
    }
  });

  it("28. rejects fractional and NaN affected counts cleanly", () => {
    for (const badCount of [2.5, Number.NaN]) {
      const res = calculatePriorityRecommendation(
        {
          issueId: ISSUE_UUID,
          title: "Wi-Fi slow",
          description: "Packet loss in lab.",
          category: "Internet / Wi-Fi",
          status: "submitted",
          affectedCount: badCount,
          createdAt: NOW_ISO,
        },
        { now: () => NOW_ISO },
      );
      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.equal(res.reason, "invalid_affected_count");
      }
    }
  });

  it("29. rejects malformed complaint UUIDs cleanly", () => {
    const res = calculatePriorityRecommendation(
      {
        issueId: "bad-uuid",
        title: "Title",
        description: "Description",
        category: "Other",
        status: "submitted",
        createdAt: NOW_ISO,
      },
      { now: () => NOW_ISO },
    );
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.reason, "invalid_issue_id");
    }
  });

  it("30. rejects unsupported statuses and inactive resolved/rejected tickets", () => {
    const resolvedRes = calculatePriorityRecommendation(
      {
        issueId: ISSUE_UUID,
        title: "Old ticket",
        description: "Already resolved issue.",
        category: "Safety",
        status: "resolved",
        createdAt: NOW_ISO,
      },
      { now: () => NOW_ISO },
    );
    assert.equal(resolvedRes.ok, false);
    if (!resolvedRes.ok) {
      assert.equal(resolvedRes.reason, "inactive_status");
    }

    const unknownStatusRes = calculatePriorityRecommendation(
      {
        issueId: ISSUE_UUID,
        title: "Bad status",
        description: "Strange status row.",
        category: "Safety",
        status: "archived",
        createdAt: NOW_ISO,
      },
      { now: () => NOW_ISO },
    );
    assert.equal(unknownStatusRes.ok, false);
    if (!unknownStatusRes.ok) {
      assert.equal(unknownStatusRes.reason, "unsupported_status");
    }
  });

  it("31. rejects missing required title or description fields cleanly", () => {
    const res = calculatePriorityRecommendation(
      {
        issueId: ISSUE_UUID,
        title: " ",
        description: "Body here",
        category: "Safety",
        status: "submitted",
        createdAt: NOW_ISO,
      },
      { now: () => NOW_ISO },
    );
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.reason, "missing_required_fields");
    }
  });

  it("32. produces deterministic identical output across repeated invocations", () => {
    const input = {
      issueId: ISSUE_UUID,
      title: "Power outage in Hostel B",
      description: "Complete outage affecting students since last week.",
      category: "Electricity",
      status: "submitted",
      affectedCount: 120,
      createdAt: "2026-12-01T11:00:00.000Z",
    };

    const run1 = calculatePriorityRecommendation(input, { now: () => NOW_ISO });
    const run2 = calculatePriorityRecommendation(input, { now: () => NOW_ISO });
    assert.deepEqual(run1, run2);
    assert.equal(run1.ok, true);
    if (run1.ok) {
      assert.equal(run1.recommendation.engineVersion, PRIORITY_ENGINE_VERSION);
      assert.equal(run1.recommendation.explanations.length, 4);
    }
  });

  // --------------------------------------------------------------------------
  // Section D: Authorization, recalculation & persistence tests
  // --------------------------------------------------------------------------
  it("33. denies unauthenticated users from calculating or applying priority", async () => {
    const { client, capture } = createPriorityMockClient({ user: null });

    const calcRes = await getIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );
    const applyRes = await applyIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(calcRes.ok, false);
    assert.equal(applyRes.ok, false);
    if (!calcRes.ok) assert.equal(calcRes.reason, "unauthenticated");
    if (!applyRes.ok) assert.equal(applyRes.reason, "unauthenticated");
    assert.equal(capture.queriedTables.includes("issues"), false);
  });

  it("34. denies authenticated students from priority calculation, apply, or override", async () => {
    const { client, capture } = createPriorityMockClient({
      user: { id: STUDENT_UUID },
      profile: {
        id: STUDENT_UUID,
        full_name: "Student User",
        role: "student",
        department_id: null,
      },
    });

    const calcRes = await getIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );
    const applyRes = await applyIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );
    const overrideRes = await setManualIssuePriority(
      { issueId: ISSUE_UUID, priority: "critical" },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(calcRes.ok, false);
    assert.equal(applyRes.ok, false);
    assert.equal(overrideRes.ok, false);
    if (!calcRes.ok) assert.equal(calcRes.reason, "forbidden");
    assert.equal(capture.queriedTables.includes("issues"), false);
  });

  it("35. denies department_staff from calculating, applying, or overriding campus priority", async () => {
    const { client, capture } = createPriorityMockClient({
      user: { id: STAFF_UUID },
      profile: {
        id: STAFF_UUID,
        full_name: "Staff User",
        role: "department_staff",
        department_id: DEPT_IT_UUID,
      },
    });

    const calcRes = await getIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );
    const applyRes = await applyIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(calcRes.ok, false);
    assert.equal(applyRes.ok, false);
    if (!applyRes.ok) assert.equal(applyRes.reason, "forbidden");
    assert.equal(capture.updatePayloads.length, 0);
  });

  it("36. allows verified admin to compute priority recommendation without DB writes", async () => {
    const { client, capture, issuesStore } = createPriorityMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Admin User",
        role: "admin",
        department_id: null,
      },
      issues: [
        {
          id: ISSUE_UUID,
          ticket_number: "CP-2026-00200",
          title: "Exposed live wire in main corridor",
          description: "Sparking cable near drinking fountain.",
          category: "Safety",
          status: "submitted",
          priority: "medium",
          affected_count: 150,
          department_id: null,
          duplicate_of: null,
          ai_analysis: null,
          created_at: "2026-12-01T11:00:00.000Z",
        },
      ],
    });

    const res = await getIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client, now: () => NOW_ISO },
    );

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.currentPriority, "medium");
      assert.equal(res.recommendation.recommendedPriority, "critical");
      assert.ok(res.recommendation.score >= 75);
    }
    assert.equal(capture.updatePayloads.length, 0);
    assert.equal(issuesStore[0]?.priority, "medium");
  });

  it("37. allows verified admin to explicitly apply server-recalculated priority", async () => {
    const { client, capture, issuesStore } = createPriorityMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Admin User",
        role: "admin",
        department_id: null,
      },
      issues: [
        {
          id: ISSUE_UUID,
          ticket_number: "CP-2026-00201",
          title: "Safety barrier broken near stairs",
          description: "Structural hazard on second floor.",
          category: "Safety",
          status: "submitted",
          priority: "medium",
          affected_count: 200,
          department_id: null,
          duplicate_of: null,
          ai_analysis: null,
          created_at: "2026-11-28T11:00:00.000Z",
        },
      ],
    });

    const applyRes = await applyIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client, now: () => NOW_ISO },
    );

    assert.equal(applyRes.ok, true);
    if (applyRes.ok) {
      assert.equal(applyRes.previousPriority, "medium");
      assert.equal(applyRes.priority, "critical");
    }
    assert.equal(issuesStore[0]?.priority, "critical");
    assert.equal(capture.updatePayloads.length, 1);
  });

  it("38. ignores any client-supplied priority or score tamper attempts", async () => {
    const { client, issuesStore } = createPriorityMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Admin User",
        role: "admin",
        department_id: null,
      },
      issues: [
        {
          id: ISSUE_UUID,
          ticket_number: "CP-2026-00202",
          title: "Dustbin full near garden",
          description: "Regular cleaning needed.",
          category: "Other",
          status: "submitted",
          priority: "medium",
          affected_count: 1,
          department_id: null,
          duplicate_of: null,
          ai_analysis: null,
          created_at: NOW_ISO,
        },
      ],
    });

    const forgedInput = {
      issueId: ISSUE_UUID,
      priority: "critical",
      score: 100,
      engineVersion: "forged",
    } as unknown as { issueId: string };

    const applyRes = await applyIssuePriorityRecommendation(forgedInput, {
      isConfigured: () => true,
      getClient: async () => client,
      now: () => NOW_ISO,
    });

    assert.equal(applyRes.ok, true);
    if (applyRes.ok) {
      // Other baseline U=30, I=40, A~8.14, D=0 -> P = 0.35*30 + 0.30*40 + 0.20*8.14 = 24.13 -> 24 -> "low"
      assert.equal(applyRes.priority, "low");
    }
    assert.equal(issuesStore[0]?.priority, "low");
  });

  it("39. recalculates priority from fresh DB state immediately before applying", async () => {
    const dbRow: MockPriorityIssueRow = {
      id: ISSUE_UUID,
      ticket_number: "CP-2026-00203",
      title: "Classroom chair loose",
      description: "Minor repair needed.",
      category: "Other",
      status: "submitted",
      priority: "low",
      affected_count: 1,
      department_id: null,
      duplicate_of: null,
      ai_analysis: null,
      created_at: NOW_ISO,
    };
    const { client, issuesStore } = createPriorityMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Admin User",
        role: "admin",
        department_id: null,
      },
      issues: [dbRow],
    });

    // Mutate DB state before apply runs to simulate changed complaint severity in DB.
    issuesStore[0]!.category = "Safety";
    issuesStore[0]!.affected_count = 300;
    issuesStore[0]!.created_at = "2026-11-10T11:00:00.000Z";

    const applyRes = await applyIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client, now: () => NOW_ISO },
    );

    assert.equal(applyRes.ok, true);
    if (applyRes.ok) {
      assert.equal(applyRes.priority, "critical");
    }
  });

  it("40. updates strictly the issues.priority column without extra fields", async () => {
    const { client, capture } = createPriorityMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Admin User",
        role: "admin",
        department_id: null,
      },
      issues: [
        {
          id: ISSUE_UUID,
          ticket_number: "CP-2026-00204",
          title: "Broken switchboard",
          description: "Sparking hazard in lab.",
          category: "Electricity",
          status: "submitted",
          priority: "medium",
          affected_count: 20,
          department_id: null,
          duplicate_of: null,
          ai_analysis: null,
          created_at: NOW_ISO,
        },
      ],
    });

    await applyIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client, now: () => NOW_ISO },
    );

    assert.equal(capture.updatePayloads.length, 1);
    assert.deepEqual(Object.keys(capture.updatePayloads[0]!), ["priority"]);
  });

  it("41. handles database update errors safely without exposing SQL internals", async () => {
    const { client } = createPriorityMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Admin User",
        role: "admin",
        department_id: null,
      },
      issues: [
        {
          id: ISSUE_UUID,
          ticket_number: "CP-2026-00205",
          title: "Broken switchboard",
          description: "Sparking hazard in lab.",
          category: "Electricity",
          status: "submitted",
          priority: "medium",
          affected_count: 20,
          department_id: null,
          duplicate_of: null,
          ai_analysis: null,
          created_at: NOW_ISO,
        },
      ],
      updateError: { code: "42501", message: "PostgreSQL raw policy stacktrace" },
    });

    const res = await applyIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client, now: () => NOW_ISO },
    );

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.reason, "database_error");
      assert.equal(res.message.includes("PostgreSQL raw"), false);
    }
  });

  it("42. supports explicit manual priority override independently from engine recommendations", async () => {
    const { client, capture, issuesStore } = createPriorityMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Admin User",
        role: "admin",
        department_id: null,
      },
      issues: [
        {
          id: ISSUE_UUID,
          ticket_number: "CP-2026-00206",
          title: "Broken door",
          description: "Door hinge loose.",
          category: "Other",
          status: "submitted",
          priority: "medium",
          affected_count: 1,
          department_id: null,
          duplicate_of: null,
          ai_analysis: null,
          created_at: NOW_ISO,
        },
      ],
    });

    const overrideRes = await setManualIssuePriority(
      { issueId: ISSUE_UUID, priority: "high" },
      { isConfigured: () => true, getClient: async () => client },
    );

    assert.equal(overrideRes.ok, true);
    if (overrideRes.ok) {
      assert.equal(overrideRes.previousPriority, "medium");
      assert.equal(overrideRes.priority, "high");
    }
    assert.equal(issuesStore[0]?.priority, "high");
    assert.deepEqual(Object.keys(capture.updatePayloads[0]!), ["priority"]);
  });

  it("43. confirms zero Gemini calls, zero API secrets, and zero service_role usage", () => {
    const root = process.cwd();
    const engineSource = readFileSync(
      path.join(root, "src/lib/priority/priority-engine.ts"),
      "utf8",
    );
    const mgmtServiceSource = readFileSync(
      path.join(root, "src/features/management/service.ts"),
      "utf8",
    );

    assert.equal(engineSource.includes("@google/genai"), false);
    assert.equal(engineSource.includes("GEMINI_API_KEY"), false);
    assert.equal(engineSource.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(mgmtServiceSource.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(mgmtServiceSource.includes("ai-analysis-writer"), false);
  });

  it("44. preserves status, department_id, duplicate_of, ai_analysis, and issue_updates on priority apply", async () => {
    const existingAi = {
      type: "complaint_classification",
      suggested_category: "Electricity",
    };
    const { client, capture, issuesStore } = createPriorityMockClient({
      user: { id: ADMIN_UUID },
      profile: {
        id: ADMIN_UUID,
        full_name: "Admin User",
        role: "admin",
        department_id: null,
      },
      issues: [
        {
          id: ISSUE_UUID,
          ticket_number: "CP-2026-00207",
          title: "Sparking cable in corridor",
          description: "Live wire hazard.",
          category: "Electricity",
          status: "assigned",
          priority: "medium",
          affected_count: 50,
          department_id: DEPT_IT_UUID,
          duplicate_of: null,
          ai_analysis: existingAi,
          created_at: "2026-12-01T11:00:00.000Z",
        },
      ],
    });

    const applyRes = await applyIssuePriorityRecommendation(
      { issueId: ISSUE_UUID },
      { isConfigured: () => true, getClient: async () => client, now: () => NOW_ISO },
    );

    assert.equal(applyRes.ok, true);
    assert.equal(capture.touchedUpdatesTable, false);
    assert.equal(capture.usedRpc, false);
    assert.equal(issuesStore[0]?.status, "assigned");
    assert.equal(issuesStore[0]?.department_id, DEPT_IT_UUID);
    assert.equal(issuesStore[0]?.duplicate_of, null);
    assert.deepEqual(issuesStore[0]?.ai_analysis, existingAi);
  });
});
