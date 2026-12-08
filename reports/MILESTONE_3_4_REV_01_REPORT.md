# CAMPUSPULSE — Milestone 3.4 Security Correction Report (REV-01)

**Project:** CAMPUSPULSE — AI-Powered Campus Intelligence & Resolution Platform  
**Repository:** `C:\Projects\CAMPUSPULSE`  
**Git Branch:** `main`  
**Current HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b` (`feat: integrate authentication and password recovery (Milestone 3.3)`)  
**Migration Updated:** `supabase/migrations/20261208084500_rbac_and_rls_policies.sql`  
**Date:** 2026-12-08

---

## 1. Issues Corrected

1. **Correction A — Column-Level `INSERT` Privileges:** Replaced table-level `GRANT INSERT ON TABLE ... TO authenticated` across `departments`, `profiles`, `issues`, `issue_updates`, and `issue_comments` with strict column-level `INSERT` lists (and restricted `departments` `UPDATE` to non-generated columns). This prevents authenticated clients from passing DB-generated `id`, `ticket_number`, `created_at`, `updated_at`, or workflow/server-managed columns (`department_id`, `priority`, `status`, `duplicate_of`, `ai_analysis`, `resolved_at` on `issues`) even before RLS evaluates.
2. **Correction B — Trusted Function Execution & Ownership (`service_role` + `SECURITY INVOKER`):** Fixed `public.is_trusted_db_actor()` so it explicitly declares `SECURITY INVOKER` (ensuring `current_user` reflects the actual caller role rather than function owner) and granted `EXECUTE` on `current_user_role()`, `current_user_department_id()`, and `is_trusted_db_actor()` to **both** `authenticated` AND `service_role` (revoked from `PUBLIC` and `anon`), preventing `42501 permission denied` when `service_role` triggers execute `BEFORE UPDATE` guards.
3. **Correction C — Strengthened Security Tests:** Added contextual SQL privilege assertions in `tests/rbac-rls.test.ts` validating zero table-level `INSERT` grants to `authenticated`, exact permitted `INSERT` columns, excluded protected columns, `SECURITY INVOKER` enforcement on `is_trusted_db_actor()`, and `service_role` `EXECUTE` grants.
4. **Correction D & E — Integration Test Boundaries & Documentation:** Updated `docs/RBAC_AND_RLS.md`, `docs/DATABASE_SCHEMA.md`, `PROJECT_STATUS.md`, and `reports/MILESTONE_3_4_IMPLEMENTATION_REPORT.md` clearly distinguishing static/mocked tests from unexecuted live PostgreSQL/Supabase tests.

---

## 2. Exact SQL Changes (`supabase/migrations/20261208084500_rbac_and_rls_policies.sql`)

- Updated helper function grants:
  - `GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;`
  - `GRANT EXECUTE ON FUNCTION public.current_user_department_id() TO authenticated, service_role;`
  - `GRANT EXECUTE ON FUNCTION public.is_trusted_db_actor() TO authenticated, service_role;` (and explicit `SECURITY INVOKER`)
- Declared explicit `SECURITY INVOKER` on `guard_profile_privilege_columns`, `guard_issue_immutability`, `guard_issue_comment_immutability`, and `guard_notification_immutability`, and added `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;`.
- Replaced broad `authenticated` `INSERT` grants (and `departments` `UPDATE`) with strict column lists (see Matrix below) while keeping `GRANT ALL ON TABLE ... TO service_role` for trusted server workflows.

---

## 3. Column-Level INSERT Privilege Matrix (`authenticated` Role)

| Table | Permitted `INSERT` Columns (`authenticated`) | Protected / Excluded Columns (`42501` if client-supplied) | Default / Workflow Handling |
| :--- | :--- | :--- | :--- |
| **`public.departments`** | `name`, `code`, `description`, `is_active` | `id`, `created_at`, `updated_at` | Gated by `departments_insert_admin` (`admin`-only); defaults generate PK & timestamps. |
| **`public.profiles`** | `id`, `full_name`, `role`, `department_id` | `created_at`, `updated_at` | Required by `ensureStudentProfile()`; `profiles_insert_student_self` forces `id = auth.uid()`, `role = 'student'`, `department_id IS NULL`. |
| **`public.issues`** | `reporter_id`, `title`, `description`, `category`, `location`, `affected_count` | `id`, `ticket_number`, `department_id`, `priority`, `status`, `duplicate_of`, `ai_analysis`, `created_at`, `updated_at`, `resolved_at` | Defaults generate `id`, `ticket_number` (`issue_ticket_number_seq`), `priority='medium'`, `status='submitted'`, timestamps; pre-triaged inserts use `service_role`. |
| **`public.issue_updates`** | `issue_id`, `actor_id`, `previous_status`, `new_status`, `description` | `id`, `created_at` | Gated by `actor_id = auth.uid()` + staff dept or `admin`; system (`actor_id = NULL`) inserts use `service_role`. |
| **`public.issue_comments`** | `issue_id`, `author_id`, `body` | `id`, `created_at`, `updated_at` | Gated by `author_id = auth.uid()` + parent issue access. |
| **`public.notifications`** | **None (`0` `INSERT` privileges)** | All columns | Denied to clients; created exclusively via `service_role`. |

---

## 4. Trusted Function Execution and Ownership Explanation

- **`public.current_user_role()` & `public.current_user_department_id()` (`SECURITY DEFINER`, `SET search_path = pg_catalog, public`):** Run under migration owner (`postgres` / `supabase_admin`) solely to read `WHERE p.id = auth.uid()` without triggering recursive `42P17` RLS loops. Take zero arguments (preventing UUID role probing). `PUBLIC` and `anon` execution revoked; `EXECUTE` granted strictly to `authenticated, service_role`.
- **`public.is_trusted_db_actor()` (`SECURITY INVOKER`, `SET search_path = pg_catalog, public`):** Must be **`SECURITY INVOKER`** because it inspects `current_user IN ('postgres', 'supabase_admin', 'service_role')`. Had it been `SECURITY DEFINER`, `current_user` would resolve to `'postgres'` for every student caller, breaking all trigger guards. When `service_role` executes `UPDATE` on guarded tables (`profiles`, `issues`, `issue_comments`, `notifications`), PostgreSQL still fires `BEFORE UPDATE` triggers even though RLS is bypassed; granting `EXECUTE` on `is_trusted_db_actor()` and `current_user_role()` to `service_role` ensures trusted server updates succeed cleanly.

---

## 5. Tests Added and Results

In `tests/rbac-rls.test.ts` (**PASS — `11/11` tests across 2 suites**):
- Asserted zero table-level `GRANT ... INSERT ... ON TABLE ... TO authenticated` rules exist anywhere in the migration.
- Verified exact column lists for `departments`, `profiles`, `issues`, `issue_updates`, `issue_comments` (and zero `INSERT`/`DELETE` on `notifications`), explicitly checking that `id`, `ticket_number`, `department_id`, `priority`, `status`, `duplicate_of`, `ai_analysis`, `created_at`, `updated_at`, and `resolved_at` are excluded from `issues` `INSERT`.
- Verified `is_trusted_db_actor()` enforces `SECURITY INVOKER` (not `SECURITY DEFINER`), safe `search_path`, and `service_role` + `authenticated` `EXECUTE` permissions, with `PUBLIC`/`anon` revoked across all helper & trigger functions.
- Full repository regression suite: **`72/72` tests across `14` suites passed (`0` failed, `0` skipped)**.

---

## 6. PostgreSQL / Supabase Integration Results

**NOT EXECUTED LOCALLY (ENVIRONMENT LIMITATION):**
- Verified `supabase` CLI = unavailable, `psql` = unavailable, `.env.local` = absent, Docker Desktop daemon = stopped (`dockerDesktopLinuxEngine` pipe not running).
- All 12 live database scenarios (student ticket generation & column forgery rejection, timestamp forgery rejection, cross-user/cross-department staff rejection, `service_role` `UPDATE` trigger success, direct REST enforcement) remain **unexecuted against a live PostgreSQL instance** and must run on initial `npx supabase db reset` or hosted `npx supabase db push`.

---

## 7. Commands Executed

1. `git status --short; git rev-parse HEAD; git branch --show-current; git diff --cached --stat; git diff -- supabase/migrations/20261207224500_initial_database_schema.sql`
2. `npm run lint` (`exit code 0`)
3. `npx --no-install tsc --noEmit` (`exit code 0`)
4. `node --import ./tests/alias-loader.mjs --test tests/foundation.test.ts tests/auth-validation.test.ts tests/student-portal.test.ts tests/management-portal.test.ts tests/shared-components.test.ts tests/supabase-connection.test.ts tests/database-schema.test.ts tests/auth-integration.test.ts tests/rbac-rls.test.ts` (`72/72` passed)
5. `npm run build` + `.next/static` security scan (`exit code 0`, `CLEAN`)

---

## 8. Files Changed

- `supabase/migrations/20261208084500_rbac_and_rls_policies.sql` (modified)
- `tests/rbac-rls.test.ts` (modified)
- `docs/RBAC_AND_RLS.md` (modified)
- `docs/DATABASE_SCHEMA.md` (modified)
- `PROJECT_STATUS.md` (modified)
- `reports/MILESTONE_3_4_IMPLEMENTATION_REPORT.md` (modified)
- `reports/MILESTONE_3_4_REV_01_REPORT.md` (created)

---

## 9. Errors and Fixes

No runtime, lint, type, build, or test errors occurred during `REV-01` implementation or verification.

---

## 10. Remaining Risks

- SQL migration `20261208084500_rbac_and_rls_policies.sql` has been verified statically and syntactically in Node tests, not yet executed against a live PostgreSQL 15/16+ / Supabase instance; column grant vs `DEFAULT` behavior, `supabase_admin`/`postgres` ownership assumptions, and trigger `42501` paths must be verified on first `supabase db reset` / `supabase db push`.
- Admin/system inserts setting custom `status`, `priority`, `department_id`, or `ai_analysis` on `issues` (outside default intake) must use `service_role` in Phase 4+, as designed.

---

## 11. Git Status and HEAD

- **Branch:** `main`
- **HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b`
- **Staged changes:** `0` (`git diff --cached --stat` empty).
- **Working tree:** Local uncommitted Milestone 3.4 files + `REV-01` report; all pre-existing historical reports remain preserved.

---

## 12. Confirmation Original Migration Unchanged

Confirmed: `git diff -- supabase/migrations/20261207224500_initial_database_schema.sql` returned empty (`0` changes).

---

## 13. Confirmation No Commit or Push Occurred

Confirmed: zero `git add`, `git commit`, or `git push` commands were executed.

---

## 14. Confirmation Milestone 4.1 Has Not Started

Confirmed: Milestone 4.1 has **NOT** started.
