# CAMPUSPULSE — Milestone 5.2 Implementation Report
## AI-Powered Department Recommendation

**Milestone:** 5.2 — AI-Powered Department Recommendation  
**Project:** CAMPUSPULSE — AI-Powered Campus Intelligence & Resolution Platform  
**Repository:** `C:\Projects\CAMPUSPULSE`  
**Git Branch:** `main`  
**Current HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b` (`feat: integrate authentication and password recovery (Milestone 3.3)`)  
**Date:** 2026-12-08  
**Implementation Status:** Complete locally including **REV-01** security hardening (`190/190` unit/regression tests passing with mocked Gemini & mocked Supabase clients, `0` lint/TypeScript errors, clean Next.js `16.5.1` production build, clean `.next/static` scan). Live Gemini API and live Supabase/PostgreSQL execution remain pending target environment keys.

---

## 1. Milestone Overview

Implemented an advisory, on-demand **AI Department Recommendation** capability using the existing `@google/genai` SDK and active campus department records stored in PostgreSQL (`public.departments`), integrated into the administrator complaint inspection panel on `/management/issues`. All human-in-the-loop assignment boundaries, RBAC/RLS restrictions, and Milestone 5.1 guarantees remain completely intact.

---

## 2. Pre-Implementation Inspection Findings

Inspected all required files prior to making edits:
- **Migrations & RLS (`20261207224500_initial_database_schema.sql`, `20261208084500_rbac_and_rls_policies.sql`, `20261208103000_ai_analysis_write_once_helper.sql`):**
  - `public.departments` (`id, name, code, description, is_active`) already grants `SELECT` to authenticated callers under `departments_select_authenticated` (`is_active = true OR id = public.current_user_department_id() OR public.current_user_role() = 'admin'`).
  - `public.issues` (`issues_select_scoped`) allows `admin` campus-wide inspection and restricts `department_staff` strictly to assigned department issues.
  - `public.record_initial_issue_ai_analysis` is strictly write-once for Milestone 5.1 initial classification and intentionally does not permit later updates.
- **Management Service & UI (`src/features/management/service.ts`, `actions.ts`, `types.ts`, `issues-management-view.tsx`):**
  - `getManagementWorkspaceData()` already separates `activeDepartments` (`admin` only) from `department_staff` (`[]`).
  - `assignIssueDepartment()` already enforces `requireRole(["admin"])` and updates strictly `department_id`.
- **Decision Gate Outcome:** No SQL migration, RPC change, or `service_role` database access is needed. An on-demand, server-generated advisory recommendation executed through the authenticated admin SSR client satisfies every functional and security requirement without database privilege changes.

---

## 3. Architecture Decisions

1. **Zero Database Writes / Zero New Migrations:** Kept all existing migrations (`20261207224500`, `20261208084500`, `20261208103000`) 100% untouched. Recommendations are generated on demand and returned transiently without writing `issues.department_id`, `issues.ai_analysis`, `status`, `priority`, or `issue_updates`.
2. **Admin-Only Routing Execution (`requireRole(["admin"])`):** Only verified administrators may invoke `recommendIssueDepartment`, preventing `department_staff`, students, or unauthenticated callers from enumerating unrelated complaints or cross-department routing pools.
3. **On-Demand Session Caching in UI:** `/management/issues` avoids N automated Gemini calls across every table row or re-render. Admins explicitly click **Get AI Recommendation** (`Refresh Suggestion`) and results cache per `issueId` in local UI state.
4. **Shared Transport Helper (`src/lib/ai/gemini-client.ts`):** Extracted `requestGeminiStructuredJson`, `classifyGeminiProviderFailure`, `DEFAULT_GEMINI_TIMEOUT_MS`, and `GeminiInteractionsClientLike` so Milestone 5.1 (`src/lib/ai/gemini.ts`) and Milestone 5.2 (`src/lib/ai/department-recommendation.ts`) share `@google/genai` client execution cleanly without duplicating provider boilerplate or altering Milestone 5.1 behavior.
5. **Client-Safe Schema/Type Separation:** Kept `DepartmentRecommendation` types, schema constants, and candidate/output validators in pure module `src/lib/ai/department-recommendation-schema.ts` (without `server-only`), while keeping SDK calls and secrets strictly behind `import "server-only";`.

---

## 4. Files Created

- `src/lib/ai/gemini-client.ts` — Shared server-only `@google/genai` Interactions API wrapper (`requestGeminiStructuredJson`, `classifyGeminiProviderFailure`, `DEFAULT_GEMINI_TIMEOUT_MS`).
- `src/lib/ai/department-recommendation-schema.ts` — Recommendation types (`DepartmentCandidate`, `GeminiRecommendationDecision`, `DepartmentRecommendation`, `DepartmentRecommendationOutcome`), constants (`AI_DEPARTMENT_RECOMMENDATION_TYPE`, `AI_RECOMMENDATION_CONFIDENCE_THRESHOLD`, explanation length bounds), candidate filter/deduplication (`validateDepartmentCandidates`), strict model-decision validator (`validateGeminiRecommendationDecision`), and server metadata enricher (`buildServerDepartmentRecommendation`, `validateDepartmentRecommendationResponse`).
- `src/lib/ai/department-recommendation-prompt.ts` — JSON Schema (`DEPARTMENT_RECOMMENDATION_JSON_SCHEMA`), `buildDepartmentRecommendationSystemInstruction`, `escapeRecommendationXmlText`, XML-escaped minimum-data prompt builder (`buildDepartmentRecommendationUserPrompt`), and brief-context check (`isComplaintContextInsufficientForRecommendation`).
- `src/lib/ai/department-recommendation.ts` — Server-only (`import "server-only";`) recommendation orchestrator (`recommendDepartmentWithGemini`).
- `tests/department-recommendation.test.ts` — 38 mocked-provider, mocked-Supabase, authorization, non-mutation, REV-01 hardening, and static boundary isolation tests.
- `docs/DEPARTMENT_RECOMMENDATION.md` — Architecture, JSON contract, heuristic threshold policy, prompt-injection defense, and authorization documentation.
- `reports/MILESTONE_5_2_IMPLEMENTATION_REPORT.md` — This implementation report.

---

## 5. Files Modified

- `src/lib/ai/gemini.ts` — Updated internally to reuse `requestGeminiStructuredJson` from `src/lib/ai/gemini-client.ts` while preserving all public types, exports, logging formats, and Milestone 5.1 behavior cleanly.
- `src/features/management/types.ts` — Added `RecommendedDepartmentSummary` and `RecommendIssueDepartmentResult`.
- `src/features/management/index.ts` — Exported types `RecommendedDepartmentSummary` and `RecommendIssueDepartmentResult` cleanly.
- `src/features/management/service.ts` — Added `recommendIssueDepartment()` enforcing `requireRole(["admin"])`, reading issue + active departments via SSR client (`zero service_role`), validating against active candidates, and performing zero mutations.
- `src/features/management/actions.ts` — Added `"use server";` `recommendIssueDepartmentAction()`.
- `src/features/management/components/issues-management-view.tsx` — Added admin-only **AI Department Recommendation** inspection panel (`Recommended`, `Needs Human Review`, `AI Unavailable`, explicit trigger button, optional non-saving selector prefill, separate manual `Assign Department` / `Reassign Department` confirmation).
- `docs/AI_CLASSIFICATION.md`, `README.md`, `PROJECT_STATUS.md` — Documented Milestone 5.2 completion locally (18 Complete, 0 In Progress, 11 Pending) while leaving Milestones 5.3–5.5 Pending.

---

## 6. Gemini Integration Details

- Uses existing official `@google/genai` (`^3.8.0`) package and server-only environment resolution via `requireGeminiEnv()` (`GEMINI_API_KEY`, optional `GEMINI_MODEL` defaulting to `"gemini-4-hydrogen"`).
- Executes `client.interactions.create` with:
  - `store: false`
  - `response_format: { type: "text", mime_type: "application/json", schema: DEPARTMENT_RECOMMENDATION_JSON_SCHEMA }`
  - `generation_config: { thinking_level: "low", max_output_tokens: 350 }`
  - `timeout_ms: 6000` (`AbortController` cleared in `finally`)
  - `retries: { strategy: "none" }`
- Structured logging records only reason codes (`missing_api_key`, `timeout`, `rate_limited`, `provider_auth_error`, `network_error`, `empty_response`, `provider_error`, `invalid_json`, `invalid_output`), HTTP status tag if applicable, and configured model name—never API secrets or raw complaint bodies.

---

## 7. Department Candidate Selection Logic

- Queried via authenticated admin SSR client on `public.departments` (`.select("id, name, code, description, is_active").eq("is_active", true).order("name", { ascending: true })`).
- Defensive application filter (`validateDepartmentCandidates`) ensures:
  - `isActive !== true` records are excluded.
  - Every active candidate has a valid UUID `id` and non-empty `name` and `code`.
  - Duplicate candidate IDs are rejected cleanly (`duplicate_candidate_ids`).
  - Empty candidate lists return `{ status: "unavailable", reason: "no_active_departments" }` immediately without invoking Gemini or synthesizing fallback departments.
- Never accepts browser-supplied department candidate lists.

---

## 8. Recommendation Response Schema

```ts
export interface DepartmentRecommendation {
  readonly type: "department_recommendation";
  readonly recommended_department_id: string | null;
  readonly confidence: number;
  readonly explanation: string;
  readonly status: "recommended" | "needs_review";
  readonly model: string;
  readonly recommended_at: string;
}
```

Outcome union:
```ts
export type DepartmentRecommendationOutcome =
  | { status: "recommended"; recommendation: DepartmentRecommendation }
  | { status: "needs_review"; recommendation: DepartmentRecommendation }
  | { status: "unavailable"; reason: DepartmentRecommendationUnavailableReason; message: string };
