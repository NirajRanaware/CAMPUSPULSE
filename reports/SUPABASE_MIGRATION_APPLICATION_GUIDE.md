# CAMPUSPULSE — Supabase Database Migration Application Guide

**Target Supabase Project:** `https://ntsupuzbzqkyapaghmnu.supabase.co`  
**Repository:** `C:\Projects\CAMPUSPULSE`  
**Current Project Migration State:** Empty / `No migrations`  
**Authoring Scope:** Read-only migration audit and operator guide (zero SQL files modified; zero live database changes executed)  
**Date:** 2026-12-08  

---

## 1. Chronological Execution Order & Dependencies

All four existing SQL migration files in `supabase/migrations/` **must execute sequentially in exact filename/timestamp order**:

| Step | Migration File | Size | Strict Prerequisites | Objects Created / Altered |
|---:|---|---:|---|---|
| **1** | [20261207224500_initial_database_schema.sql](file:///c:/Projects/CAMPUSPULSE/supabase/migrations/20261207224500_initial_database_schema.sql) | 11,067 B | Clean `public` schema + Supabase `auth.users` | 4 enum types (`user_role`, `issue_priority`, `issue_status`, `notification_type`), 1 sequence (`issue_ticket_number_seq`), 2 helper/trigger functions (`generate_issue_ticket_number`, `set_updated_at`), 6 core tables (`departments`, `profiles`, `issues`, `issue_updates`, `issue_comments`, `notifications`), 12 indexes, 4 `updated_at` triggers |
| **2** | [20261208084500_rbac_and_rls_policies.sql](file:///c:/Projects/CAMPUSPULSE/supabase/migrations/20261208084500_rbac_and_rls_policies.sql) | 24,680 B | **Migration 1** | 3 RBAC/security helpers (`current_user_role`, `current_user_department_id`, `is_trusted_db_actor`), 4 immutability guard functions & triggers, `REVOKE ALL` cleanup, least-privilege column/table `GRANT`s, RLS enabled on all 6 tables, 23 fail-closed RLS policies |
| **3** | [20261208103000_ai_analysis_write_once_helper.sql](file:///c:/Projects/CAMPUSPULSE/supabase/migrations/20261208103000_ai_analysis_write_once_helper.sql) | 2,380 B | **Migration 1** *(safest after Migration 2)* | 1 `SECURITY INVOKER` RPC (`record_initial_issue_ai_analysis`) granted exclusively to `service_role` |
| **4** | [20261208113000_notifications_events_and_outbox.sql](file:///c:/Projects/CAMPUSPULSE/supabase/migrations/20261208113000_notifications_events_and_outbox.sql) | 39,181 B | **Migrations 1 & 2** | `notifications.event_key` column + unique index, updated `guard_notification_immutability()`, `issue_events` table + RLS policy + append-only trigger, `issue_updates.issue_event_id` 1:1 FK + unique index, `notification_outbox` table + RLS locked (`0` client grants), synchronous capture trigger `trg_capture_issue_workflow_event`, internal helper `_deliver_locked_outbox_row`, and workflow/notification RPCs (`format_issue_status_label`, `assign_issue_department_atomic`, `transition_issue_status_atomic`, `dispatch_complaint_notifications`, `retry_pending_complaint_notifications`, `get_notification_outbox_summary`, `sync_my_pending_notifications`) |

**Dependency Checks Confirmed:**
- Running **Migration 2** before Migration 1 fails immediately because `user_role`, all 6 tables, and `issue_ticket_number_seq` do not yet exist.
- Running **Migration 4** before Migrations 1 & 2 fails because it alters `notifications` & `issue_updates`, references `is_trusted_db_actor()`, `profiles`, `departments`, `issue_status`, and `notification_type`, and replaces `guard_notification_immutability()` attached by Migration 2.
- Zero forward dependencies or cyclic cross-migration dependencies exist when executed in order **1 -> 2 -> 3 -> 4**.

---

## 2. Security, Safety & SQL Editor Readiness Audit

| Audit Dimension | Findings Across All 4 Migrations | Assessment |
|---|---|---|
| **Destructive Operations** | Zero `DROP TABLE`, `DROP SCHEMA`, `DROP TYPE`, `TRUNCATE`, or `DELETE` statements. Only safe `DROP TRIGGER IF EXISTS` and `DROP POLICY IF EXISTS` prior to re-creation. | **SAFE** |
| **Existing-Object Conflicts (Fresh DB vs Rerun)** | On an empty `No migrations` project, **Migrations 1–4 run cleanly once in order**. However, **Migration 1 is NOT idempotent** (`CREATE TYPE`, `CREATE SEQUENCE`, `CREATE TABLE`, `CREATE INDEX`, `CREATE TRIGGER` omit `IF NOT EXISTS`). Re-running Migration 1 cleanly after any partial/full creation will error with `"already exists"`. Migrations 2, 3, and 4 use `CREATE OR REPLACE FUNCTION`, `IF NOT EXISTS`, `DROP POLICY IF EXISTS`, and `DROP TRIGGER IF EXISTS` cleanly. | **SAFE ON FRESH DB** *(do not blindly re-run Migration 1)* |
| **Unsafe Grants / Exposure** | Zero privileges granted to `PUBLIC` or `anon` across all 8 tables, sequences, and helper functions (`REVOKE ALL ... FROM PUBLIC, anon, authenticated`). `notification_outbox` has zero table grants even to `service_role` (owner-only inside `SECURITY DEFINER` RPCs). `record_initial_issue_ai_analysis` is granted strictly to `service_role`. `_deliver_locked_outbox_row`, trigger functions, and `prevent_issue_events_mutation` remain revoked from `PUBLIC, anon, authenticated`. | **SAFE (Least-Privilege Enforced)** |
| **RLS Coverage & Recursion** | `ENABLE ROW LEVEL SECURITY` active on all **8** tables with **24** explicit policies (`departments`: 4, `profiles`: 5, `issues`: 6, `issue_updates`: 2, `issue_comments`: 4, `notifications`: 2, `issue_events`: 1, `notification_outbox`: 0 policies -> fail-closed). Helper functions `current_user_role()` and `current_user_department_id()` use zero arguments + `SECURITY DEFINER` + `SET search_path = pg_catalog, public` to avoid `42P17` RLS recursion. | **SAFE** |
| **Supabase SQL Editor Compatibility** | Pure PostgreSQL DDL/PLpgSQL (`gen_random_uuid()`, `auth.uid()`, `auth.users`). Zero `psql`-specific backslash directives (`\i`, `\echo`, `\set`). SQL Editor runs as **`postgres`**, so `SECURITY DEFINER` functions are properly owned by `postgres` and `is_trusted_db_actor()` recognizes `postgres`, `supabase_admin`, and `service_role`. | **SAFE FOR SQL EDITOR** |
| **Transaction Atomicity Note** | The SQL files do **not** contain top-level `BEGIN;` / `COMMIT;` blocks. Supabase SQL Editor normally wraps a full script run as one query batch, or if an error occurs mid-batch in an un-wrapped client, PostgreSQL stops at the failing statement. Never modify the repo `.sql` files; handle any mid-script failure safely per Section 5. | **DOCUMENTED** |
| **CLI History Tracking Note** | Executing SQL manually in the Dashboard SQL Editor creates schema objects directly without adding rows to Supabase CLI's `supabase_migrations.schema_migrations` tracking table. If you later adopt Supabase CLI (`supabase db push`), run `supabase migration repair --status applied <timestamp>` for the 4 timestamps instead of re-executing. | **IMPORTANT** |

---

## 3. Prerequisites & Required Environment Configuration

Before running or testing the full application against `https://ntsupuzbzqkyapaghmnu.supabase.co`:

1. **Environment Variables (`.env.local` — never commit or print values):**
   - `NEXT_PUBLIC_APP_URL` — e.g., `http://localhost:3000` locally (or production HTTPS URL when deployed). Used for `emailRedirectTo` (`/auth/callback`).
   - `NEXT_PUBLIC_SUPABASE_URL` — `https://ntsupuzbzqkyapaghmnu.supabase.co` *(confirmed present)*.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Project publishable client key (`sb_publishable_*`) *(confirmed present)*.
   - `SUPABASE_SERVICE_ROLE_KEY` — Required on the server **only** for write-once AI classification persistence (`record_initial_issue_ai_analysis` in Migration 3) and optional admin setup tasks. Registration, login, and standard workflows use user-scoped SSR sessions cleanly.
   - `GEMINI_API_KEY` & optional `GEMINI_MODEL` — Server-only AI features (`5.1`–`5.5`); omitted features degrade gracefully without breaking core workflows.
2. **Supabase Auth URL Configuration:**
   - In **Supabase Dashboard -> Authentication -> URL Configuration**:
     - Set **Site URL** to `http://localhost:3000`.
     - Add `http://localhost:3000/auth/callback` (or `http://localhost:3000/**`) to **Redirect URLs** so email verification and PKCE password-recovery links work.
3. **Initial Departments & Privileged Accounts (Post-Migration Operational Setup):**
   - Migrations intentionally contain zero sample data. Public `/register` can only create `student` profiles (`profiles_insert_student_self`). After migrations complete, insert active `public.departments` rows and provision `admin` / `department_staff` profiles via `postgres` (SQL Editor) or `service_role` once those users exist in `auth.users`.

---

## 4. Step-by-Step Application Guide (Supabase Dashboard SQL Editor)

> **Rule:** Use each repository `.sql` file verbatim without modifying its contents. Paste and run one complete file at a time in a fresh SQL Editor tab for project `ntsupuzbzqkyapaghmnu`.

1. **Pre-Flight Check:**
   - Open Supabase Dashboard for project `ntsupuzbzqkyapaghmnu` (`https://ntsupuzbzqkyapaghmnu.supabase.co`) -> **SQL Editor**.
   - Open a **New query** tab and confirm the `public` schema is clean (0 leftover tables from failed experiments) using the pre-check query in Section 6 (expect zero rows).

2. **Apply Migration 1 (Core Schema):**
   - Copy the **entire contents** of `supabase/migrations/20261207224500_initial_database_schema.sql`.
   - Paste into a clean SQL Editor tab and click **Run**.
   - Wait for `Success. No rows returned` before continuing.

3. **Apply Migration 2 (RBAC, Immutability Triggers, Grants & RLS):**
   - Clear the editor or open a new tab.
   - Copy the **entire contents** of `supabase/migrations/20261208084500_rbac_and_rls_policies.sql`.
   - Paste and click **Run**.
   - Confirm `Success` with zero errors (`42501` / permission warnings must not appear).

4. **Apply Migration 3 (Write-Once AI Helper):**
   - Clear the editor or open a new tab.
   - Copy the **entire contents** of `supabase/migrations/20261208103000_ai_analysis_write_once_helper.sql`.
   - Paste and click **Run**.
   - Confirm `Success`.

5. **Apply Migration 4 (Events, Audit Link, Durable Outbox & Atomic RPCs):**
   - Clear the editor or open a new tab.
   - Copy the **entire contents** of `supabase/migrations/20261208113000_notifications_events_and_outbox.sql`.
   - Paste and click **Run**.
   - Confirm `Success`.

6. **Run Verification Suite:**
   - Clear the editor and execute the read-only verification queries in Section 6 to confirm every expected enum, sequence, table, column, trigger, function, RLS state, policy, and privilege matches 100%.

7. **Optional CLI Sync (Only If Using `supabase db push` Later):**
   - If you connect Supabase CLI (`supabase link --project-ref ntsupuzbzqkyapaghmnu`) later, mark these 4 migrations as already applied rather than re-running them:
     ```bash
     npx supabase migration repair --status applied 20261207224500 20261208084500 20261208103000 20261208113000
     ```

---

## 5. Handling a Failed Migration Safely (Do Not Blindly Rerun)

If any migration returns an error in SQL Editor:

1. **Stop Immediately & Read the Exact Error Message + Line Number:**
   - Capture the SQLSTATE (e.g., `42P07` duplicate relation, `42710` duplicate type/policy, `42703` undefined column, `42501` permission denied) and identify which migration (`1`, `2`, `3`, or `4`) stopped.
2. **Never Blindly Re-Run Migration 1 (`20261207224500`):**
   - Because Migration 1 contains non-idempotent `CREATE TYPE` / `CREATE TABLE` statements, re-running it after partial execution will immediately hit `ERROR: type "user_role" already exists` and mask the real failure.
3. **Inspect What Already Exists (Read-Only):**
   - Run the Section 6 inspection queries (`pg_type`, `information_schema.tables`, `pg_proc`, `pg_policies`) to see exactly which objects landed before the error.
4. **Targeted Safe Recovery by Migration:**
   - **If Migration 1 failed on an empty project before any real data existed:** Roll back cleanly by dropping ONLY the incomplete schema objects created from Migration 1 (`notifications`, `issue_comments`, `issue_updates`, `issues`, `profiles`, `departments`, sequence `issue_ticket_number_seq`, functions `generate_issue_ticket_number` / `set_updated_at`, and enums `notification_type`, `issue_status`, `issue_priority`, `user_role` — in reverse dependency order), verify clean state, fix the cause, and run Migration 1 again cleanly. **Never drop tables blindly if real production rows exist.**
   - **If Migration 2 (`20261208084500`), Migration 3 (`20261208103000`), or Migration 4 (`20261208113000`) failed:** First confirm Migrations 1 (+ 2 for Migration 4) succeeded completely. Because Migrations 2, 3, and 4 use idempotent patterns (`CREATE OR REPLACE`, `IF NOT EXISTS`, `DROP ... IF EXISTS`), resolve the specific root cause (for example, missing prerequisite migration or incompatible SQL Editor role) and only then re-run that specific failing migration.

---

## 6. Post-Application Verification SQL Queries (Read-Only)

Run these read-only verification queries in **Supabase SQL Editor** after Step 5 completes:

### A. Pre-Flight Clean Schema Check (Run BEFORE Migration 1)
```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;
```

### B. Verify All 4 Enum Types & 1 Sequence
```sql
SELECT t.typname AS enum_name,
       string_agg(e.enumlabel, ', ' ORDER BY e.enumsortorder) AS labels
FROM pg_type AS t
JOIN pg_namespace AS n ON n.oid = t.typnamespace
JOIN pg_enum AS e ON e.enumtypid = t.oid
WHERE n.nspname = 'public'
GROUP BY t.typname
ORDER BY t.typname;

SELECT sequence_schema, sequence_name, data_type
FROM information_schema.sequences
WHERE sequence_schema = 'public'
ORDER BY sequence_name;
```
*Expected:* `issue_priority`, `issue_status`, `notification_type`, `user_role`, and sequence `issue_ticket_number_seq`.

### C. Verify All 8 Tables, Key Added Columns (`event_key`, `issue_event_id`) & RLS Enabled
```sql
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS force_rls
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
ORDER BY c.relname;

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'notifications' AND column_name = 'event_key')
    OR (table_name = 'issue_updates' AND column_name = 'issue_event_id')
  )
ORDER BY table_name, column_name;
```
*Expected:* All `8` tables (`departments`, `issue_comments`, `issue_events`, `issue_updates`, `issues`, `notification_outbox`, `notifications`, `profiles`) with `rls_enabled = true`, plus both columns present.

### D. Verify All 20 Functions & Security Attributes
```sql
SELECT p.proname AS function_name,
       CASE WHEN p.prosecdef THEN 'SECURITY DEFINER' ELSE 'SECURITY INVOKER' END AS security_mode,
       pg_get_userbyid(p.proowner) AS owner_role,
       array_to_string(p.proconfig, ', ') AS config
FROM pg_proc AS p
JOIN pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
ORDER BY p.proname;
```
*Expected:* `20` functions (`_deliver_locked_outbox_row`, `assign_issue_department_atomic`, `capture_issue_workflow_event`, `current_user_department_id`, `current_user_role`, `dispatch_complaint_notifications`, `format_issue_status_label`, `generate_issue_ticket_number`, `get_notification_outbox_summary`, `guard_issue_comment_immutability`, `guard_issue_immutability`, `guard_notification_immutability`, `guard_profile_privilege_columns`, `is_trusted_db_actor`, `prevent_issue_events_mutation`, `record_initial_issue_ai_analysis`, `retry_pending_complaint_notifications`, `set_updated_at`, `sync_my_pending_notifications`, `transition_issue_status_atomic`).

### E. Verify All 10 Triggers
```sql
SELECT event_object_table AS table_name,
       trigger_name,
       action_timing,
       string_agg(event_manipulation, ', ' ORDER BY event_manipulation) AS events
FROM information_schema.triggers
WHERE trigger_schema = 'public'
GROUP BY event_object_table, trigger_name, action_timing
ORDER BY event_object_table, trigger_name;
```
*Expected:* `10` triggers across `departments`, `issue_comments`, `issue_events`, `issues` (3 triggers: `guard_issues_immutability`, `set_issues_updated_at`, `trg_capture_issue_workflow_event`), `notifications`, and `profiles` (2 triggers).

### F. Verify All 24 RLS Policies
```sql
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
```
*Expected:* `24` policies (`departments`: 4, `issue_comments`: 4, `issue_events`: 1, `issue_updates`: 2, `issues`: 6, `notifications`: 2, `profiles`: 5, `notification_outbox`: 0).

### G. Verify Zero `anon` / `PUBLIC` Exposure & Exact Client/Service Function Grants
```sql
SELECT grantee, table_name, privilege_type
FROM information_schema.table_privileges
WHERE table_schema = 'public'
  AND grantee IN ('PUBLIC', 'anon')
ORDER BY grantee, table_name;

SELECT grantee, table_name, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.table_privileges
WHERE table_schema = 'public'
  AND grantee IN ('authenticated', 'service_role')
GROUP BY grantee, table_name
ORDER BY grantee, table_name;

SELECT r.rolname AS role_name,
       p.proname AS function_name
FROM pg_proc AS p
JOIN pg_namespace AS n ON n.oid = p.pronamespace
CROSS JOIN pg_roles AS r
WHERE n.nspname = 'public'
  AND r.rolname IN ('anon', 'authenticated', 'service_role')
  AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
ORDER BY p.proname, r.rolname;
```
*Expected:* Query 1 returns **`0` rows** (`PUBLIC` and `anon` have zero table grants); Query 2 confirms `authenticated` has zero grants on `notification_outbox` and only `SELECT` on `issue_events`; Query 3 shows **`0` `anon` EXECUTE grants**, `record_initial_issue_ai_analysis` granted strictly to `service_role`, and trigger/internal helpers revoked from `authenticated`.
