import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Database,
  DatabaseIssueStatus,
  DatabaseUserRole,
  TableName,
} from "@/types/database";
import {
  canProfileAccessIssue,
  requireAuthenticatedUser,
  requireDepartmentAccess,
  requireIssueAccess,
  requireRole,
} from "@/lib/auth/rbac";

const INITIAL_MIGRATION_PATH = path.join(
  process.cwd(),
  "supabase/migrations/20261207224500_initial_database_schema.sql",
);
const RLS_MIGRATION_PATH = path.join(
  process.cwd(),
  "supabase/migrations/20261208084500_rbac_and_rls_policies.sql",
);

const INITIAL_SQL = readFileSync(INITIAL_MIGRATION_PATH, "utf8");
const RLS_SQL = readFileSync(RLS_MIGRATION_PATH, "utf8");

function stripSqlComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/--.*$/gm, "");
}

function createRbacMockClient(options: {
  user?: { id: string; email?: string } | null;
  profile?: {
    id: string;
    full_name: string;
    role: DatabaseUserRole;
    department_id: string | null;
  } | null;
  issue?: {
    id: string;
    reporter_id: string;
    department_id: string | null;
    status: DatabaseIssueStatus;
  } | null;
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
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: options.issue ?? null, error: null };
                  },
                };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected mock table access: ${table}`);
    },
  } as unknown as SupabaseClient<Database>;
}

describe("Milestone 3.4 — Static SQL RLS & Privilege Hardening Verification", () => {
  const cleanRlsSql = stripSqlComments(RLS_SQL);
  const cleanInitialSql = stripSqlComments(INITIAL_SQL);

  it("keeps the Milestone 3.2 initial migration untouched and has balanced SQL parentheses", () => {
    assert.equal(/\bENABLE\s+ROW\s+LEVEL\s+SECURITY\b/i.test(cleanInitialSql), false);
    assert.equal(/\bCREATE\s+POLICY\b/i.test(cleanInitialSql), false);

    let depth = 0;
    for (const ch of cleanRlsSql) {
      if (ch === "(") depth += 1;
      if (ch === ")") depth -= 1;
      assert.ok(depth >= 0, "Unexpected closing parenthesis in RLS migration SQL");
    }
    assert.equal(depth, 0, "Unbalanced parentheses in RLS migration SQL");
  });

  it("enables Row Level Security on all six public tables", () => {
    const tables: readonly TableName[] = [
      "departments",
      "profiles",
      "issues",
      "issue_updates",
      "issue_comments",
      "notifications",
    ];

    for (const table of tables) {
      assert.match(
        cleanRlsSql,
        new RegExp(`ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY\\s*;`, "i"),
        `RLS must be enabled on public.${table}`,
      );
    }
  });

  it("defines hardened helper functions with trusted invoker/definer semantics and service_role access", () => {
    assert.match(
      cleanRlsSql,
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.current_user_role\(\)\s*RETURNS\s+public\.user_role[\s\S]*?SECURITY\s+DEFINER[\s\S]*?SET\s+search_path\s*=\s*pg_catalog,\s*public/i,
    );
    assert.match(
      cleanRlsSql,
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.current_user_department_id\(\)\s*RETURNS\s+uuid[\s\S]*?SECURITY\s+DEFINER[\s\S]*?SET\s+search_path\s*=\s*pg_catalog,\s*public/i,
    );

    // is_trusted_db_actor MUST be SECURITY INVOKER (never SECURITY DEFINER)
    const trustedActorMatch = /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.is_trusted_db_actor\(\)[\s\S]*?\$\$;/i.exec(
      cleanRlsSql,
    );
    assert.ok(trustedActorMatch, "Missing public.is_trusted_db_actor() definition");
    assert.match(trustedActorMatch[0], /\bSECURITY\s+INVOKER\b/i);
    assert.equal(/\bSECURITY\s+DEFINER\b/i.test(trustedActorMatch[0]), false);
    assert.match(trustedActorMatch[0], /SET\s+search_path\s*=\s*pg_catalog,\s*public/i);
    assert.match(trustedActorMatch[0], /current_user\s+IN\s*\(\s*'postgres'\s*,\s*'supabase_admin'\s*,\s*'service_role'\s*\)/i);

    for (const fnName of [
      "current_user_role",
      "current_user_department_id",
      "is_trusted_db_actor",
    ]) {
      assert.match(
        cleanRlsSql,
        new RegExp(
          `REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${fnName}\\(\\)\\s+FROM\\s+PUBLIC,\\s*anon,\\s*authenticated`,
          "i",
        ),
      );
      assert.match(
        cleanRlsSql,
        new RegExp(
          `GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${fnName}\\(\\)\\s+TO\\s+(?:authenticated,\\s*service_role|service_role)`,
          "i",
        ),
      );
    }

    assert.match(
      cleanRlsSql,
      /REVOKE\s+ALL\s+ON\s+FUNCTION[\s\S]*?guard_profile_privilege_columns\(\)[\s\S]*?guard_issue_immutability\(\)[\s\S]*?guard_issue_comment_immutability\(\)[\s\S]*?guard_notification_immutability\(\)\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i,
    );
  });

  it("enforces column-level INSERT grants and least-privilege table/sequence grants with zero anon access", () => {
    const extractGrantInsertCols = (tableName: string): string[] => {
      const match = new RegExp(
        `GRANT\\s+INSERT\\s*\\(([^)]+)\\)\\s*ON\\s+TABLE\\s+public\\.${tableName}\\s+TO\\s+authenticated\\s*;`,
        "i",
      ).exec(cleanRlsSql);
      assert.ok(match, `Missing column-level INSERT grant on public.${tableName}`);
      return match[1]!
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
    };

    assert.match(
      cleanRlsSql,
      /REVOKE\s+ALL\s+ON\s+TABLE[\s\S]*?FROM\s+PUBLIC,\s*anon,\s*authenticated/i,
    );
    assert.equal(/\bTO\s+anon\b/i.test(cleanRlsSql), false);

    // Zero unintended table-level INSERT grants to authenticated
    assert.equal(
      /\bGRANT\s+[^;]*\bINSERT\b(?!\s*\()[^;]*\bON\s+TABLE\s+public\.[\s\S]*?\bTO\s+authenticated\b/i.test(
        cleanRlsSql,
      ),
      false,
      "authenticated must never receive table-level INSERT without a column list",
    );

    // Verify exact column-level INSERT lists protect DB-generated/workflow columns
    assert.deepEqual(extractGrantInsertCols("departments"), [
      "name",
      "code",
      "description",
      "is_active",
    ]);
    assert.deepEqual(extractGrantInsertCols("profiles"), [
      "id",
      "full_name",
      "role",
      "department_id",
    ]);
    const issueInsertCols = extractGrantInsertCols("issues");
    assert.deepEqual(issueInsertCols, [
      "reporter_id",
      "title",
      "description",
      "category",
      "location",
      "affected_count",
    ]);
    for (const protectedCol of [
      "id",
      "ticket_number",
      "department_id",
      "priority",
      "status",
      "duplicate_of",
      "ai_analysis",
      "created_at",
      "updated_at",
      "resolved_at",
    ]) {
      assert.equal(
        issueInsertCols.includes(protectedCol),
        false,
        `issues INSERT grant must exclude generated/protected column ${protectedCol}`,
      );
    }
    assert.deepEqual(extractGrantInsertCols("issue_updates"), [
      "issue_id",
      "actor_id",
      "previous_status",
      "new_status",
      "description",
    ]);
    assert.deepEqual(extractGrantInsertCols("issue_comments"), [
      "issue_id",
      "author_id",
      "body",
    ]);

    // Sequence privileges required for ticket generation
    assert.match(
      cleanRlsSql,
      /GRANT\s+USAGE,\s*SELECT\s+ON\s+SEQUENCE\s+public\.issue_ticket_number_seq\s+TO\s+authenticated/i,
    );

    // Append-only issue_updates: authenticated has SELECT + column INSERT only (no UPDATE/DELETE)
    assert.match(
      cleanRlsSql,
      /GRANT\s+SELECT\s+ON\s+TABLE\s+public\.issue_updates\s+TO\s+authenticated/i,
    );
    assert.equal(
      /\bGRANT\s+[^;]*\b(?:UPDATE|DELETE)\b[^;]*\bON\s+TABLE\s+public\.issue_updates\s+TO\s+authenticated\b/i.test(
        cleanRlsSql,
      ),
      false,
    );

    // Notifications: recipient SELECT + read_at-only UPDATE (zero client INSERT/DELETE)
    assert.match(
      cleanRlsSql,
      /GRANT\s+SELECT\s+ON\s+TABLE\s+public\.notifications\s+TO\s+authenticated/i,
    );
    assert.match(
      cleanRlsSql,
      /GRANT\s+UPDATE\s*\(\s*read_at\s*\)\s+ON\s+TABLE\s+public\.notifications\s+TO\s+authenticated/i,
    );
    assert.equal(
      /\bGRANT\s+[^;]*\b(?:INSERT|DELETE)\b[^;]*\bON\s+TABLE\s+public\.notifications\s+TO\s+authenticated\b/i.test(
        cleanRlsSql,
      ),
      false,
    );

    // Comments: UPDATE limited strictly to body
    assert.match(
      cleanRlsSql,
      /GRANT\s+UPDATE\s*\(\s*body\s*\)\s+ON\s+TABLE\s+public\.issue_comments\s+TO\s+authenticated/i,
    );
  });

  it("avoids permissive USING(true) or WITH CHECK(true) policies and FOR ALL wildcards", () => {
    assert.equal(/USING\s*\(\s*true\s*\)/i.test(cleanRlsSql), false);
    assert.equal(/WITH\s+CHECK\s*\(\s*true\s*\)/i.test(cleanRlsSql), false);
    assert.equal(/\bFOR\s+ALL\b/i.test(cleanRlsSql), false);
  });

  it("installs BEFORE UPDATE immutability guard triggers and required operation policies", () => {
    const requiredTriggers = [
      "guard_profiles_privilege_columns",
      "guard_issues_immutability",
      "guard_issue_comments_immutability",
      "guard_notifications_immutability",
    ];
    for (const triggerName of requiredTriggers) {
      assert.match(
        cleanRlsSql,
        new RegExp(`CREATE\\s+TRIGGER\\s+${triggerName}\\b`, "i"),
      );
    }

    const requiredPolicies = [
      "departments_select_authenticated",
      "departments_insert_admin",
      "departments_update_admin",
      "departments_delete_admin",
      "profiles_select_self_or_admin",
      "profiles_insert_student_self",
      "profiles_insert_admin",
      "profiles_update_self",
      "profiles_update_admin",
      "issues_select_scoped",
      "issues_insert_student",
      "issues_insert_admin",
      "issues_update_staff",
      "issues_update_admin",
      "issues_delete_admin",
      "issue_updates_select_parent_issue",
      "issue_updates_insert_staff_or_admin",
      "issue_comments_select_parent_issue",
      "issue_comments_insert_permitted",
      "issue_comments_update_author",
      "issue_comments_delete_admin",
      "notifications_select_owner",
      "notifications_update_owner",
    ];
    for (const policyName of requiredPolicies) {
      assert.match(
        cleanRlsSql,
        new RegExp(`CREATE\\s+POLICY\\s+${policyName}\\b`, "i"),
        `Missing expected policy ${policyName}`,
      );
    }

    // Explicitly verify students cannot update issues and cannot insert/delete notifications
    assert.equal(/issues_update_student/i.test(cleanRlsSql), false);
    assert.equal(/notifications_insert/i.test(cleanRlsSql), false);
    assert.equal(/notifications_delete/i.test(cleanRlsSql), false);
    assert.equal(/issue_updates_update/i.test(cleanRlsSql), false);
    assert.equal(/issue_updates_delete/i.test(cleanRlsSql), false);
  });

  it("restricts department_staff duplicate_of links to same-department issues while preserving admin/service_role and NULL", () => {
    const issueGuardMatch =
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.guard_issue_immutability\(\)[\s\S]*?\$\$;/i.exec(
        cleanRlsSql,
      );
    assert.ok(issueGuardMatch, "Missing public.guard_issue_immutability() definition");
    const guardBody = issueGuardMatch[0];

    const trustedIdx = guardBody.search(/IF\s+public\.is_trusted_db_actor\(\)\s+THEN/i);
    const dupCheckIdx = guardBody.search(/IF\s+NEW\.duplicate_of\s+IS\s+NOT\s+NULL/i);
    assert.ok(trustedIdx >= 0, "Expected is_trusted_db_actor() early return");
    assert.ok(dupCheckIdx > trustedIdx, "Admin/service_role bypass must precede staff duplicate_of check");

    assert.match(
      guardBody,
      /IF\s+NEW\.duplicate_of\s+IS\s+NOT\s+NULL\s+AND\s+NEW\.duplicate_of\s+IS\s+DISTINCT\s+FROM\s+OLD\.duplicate_of\s+THEN[\s\S]*?NEW\.duplicate_of\s*=\s*NEW\.id[\s\S]*?FROM\s+public\.issues\s+AS\s+target[\s\S]*?target\.id\s*=\s*NEW\.duplicate_of[\s\S]*?target\.department_id\s+IS\s+NOT\s+NULL[\s\S]*?target\.department_id\s*=\s*public\.current_user_department_id\(\)[\s\S]*?ERRCODE\s*=\s*'42501'/i,
    );
  });

  it("never places secret keys or service-role credentials inside SQL migrations", () => {
    assert.equal(cleanRlsSql.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
    assert.equal(cleanRlsSql.includes("sb_secret"), false);
  });
});

describe("Milestone 3.4 — Server-Side TypeScript RBAC Helpers", () => {
  it("rejects unauthenticated and missing-profile callers safely", async () => {
    const unauthClient = createRbacMockClient({ user: null });
    const unauth = await requireAuthenticatedUser(unauthClient);
    assert.equal(unauth.ok, false);
    if (!unauth.ok) {
      assert.equal(unauth.reason, "unauthenticated");
      assert.equal(unauth.error.statusCode, 401);
    }

    const noProfileClient = createRbacMockClient({
      user: { id: "user-1" },
      profile: null,
    });
    const noProfile = await requireAuthenticatedUser(noProfileClient);
    assert.equal(noProfile.ok, false);
    if (!noProfile.ok) {
      assert.equal(noProfile.reason, "profile_unavailable");
      assert.equal(noProfile.error.statusCode, 403);
    }
  });

  it("enforces persisted roles and department membership accurately", async () => {
    const studentClient = createRbacMockClient({
      user: { id: "stu-1" },
      profile: { id: "stu-1", full_name: "Student One", role: "student", department_id: null },
    });
    const staffClient = createRbacMockClient({
      user: { id: "staff-1" },
      profile: {
        id: "staff-1",
        full_name: "Staff One",
        role: "department_staff",
        department_id: "dept-it",
      },
    });
    const unassignedStaffClient = createRbacMockClient({
      user: { id: "staff-2" },
      profile: {
        id: "staff-2",
        full_name: "Unassigned Staff",
        role: "department_staff",
        department_id: null,
      },
    });
    const adminClient = createRbacMockClient({
      user: { id: "admin-1" },
      profile: { id: "admin-1", full_name: "Admin One", role: "admin", department_id: null },
    });

    const studentRoleOk = await requireRole(["student"], studentClient);
    assert.equal(studentRoleOk.ok, true);

    const studentMgmtDenied = await requireRole(["department_staff", "admin"], studentClient);
    assert.equal(studentMgmtDenied.ok, false);
    if (!studentMgmtDenied.ok) {
      assert.equal(studentMgmtDenied.reason, "forbidden_role");
      assert.equal(studentMgmtDenied.error.statusCode, 403);
    }

    const staffNoDept = await requireDepartmentAccess("dept-it", unassignedStaffClient);
    assert.equal(staffNoDept.ok, false);
    if (!staffNoDept.ok) {
      assert.equal(staffNoDept.reason, "missing_department");
    }

    const staffWrongDept = await requireDepartmentAccess("dept-hostel", staffClient);
    assert.equal(staffWrongDept.ok, false);
    if (!staffWrongDept.ok) {
      assert.equal(staffWrongDept.reason, "department_mismatch");
    }

    const staffOwnDept = await requireDepartmentAccess("dept-it", staffClient);
    assert.equal(staffOwnDept.ok, true);

    const adminAnyDept = await requireDepartmentAccess("dept-hostel", adminClient);
    assert.equal(adminAnyDept.ok, true);
  });

  it("enforces issue ownership and department access parity with RLS", async () => {
    const studentProfile = {
      id: "stu-1",
      fullName: "Student One",
      role: "student" as const,
      departmentId: null,
    };
    const staffProfile = {
      id: "staff-1",
      fullName: "Staff One",
      role: "department_staff" as const,
      departmentId: "dept-it",
    };
    const adminProfile = {
      id: "admin-1",
      fullName: "Admin One",
      role: "admin" as const,
      departmentId: null,
    };

    const ownStudentIssue = {
      id: "issue-1",
      reporter_id: "stu-1",
      department_id: "dept-it",
      status: "assigned" as const,
    };
    const otherStudentIssue = {
      id: "issue-2",
      reporter_id: "stu-2",
      department_id: "dept-hostel",
      status: "assigned" as const,
    };

    assert.equal(canProfileAccessIssue(studentProfile, ownStudentIssue), true);
    assert.equal(canProfileAccessIssue(studentProfile, otherStudentIssue), false);
    assert.equal(canProfileAccessIssue(staffProfile, ownStudentIssue), true);
    assert.equal(canProfileAccessIssue(staffProfile, otherStudentIssue), false);
    assert.equal(canProfileAccessIssue(adminProfile, otherStudentIssue), true);

    const staffDeniedClient = createRbacMockClient({
      user: { id: "staff-1" },
      profile: {
        id: "staff-1",
        full_name: "Staff One",
        role: "department_staff",
        department_id: "dept-it",
      },
      issue: otherStudentIssue,
    });
    const denied = await requireIssueAccess("issue-2", staffDeniedClient);
    assert.equal(denied.ok, false);
    if (!denied.ok) {
      assert.equal(denied.reason, "issue_access_denied");
    }

    const staffAllowedClient = createRbacMockClient({
      user: { id: "staff-1" },
      profile: {
        id: "staff-1",
        full_name: "Staff One",
        role: "department_staff",
        department_id: "dept-it",
      },
      issue: ownStudentIssue,
    });
    const allowed = await requireIssueAccess("issue-1", staffAllowedClient);
    assert.equal(allowed.ok, true);
  });

  it("protects server-only modules and keeps TypeScript Database functions aligned", () => {
    const rbacSrc = readFileSync(path.join(process.cwd(), "src/lib/auth/rbac.ts"), "utf8");
    const envServerSrc = readFileSync(path.join(process.cwd(), "src/lib/env/server.ts"), "utf8");
    const authBarrelSrc = readFileSync(path.join(process.cwd(), "src/lib/auth/index.ts"), "utf8");
    const dbTypesSrc = readFileSync(path.join(process.cwd(), "src/types/database/index.ts"), "utf8");

    assert.equal(rbacSrc.includes('import "server-only";'), true);
    assert.equal(envServerSrc.includes('import "server-only";'), true);
    assert.equal(authBarrelSrc.includes("rbac"), false);
    assert.equal(dbTypesSrc.includes("current_user_role:"), true);
    assert.equal(dbTypesSrc.includes("current_user_department_id:"), true);
    assert.equal(dbTypesSrc.includes("is_trusted_db_actor:"), true);
  });
});
