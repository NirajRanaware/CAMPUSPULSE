# CAMPUSPULSE — Real-Time Management Analytics Dashboard (Milestone 6.1)

**Status:** Statically & Unit Verified locally with Mocked Supabase SSR Clients; Live Supabase Execution Pending Target Environment Credentials  
**Scope:** Strictly read-only, deterministic PostgreSQL analytics at `/management/analytics` (`zero service_role`, zero AI computation, zero database mutations).

---

## 1. Architecture Overview

1. **Server Entry (`src/app/management/analytics/page.tsx`) & Action (`src/features/management/actions.ts`):**
   - Renders inside Next.js `<Suspense>` with `loading.tsx`, validates URL `?range=7d|30d|90d|all`, redirects unauthenticated visitors to `/login?reason=auth_required`, and passes SSR-computed analytics into `AnalyticsView`.
   - Switching date filters invokes `getManagementAnalyticsAction({ dateRange })`, which re-verifies authentication, role, department scope, and date bounds on the server before querying PostgreSQL.
2. **Server-Only Analytics Service (`src/features/management/analytics-service.ts`):**
   - Uses `requireDepartmentAccess(undefined, supabase)` over the authenticated SSR client (`createSupabaseServerClient()`).
   - Queries active/scoped `departments` (`id, name, code, is_active`) and minimal non-identifying `issues` columns (`ticket_number, category, priority, status, department_id, created_at, resolved_at`).
   - Applies explicit server-side `.eq("department_id", profile.departmentId)` for `department_staff` alongside PostgreSQL `issues_select_scoped` RLS.
   - Uses deterministic `.range()` pagination (`ANALYTICS_PAGE_SIZE = 500`, cap `ANALYTICS_MAX_RECORDS = 5000`, fetching `5001` rows max) to avoid silent truncation.
3. **Pure Deterministic Analytics Engine (`src/lib/analytics/analytics-engine.ts` & `analytics-schema.ts`):**
   - Validates date ranges (`7d`, `30d`, `90d`, `all`) and rejects future/invalid reference timestamps (`validateAnalyticsReferenceDate`).
   - Computes KPIs, workflow status breakdown, stored priority distribution, dynamic DB category totals, role-scoped department workloads, UTC daily submission trends, resolution performance, and overlapping aging thresholds cleanly in TypeScript.

---

## 2. Supported Metrics & Definitions

- **Total Complaints:** All complaints within the selected date window with a valid non-future `created_at`.
- **Unresolved Complaints:** Complaints whose status is neither `"resolved"` nor `"rejected"` (`submitted`, `under_review`, `assigned`, `in_progress`).
- **Resolved Complaints:** Strictly complaints with `status === "resolved"`. Rejected tickets (`status === "rejected"`) are tracked separately and never counted as resolved.
- **Critical / High-Priority Complaints:** Counts using the stored database `priority` column (`"critical"`, `"high"`).
- **Status Distribution:** Exact counts across all 6 database enum values (`submitted`, `under_review`, `assigned`, `in_progress`, `resolved`, `rejected`).
- **Category Distribution:** Dynamic grouping across all category strings persisted in retrieved `issues` rows (not limited to current student submission dropdown options).
- **Department Workload:**
  - `admin`: All retrieved departments showing `totalAssigned`, `unresolved`, `resolved`, `criticalCount`, and `highCount`, plus `unassignedComplaints`.
  - `department_staff`: Strictly restricted to the caller's single assigned `department_id`.
- **Submission Trend (UTC Daily Buckets):** Groups actual `created_at` timestamps by UTC calendar day (`YYYY-MM-DD`). Zero artificial/fabricated activity rows are generated for empty days.
- **Resolution Performance & Avg Resolution Time:** Elapsed hours/days between `created_at` and `resolved_at` for `status === "resolved"` tickets where `resolved_at` is non-null, parseable, `>= created_at`, and `<= nowIso`. `updated_at` is **never** used as a resolution timestamp. When no valid timed resolutions exist, `averageResolutionHours` is `null` and the UI explicitly displays `Unavailable`.
- **Aging Unresolved Complaints:** Overlapping cumulative thresholds (`> 3 days`, `> 7 days`, `> 14 days`, `> 30 days`) relative to `metadata.generatedAt`, labeled explicitly as **not mutually exclusive**.

---

## 3. Date-Range & Timezone Behavior

- **Supported ranges:** `"7d"` (7 days rolling), `"30d"` (30 days rolling, default), `"90d"` (90 days rolling), `"all"` (unbounded lower date bound).
- **Timezone strategy:** All rolling window bounds and daily trend keys use **UTC** consistently (`ANALYTICS_TIMEZONE = "UTC"`, `ISO-8601` strings, `YYYY-MM-DD` UTC dates).
- **Validation:** Invalid range strings and future reference timestamps (`> clock + 60s`) fail closed with `validation_error` before database queries run.

---

## 4. Data Completeness, Truncation & Privacy Safeguards

- Pagination retrieves batches of `500` up to `5000 + 1` rows. If `> 5000` rows match, `metadata.isCompleteDataset` is set to `false`, warnings are surfaced prominently in the UI, proportional percentages are withheld (`percentage: null`), and comparative department rankings are suppressed (alphabetical order instead).
- Zero `reporter_id`, student names, emails, complaint `title`, `description`, `location`, `issue_comments`, `ai_analysis`, or `SUPABASE_SERVICE_ROLE_KEY` are queried, exposed, or logged.

---

## 5. Known Limitations & Unavailable Live Integration

- Live Supabase PostgreSQL queries and multi-user RLS policy behavior require provisioned `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` credentials and were verified locally via mocked SSR Supabase clients.
- Campus datasets exceeding `5000` rows in a single selected window report bounded partial results rather than full-table warehouse aggregation.