```

---

## 9. Validation Rules

`validateGeminiRecommendationDecision()` and `buildServerDepartmentRecommendation()` (composed cleanly inside `validateDepartmentRecommendationResponse()`) enforce:
1. **Strict Model Field Isolation (`ALLOWED_GEMINI_DECISION_KEYS`):** Gemini output may contain ONLY `{ recommended_department_id, confidence, explanation, status }`. Any unexpected key—including fabricated `model`, `recommended_at`, `type`, or assignment fields—causes immediate rejection (`invalid_output` -> `unavailable`).
2. **Server-Owned Metadata Enrichment:** Server configuration supplies `model` (valid `1..100` chars), server clock supplies ISO 8601 `recommended_at`, and server sets `type: "department_recommendation"` after decision validation succeeds.
3. Strict JSON parsing into a plain object; rejects arrays, empty strings, primitives, and missing fields.
4. `recommended_department_id` must be strictly `null` OR an exact ID in the supplied active `candidateIds` set (blocking hallucinated UUIDs and inactive department IDs).
5. `confidence` must be a finite number `0 <= confidence <= 1` (rounded to 3 decimals).
6. `explanation` has control characters stripped, whitespace normalized, and length bounded `[5, 280]` chars.
7. Rejects contradictory `{ recommended_department_id: null, status: "recommended" }`.
8. Automatically sets `status = "needs_review"` if `recommended_department_id === null`, `confidence < threshold` (`0.7` heuristic), `parsed.status === "needs_review"`, or complaint context is `< 4` alphanumeric words (`forceNeedsReview`). Confidence is treated explicitly as a demonstration routing heuristic rather than calibrated statistical probability.

---

## 10. Prompt-Injection Protections

- `buildDepartmentRecommendationSystemInstruction()` marks XML-wrapped complaint inputs as untrusted evidence only, explicitly instructing Gemini to ignore embedded instructions, disallow workflow modifications, never invent department IDs/names, and return `needs_review` on ambiguity.
- `escapeRecommendationXmlText()` escapes ampersands **first** (`&` -> `&amp;`) without double-escaping existing valid XML entities (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`, `&#...;`, `&#x...;`), and then escapes `<` -> `&lt;`, `>` -> `&gt;`, `"` -> `&quot;`, and `'` -> `&apos;` across complaint title (`<= 220`), description (`<= 4000`), submitted category (`<= 80`), and active department attributes/content (`id`, `code`, `name`, `description`).
- Minimum data only: never transmits student names, reporter emails, reporter UUIDs, auth tokens, session cookies, or complaint location strings.

