import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DATABASE_ISSUE_PRIORITIES,
  DATABASE_ISSUE_STATUSES,
  DATABASE_NOTIFICATION_TYPES,
  DATABASE_USER_ROLES,
  type Database,
  type IssueAiAnalysisPayload,
  type IssueInsert,
  type IssueRow,
  type Json,
  type TableName,
} from "@/types/database";

const MIGRATION_PATH = path.join(
  process.cwd(),
  "supabase/migrations/20261207224500_initial_database_schema.sql",
);

const SCHEMA_DOCS_PATH = path.join(process.cwd(), "docs/DATABASE_SCHEMA.md");

const MIGRATION_SQL = readFileSync(MIGRATION_PATH, "utf8");
const SCHEMA_DOCS = readFileSync(SCHEMA_DOCS_PATH, "utf8");

function stripSqlComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/--.*$/gm, "");
}

function extractEnumValues(sql: string, enumName: string): string[] {
  const regex = new RegExp(
    `CREATE\\s+TYPE\\s+public\\.${enumName}\\s+AS\\s+ENUM\\s*\\(([\\s\\S]*?)\\);`,
    "i",
  );
  const match = regex.exec(sql);
  assert.ok(match, `Missing enum definition for public.${enumName}`);

  return Array.from(match[1]!.matchAll(/'([^']+)'/g)).map((m) => m[1]!);
}

function extractTableBlock(sql: string, tableName: string): string {
  const regex = new RegExp(
    `CREATE\\s+TABLE\\s+public\\.${tableName}\\s*\\(([\\s\\S]*?)\\n\\);`,
    "i",
  );
  const match = regex.exec(sql);
  assert.ok(match, `Missing CREATE TABLE definition for public.${tableName}`);
  return match[1]!;
}

