# CAMPUSPULSE — Milestone 5.4 Implementation Report
## Deterministic Priority Engine

**Milestone:** 5.4 — Priority Engine  
**Project:** CAMPUSPULSE — AI-Powered Campus Intelligence & Resolution Platform  
**Repository:** `C:\Projects\CAMPUSPULSE`  
**Git Branch:** `main`  
**Current HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b` (`feat: integrate authentication and password recovery (Milestone 3.3)`)  
**Date:** 2026-12-08  
**Implementation Status:** Complete locally (`274/274` unit/regression tests passing with mocked Supabase clients, `0` lint/TypeScript errors, clean Next.js `16.5.1` production build, clean `.next/static` scan). Live Supabase/PostgreSQL execution remains pending target environment keys.

---

## 1. Milestone Overview

Implemented a deterministic, transparent, explainable complaint **Priority Engine** (`src/lib/priority/priority-engine.ts`) computing reproducible `0–100` priority scores and recommendations (`low`, `medium`, `high`, `critical`) without Gemini/LLM calls or automatic database writes, paired with admin-only inspection, explicit apply, and manual priority override workflows in `/management/issues`.

---

## 2. Pre-Implementation Inspection Findings

Inspected all required management, student, AI, database, migration, test, and documentation files prior to implementation:
- **`public.issue_priority` Enum & Column Privileges (`20261207224500_initial_database_schema.sql`, `20261208084500_rbac_and_rls_policies.sql`):**
  - Enum values are strictly `'low'`, `'medium'`, `'high'`, `'critical'` matching `DATABASE_ISSUE_PRIORITIES` and `ISSUE_PRIORITIES`.
  - `GRANT UPDATE (..., priority, ...) ON TABLE public.issues TO authenticated;` explicitly grants column `UPDATE` privilege for `priority`.
  - `issues_update_admin` and `is_trusted_db_actor()` inside `guard_issue_immutability` permit verified administrators to update `priority` campus-wide without any migration or RLS changes.
- **Audit History Structure Limitation:**
  - `public.issue_updates` enforces `CONSTRAINT issue_updates_has_change` over status transitions (`previous_status` / `new_status`), with no standalone priority-change audit table in the existing schema. Per Milestone 5.4 Section 8.2, no migration was added and `applyIssuePriorityRecommendation` / `setManualIssuePriority` update strictly `issues.priority`.

---

## 3. Files Created

- `src/lib/priority/priority-engine.ts` — Isolated pure deterministic scoring engine (`PRIORITY_ENGINE_VERSION = "1.0.0"`, `PRIORITY_WEIGHTS`, `PRIORITY_BANDS`, `calculateUrgencyScore`, `calculateImpactScore`, `calculateAffectedPopulationScore`, `calculateDurationScore`, `computeWeightedPriorityScore`, `mapScoreToPriority`, `calculatePriorityRecommendation`).
- `tests/priority-engine.test.ts` — 44 unit, formula boundary, factor normalization, validation, authorization, server-recalculation, and non-mutation tests.
- `docs/PRIORITY_ENGINE.md` — Priority engine specification, formula, factor rules, safe defaults, authorization, and known limitations.
- `reports/MILESTONE_5_4_IMPLEMENTATION_REPORT.md` — This implementation report.

---

## 4. Files Modified

- `src/features/management/types.ts` — Added `GetIssuePriorityRecommendationResult` and `ApplyIssuePriorityResult`.
- `src/features/management/index.ts` — Exported `GetIssuePriorityRecommendationResult` and `ApplyIssuePriorityResult` types cleanly.
- `src/features/management/service.ts` — Added `getIssuePriorityRecommendation()`, `applyIssuePriorityRecommendation()`, and `setManualIssuePriority()` strictly gated behind `requireRole(["admin"])` via the SSR client (`zero service_role`), always recalculating server-side before applying `priority`.
- `src/features/management/actions.ts` — Added `"use server";` `getIssuePriorityRecommendationAction()`, `applyIssuePriorityRecommendationAction()`, and `setManualIssuePriorityAction()`.
- `src/features/management/components/issues-management-view.tsx` — Added admin-only **AI-Assisted Priority Recommendation** card displaying current stored priority, deterministic weighted score/100, recommended priority badge, 4-factor grid, explanations list, **Apply Recommended Priority**, and independent **Manual Priority Override** controls.
- `PROJECT_STATUS.md` & `README.md` — Marked Milestone 5.4 Complete locally (`20 Complete, 0 In Progress, 9 Pending`) and preserved Milestone 5.5 as Pending.

---

## 5. Exact Formula

\[
P = \mathrm{round}(0.35 \cdot U + 0.30 \cdot I + 0.20 \cdot A + 0.15 \cdot D)
\]

- `PRIORITY_WEIGHTS`: `{ urgency: 0.35, impact: 0.30, affectedPopulation: 0.20, duration: 0.15 }`.
- Every factor is bounded and finite `[0, 100]`, with final score rounded to the nearest integer (`0–100`).

---

## 6. Urgency Scoring Rules (`U` — 35%)

- Category baselines (`CATEGORY_URGENCY_BASELINES`): `Safety: 100`, `Electricity: 70`, `Water Supply: 65`, `Infrastructure: 55`, `Laboratory: 55`, `Hostel: 50`, `Internet / Wi-Fi: 45`, `Classroom: 40`, `Cleanliness: 35`, `Other: 30`.
- Objective hazard indicators (deduplicated per group, never matching emotional caps or punctuation like `"URGENT!!!"`):
  - Fire / smoke / gas leak / emergency exit / structural collapse (`+25`)
  - Sparking / short circuit / live wire / flooding / burst pipe (`+20`)
  - Complete / total / power blackout / no water supply (`+15`)
- Result capped at `100`.

---

## 7. Impact Scoring Rules (`I` — 30%)

- Distinct category baselines (`CATEGORY_IMPACT_BASELINES`): `Safety: 100`, `Electricity: 80`, `Water Supply: 75`, `Infrastructure: 70`, `Laboratory: 70`, `Hostel: 60`, `Classroom: 55`, `Internet / Wi-Fi: 50`, `Cleanliness: 45`, `Other: 40`.
- Separate consequence indicators (deduplicated per rule, distinct from urgency rules):
  - Multi-building / entire campus / examination / exam hall / hazardous material / chemical spill (`+20`)
  - Equipment damage / sewage overflow / contamination / injury risk / slip hazard (`+15`)
- Result capped at `100`.

---

## 8. Affected Population Normalization (`A` — 20%)

- Uses exact logarithmic scaling:
  \[
  A = \min\left(100, \frac{100 \cdot \log_{10}(\mathrm{affected\_count} + 1)}{\log_{10}(5001)}\right)
  \]
- Omitted `affected_count` (`null` / `undefined`) defaults conservatively to `DEFAULT_AFFECTED_COUNT_FALLBACK = 1`.
- Non-integer, zero, negative, or non-finite values fail validation safely (`invalid_affected_count`). Extreme integer counts cap cleanly at `100` (`5000+`).

---

## 9. Duration Calculation (`D` — 15%)

- Computed using UTC `created_at` and injectable server `now`:
  \[
  D = \min\left(100, \frac{\max(0, \mathrm{nowMs} - \mathrm{createdMs})}{86{,}400{,}000 \cdot 30} \times 100\right)
  \]
- Brand-new tickets score `0`; unresolved age scales linearly up to `100` at `30` days (`>= 30` capped at `100`).
- Future timestamps clamp conservatively to `0` without negative age; invalid timestamps reject calculation cleanly (`invalid_timestamp`).
- Resolved and rejected issues return `inactive_status` safely without active priority scoring.

---

## 10. Priority Thresholds

| Final Score (`P`) | `issue_priority` Enum |
|---|---|
| `0–24` | `low` |
| `25–49` | `medium` |
| `50–74` | `high` |
| `75–100` | `critical` |

Implemented in single shared helper `mapScoreToPriority()`.

---

## 11. Validation and Safe Defaults

- Rejects invalid complaint UUIDs (`invalid_issue_id`), missing/blank titles or descriptions (`missing_required_fields`), blank categories (`missing_category`), negative/zero/fractional/`NaN` affected counts (`invalid_affected_count`), unsupported statuses (`unsupported_status`), `resolved`/`rejected` tickets (`inactive_status`), and invalid timestamps (`invalid_timestamp`).
- Unknown non-empty category labels fall back conservatively to `"Other"` (`U=30, I=40`) without elevating malformed or unknown records to Critical.

---

## 12. Administrator Authorization

- `getIssuePriorityRecommendation`, `applyIssuePriorityRecommendation`, and `setManualIssuePriority` all verify session + persisted `admin` role via `requireRole(["admin"], supabase)` using the authenticated SSR client (`zero service_role`).
- Unauthenticated callers receive `unauthenticated`. `student` and `department_staff` callers receive `forbidden` before any `public.issues` queries or updates run.

---

## 13. Recommendation Display

On `/management/issues` (`{isAdmin ? ... : null}` only):
- Renders **AI-Assisted Priority Recommendation** showing stored `Current` priority badge, deterministic score out of `100`, recommended priority badge, calculation timestamp, engine version (`v1.0.0`), 4 factor cards (`Urgency 35%`, `Impact 30%`, `Affected 20%`, `Duration 15%`), 4 factor explanations, explicit **Calculate Priority Score / Recalculate Score** button (cached per `issueId` cleanly), and clear notice explaining the engine is rule-based rather than a trained predictive model.
- `department_staff` continues seeing only department-scoped read-only priority metadata with zero priority apply or override controls.

---

## 14. Explicit Apply Behavior

`applyIssuePriorityRecommendationAction({ issueId })` accepts ONLY `issueId`:
1. Verifies `admin` identity cleanly on the server.
2. Re-fetches trusted complaint fields directly from PostgreSQL.
3. Recomputes deterministic score and priority server-side (ignoring any client-tampered priority, score, or engine version).
4. Updates strictly `{ priority }` on `public.issues`, confirms the persisted priority, and revalidates management and student report routes.

---

## 15. Manual Override Behavior

Administrators retain independent **Manual Priority Override** controls (`Select` of `Low`, `Medium`, `High`, `Critical` + **Save Manual Priority**) calling `setManualIssuePriorityAction`, updating strictly `issues.priority` without being locked out after applying recommendations and keeping stored vs. recommended priorities distinct.

---

## 16. Database Columns Modified

- When `getIssuePriorityRecommendation()` runs: **None** (read-only).
- When `applyIssuePriorityRecommendation()` or `setManualIssuePriority()` runs: strictly **`public.issues.priority`** only (`Object.keys(payload)` = `["priority"]`).

---

## 17. Confirmation: No Other Workflow Fields Changed

Verified statically and dynamically (`tests/priority-engine.test.ts` #40, #44): `status`, `department_id`, `duplicate_of`, `ai_analysis`, `issue_updates`, comments, and notifications remain completely unmodified during both recommendation calculation and priority persistence.

---

## 18. Test Inventory (`tests/priority-engine.test.ts`) & Complete Suite Results

Created `44` independent tests in `tests/priority-engine.test.ts`:
- **Section A (Tests 1–8):** Weighted formula accuracy, `0` -> `low`, `100` -> `critical`, integer rounding, exact `0–24` / `25–49` / `50–74` / `75–100` band boundaries.
- **Section B (Tests 9–24):** `Safety`/`Other` urgency & impact baselines, objective escalation vs ignoring caps/exclamation punctuation, `100` caps, independent impact vs urgency rules, logarithmic `affected_count` scaling (`1`, `5`, `50`, `500`, `5000`, `5000000`, default `1`), duration scaling (`0d`, `7d`, `30d`, `90d`), future-timestamp clamping, invalid timestamp handling.
- **Section C (Tests 25–32):** Unknown category conservative fallback, blank category rejection, negative/zero/fractional/`NaN` `affectedCount` rejections, invalid UUID, unsupported & resolved/rejected statuses, blank title rejection, deterministic repeatability.
- **Section D (Tests 33–44):** Unauthenticated/student/`department_staff` denials, admin calculation read-only check, admin explicit apply, client-tamper rejection, server-side recalculation from fresh DB state, strictly-`["priority"]` update payload, safe DB error mapping, independent manual override, zero Gemini/secret/`service_role` usage, preservation of `status`, `department_id`, `duplicate_of`, `ai_analysis`, and `issue_updates`.

**Full Test Suite Execution (after final edit):**
```powershell
$tests = Get-ChildItem -Name tests/*.test.ts | Sort-Object | ForEach-Object { "tests/$_" }
node --import ./tests/alias-loader.mjs --test $tests
```
- Exit code: `0`
- Total tests: `274` across `22` suites
- Passed: `274` (`44/44` in `tests/priority-engine.test.ts`, `40/40` in `tests/duplicate-detection.test.ts`, `38/38` in `tests/department-recommendation.test.ts`, `31/31` in `tests/ai-classification.test.ts`, plus all `121` prior foundation/auth/RBAC/submission/tracking/assignment/resolution tests)
- Failed / Cancelled / Skipped / Todo: `0`
- Duration: `3014.9347ms` *(Note: Node.js printed `[MODULE_TYPELESS_PACKAGE_JSON]` ESM reparsing warnings across test files.)*

---

## 19. Lint Result

- Command: `npm run lint` (`eslint`)
- Exit code: `0` (`0` errors, `0` warnings)

---

## 20. TypeScript Result

- Command: `npx --no-install tsc --noEmit`
- Exit code: `0` (`0` errors)

---

## 21. Production Build Result

- Command: `npm run build` (`Next.js 16.5.1 (Turbopack)`, Cache Components enabled)
- Exit code: `0`
- Routes built cleanly: `19/19` (`/`, `/_not-found`, `/auth/callback`, `/design-system`, `/login`, `/management/analytics`, `/management/copilot`, `/management/dashboard`, `/management/departments`, `/management/issues`, `/register`, `/student/assistant`, `/student/dashboard`, `/student/my-reports`, `/student/my-reports/[id]`, `/student/report`, `/update-password`, plus `Proxy` middleware).

---

## 22. Security Review & Client Bundle Scan

- Zero Gemini/external API calls or keys in Priority Engine.
- Zero `SUPABASE_SERVICE_ROLE_KEY` or `service_role` access; authenticated SSR client + `requireRole(["admin"])` strictly enforced.
- Zero new SQL migrations or RLS weakenings.
- Post-build case-sensitive `.next/static` scan for `\b(SUPABASE_SERVICE_ROLE_KEY|service_role|GEMINI_API_KEY|getIssuePriorityRecommendation|applyIssuePriorityRecommendation|setManualIssuePriority|detectDuplicatesWithGemini|detectDuplicateIssues|requestGeminiStructuredJson|record_initial_issue_ai_analysis)\b`: **`STATIC_SCAN=CLEAN`** (`0` matches).

---

## 23. Live Supabase Verification Status

- **Not executed locally.** `.env.local` is absent (`ENV_LOCAL=False`), and live Supabase PostgreSQL credentials/instance are absent in this environment. All DB tests used mocked SSR Supabase clients.

---

## 24. Errors Encountered and Fixes

1. **Missing `ISSUE_PRIORITY_META` Import (`src/features/management/service.ts`):** `ISSUE_PRIORITY_META` was used for response messages without importing it from `@/config`, causing `TS2304` and runtime `ReferenceError` on apply/override. **Fix:** Imported `ISSUE_PRIORITY_META` alongside `ISSUE_STATUS_META` from `@/config`.
2. **Duplicate Priority Type Declarations (`src/features/management/types.ts`):** Multi-edit target matched both `RecommendIssueDepartmentResult` and `DetectDuplicateIssuesResult` endings, triggering `TS2300` duplicate identifiers. **Fix:** Removed the duplicate declaration block above `DetectDuplicateIssuesResult`.
3. **Mock Row Snapshot Aliasing (`tests/priority-engine.test.ts`):** `maybeSingle()` returned direct array element references rather than object clones (`{ ...found }`), causing `existingIssue.priority` to mutate in-place during `.update()`. **Fix:** Cloned the returned row snapshot in `maybeSingle()` (`return { data: found ? { ...found } : null, error: null }`), yielding `274/274` passing.

---

## 25. Remaining Limitations

- Weights (`0.35 / 0.30 / 0.20 / 0.15`), category baselines, and hazard indicator patterns are transparent demonstration rules rather than calibrated empirical weights.
- `public.issue_updates` tracks status transitions cleanly without standalone priority-change audit rows, so applying or overriding priority updates `issues.priority` directly without a dedicated priority audit table.
- Live PostgreSQL persistence checks wait on target `.env.local` credentials.

---

## 26. Git Status and Current HEAD

- **Branch:** `main`
- **HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b`
- **Staged changes:** None (`0` staged files)
- **Commits / Pushes performed:** None

---

## 27. Explicit Confirmation Regarding Milestone 5.5

Work has stopped cleanly after Milestone 5.4 verification and reporting. **Milestone 5.5 (Management AI Copilot)** and any Phase 6+ milestones have **NOT** started. Awaiting explicit project-owner review and approval before proceeding.