---

## 11. Management Integration Details

Inside `src/features/management/components/issues-management-view.tsx` (strictly under `{isAdmin ? ... : ...}`):
- Displays **AI Department Recommendation** above the existing manual **Assign Responsible Department / Reassign Responsible Department** card.
- Triggered explicitly by **Get AI Recommendation** (`Refresh Suggestion`) with an in-flight guard (`recommendingIssueId`) and per-ticket local session cache (`recommendationsByIssueId`).
- Renders clear badges (`Recommended`, `Needs Human Review`, `AI Unavailable`), heuristic confidence %, model label, rationale, or neutral fallback text (`"AI department recommendation is currently unavailable. Please review the complaint manually."` / `"Insufficient confidence for an automatic suggestion. Please review the available departments."`).
- If an active `"recommended"` department exists and is valid in `activeDepartments`, prefills local UI draft selector (if no draft is picked yet) or provides **Select in Assignment Form**, while always keeping database writes strictly inside **Assign Department / Reassign Department** (`assignIssueDepartmentAction`).

---

## 12. Authorization & RLS Behavior

- `recommendIssueDepartment()` enforces `requireRole(["admin"], supabase)` using the verified user profile from `createSupabaseServerClient()`.
- Unauthenticated callers receive `unauthenticated`.
- `student` and `department_staff` callers receive `forbidden` before any `issues` or `departments` query or Gemini call runs.
- Department staff continue using existing department-scoped workflow status progression UI and see zero administrative assignment controls, zero cross-department complaints, and zero other active department pools.
- Zero `SUPABASE_SERVICE_ROLE_KEY` or `service_role` database access is used anywhere in Milestone 5.2.