describe("Initial Supabase PostgreSQL schema migration", () => {
  const cleanSql = stripSqlComments(MIGRATION_SQL);

  it("has balanced parentheses and non-empty SQL statements", () => {
    let depth = 0;
    for (const ch of cleanSql) {
      if (ch === "(") depth += 1;
      if (ch === ")") depth -= 1;
      assert.ok(depth >= 0, "Unexpected closing parenthesis in migration SQL");
    }
    assert.equal(depth, 0, "Unbalanced parentheses in migration SQL");
  });

  it("defines all four domain enum types matching TypeScript constants", () => {
    assert.deepEqual(
      extractEnumValues(cleanSql, "user_role"),
      [...DATABASE_USER_ROLES],
    );
    assert.deepEqual(
      extractEnumValues(cleanSql, "issue_priority"),
      [...DATABASE_ISSUE_PRIORITIES],
    );
    assert.deepEqual(
      extractEnumValues(cleanSql, "issue_status"),
      [...DATABASE_ISSUE_STATUSES],
    );
    assert.deepEqual(
      extractEnumValues(cleanSql, "notification_type"),
      [...DATABASE_NOTIFICATION_TYPES],
    );
  });

  it("creates all six core tables with primary keys, foreign keys, and constraints", () => {
    const expectedTables: readonly TableName[] = [
      "departments",
      "profiles",
      "issues",
      "issue_updates",
      "issue_comments",
      "notifications",
    ];

    for (const table of expectedTables) {
      const block = extractTableBlock(cleanSql, table);
      assert.match(block, /\bPRIMARY KEY\b/i, `${table} must define a PRIMARY KEY`);
      assert.match(
        block,
        /\bcreated_at\s+timestamptz\s+NOT NULL\s+DEFAULT\s+now\(\)/i,
        `${table} created_at must default to now()`,
      );
      if (/\bupdated_at\s+timestamptz\b/i.test(block)) {
        assert.match(
          block,
          /\bupdated_at\s+timestamptz\s+NOT NULL\s+DEFAULT\s+now\(\)/i,
          `${table} updated_at must default to now()`,
        );
      }
      assert.equal(
        /DEFAULT\s+timezone\s*\(/i.test(block),
        false,
        `${table} must not default timestamptz columns to timezone(...)`,
      );
    }

    const departmentsBlock = extractTableBlock(cleanSql, "departments");
    assert.match(departmentsBlock, /UNIQUE\s*\(name\)/i);
    assert.match(departmentsBlock, /UNIQUE\s*\(code\)/i);

    const profilesBlock = extractTableBlock(cleanSql, "profiles");
    assert.match(
      profilesBlock,
      /FOREIGN KEY\s*\(id\)\s*REFERENCES\s+auth\.users\s*\(id\)\s*ON DELETE CASCADE/i,
    );
    assert.match(
      profilesBlock,
      /FOREIGN KEY\s*\(department_id\)\s*REFERENCES\s+public\.departments\s*\(id\)\s*ON DELETE SET NULL/i,
    );

    const issuesBlock = extractTableBlock(cleanSql, "issues");
    assert.match(issuesBlock, /UNIQUE\s*\(ticket_number\)/i);
    assert.match(issuesBlock, /CHECK\s*\(affected_count\s*>=\s*0\)/i);
    assert.match(
      issuesBlock,
      /CHECK\s*\(duplicate_of IS NULL OR duplicate_of <> id\)/i,
    );
    assert.match(
      issuesBlock,
      /FOREIGN KEY\s*\(reporter_id\)\s*REFERENCES\s+public\.profiles\s*\(id\)\s*ON DELETE RESTRICT/i,
    );
    assert.match(
      issuesBlock,
      /FOREIGN KEY\s*\(duplicate_of\)\s*REFERENCES\s+public\.issues\s*\(id\)\s*ON DELETE SET NULL/i,
    );
    assert.match(issuesBlock, /\bai_analysis\s+jsonb\b/i);

    const updatesBlock = extractTableBlock(cleanSql, "issue_updates");
    assert.match(
      updatesBlock,
      /FOREIGN KEY\s*\(issue_id\)\s*REFERENCES\s+public\.issues\s*\(id\)\s*ON DELETE CASCADE/i,
    );
    assert.match(
      updatesBlock,
      /FOREIGN KEY\s*\(actor_id\)\s*REFERENCES\s+public\.profiles\s*\(id\)\s*ON DELETE SET NULL/i,
    );

    const commentsBlock = extractTableBlock(cleanSql, "issue_comments");
    assert.match(
      commentsBlock,
      /FOREIGN KEY\s*\(issue_id\)\s*REFERENCES\s+public\.issues\s*\(id\)\s*ON DELETE CASCADE/i,
    );
    assert.match(
      commentsBlock,
      /FOREIGN KEY\s*\(author_id\)\s*REFERENCES\s+public\.profiles\s*\(id\)\s*ON DELETE RESTRICT/i,
    );

    const notificationsBlock = extractTableBlock(cleanSql, "notifications");
    assert.match(
      notificationsBlock,
      /FOREIGN KEY\s*\(user_id\)\s*REFERENCES\s+public\.profiles\s*\(id\)\s*ON DELETE CASCADE/i,
    );
    assert.match(
      notificationsBlock,
      /FOREIGN KEY\s*\(issue_id\)\s*REFERENCES\s+public\.issues\s*\(id\)\s*ON DELETE SET NULL/i,
    );
  });

  it("defines concurrency-safe UTC-year sequence ticket generation and now()-based timestamp triggers", () => {
    assert.match(cleanSql, /CREATE SEQUENCE public\.issue_ticket_number_seq/i);
    assert.match(
      cleanSql,
      /CREATE OR REPLACE FUNCTION public\.generate_issue_ticket_number\(\)/i,
    );
    assert.match(cleanSql, /nextval\('public\.issue_ticket_number_seq'\)/i);
    assert.match(
      cleanSql,
      /to_char\(\s*timezone\(\s*'utc'\s*,\s*now\(\)\s*\)\s*,\s*'YYYY'\s*\)/i,
    );

    const setUpdatedAtMatch =
      /CREATE OR REPLACE FUNCTION public\.set_updated_at\(\)[\s\S]*?\$\$([\s\S]*?)\$\$;/i.exec(
        cleanSql,
      );
    assert.ok(setUpdatedAtMatch, "Missing public.set_updated_at() function");
    assert.match(setUpdatedAtMatch[1]!, /NEW\.updated_at\s*:=\s*now\(\)\s*;/i);
    assert.equal(
      /timezone\s*\(/i.test(setUpdatedAtMatch[1]!),
      false,
      "set_updated_at() must assign now() directly without timezone('utc', ...)",
    );

    const updatedAtTriggerTables = [
      "departments",
      "profiles",
      "issues",
      "issue_comments",
    ];
    for (const table of updatedAtTriggerTables) {
      assert.match(
        cleanSql,
        new RegExp(`BEFORE UPDATE ON public\\.${table}`, "i"),
      );
    }
  });

  it("documents auth-user cascade vs historical authorship RESTRICT interaction", () => {
    assert.match(SCHEMA_DOCS, /ON DELETE CASCADE/i);
    assert.match(SCHEMA_DOCS, /ON DELETE RESTRICT/i);
    assert.match(SCHEMA_DOCS, /anonymize|deactivat/i);
  });

  it("creates targeted indexes including unread notifications partial index", () => {
    const requiredIndexes = [
      "idx_departments_is_active",
      "idx_profiles_role",
      "idx_profiles_department_id",
      "idx_issues_reporter_created_at",
      "idx_issues_department_status",
      "idx_issues_status_priority_created_at",
      "idx_issues_category",
      "idx_issues_created_at_desc",
      "idx_issues_duplicate_of",
      "idx_issue_updates_issue_created_at",
      "idx_issue_updates_actor_id",
      "idx_issue_comments_issue_created_at",
      "idx_issue_comments_author_id",
      "idx_notifications_user_created_at",
      "idx_notifications_user_unread",
      "idx_notifications_issue_id",
    ];

    for (const indexName of requiredIndexes) {
      assert.match(
        cleanSql,
        new RegExp(`CREATE INDEX ${indexName}\\b`, "i"),
        `Expected index ${indexName} to exist`,
      );
    }
  });

  it("respects Milestone 3.2 scope boundaries (no RLS policies, auth triggers, or seed data)", () => {
    assert.equal(/ENABLE ROW LEVEL SECURITY/i.test(cleanSql), false);
    assert.equal(/CREATE POLICY/i.test(cleanSql), false);
    assert.equal(/ON auth\.users/i.test(cleanSql), false);
    assert.equal(/INSERT INTO/i.test(cleanSql), false);
  });

  it("aligns TypeScript Database types cleanly with SupabaseClient generics", () => {
    // Compile-time structural compatibility verification with SupabaseClient<Database>
    type IssuesTableClient = ReturnType<SupabaseClient<Database>["from"]>;
    const typeCheckClient: IssuesTableClient | null = null;
    assert.equal(typeCheckClient, null);

    const samplePayload: IssueAiAnalysisPayload = {
      suggestedCategory: "IT Infrastructure",
      suggestedPriority: "high",
      confidence: 0.92,
    };
    const jsonPayload: Json = samplePayload;

    const sampleInsert: IssueInsert = {
      reporter_id: "00000000-0000-0000-0000-000000000001",
      title: "Sample structural type alignment check",
      description: "Verifies insert shape without hitting a database.",
      category: "IT Infrastructure",
      location: "Central Library",
      ai_analysis: jsonPayload,
    };
    const sampleRow: Pick<IssueRow, "ticket_number" | "status" | "priority"> = {
      ticket_number: "CP-2026-00001",
      status: "submitted",
      priority: "medium",
    };

    assert.equal(sampleInsert.title.length >= 5, true);
    assert.equal(sampleRow.status, "submitted");
    assert.ok(sampleInsert.ai_analysis);
  });
});
