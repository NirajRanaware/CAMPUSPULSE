# CAMPUSPULSE — Role-Based Access Control (RBAC) & Row Level Security (RLS)

**Migration:** `supabase/migrations/20261208084500_rbac_and_rls_policies.sql`  
**Server Helpers:** `src/lib/auth/rbac.ts`  
**Scope:** Database-layer authorization across all 6 public tables + server-side TypeScript guards.

---

## 1. Roles & Authorized Capabilities

| Role | Persisted Value | Intended Scope | Restricted Boundaries |
| :--- | :--- | :--- | :--- |
| **Student** | `student` | Read active `departments`; manage own `full_name` on `profiles`; submit new `issues` (`status='submitted'`, `priority='medium'`, `department_id IS NULL`); read own `issues`, parent-visible `issue_updates` & `issue_comments`; comment/edit own comments on own issues; read own `notifications` and update `read_at` only. | Cannot change own `role` or `department_id`; cannot edit submitted `issues`; cannot read/comment on other students' issues; cannot write `issue_updates` or `notifications`. |
| **Department Staff** | `department_staff` | Read active departments + own department (even if inactive); read/triage `issues` assigned to own `department_id` (`status`, `priority`, `duplicate_of` within own department, `resolved_at`); insert `issue_updates` and `issue_comments` on own department's issues; read/acknowledge own `notifications`. | Cannot transfer issues to another department (`admin`-only); cannot link `duplicate_of` to issues outside own department (`admin`/trusted AI retain cross-department clustering); cannot modify issue ownership (`reporter_id`, `ticket_number`) or AI fields; cannot access other departments' issues; cannot escalate own `role` or `department_id`. |
| **Admin** | `admin` | Campus-wide visibility and management across `departments`, `profiles`, `issues`, `issue_updates` (append), `issue_comments`, and issue moderation (`DELETE`). | Append-only `issue_updates` mutations still blocked for ordinary `authenticated` `UPDATE`/`DELETE` via revoked table grants. |

---

## 2. Table-by-Table RLS & Privilege Summary

All `PUBLIC`, `anon`, and overly permissive default privileges are revoked (`REVOKE ALL`). `anon` receives **zero** privileges and **zero** policies.

| Table | `authenticated` Grants | Policies & Guard Triggers |
| :--- | :--- | :--- |
| **`public.departments`** | `SELECT, DELETE`; `INSERT (name, code, description, is_active)`; `UPDATE (name, code, description, is_active)` | `SELECT` active OR own department OR admin; `INSERT`/`UPDATE`/`DELETE` admin-only (`id`, `created_at`, `updated_at` protected). |
| **`public.profiles`** | `SELECT`; `INSERT (id, full_name, role, department_id)`; `UPDATE (full_name, role, department_id)` | `SELECT` self or admin; `INSERT` student self (`role='student'`, `department_id IS NULL`) or admin (`created_at`/`updated_at` excluded); `UPDATE` self (`role`/`department_id` locked via `WITH CHECK` + `guard_profiles_privilege_columns`) or admin. |
| **`public.issues`** | `SELECT, DELETE`; `INSERT (reporter_id, title, description, category, location, affected_count)`; `UPDATE` (workflow/content cols; `id`, `ticket_number`, `reporter_id`, `created_at`, `updated_at` excluded); sequence `USAGE, SELECT` | `SELECT` scoped by `admin` / `reporter_id` / `department_id`; `INSERT` student (DB defaults generate `id`, `ticket_number`, `status='submitted'`, `priority='medium'`, timestamps; privileged inserts use `service_role`); `UPDATE` denied to students, staff limited to own `department_id` triage cols via `guard_issues_immutability`; `DELETE` admin-only. |
| **`public.issue_updates`** | `SELECT`; `INSERT (issue_id, actor_id, previous_status, new_status, description)` (append-only; `UPDATE`/`DELETE` revoked) | `SELECT` inherits parent `issues` access; `INSERT` limited to staff (own dept) & admin with `actor_id = auth.uid()` (`id`, `created_at` DB-generated). |
| **`public.issue_comments`** | `SELECT, DELETE`; `INSERT (issue_id, author_id, body)`; `UPDATE (body)` | `SELECT` & `INSERT` validate parent `issues` access + `author_id = auth.uid()` (`id`, `created_at`, `updated_at` DB-generated); `UPDATE` author body-only (`guard_issue_comments_immutability`); `DELETE` admin moderation only. |
| **`public.notifications`** | `SELECT`; `UPDATE (read_at)` (`INSERT`/`DELETE` revoked) | `SELECT` `user_id = auth.uid()`; `UPDATE` `read_at` only (`guard_notifications_immutability`). Created server-side (`service_role`). |