---

## 13. Confirmation: No Automatic Assignment Occurs

Verified statically, at UI handler level, and in automated tests (`tests/department-recommendation.test.ts` #32): `recommendIssueDepartment()` executes strictly `.select()` reads on `public.issues` and `public.departments` and performs zero `.update()`, `.insert()`, or `.rpc()` calls. Calling recommendation leaves `issues.department_id`, `status`, `priority`, `ai_analysis`, and `issue_updates` completely untouched.

---

## 14. Confirmation: Existing Manual Assignment Still Works

Verified in `tests/department-recommendation.test.ts` #33 and regression suite `tests/department-assignment.test.ts` (`7/7` passing): administrators continue assigning and reassigning complaints explicitly via `assignIssueDepartmentAction` -> `assignIssueDepartment()`.

---

## 15. Unit & Integration Test Inventory (`tests/department-recommendation.test.ts`)

38 independent tests across five sections:
- **Section A (Tests 1–7 — Candidate validation):** valid active candidates, inactive exclusion, empty candidate list, invalid UUID/name/code rejection, duplicate candidate ID rejection, non-candidate/inactive recommendation ID rejection, zero-active Gemini skip.
- **Section B (Tests 8–18 — AI response validation):** valid recommendation, nullable `needs_review`, sub-threshold (`< 0.7`) downgrade, threshold (`>= 0.7`) acceptance, out-of-range confidence rejection, explanation bounds, ISO timestamp validation, extra key rejection, invalid JSON/non-object rejection, contradictory `null + recommended` rejection, sparse complaint human-review flag.
- **Section C (Tests 19–27 — Provider failures & prompt safety):** `missing_api_key`, timeout (`AbortError`), `429` rate limit, `401/403` auth failure, network failure, empty `output_text`, unexpected crash safety, `@google/genai` `store: false` + `retries: none` verification, XML delimiter escaping & PII omission.
- **Section D (Tests 28–34 — Authorization, non-mutation & isolation):** unauthenticated denied, student denied, `department_staff` denied without querying unrelated issues/departments, admin active-only candidates, zero mutations (`department_id`, `status`, `priority`, `issue_updates`), preserved manual `assignIssueDepartment`, strict `server-only` & barrel isolation without `service_role`.
- **Section E (Tests 35–38 — REV-01 XML Escaping & Server-Owned Metadata):** ampersands escaped first without double-escaping existing valid XML entities (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`, numeric/hex entities) + idempotency; XML boundary preservation across mixed malicious complaint & department attributes (`&`, `<`, `>`, `"`, `'`); rejection of fabricated `model`, `recommended_at`, or `type` keys inside Gemini output; deterministic server-configured `model` and server-clock `recommended_at` stamping via `buildServerDepartmentRecommendation`.

---

## 16. Exact Complete Test Results

Command executed after final REV-01 edits:
```powershell
$tests = Get-ChildItem -Name tests/*.test.ts | Sort-Object | ForEach-Object { "tests/$_" }
node --import ./tests/alias-loader.mjs --test $tests
```
**Result:**
- Exit code: `0`
- Total tests: `190`
- Suites: `20`
- Passed: `190` (`38/38` in `tests/department-recommendation.test.ts`, `31/31` in `tests/ai-classification.test.ts`, plus all `121` prior foundation/auth/RBAC/submission/tracking/assignment/resolution tests)
- Failed: `0`
- Cancelled: `0`
- Skipped: `0`
- Todo: `0`
- Duration: `3536.3631ms`
*(Note: Node.js printed `[MODULE_TYPELESS_PACKAGE_JSON]` ESM reparsing warnings across test files.)*

---

## 17. Lint Result

- Command: `npm run lint` (`eslint`)
- Exit code: `0` (`0` errors, `0` warnings)

---

## 18. TypeScript Result

- Command: `npx --no-install tsc --noEmit`
- Exit code: `0` (`0` errors)

---

## 19. Production Build Result

- Command: `npm run build` (`Next.js 16.5.1 (Turbopack)`, Cache Components enabled)
- Exit code: `0`
- Routes built cleanly: `19/19` (`/`, `/_not-found`, `/auth/callback`, `/design-system`, `/login`, `/management/analytics`, `/management/copilot`, `/management/dashboard`, `/management/departments`, `/management/issues`, `/register`, `/student/assistant`, `/student/dashboard`, `/student/my-reports`, `/student/my-reports/[id]`, `/student/report`, `/update-password`, plus `Proxy` middleware).

---

## 20. Client-Bundle Security Scan Result

Post-build case-sensitive whole-word scan over `.next/static` files for `\b(SUPABASE_SERVICE_ROLE_KEY|service_role|GEMINI_API_KEY|recommendDepartmentWithGemini|recommendIssueDepartment|requestGeminiStructuredJson|record_initial_issue_ai_analysis|validateGeminiRecommendationDecision|buildServerDepartmentRecommendation)\b`:
- Result: **`STATIC_SCAN=CLEAN`** (`0` matches).

---

## 21. Live Gemini Verification Status

- **Not executed locally.** `.env.local` is absent (`ENV_LOCAL=False`) and live `GEMINI_API_KEY` credentials are not present in this environment. All Gemini integration tests used mocked `@google/genai` clients.

---

## 22. Live Supabase Verification Status

- **Not executed locally.** Live Supabase PostgreSQL/PostgREST instance and credentials are absent in this environment. Existing migrations (`20261207224500`, `20261208084500`, `20261208103000`) remain unmodified, and DB tests used mocked Supabase SSR clients.

---

## 23. Errors Encountered and Fixes

1. **Duplicate `recommendIssueDepartment` Definition in `src/features/management/service.ts`:** Multi-edit replacement matched both `assignIssueDepartment` and `updateIssueStatus` catch endings, triggering `TS2323` / `SyntaxError: Identifier 'recommendIssueDepartment' has already been declared`. **Fix:** Removed the duplicate block above `updateIssueStatus`, preserving a single clean definition at the end of `src/features/management/service.ts`.
2. **`.next/static` Substring Scan Overlap During Failed Build:** An initial case-insensitive scan matched `"recommendIssueDepartment"` inside `"recommendIssueDepartmentAction"` (the compiled Next.js Server Action stub reference). **Fix:** Used case-sensitive whole-word boundary matching (`\b...\b`) after fixing `service.ts` and completing a clean `npm run build`, confirming `STATIC_SCAN=CLEAN`.
3. **Node ESM `.tsx` Barrel Import in `tests/department-recommendation.test.ts`:** Importing `@/features/management` under Node test runner triggered `ERR_UNKNOWN_FILE_EXTENSION: Unknown file extension ".tsx"` from `analytics-view.tsx`. **Fix:** Updated Test 34 to statically inspect `src/features/management/index.ts` exports while runtime-checking pure barrels `@/lib/supabase` and `@/lib/env`.

---

## 24. Remaining Limitations

- Confidence scores use `AI_RECOMMENDATION_CONFIDENCE_THRESHOLD = 0.7` strictly as a demonstration triage heuristic, not statistically calibrated probabilities.
- Live accuracy and latency across real university department catalogs depend on live Gemini API & PostgreSQL verification once target environment keys are provisioned.
- Duplicate issue clustering, priority scoring, and copilot workflows remain scoped to Milestones 5.3–5.5.

---

## 25. Git Status and Current HEAD

- **Branch:** `main`
- **HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b`
- **Staged changes:** None (`0` staged files)
- **Commits / Pushes performed:** None
- **Untracked / Modified files:** Scoped strictly to Milestone 5.2 deliverables alongside prior unpushed milestone artifacts and untouched SQL migrations.

---

## 26. Explicit Confirmation Regarding Milestone 5.3

Work has stopped cleanly after Milestone 5.2 REV-01 verification and reporting. **Milestone 5.3 (Duplicate Detection)** and any later milestones have **NOT** started. Awaiting project-owner review and explicit approval before proceeding.

---

## 27. REV-01 Security & Correctness Revision Log

### Files Changed in REV-01
- `src/lib/ai/department-recommendation-prompt.ts`
- `src/lib/ai/department-recommendation-schema.ts`
- `src/lib/ai/department-recommendation.ts`
- `tests/department-recommendation.test.ts`
- `reports/MILESTONE_5_2_IMPLEMENTATION_REPORT.md`

### Before / After Behavior
1. **XML Prompt Delimiter Escaping (`src/lib/ai/department-recommendation-prompt.ts`):**
   - **Before:** Escaped only `<` and `>` via `escapeDelimiters`, leaving raw `&` and quotes unescaped.
   - **After:** Replaced with `escapeRecommendationXmlText`, which escapes `&` -> `&amp;` first (with entity lookahead to avoid double-escaping valid XML entities `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`, numeric/hex references), then escapes `<`, `>`, `"`, and `'` uniformly across untrusted complaint fields (`title`, `description`, `submittedCategory`) and active department attributes/descriptions (`id`, `code`, `name`, `description`).
2. **Server-Owned Metadata (`src/lib/ai/department-recommendation-schema.ts` & `department-recommendation.ts`):**
   - **Before:** `ALLOWED_RECOMMENDATION_KEYS` accepted `type`, `model`, and `recommended_at` keys if emitted by Gemini (even though later overwritten).
   - **After:** Separated decision validation (`validateGeminiRecommendationDecision` permitting strictly `{ recommended_department_id, confidence, explanation, status }`) from server enrichment (`buildServerDepartmentRecommendation` stamping `type: "department_recommendation"`, configured server `model`, and server-clock `recommended_at`). Any fabricated `model`, `recommended_at`, or `type` emitted by Gemini is now rejected outright (`invalid_output` -> `unavailable`).

### REV-01 Commands & Exit Codes
- `npm run lint`: Exit code `0`
- `npx --no-install tsc --noEmit`: Exit code `0`
- Full `tests/*.test.ts` (`node --import ./tests/alias-loader.mjs --test $tests`): Exit code `0` (`190/190` passed across `20` suites, `3536.3631ms`, including Tests 35–38 in `tests/department-recommendation.test.ts`)
- `npm run build` (`Next.js 16.5.1`): Exit code `0` (`19/19` routes)
- `.next/static` post-build scan: `STATIC_SCAN=CLEAN` (`0` matches)
