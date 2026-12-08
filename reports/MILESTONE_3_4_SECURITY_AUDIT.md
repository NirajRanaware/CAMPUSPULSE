# CAMPUSPULSE — Milestone 3.4 Pre-Implementation Security Audit

**Project:** CAMPUSPULSE — AI-Powered Campus Intelligence & Resolution Platform  
**Repository:** `C:\Projects\CAMPUSPULSE`  
**Git Branch:** `main`  
**Verified HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b` (`feat: integrate authentication and password recovery (Milestone 3.3)`)  
**Audit Scope:** Read-only Pre-Implementation Security Audit & RLS Architecture Design for **Milestone 3.4 — Role-Based Access Control (RBAC) & Row Level Security (RLS)**  
**Audit Date:** 2026-12-08

---

## 1. Executive Summary

Milestone 3.3 delivered Supabase Auth login, student-only registration, PKCE callbacks, password recovery (`/update-password`), Next.js 16 session refresh Proxy (`src/proxy.ts`), and protected portal layouts (`/student/*`, `/management/*`). However, inspection of `supabase/migrations/20261207224500_initial_database_schema.sql` confirms that **zero PostgreSQL tables currently enable Row Level Security (`ENABLE ROW LEVEL SECURITY`)**, **zero RLS policies exist**, and **zero `REVOKE`/`GRANT` privilege restrictions exist**.

Because `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are public client credentials (`src/lib/supabase/client.ts`), any user who extracts those public credentials can invoke Supabase PostgREST endpoints directly and bypass Next.js Proxy (`src/proxy.ts`), Server Layouts, and Server Actions. Furthermore, `department_staff` department scoping (`departmentId` in `VerifiedProfile`) is currently loaded in application state but unenforced across any portal data queries or database policies.

Milestone 3.4 must enforce **defense-in-depth at the PostgreSQL layer**: fail-closed `REVOKE`/`GRANT` statements, `ENABLE ROW LEVEL SECURITY` on all 6 tables, non-recursive `SECURITY DEFINER` helper functions with fixed `search_path`, column-immutability triggers where `WITH CHECK` alone cannot prevent column tampering (`profiles`, `issues`, `notifications`, `issue_comments`), and verifiable server-side/application role & department checks.

**No code, SQL migrations, database settings, `PROJECT_STATUS.md`, or historical reports were modified during this audit.**

---

## 2. Git State and Expected HEAD Verification

Inspected read-only via `git status --short`, `git status`, `git branch --show-current`, `git rev-parse HEAD`, and `git log -3 --oneline`:

- **Branch:** `main`
- **HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b` (matches expected Milestone 3.3 local commit)
- **Recent commits:**
  - `f469dbb feat: integrate authentication and password recovery (Milestone 3.3)`
  - `cfa4b97 feat: implement database schema and migrations (Milestone 3.2)`
  - `72a55e9 feat: establish Supabase connection foundation (Milestone 3.1)`
- **Working Tree:** Zero staged changes; zero modified tracked files; `11` preserved untracked report files (`GITHUB_INITIAL_PUSH_REPORT.md`, `GITHUB_MILESTONE_3_1_PUSH_REPORT.md`, `MILESTONE_2_1_FINAL_COMMIT_REPORT.md`, `MILESTONE_2_2_FINAL_COMMIT_REPORT.md`, `MILESTONE_2_3_FINAL_COMMIT_REPORT.md`, `MILESTONE_2_4_FINAL_COMMIT_REPORT.md`, `MILESTONE_2_5_FINAL_COMMIT_REPORT.md`, `MILESTONE_2_5_FINAL_VERIFICATION_REPORT.md`, `MILESTONE_3_1_FINAL_COMMIT_REPORT.md`, `MILESTONE_3_1_FINAL_VERIFICATION_REPORT.md`, `MILESTONE_3_3_FINAL_COMMIT_REPORT.md`).

---

## 3. Existing Schema Inspection

Inspected `supabase/migrations/20261207224500_initial_database_schema.sql` (`325` lines) and `src/types/database/index.ts` (`393` lines).

### 3.1 Domain Enum Types
- `public.user_role`: `'student'`, `'department_staff'`, `'admin'`
- `public.issue_priority`: `'low'`, `'medium'`, `'high'`, `'critical'`
- `public.issue_status`: `'submitted'`, `'under_review'`, `'assigned'`, `'in_progress'`, `'resolved'`, `'rejected'`
- `public.notification_type`: `'issue_submitted'`, `'status_changed'`, `'issue_assigned'`, `'comment_added'`, `'issue_resolved'`, `'system_announcement'`

### 3.2 Sequence, Functions, and Triggers
- Sequence: `public.issue_ticket_number_seq` (`AS bigint START WITH 1 INCREMENT BY 1 CACHE 1`)
- Functions:
  - `public.generate_issue_ticket_number()` (`VOLATILE`, `SET search_path = public`): calls `nextval('public.issue_ticket_number_seq')` and formats `CP-YYYY-00001+`. Runs as `INVOKER` by default (no `SECURITY DEFINER`, no explicit `GRANT` to `authenticated`).
  - `public.set_updated_at()` (`SET search_path = public`): assigns `NEW.updated_at := now();`.
- Triggers (`BEFORE UPDATE` only):
  - `set_departments_updated_at` on `public.departments`
  - `set_profiles_updated_at` on `public.profiles`
  - `set_issues_updated_at` on `public.issues`
  - `set_issue_comments_updated_at` on `public.issue_comments`

### 3.3 Table-by-Table Schema Summary

| Table | Primary Key | Foreign Keys & Delete Behavior | Unique / Check Constraints | Indexes |
| :--- | :--- | :--- | :--- | :--- |
| **`public.departments`** | `id uuid DEFAULT gen_random_uuid()` | None | `UNIQUE (name)`, `UNIQUE (code)`, `char_length(btrim(name)) > 0`, `code ~ '^[A-Z0-9_]{2,16}$'` | `idx_departments_is_active` (`WHERE is_active = true`) |
| **`public.profiles`** | `id uuid` | `id -> auth.users(id) ON DELETE CASCADE`, `department_id -> public.departments(id) ON DELETE SET NULL` | `char_length(btrim(full_name)) >= 2`; defaults: `role = 'student'` | `idx_profiles_role`, `idx_profiles_department_id` (`WHERE department_id IS NOT NULL`) |
| **`public.issues`** | `id uuid DEFAULT gen_random_uuid()` | `reporter_id -> public.profiles(id) ON DELETE RESTRICT`, `department_id -> public.departments(id) ON DELETE SET NULL`, `duplicate_of -> public.issues(id) ON DELETE SET NULL` | `UNIQUE (ticket_number)`, ticket format `^CP-[0-9]{4}-[0-9]{5,}$`, title 5..200, description `>= 10`, category `> 0`, location `>= 2`, `affected_count >= 0`, `duplicate_of IS NULL OR duplicate_of <> id`, `ai_analysis IS NULL OR jsonb_typeof(ai_analysis) = 'object'`; defaults: `priority = 'medium'`, `status = 'submitted'`, `affected_count = 1` | `idx_issues_reporter_created_at`, `idx_issues_department_status`, `idx_issues_status_priority_created_at`, `idx_issues_category`, `idx_issues_created_at_desc`, `idx_issues_duplicate_of` (`WHERE duplicate_of IS NOT NULL`) |
| **`public.issue_updates`** | `id uuid DEFAULT gen_random_uuid()` | `issue_id -> public.issues(id) ON DELETE CASCADE`, `actor_id -> public.profiles(id) ON DELETE SET NULL` | `issue_updates_has_change` (requires `previous_status IS NOT NULL OR new_status IS NOT NULL OR btrim(description) > 0`) | `idx_issue_updates_issue_created_at`, `idx_issue_updates_actor_id` (`WHERE actor_id IS NOT NULL`) |
| **`public.issue_comments`** | `id uuid DEFAULT gen_random_uuid()` | `issue_id -> public.issues(id) ON DELETE CASCADE`, `author_id -> public.profiles(id) ON DELETE RESTRICT` | `char_length(btrim(body)) > 0` | `idx_issue_comments_issue_created_at`, `idx_issue_comments_author_id` |
| **`public.notifications`** | `id uuid DEFAULT gen_random_uuid()` | `user_id -> public.profiles(id) ON DELETE CASCADE`, `issue_id -> public.issues(id) ON DELETE SET NULL` | `char_length(btrim(title)) > 0`, `char_length(btrim(message)) > 0`; default: `type = 'status_changed'` | `idx_notifications_user_created_at`, `idx_notifications_user_unread` (`WHERE read_at IS NULL`), `idx_notifications_issue_id` (`WHERE issue_id IS NOT NULL`) |

**Delete Semantics Note:** `profiles.id` cascades from `auth.users`, while `issues.reporter_id` and `issue_comments.author_id` use `ON DELETE RESTRICT`, blocking auth-user deletion while authored issues or comments exist. Service-layer deletion semantics will need anonymization or explicit archival rules in Phase 4+, unrelated to 3.4 RLS except that ordinary users must not be granted arbitrary `DELETE` on `profiles`, `issues`, or `issue_updates`.

---

## 4. Authentication and Authorization Inspection

Inspected `src/lib/auth/profile.ts`, `src/lib/auth/redirects.ts`, `src/lib/auth/errors.ts`, `src/features/authentication/service.ts`, `src/features/authentication/actions.ts`, `src/proxy.ts`, `src/lib/supabase/proxy.ts`, `src/app/student/layout.tsx`, `src/app/management/layout.tsx`, `src/app/update-password/page.tsx`, `src/app/auth/callback/route.ts`, `src/features/student/validation.ts`, and `src/lib/env/server.ts`:

- **Identity Verification:** All server checks (`getServerAuthContext`, `updateSupabaseSession`, `authenticateWithPassword`, `updateAccountPassword`, `/update-password` gate) verify identity server-side via `supabase.auth.getUser()` rather than `getSession()`. Zero `localStorage`/`sessionStorage` auth truth exists.
- **Profile & Role Retrieval:** `fetchVerifiedProfile()` queries `public.profiles` (`id, full_name, role, department_id`) using the authenticated SSR client (`createSupabaseServerClient()` with public publishable key + user cookies). It does **not** use `SUPABASE_SERVICE_ROLE_KEY`.
- **Registration Role Lock:** `RegisterForm` and `registerStudentAccount()` ignore client-supplied roles and insert `role: "student"`, `department_id: null` via `ensureStudentProfile()`, never overwriting existing `profiles` rows.
- **Portal Enforcement (Application-Only Today):**
  - `src/proxy.ts` -> `updateSupabaseSession()` protects `/student/*`, `/management/*`, and `/update-password`. On `/student/*` and `/management/*`, it checks `profile.role` (`student` vs `department_staff | admin`).
  - `src/app/student/layout.tsx` and `src/app/management/layout.tsx` repeat the check inside `<Suspense>` gates.
  - All portal pages (`/student/*`, `/management/*`) currently display static/preview sample data with zero database queries or `/api/*` endpoints yet (`src/app/` contains no API routes besides `/auth/callback/route.ts`).
- **Critical Gap Between Application Layer & Database Layer:**
  1. `profiles` self-read (`fetchVerifiedProfile`) and student self-insert (`ensureStudentProfile`) **currently fail if RLS is enabled on `profiles` without policies**, or conversely **allow full table reads/writes (including `role: 'admin'`) when RLS is disabled**.
  2. `department_id` in `VerifiedProfile` (`profile.ts:11`) is resolved into application state but **never checked anywhere yet**—meaning staff-to-department boundaries depend completely on Milestone 3.4 RLS + Phase 4 server queries.
  3. All future PostgREST/Supabase queries (and any direct REST API calls using the public URL + publishable key) have **no database-level RBAC or row ownership protection** today.

---

## 5. Current RLS Status

Verified directly from `supabase/migrations/20261207224500_initial_database_schema.sql`:

| Table | `ENABLE ROW LEVEL SECURITY` Defined? | Existing Policies | Explicit `REVOKE` / `GRANT` Statements | Current Effective DB Posture (if deployed as-is) |
| :--- | :--- | :--- | :--- | :--- |
| `public.departments` | **No** (Disabled) | None (`0`) | None | Open to Supabase default role grants |
| `public.profiles` | **No** (Disabled) | None (`0`) | None | Open to Supabase default role grants (**unprotected PII & `role` column**) |
| `public.issues` | **No** (Disabled) | None (`0`) | None | Open to Supabase default role grants |
| `public.issue_updates` | **No** (Disabled) | None (`0`) | None | Open to Supabase default role grants |
| `public.issue_comments` | **No** (Disabled) | None (`0`) | None | Open to Supabase default role grants |
| `public.notifications` | **No** (Disabled) | None (`0`) | None | Open to Supabase default role grants |

*Verified by inspecting full SQL migration; live Supabase cluster inspection could not be performed because `.env.local` is not configured (`env.local present: False`, `supabase cli: False`, `psql: False`).*

---

## 6. Role Permission Matrix

Legend: **RLS** = PostgreSQL Row Level Security policy, **DB-Trig/Priv** = PostgreSQL `BEFORE UPDATE` guard trigger or column `GRANT`/`REVOKE`, **App-Auth** = Server Action / API verification. *(Never assume any authenticated user is authorized without role verification.)*

| Capability / Action | Student (`student`) | Department Staff (`department_staff`) | Admin (`admin`) | Enforcement Layer(s) |
| :--- | :--- | :--- | :--- | :--- |
| **Read own profile (`profiles`)** | Allow (`id = auth.uid()`) | Allow (`id = auth.uid()`) | Allow (all rows) | **RLS** (`SELECT`) + **App-Auth** |
| **Read other profiles (`profiles`)** | Deny (except public display via future sanitized view/server query if needed; block direct `profiles` table read) | Scoped: own profile, or profiles tied to issues in their department if server-mediated (recommended: keep `profiles` `SELECT` self + admin only in 3.4, resolve author names safely in server endpoints) | Allow (all rows) | **RLS** (`SELECT`) + **App-Auth** |
| **Insert own profile (`profiles`)** | Allow (`id = auth.uid() AND role = 'student' AND department_id IS NULL`) | Deny direct (`staff` provisioned by Admin/SQL) | Allow | **RLS** (`INSERT`) + **App-Auth** (`ensureStudentProfile`) |
| **Update own personal `full_name`** | Allow (own row, `full_name` only) | Allow (own row, `full_name` only) | Allow (all rows/fields) | **RLS** (`UPDATE`) + **DB-Trig/Priv** (`role`/`department_id` immutable for non-admin) |
| **Change `role` or `department_id`** | **DENY** | **DENY** | Allow | **RLS** (`WITH CHECK`) + **DB-Trig/Priv** (anti-escalation guard) |
| **Read `departments`** | Allow active departments (`is_active = true`, needed for reporting/catalog) | Allow (`is_active = true` or `id = current_user_department_id()`) | Allow (all active & inactive) | **RLS** (`SELECT`) |
| **Create/Update/Deactivate `departments`** | **DENY** | **DENY** | Allow | **RLS** (`INSERT`/`UPDATE`/`DELETE`) + **App-Auth** |
| **Create `issues`** | Allow (`reporter_id = auth.uid() AND status = 'submitted' AND priority = 'medium' AND department_id IS NULL AND duplicate_of IS NULL AND ai_analysis IS NULL AND resolved_at IS NULL`) | Optional / Allow as self-reported student-style submission (`reporter_id = auth.uid()`) or Deny in staff portal | Allow | **RLS** (`INSERT`) + **DB-Trig/Priv** (`issue_ticket_number_seq` usage) + **App-Auth** |
| **Read `issues`** | Allow ONLY own (`reporter_id = auth.uid()`) | Allow ONLY assigned to their department (`department_id IS NOT NULL AND department_id = current_user_department_id()`) | Allow (all issues) | **RLS** (`SELECT`) + **App-Auth** |
| **Update `issues` (title/description/location by student)** | Recommended **Deny after submission** (or strictly `reporter_id = auth.uid() AND status = 'submitted'` with workflow columns locked via trigger) | N/A | Allow | **RLS** (`UPDATE`) + **DB-Trig/Priv** |
| **Triage / Assign / Change `status`, `priority`, `department_id` on `issues`** | **DENY** | Allow ONLY on `OLD.department_id = current_user_department_id()` **without** altering `reporter_id`, `ticket_number`, or transferring to a different unauthorized `department_id` | Allow (all workflow fields & department assignment) | **RLS** (`UPDATE`) + **DB-Trig/Priv** + **App-Auth** |
| **Read `issue_updates`** | Allow ONLY updates belonging to `issues` visible to the student (`reporter_id = auth.uid()`) | Allow ONLY updates belonging to `issues` in their department | Allow (all) | **RLS** (`SELECT` inheriting issue access) |
| **Insert `issue_updates`** | **DENY** | Allow ONLY for issues in their department AND `actor_id = auth.uid()` | Allow (`actor_id = auth.uid()` or system `service_role`) | **RLS** (`INSERT`) + **App-Auth** |
| **Update/Delete `issue_updates`** | **DENY** | **DENY** | **DENY** (immutable audit log; `service_role`/migration only) | **RLS** + **DB-Trig/Priv** (`REVOKE UPDATE, DELETE`) |
| **Read `issue_comments`** | Allow ONLY for own issues | Allow ONLY for department's issues | Allow (all) | **RLS** (`SELECT`) |
| **Insert `issue_comments`** | Allow ONLY for own issues (`reporter_id = auth.uid()`) AND `author_id = auth.uid()` | Allow ONLY for department's issues AND `author_id = auth.uid()` | Allow (`author_id = auth.uid()`) | **RLS** (`INSERT`) + **App-Auth** |
| **Update/Delete `issue_comments`** | Optional edit `body` on own comment (`author_id = auth.uid()`) OR Deny; no Delete | Optional edit `body` on own comment OR Deny; no Delete | Allow moderation / delete | **RLS** (`UPDATE`/`DELETE`) + **DB-Trig/Priv** (`author_id`/`issue_id` immutable) |
| **Read `notifications`** | Allow ONLY own (`user_id = auth.uid()`) | Allow ONLY own (`user_id = auth.uid()`) | Allow ONLY own (or all via admin tools; recommended own-only for privacy + admin server metrics) | **RLS** (`SELECT`) |
| **Mark notification read (`read_at`)** | Allow ONLY own (`user_id = auth.uid()`), `read_at` column only | Allow ONLY own (`user_id = auth.uid()`), `read_at` column only | Allow ONLY own (`user_id = auth.uid()`) | **RLS** (`UPDATE`) + **DB-Trig/Priv** (`GRANT UPDATE (read_at)` / immutability trigger) |
| **Create `notifications`** | **DENY** | **DENY** | Allow (or **Deny direct client inserts**; create strictly via `service_role` server workflow / DB triggers) | **RLS** (`INSERT`) + **App-Auth** (`service_role`) |

---

## 7. Threat Model and Findings

| # | Attack Scenario | Attack Path | Expected Security Boundary | Existing Protection | Missing Protection | Proposed DB / App Control | Verification Test Required |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | Student changes own `role` to `'admin'` | Direct `PATCH /rest/v1/profiles?id=eq.<uid>` with `{"role":"admin"}` via public anon/publishable key + student JWT | `profiles.role` immutable to non-admins | Registration hardcodes `"student"` (`service.ts`), UI omits role select | **No RLS or trigger on `profiles`** | `profiles` self-`UPDATE` `WITH CHECK (role = current_user_role())` + `BEFORE UPDATE` trigger blocking `role` change unless `admin`/`service_role` | Student JWT updates `profiles.role='admin'` -> must fail (`42501` / permission denied) |
| **2** | Student changes own `department_id` | Direct `PATCH /rest/v1/profiles?id=eq.<uid>` with `{"department_id":"<target>"}` | `profiles.department_id` assignable only by Admin | `ensureStudentProfile` passes `department_id: null` | **No RLS or trigger on `profiles`** | `profiles` self-`UPDATE` `WITH CHECK (department_id IS NOT DISTINCT FROM current_user_department_id())` + trigger check | Student/Staff JWT updates `profiles.department_id` -> must fail |
| **3** | Student inserts issue with unauthorized priority/status/AI payload | `POST /rest/v1/issues` with `priority='critical'`, `status='resolved'`, `department_id=<dept>` | Initial issue must enter as `'submitted'`, `'medium'`, unassigned (`department_id IS NULL`), `ai_analysis IS NULL` | UI `ReportForm` omits priority/status/department (`student/validation.ts`) | **No RLS or `INSERT` `WITH CHECK` on `issues`** | `issues` student `INSERT` `WITH CHECK` forcing `reporter_id = auth.uid()`, `status = 'submitted'`, `priority = 'medium'`, `department_id IS NULL`, `duplicate_of IS NULL`, `ai_analysis IS NULL`, `resolved_at IS NULL` | Student JWT inserts `priority='critical'` or `status='assigned'` -> must fail |
| **4** | Student changes an issue's `department_id`, `status`, or `priority` | `PATCH /rest/v1/issues?id=eq.<own_issue>` with `{"status":"resolved","department_id":"<uuid>"}` | Students cannot alter workflow fields after submission | UI has no status/dept editor for students | **No RLS or immutability trigger on `issues`** | Deny Student `UPDATE` on `issues` altogether (preferred), or enforce `BEFORE UPDATE` trigger + RLS keeping workflow fields immutable | Student JWT updates `issues.status` or `issues.department_id` -> must fail |
| **5** | Student reads another student's issue | `GET /rest/v1/issues` or `?id=eq.<other_uuid>` | Students read only `reporter_id = auth.uid()` | Student portal layout requires `student` role (no live queries yet) | **RLS disabled on `issues`** | `issues` `SELECT` policy: `reporter_id = (SELECT auth.uid())` for students | Student A queries Student B's issue UUID -> returns `0` rows |
| **6** | Department staff accesses another department's issues | `GET /rest/v1/issues?department_id=eq.<other_dept>` or `PATCH` cross-dept issue | Staff read/update ONLY `department_id = current_user_department_id()` | `departmentId` exists in `VerifiedProfile`, unused in UI/queries | **RLS disabled; no DB or query dept filter** | `issues` `SELECT`/`UPDATE` checking `department_id = public.current_user_department_id()` + trigger blocking staff cross-dept transfer | Staff in Dept A selects/updates Dept B issue -> `0` rows / rejected |
| **7** | Department staff grants themselves admin privileges | `PATCH /rest/v1/profiles` with `{"role":"admin"}` using staff JWT | Staff cannot escalate to `admin` | Proxy & layouts read role from DB | **RLS disabled; no `role` lock on `profiles`** | Same `profiles` `WITH CHECK` + `BEFORE UPDATE` trigger blocking `role` change for `department_staff` | Staff JWT updates own `role='admin'` -> rejected (`42501`) |
| **8** | User accesses or tampers with another user's notifications | `GET` or `PATCH /rest/v1/notifications?user_id=neq.<uid>` | Only owner (`user_id = auth.uid()`) can read and set `read_at` | None in DB (UI uses preview data) | **RLS disabled on `notifications`** | `notifications` `SELECT`/`UPDATE` checking `user_id = (SELECT auth.uid())` + `GRANT UPDATE (read_at)` / trigger locking all other fields | User A selects/updates User B notification -> `0` rows / rejected |
| **9** | User inserts comments under another user's identity or onto hidden issues | `POST /rest/v1/issue_comments` with `author_id=<victim_uid>` or `issue_id=<unrelated_issue>` | `author_id` must equal `auth.uid()`, and user must have access to parent `issue_id` | None in DB | **RLS disabled on `issue_comments`** | `INSERT` `WITH CHECK (author_id = (SELECT auth.uid()) AND <parent issue accessible to caller>)` | Student inserts comment with spoofed `author_id` or another student's `issue_id` -> rejected |
| **10** | Unauthorized modification or forgery of `issue_updates` | Student inserts/updates `issue_updates`, or staff alters historical audit row or spoofs `actor_id` | Only Staff (for own dept, `actor_id = auth.uid()`) / Admin / system can append; **nobody** edits/deletes audit history via client API | None in DB | **RLS disabled on `issue_updates`** | `REVOKE UPDATE, DELETE ON public.issue_updates FROM anon, authenticated;` + strict `INSERT` policy (`actor_id = auth.uid()` + dept check) | Student `INSERT` or Staff `UPDATE`/`DELETE` on `issue_updates` -> rejected |
| **11** | Direct Supabase REST API calls bypassing Next.js frontend | Caller copies `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from JS bundle and calls `/rest/v1/*` directly | All rules hold identically over direct HTTP REST calls | Next.js `proxy.ts` + Layouts protect React routes only | **RLS disabled on all 6 tables** | Full RLS + least-privilege `GRANT`s + triggers across all 6 tables | Direct `fetch`/`curl` against `/rest/v1/*` with anon & role JWTs enforced identically |
| **12** | Anonymous requests reading/writing protected data | Unauthenticated `curl` using only publishable key (`anon` role) | `anon` blocked from all 6 tables (or optionally public active departments only if desired—recommend denying `anon` on all 6 tables until public catalog needed) | Proxy blocks `/student/*`, `/management/*`, `/update-password` | **RLS disabled; default `anon` grants may expose tables** | `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;` + `ENABLE ROW LEVEL SECURITY` (no `anon` policies!) | `anon` `SELECT`/`INSERT` on `profiles`, `issues`, `notifications`, etc. -> rejected (`401`/`42501`/empty) |
| **13** | Manipulated client-side role payload | Modified POST body `{ role: "admin" }` sent to `registerAction` or form state | Server ignores client role; DB validates `'student'` | `registerStudentAccount` hardcodes `role: "student"`; layouts query DB | **DB `profiles` `INSERT` needs `WITH CHECK (role='student')`** | Both `service.ts` lock AND `profiles` `INSERT` RLS enforcing `role = 'student' AND department_id IS NULL` | Direct `profiles` insert with `role='admin'` using new student JWT -> rejected |
| **14** | Privileged `SUPABASE_SERVICE_ROLE_KEY` exposed to browser | Importing server env/admin client into `"use client"` code or `NEXT_PUBLIC_*` | Zero service-role references in client bundles | Verified clean across `src/` & `.next/static`; only `src/lib/env/server.ts` reads it | `src/lib/env/server.ts` lacks `import "server-only";` (relies on runtime check & barrel isolation) | Keep service role exclusively in server-only modules (never in browser, `proxy.ts`, or `ensureStudentProfile`), optionally add `import "server-only";` to `src/lib/env/server.ts` | `.next/static` scan + `foundation.test.ts` + `auth-integration.test.ts` pass cleanly |

---

## 8. Table-by-Table Proposed RLS Policy Design

**Global Prerequisites:**
- Revoke overly broad defaults: `REVOKE ALL ON public.departments, public.profiles, public.issues, public.issue_updates, public.issue_comments, public.notifications FROM PUBLIC, anon, authenticated;`
- Grant minimum required table/column privileges strictly to `authenticated` (`anon` gets **no** access).
- Enable RLS on all 6 tables (`ALTER TABLE public.<name> ENABLE ROW LEVEL SECURITY;`).
- Wrap `auth.uid()` inside `(SELECT auth.uid())` so PostgreSQL evaluates initPlan once per query.
- Never write `USING (true)` or `WITH CHECK (true)` on mutable tables.

### A. `public.departments`
- **Privileges:** `GRANT SELECT ON public.departments TO authenticated;` (+ `INSERT, UPDATE, DELETE` controlled via RLS for `admin` OR `GRANT INSERT, UPDATE, DELETE` restricted solely by admin RLS). Note: granting table `INSERT/UPDATE/DELETE` to `authenticated` + `USING (public.current_user_role() = 'admin')` allows Admin Server Actions using SSR session cookies to manage departments cleanly without `service_role`.
- **`SELECT` (`departments_select_authenticated`):**
  - `USING (is_active = true OR id = public.current_user_department_id() OR public.current_user_role() = 'admin')`
- **`INSERT` (`departments_insert_admin`):**
  - `WITH CHECK (public.current_user_role() = 'admin')`
- **`UPDATE` (`departments_update_admin`):**
  - `USING (public.current_user_role() = 'admin') WITH CHECK (public.current_user_role() = 'admin')`
- **`DELETE` (`departments_delete_admin`):**
  - `USING (public.current_user_role() = 'admin')` (Note: prefer `is_active = false` deactivation in application logic; admin policy covers hard delete if needed.)

### B. `public.profiles`
- **Privileges:** `GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;` (No `DELETE` for `authenticated`; cascades from `auth.users` or admin server action).
- **`SELECT` (`profiles_select_self_or_admin`):**
  - `USING (id = (SELECT auth.uid()) OR public.current_user_role() = 'admin')`
  - *(Note: Keeps user/staff profile data private from horizontal scraping; future reporter/author name displays can be joined server-side or exposed via a tightly scoped minimal view without `role` metadata.)*
- **`INSERT` (`profiles_insert_student_self` & `profiles_insert_admin`):**
  - Self registration (`ensureStudentProfile()`): `WITH CHECK (id = (SELECT auth.uid()) AND role = 'student' AND department_id IS NULL)`
  - Admin provisioning: `WITH CHECK (public.current_user_role() = 'admin')`
- **`UPDATE` (`profiles_update_self` & `profiles_update_admin`):**
  - Self update:
    ```sql
    USING (id = (SELECT auth.uid()))
    WITH CHECK (
      id = (SELECT auth.uid())
      AND role = public.current_user_role()
      AND department_id IS NOT DISTINCT FROM public.current_user_department_id()
    )
    ```
  - Admin update: `USING (public.current_user_role() = 'admin') WITH CHECK (public.current_user_role() = 'admin')`
  - **Plus Defense-in-Depth Trigger (`guard_profile_privilege_columns`):** `BEFORE UPDATE ON public.profiles` rejecting any change to `id`, `role`, or `department_id` unless caller is `service_role` or `public.current_user_role() = 'admin'`.
- **`DELETE`:** None for `authenticated` (`auth.users` cascade or `service_role` only).

### C. `public.issues`
- **Privileges:**
  - `GRANT SELECT, INSERT, UPDATE ON public.issues TO authenticated;`
  - `GRANT USAGE, SELECT ON SEQUENCE public.issue_ticket_number_seq TO authenticated;` *(Required so `DEFAULT public.generate_issue_ticket_number()` succeeds during student `INSERT`!)*
  - *(No `DELETE` granted to students or staff; optional Admin-only `DELETE` if required.)*
- **`SELECT` (`issues_select_by_role`):**
  ```sql
  USING (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'student'
      AND reporter_id = (SELECT auth.uid())
    )
    OR (
      public.current_user_role() = 'department_staff'
      AND department_id IS NOT NULL
      AND department_id = public.current_user_department_id()
    )
  )
  ```
- **`INSERT` (`issues_insert_student_or_admin`):**
  - Student / non-admin self-report:
    ```sql
    WITH CHECK (
      reporter_id = (SELECT auth.uid())
      AND department_id IS NULL
      AND priority = 'medium'
      AND status = 'submitted'
      AND duplicate_of IS NULL
      AND ai_analysis IS NULL
      AND resolved_at IS NULL
    )
    ```
  - Admin insert (e.g., seeded/intake workflows): `WITH CHECK (public.current_user_role() = 'admin')`
- **`UPDATE` (`issues_update_staff_or_admin`):**
  - Recommended **NO** direct Student `UPDATE` (submitted tickets are immutable records; clarifications go via `issue_comments`). If pre-review student edits are later required, restrict strictly to `status = 'submitted'` with a trigger blocking changes to `ticket_number`, `reporter_id`, `department_id`, `priority`, `status`, `duplicate_of`, `ai_analysis`, `resolved_at`.
  - Department Staff update:
    ```sql
    USING (
      public.current_user_role() = 'department_staff'
      AND department_id IS NOT NULL
      AND department_id = public.current_user_department_id()
    )
    WITH CHECK (
      public.current_user_role() = 'department_staff'
      AND department_id = public.current_user_department_id()
    )
    ```
    **Plus `BEFORE UPDATE` Trigger (`guard_issue_immutable_columns`):** Blocks `department_staff` from mutating `id`, `ticket_number`, `reporter_id`, `created_at` (and locks `department_id` to `OLD.department_id` so staff cannot transfer tickets out of their department; only `admin` / `service_role` can reassign departments or AI fields).
  - Admin update: `USING (public.current_user_role() = 'admin') WITH CHECK (public.current_user_role() = 'admin')`
- **`DELETE` (`issues_delete_admin`):**
  - `USING (public.current_user_role() = 'admin')` (prefer status `'rejected'` / archival over hard delete).

### D. `public.issue_updates`
- **Privileges:** `GRANT SELECT, INSERT ON public.issue_updates TO authenticated;` (**Revoke `UPDATE, DELETE`** -> append-only audit log!)
- **`SELECT` (`issue_updates_select_parent_visible`):**
  - `USING (EXISTS (SELECT 1 FROM public.issues i WHERE i.id = issue_updates.issue_id))` *(Automatically inherits `issues` RLS visibility cleanly without duplicating role/department checks!)*
- **`INSERT` (`issue_updates_insert_staff_or_admin`):**
  ```sql
  WITH CHECK (
    actor_id = (SELECT auth.uid())
    AND (
      public.current_user_role() = 'admin'
      OR (
        public.current_user_role() = 'department_staff'
        AND EXISTS (
          SELECT 1 FROM public.issues i
          WHERE i.id = issue_updates.issue_id
            AND i.department_id IS NOT NULL
            AND i.department_id = public.current_user_department_id()
        )
      )
    )
  )
  ```
- **`UPDATE` / `DELETE`:** Denied (`0` policies + revoked table privileges).

### E. `public.issue_comments`
- **Privileges:** `GRANT SELECT, INSERT ON public.issue_comments TO authenticated; GRANT UPDATE (body) ON public.issue_comments TO authenticated;` (plus `DELETE` via RLS for `admin` if needed).
- **`SELECT` (`issue_comments_select_parent_visible`):**
  - `USING (EXISTS (SELECT 1 FROM public.issues i WHERE i.id = issue_comments.issue_id))`
- **`INSERT` (`issue_comments_insert_permitted`):**
  ```sql
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.issues i
      WHERE i.id = issue_comments.issue_id
        AND (
          public.current_user_role() = 'admin'
          OR (public.current_user_role() = 'student' AND i.reporter_id = (SELECT auth.uid()))
          OR (
            public.current_user_role() = 'department_staff'
            AND i.department_id IS NOT NULL
            AND i.department_id = public.current_user_department_id()
          )
        )
    )
  )
  ```
- **`UPDATE` (`issue_comments_update_author`):**
  - `USING (author_id = (SELECT auth.uid())) WITH CHECK (author_id = (SELECT auth.uid()))` (combined with `GRANT UPDATE (body)` so `issue_id` and `author_id` cannot be reassigned, while `set_issue_comments_updated_at` trigger updates `updated_at` transparently).
- **`DELETE` (`issue_comments_delete_admin`):**
  - `USING (public.current_user_role() = 'admin')`

### F. `public.notifications`
- **Privileges:** `GRANT SELECT ON public.notifications TO authenticated; GRANT UPDATE (read_at) ON public.notifications TO authenticated;` *(Revoke client `INSERT` and `DELETE` — notifications are server-generated via `service_role` or trusted DB triggers in Phase 4/6!)*
- **`SELECT` (`notifications_select_own`):**
  - `USING (user_id = (SELECT auth.uid()))`
- **`INSERT`:** **Denied to all client `authenticated`/`anon` users** (server `service_role` bypasses RLS cleanly for system notifications, or `admin` policy only if strictly needed in UI).
- **`UPDATE` (`notifications_update_read_at_own`):**
  - `USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()))` combined with column-level `GRANT UPDATE (read_at)` (only `read_at` is writable; `user_id`, `issue_id`, `title`, `message`, `type`, `created_at` are locked).
- **`DELETE`:** None for `authenticated`.

---

## 9. Security-Definer Function Considerations

Two minimal `SECURITY DEFINER` helpers are recommended for `public`:

1. `public.current_user_role()` -> `RETURNS public.user_role`
   ```sql
   SELECT role FROM public.profiles WHERE id = auth.uid();
   ```
2. `public.current_user_department_id()` -> `RETURNS uuid`
   ```sql
   SELECT department_id FROM public.profiles WHERE id = auth.uid();
   ```

**Why necessary:** Queries inside `public.profiles` RLS policies cannot directly `SELECT FROM public.profiles` without triggering PostgreSQL infinite RLS recursion (`42P17`). Evaluating `auth.uid()` inside `SECURITY DEFINER` helpers bypasses recursive policy evaluation cleanly while reading the authoritative persisted row (`OLD` state during `UPDATE` checks).

**Hardening controls:**
- Declare `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp` to block search-path hijacking.
- **Zero parameters:** Functions take **no arguments** (`id` comes strictly from `auth.uid()`), eliminating any risk of unauthorized callers enumerating another user's role or department UUID.
- **Strict execution grants:** `REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;` (same for `current_user_department_id()`).
- **Null handling when unauthenticated or profile missing:** If `auth.uid()` is `NULL` or no `profiles` row exists, both return `NULL`, and every RLS predicate (`role = 'admin'`, `role = 'student'`, `department_id = ...`) evaluates to `NULL`/`false` (**fail-closed**).

---

## 10. Testing Strategy

### Local Environment Status (Verified)
- `.env.local`: Not configured (`False`)
- `supabase` CLI: Not installed (`False`)
- `psql`: Not installed (`False`)
- `docker`: Available (`True` — could potentially host a containerized PostgreSQL / Supabase Local stack if configured, though no DB is currently running).

### 4-Tier Verification Matrix

| Verification Layer | What It Verifies | Can Run Without Live Supabase? | Limitation / Note |
| :--- | :--- | :--- | :--- |
| **1. Static SQL & Migration Checks** (`tests/`) | Migration syntax patterns, `ENABLE ROW LEVEL SECURITY` coverage on all 6 tables, presence of `SET search_path`, zero `USING (true)`/`WITH CHECK (true)` on sensitive tables, `REVOKE`/`GRANT` hygiene | Yes | Cannot prove runtime PostgreSQL planner behavior or actual `42501`/`42P17` enforcement |
| **2. Automated Unit Tests** (`node --test`) | App helpers (`service.ts`, `actions.ts`, `profile.ts`, `proxy.ts`, `redirects.ts`, future role/department authorization helpers) with mocked clients | Yes | Tests mock expectations, not real Postgres RLS evaluation |
| **3. Real PostgreSQL / Supabase RLS Integration Tests** | Real SQL policy execution using `SET LOCAL role = authenticated` + `request.jwt.claims` (or live/local Supabase Auth JWTs via `supabase start` / Docker PostgreSQL): anonymous rejection, Student A vs Student B isolation, Staff Dept A vs Dept B isolation, `profiles.role` escalation fail, `issues.priority`/`status` tamper fail, `issue_comments`/`issue_updates`/`notifications` isolation, direct `/rest/v1/*` REST tests | Requires Docker Postgres or Supabase project | **Must NOT be claimed as executed unless actually run against real PostgreSQL!** |
| **4. Manual / Hosted Supabase Verification** | `supabase db push` / Dashboard SQL execution, Advisor Security Linter (`rls_disabled_in_public`, `function_search_path_mutable`), live signup/login/comment/issue tests | Requires hosted Supabase project | Final check before live Vercel deployment (Phase 8) |

---

## 11. Proposed Implementation Sequence (Milestone 3.4)

1. **Pre-Flight Check:** Confirm baseline HEAD (`f469dbb`) and backup/verify migration ordering cleanly after `20261207224500_initial_database_schema.sql`.
2. **Create Migration 2 (`supabase/migrations/<timestamp>_rls_and_rbac_policies.sql`):**
   - Create `public.current_user_role()` & `public.current_user_department_id()` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`) + `REVOKE`/`GRANT EXECUTE`.
   - Create `BEFORE UPDATE` immutability guard triggers (`guard_profile_privilege_columns`, `guard_issue_immutable_columns`) with `SET search_path = public, pg_temp`.
   - `REVOKE ALL` on all 6 tables from `PUBLIC`, `anon`, `authenticated`; apply least-privilege `GRANT` statements + `GRANT USAGE, SELECT ON SEQUENCE public.issue_ticket_number_seq TO authenticated`.
   - Enable `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` on all 6 tables.
   - Create table-by-table `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies for `departments`, `profiles`, `issues`, `issue_updates`, `issue_comments`, `notifications`.
3. **Optional TypeScript & Server-Boundary Hardening:**
   - Add `import "server-only";` to `src/lib/env/server.ts` as defense-in-depth alongside its existing `assertServerRuntime()`.
   - Add typed server-side RBAC guard helpers (e.g., `requireRole()`, `requireDepartmentAccess()` in `src/lib/auth/profile.ts`) prepared for Phase 4 server actions/API routes without leaking PII or relying on client parameters.
   - Regenerate or align `src/types/database/index.ts` `Functions` block (`current_user_role`, `current_user_department_id`).
4. **Testing & Real PostgreSQL Verification:**
   - Add static RLS structural test coverage (extending or adding `tests/rls-security.test.ts`).
   - Run real PostgreSQL RLS test suite if Docker PostgreSQL / Supabase local / test project credentials are provided (testing all 14 threat scenarios against live SQL!).
   - Re-run `npm run lint`, `npx --no-install tsc --noEmit`, all existing test suites, and `npm run build`.
5. **Documentation & Review:**
   - Create `docs/RBAC_AND_RLS.md` (or update `docs/DATABASE_SCHEMA.md`, `docs/AUTHENTICATION.md`, `PROJECT_STATUS.md`).
   - Write Milestone 3.4 report clearly separating static checks from live Postgres execution.
6. **Rollback Considerations:**
   - Keep Milestone 3.4 purely in a dedicated timestamped migration file (never editing `20261207224500_initial_database_schema.sql`). Rolling back in dev involves `DROP POLICY` / `DROP TRIGGER` / `DROP FUNCTION` without losing table schemas or rows.

---

## 12. Critical Blockers and Unresolved Questions

1. **Environment / Live Database Access Blocker:** Neither `.env.local` nor `supabase` CLI / running database exists right now. Decide before 3.4 implementation whether Milestone 3.4 will execute live SQL verification against a spun-up Docker PostgreSQL test instance (since `docker` CLI is available) or against a hosted Supabase project once `.env.local` / DB credentials are supplied.
2. **Product Policy Questions Requiring Decision Before Writing SQL:**
   - **Q1 (Student Editing After Submit):** Should students be strictly forbidden from updating `issues` after submission (`status = 'submitted'`), or permitted to edit `title`/`description`/`location` while `status = 'submitted'`? *(Audit recommends read-only post-submit with follow-ups via `issue_comments` for stronger audit integrity.)*
   - **Q2 (Department Reassignment by Staff):** Should `department_staff` be restricted to updating status/priority within their own assigned `department_id`, with cross-department reassignment limited to `admin`? *(Audit recommends Admin-only cross-department reassignment.)*
   - **Q3 (Reporter/Author Name Visibility):** When a Student reads Staff comments (`issue_comments`), or Staff reads Student issue details (`issues`), `profiles` RLS (`self` or `admin` only) blocks direct client `SELECT * FROM profiles` of other users' rows. Will Phase 4 resolve reporter/commenter display names via server-side `service_role` / `SECURITY DEFINER` minimal view (recommended so `profiles.role` and unrelated PII remain hidden)?

---

## 13. Recommended Implementation Scope (Milestone 3.4 Only)

- **In Scope:** SQL migration for `SECURITY DEFINER` role/dept helpers, immutability triggers, sequence & table `REVOKE`/`GRANT` hardening, RLS enablement + all policies across the 6 tables, server-side TypeScript RBAC helper functions + `server-only` hardening, updated `Database` types, comprehensive security/RLS tests, and documentation.
- **Out of Scope (Phase 4+):** Complaint submission backend (`4.1`), ticket CRUD workflows (`4.2–4.4`), AI analysis pipelines (`5.x`), notification triggers/jobs (`6.2`), and staff user provisioning admin UI.

---

## 14. Confirmation: No Implementation Performed

**Confirmed:** No SQL migrations were created or edited, no RLS policies were implemented, no source code, types, `PROJECT_STATUS.md`, or historical reports were modified, no dependencies were installed, and no files were staged, committed, or pushed during this task.

---

## 15. Confirmation: Milestone 3.4 Not Started

**Confirmed:** Milestone 3.4 implementation has **NOT** started. This deliverable is strictly a read-only pre-implementation security audit and design specification awaiting project-owner review and explicit authorization.