---

## 3. Helper Functions & Anti-Recursion Design

- `public.current_user_role() -> public.user_role` (`SECURITY DEFINER`, `SET search_path = pg_catalog, public`)
- `public.current_user_department_id() -> uuid` (`SECURITY DEFINER`, `SET search_path = pg_catalog, public`)
- `public.is_trusted_db_actor() -> boolean` (`SECURITY INVOKER`, `SET search_path = pg_catalog, public`)

**Why `SECURITY DEFINER` vs `SECURITY INVOKER` is used cleanly:** Policies on `public.profiles` and downstream tables need the caller's persisted role/department without querying `public.profiles` under caller RLS (which causes PostgreSQL infinite recursion `42P17`). Both profile helpers declare `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public`, accept **zero parameters**, read strictly `WHERE p.id = auth.uid()`, revoke `PUBLIC`/`anon` execution, grant `EXECUTE` strictly to `authenticated, service_role`, and return `NULL` cleanly when unauthenticated so all policies fail closed. Conversely, `public.is_trusted_db_actor()` and all four trigger functions MUST run as **`SECURITY INVOKER`** so `current_user` accurately identifies `service_role` / `postgres` vs `authenticated`, ensuring `service_role` updates succeed through `BEFORE UPDATE` triggers while ordinary users never elevate via owner identity.

---

## 4. Database Sequence & Trigger Protections

- **Ticket sequence:** `GRANT USAGE, SELECT ON SEQUENCE public.issue_ticket_number_seq TO authenticated;` and `GRANT EXECUTE ON FUNCTION public.generate_issue_ticket_number() TO authenticated;` allow default `CP-YYYY-00001+` generation when students create issues.
- **Immutability triggers (`BEFORE UPDATE`):** `guard_profiles_privilege_columns`, `guard_issues_immutability`, `guard_issue_comments_immutability`, and `guard_notifications_immutability` raise `42501` if non-admin callers attempt direct PostgREST tampering with locked columns.

---

## 5. TypeScript Server-Side RBAC (`src/lib/auth/rbac.ts`)

Protected with `import "server-only";`:
- `requireAuthenticatedUser()`
- `requireRole(allowedRoles)`
- `requireDepartmentAccess(targetDepartmentId?)`
- `canProfileAccessIssue(profile, issue)`
- `requireIssueAccess(issueId)`

These helpers verify identity with `supabase.auth.getUser()`, load persisted `public.profiles` records, return safe `AppError` (`401`/`403`) payloads without exposing secrets, and serve as pre-query guards in Phase 4+ Server Actions alongside PostgreSQL RLS as the final boundary.

*Phase 4 Cross-User Name Resolution Note:* Because `profiles` `SELECT` remains locked to self/admin (`Q3`), Phase 4 endpoints rendering reporter or staff commenter names should resolve display names safely on the server (or via a tightly scoped minimal view) rather than exposing full `profiles` rows to clients.

---

## 6. Testing & Verification Boundaries

- **Static SQL & Unit Tests (`tests/rbac-rls.test.ts`):** Verified migration syntax, RLS enablement on all 6 tables, `SECURITY DEFINER` / `SECURITY INVOKER` helper hardening (`authenticated` + `service_role` execution grants), zero permissive `USING(true)`/`WITH CHECK(true)` rules, column-level `INSERT` and `UPDATE` grants protecting generated fields, immutability triggers, and `src/lib/auth/rbac.ts` authorization behavior cleanly in Node `--test`.
- **Real PostgreSQL / Hosted Supabase Execution (Unexecuted Locally):** Local Supabase CLI, `psql`, running Docker PostgreSQL daemon, and `.env.local` credentials are absent in the current environment. Therefore, live PostgreSQL runtime checks (direct REST forgery tests, `service_role` trigger round-trips, `42501` enforcement verification) remain **unexecuted locally** and must be run once `supabase/migrations/` is applied to a local Supabase (`npx supabase db reset`) or hosted Supabase project (`npx supabase db push`) alongside Supabase Dashboard Security Advisors.
