# CAMPUSPULSE — Milestone 5.1 Database Permission Blocker Report
## AI-Powered Complaint Classification Persistence Inspection

**Milestone:** 5.1 — AI-Powered Complaint Classification  
**Project:** CAMPUSPULSE — AI-Powered Campus Intelligence & Resolution Platform  
**Repository:** `C:\Projects\CAMPUSPULSE`  
**Git Branch:** `main`  
**Current HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b` (`feat: integrate authentication and password recovery (Milestone 3.3)`)  
**Date:** 2026-12-08  
**Status:** **STOPPED AT PRE-IMPLEMENTATION SECURITY GATE — AWAITING EXPLICIT OWNER APPROVAL**

---

## 1. Executive Summary

During mandatory pre-implementation inspection for **Milestone 5.1 — AI-Powered Complaint Classification**, verification of `supabase/migrations/20261208084500_rbac_and_rls_policies.sql` and `src/features/student/service.ts` confirmed that **existing database privileges and PostgreSQL RLS policies deliberately forbid authenticated students from writing `public.issues.ai_analysis`**, either during complaint submission (`INSERT`) or after submission (`UPDATE`).

Per Milestone 5.1 Sections 3, 9, and 17:
- Implementation of the persistence-dependent Milestone 5.1 workflow has **stopped cleanly before editing any application, SDK, environment, or migration files**.
- No RLS weakening, no student privilege expansion, no `SUPABASE_SERVICE_ROLE_KEY` usage, no hidden bypass, and no unapproved SQL migration was introduced.

---

## 2. Pre-Implementation Inspection Findings

### A. Existing Migrations, Grants, RLS Policies, and Triggers

Inspected `supabase/migrations/20261207224500_initial_database_schema.sql` and `supabase/migrations/20261208084500_rbac_and_rls_policies.sql`:

1. **Table Definition (`public.issues`):**
   - Contains `ai_analysis jsonb` (nullable) with constraint `CONSTRAINT issues_ai_analysis_is_object CHECK (ai_analysis IS NULL OR jsonb_typeof(ai_analysis) = 'object')`.
   - Constraint matches `IssueAiAnalysisPayload` in `src/types/database/index.ts`.
2. **Column-Level `INSERT` Privileges (`20261208084500_rbac_and_rls_policies.sql`, lines 325–332):**
   ```sql
   GRANT INSERT (
     reporter_id,
     title,
     description,
     category,
     location,
     affected_count
   ) ON TABLE public.issues TO authenticated;
   ```
   - `ai_analysis` is **omitted** from authenticated `INSERT` privileges. Any authenticated client call attempting to insert `ai_analysis` is rejected by PostgreSQL (`42501`).
3. **Student `INSERT` RLS Policy (`issues_insert_student`, lines 518–532):**
   ```sql
   CREATE POLICY issues_insert_student
     ON public.issues
     FOR INSERT
     TO authenticated
     WITH CHECK (
       public.current_user_role() = 'student'
       AND reporter_id = (SELECT auth.uid())
       AND status = 'submitted'
       AND priority = 'medium'
       AND department_id IS NULL
       AND duplicate_of IS NULL
       AND ai_analysis IS NULL
       AND resolved_at IS NULL
     );
   ```
   - Even if column-level `INSERT` existed, `issues_insert_student` enforces `AND ai_analysis IS NULL`, blocking students from inserting AI classification metadata during submission (`42501`).
4. **Student & Staff `UPDATE` Policies + Immutability Trigger (`lines 148–208`, `543–570`):**
   - Students have **zero** `UPDATE` policies on `public.issues`.
   - `department_staff` can update only `(status, priority, duplicate_of, resolved_at)` on department-assigned issues; `guard_issue_immutability` (`BEFORE UPDATE`, `SECURITY INVOKER`) raises SQLSTATE `42501` if `NEW.ai_analysis IS DISTINCT FROM OLD.ai_analysis` for non-trusted actors.
   - Only `admin` (`issues_update_admin`, `is_trusted_db_actor()`) or `service_role` can currently populate `issues.ai_analysis`.
5. **Existing SQL Functions / RPCs:**
   - Neither migration defines a `SECURITY DEFINER` RPC or trigger mechanism for persisting initial AI classification results safely.
6. **Read Visibility (`issues_select_scoped`, lines 500–516):**
   - `GRANT SELECT ON TABLE public.issues TO authenticated` and `issues_select_scoped` already allow:
     - `admin`: campus-wide rows.
     - `department_staff`: rows assigned to `public.current_user_department_id()`.
     - `student`: rows where `reporter_id = (SELECT auth.uid())`.
   - Therefore, once `ai_analysis` is safely stored via an approved mechanism, existing `SELECT` RLS already scopes visibility appropriately across roles.

### B. Application & Environment Inspection Findings

- **`package.json`:** Contains `@supabase/ssr`, `@supabase/supabase-js`, `next`, `react`, `react-dom`. No Gemini SDK (such as `@google/genai`) is currently installed.
- **`.env.example` & `.gitignore`:** `.env.example` defines `GEMINI_API_KEY=your_gemini_api_key` (`line 17`) without `GEMINI_MODEL=`. `.gitignore` ignores `.env` and `.env.*` while preserving `.env.example`.
- **`src/lib/env/server.ts`:** Already exports `getServerEnv()` and `requireGeminiEnv()` (`import "server-only";`) reading `process.env.GEMINI_API_KEY` safely.
- **`src/features/student/service.ts`:** `submitStudentComplaint()` strictly allows only `{ reporter_id, title, description, category, location, affected_count }` using the student's SSR Supabase client (`createSupabaseServerClient()`).
- **Approved Category Lists Requiring Clarification Before Implementation:**
  - `STUDENT_REPORT_CATEGORIES` (`src/features/student/constants.ts`, 10 options used by `/student/report` form and `validateReportForm()`): `Infrastructure`, `Electricity`, `Water Supply`, `Cleanliness`, `Internet / Wi-Fi`, `Classroom`, `Laboratory`, `Hostel`, `Safety`, `Other`.
  - `ISSUE_CATEGORIES` (`src/config/domain.ts`, 8 planned domain options): `IT Infrastructure`, `Classroom Equipment`, `Electrical`, `Cleanliness`, `Water Supply`, `Library`, `Facilities`, `Other`.
  - Recommendation: Align the Milestone 5.1 AI classification enum cleanly with `STUDENT_REPORT_CATEGORIES` (the active form & persisted DB category values) or explicitly clarify if unification is desired before Phase 5 implementation.

---

## 3. Exact Blocker Statement

Because Milestone 5.1 requires automatic server-side AI classification when a student submits a complaint (`Student submits -> Server runs Gemini classification -> Persists validated classification to public.issues.ai_analysis`), **the student's authenticated SSR Supabase client cannot execute that write**:
1. `GRANT INSERT` on `public.issues` omits `ai_analysis`.
2. `issues_insert_student` enforces `AND ai_analysis IS NULL`.
3. Students have zero `UPDATE` policies on `public.issues` and are blocked by `guard_issue_immutability`.
4. `department_staff` cannot update `ai_analysis` either.
5. No approved server-side `service_role` path or dedicated write-once `SECURITY DEFINER` RPC exists in the repository.

Attempting to expand `GRANT INSERT (ai_analysis)` or `WITH CHECK` to allow `student` roles to write `ai_analysis` directly would be **insecure**, because any authenticated student could bypass Next.js and submit forged `ai_analysis` JSON payloads (`confidence`, invented explanations, or spoofed metadata for downstream Phases 5.2–5.4) directly against the Supabase PostgREST endpoint.

---

## 4. Proposed Smallest Secure Database-Side Solution (For Owner Approval)

### Recommended Approach — Narrow, Single-Purpose Trusted Persistence After RLS-Enforced Student Insert

Keep **100% of Milestone 3.4 student restrictions intact** (`authenticated` still has zero `INSERT`/`UPDATE` access to `ai_analysis`, `issues_insert_student` stays `ai_analysis IS NULL`, and `guard_issue_immutability` stays locked):

1. **Step 1 (Unchanged Student Submission):** `submitStudentComplaint()` inserts `{ reporter_id, title, description, category, location, affected_count }` via the student's authenticated SSR client (`createSupabaseServerClient()`). All Milestone 3.4 RLS and column checks run unchanged; no student can forge `ai_analysis` at PostgREST level.
2. **Step 2 (New Migration — Dedicated Write-Once Helper Function Locked to `service_role`):**
   Add one small migration (e.g., `supabase/migrations/<timestamp>_ai_analysis_write_once_helper.sql`) defining:
   - `public.record_initial_issue_ai_analysis(p_issue_id uuid, p_expected_reporter_id uuid, p_ai_analysis jsonb)` (`LANGUAGE plpgsql SECURITY INVOKER` or narrow atomic `UPDATE`), performing:
     ```sql
     UPDATE public.issues
     SET ai_analysis = p_ai_analysis
     WHERE id = p_issue_id
       AND reporter_id = p_expected_reporter_id
       AND status = 'submitted'
       AND ai_analysis IS NULL
       AND jsonb_typeof(p_ai_analysis) = 'object';
     ```
   - Privilege hardening:
     ```sql
     REVOKE ALL ON FUNCTION public.record_initial_issue_ai_analysis(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
     GRANT EXECUTE ON FUNCTION public.record_initial_issue_ai_analysis(uuid, uuid, jsonb) TO service_role;
     ```
   - Invoked exclusively from a new isolated server-only helper (`import "server-only";`, guarded by `requireSupabaseAdminEnv()` / explicit graceful fallback if `SUPABASE_SERVICE_ROLE_KEY` is unset!) strictly after confirmed student `INSERT` succeeds and strictly with schema-validated `ComplaintClassification` JSONB!

### Authorization Model & Security Properties of Recommended Approach

- **Student forgery blocked at DB layer:** `authenticated` cannot call the RPC (`REVOKE ALL ... FROM PUBLIC, anon, authenticated`), cannot `INSERT (ai_analysis)`, and cannot `UPDATE` `public.issues`. Direct Supabase REST requests from a student browser retain zero ability to craft `ai_analysis`.
- **Single write-once target:** The `WHERE id = p_issue_id AND reporter_id = p_expected_reporter_id AND status = 'submitted' AND ai_analysis IS NULL` predicate ensures the helper can **never** overwrite existing `ai_analysis`, modify already-triaged tickets, touch wrong reporters' issues, or alter `status`, `priority`, `department_id`, or complaint text.
- **No broad `service_role` exposure:** `SUPABASE_SERVICE_ROLE_KEY` is confined strictly to the single write-once RPC invocation (or single narrow `WHERE ... ai_analysis IS NULL` write), never used to read user issues, never returned to clients, and gracefully isolated so student submission still succeeds even if classification OR privileged key configuration is unavailable!

### Alternative Options Considered (For Comparison)

- **Alternative A — Admin-Triggered Classification Only (Zero DB Migration, Zero `service_role`):**
  Students submit complaints with `ai_analysis IS NULL`. Admins run classification on demand inside `/management/issues` using existing `issues_update_admin` RLS (no migration required, though violates Section 9's requirement that classification run automatically upon student complaint submission).
- **Alternative B — Expanded Student `INSERT (ai_analysis)` (NOT Recommended):**
  Grants `INSERT (ai_analysis)` and drops `AND ai_analysis IS NULL` on `issues_insert_student`. Rejected because it enables direct PostgREST `ai_analysis` forgery by malicious students.

---

## 5. Repository Verification & Scope Confirmation

- **Files Modified in Application / Migrations / Packages / Env:** **None (`0`)** — inspection-only stop per Sections 3, 9, and 17.
- **Files Created:** `reports/MILESTONE_5_1_BLOCKER_REPORT.md` only.
- **Git Branch & HEAD:** `main` at `f469dbbb5bab011dc6858d4d94ff59026733488b`.
- **Git Actions:** No `git add`, staging, `git commit`, `git push`, or history modification performed.
- **Existing Migrations:** `20261207224500_initial_database_schema.sql` and `20261208084500_rbac_and_rls_policies.sql` remain completely untouched.
- **Milestone Status:** Implementation of Milestone 5.1 persistence workflow is paused cleanly; Milestones 5.2–5.5 and Phase 6 have NOT started.

**Next Action Requested:** Please review this blocker report and explicitly confirm approval for:
1. Installing `@google/genai` (official current Google GenAI SDK) and updating `.env.example` with `GEMINI_MODEL=`,
2. Aligning the Milestone 5.1 classifier categories to `STUDENT_REPORT_CATEGORIES`, and
3. Whether you approve adding the narrow server-only `record_initial_issue_ai_analysis` RPC / controlled post-submit `ai_analysis` write design (Recommended Approach) OR prefer Admin-only on-demand classification (Alternative A).
