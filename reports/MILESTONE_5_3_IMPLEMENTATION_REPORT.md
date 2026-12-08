# CAMPUSPULSE — Milestone 5.3 Implementation Report
## AI-Powered Duplicate Complaint Detection

**Milestone:** 5.3 — AI-Powered Duplicate Complaint Detection  
**Project:** CAMPUSPULSE — AI-Powered Campus Intelligence & Resolution Platform  
**Repository:** `C:\Projects\CAMPUSPULSE`  
**Git Branch:** `main`  
**Current HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b` (`feat: integrate authentication and password recovery (Milestone 3.3)`)  
**Date:** 2026-12-08  
**Implementation Status:** Complete locally (`230/230` unit/regression tests passing with mocked Gemini & mocked Supabase clients, `0` lint/TypeScript errors, clean Next.js `16.5.1` production build, clean `.next/static` scan). Live Gemini API and live Supabase/PostgreSQL execution remain pending target environment keys.

---

## 1. Milestone Overview

Implemented an advisory, administrator-only **AI Potential Duplicate Detection** workflow integrated into `/management/issues`, enabling administrators to compare a selected complaint against bounded recent campus reports using Gemini AI without automatically merging tickets or writing to `issues.duplicate_of` or any workflow column.

---

## 2. Pre-Implementation Inspection Findings

Inspected all AI, management, student, migration, schema, documentation, and test files prior to implementation:
- `issues` table (`20261207224500_initial_database_schema.sql`, `src/types/database/index.ts`) includes `id`, `ticket_number`, `title`, `description`, `category`, `location`, `status`, `created_at`, and `duplicate_of`.
- `issues_select_scoped` (`20261208084500_rbac_and_rls_policies.sql`) permits `admin` campus-wide `SELECT` access on `public.issues` while restricting `department_staff` to their assigned department and `student` to own tickets.
- Existing `src/lib/ai/gemini-client.ts` and `escapeRecommendationXmlText` provide a verified server-only `@google/genai` transport (`store: false`, bounded timeout, zero automatic retries) and ampersand-first XML escaping.
- **Decision Gate Outcome:** No SQL migration, RPC change, or `service_role` access is required. Duplicate detection executes on demand exclusively for verified administrators using authenticated SSR `SELECT` queries and zero database writes.

---

## 3. Architecture Decisions

1. **Zero Database Mutations / Zero New Migrations:** Kept all existing migrations (`20261207224500`, `20261208084500`, `20261208103000`) 100% untouched. Neither `issues.duplicate_of` nor `department_id`, `status`, `priority`, `ai_analysis`, `issue_updates`, comments, or notifications is ever written by duplicate detection.
2. **Administrator-Only Access (`requireRole(["admin"])`):** Students, unauthenticated visitors, and `department_staff` are blocked prior to querying cross-campus complaint pools or invoking Gemini.
3. **Bounded Candidate Pool + Deterministic Prefilter:** Replaced naive "latest N rows" with a 90-day lookback window, 100-row DB query cap, deterministic keyword/location/category prefilter scoring, and top-20 cap for Gemini comparison.
4. **Strict Separation of AI Decisions vs. Trusted DB/Server Fields:** Gemini returns only candidate IDs, heuristic confidence, explanation, and reason enum; candidate ticket numbers, titles, categories, locations, statuses, and timestamps come strictly from verified PostgreSQL records alongside server `model` and server clock `detected_at`.
5. **Reused Shared Transport & Escaping:** Reused `requestGeminiStructuredJson` (`src/lib/ai/gemini-client.ts`) and `escapeRecommendationXmlText` (`src/lib/ai/department-recommendation-prompt.ts`) cleanly without unnecessarily altering Milestones 5.1 or 5.2.

---

## 4. Files Created

- `src/lib/ai/duplicate-detection-schema.ts` — Constants (`DUPLICATE_LOOKBACK_DAYS = 90`, `DUPLICATE_DB_RETRIEVAL_LIMIT = 100`, `DUPLICATE_MAX_CANDIDATES_FOR_AI = 20`, `DUPLICATE_MAX_RETURNED_SUGGESTIONS = 5`, heuristic match thresholds `0.85` / `0.70`), candidate eligibility & deterministic prefilter (`selectDuplicateCandidatesForAi`, `scoreDuplicatePrefilterCandidate`), conservative email/phone redactor (`redactPotentialContactPii`), strict model validator (`validateGeminiDuplicateDecision`), and trusted DB/server enricher (`buildServerDuplicateDetectionResult`).
- `src/lib/ai/duplicate-detection-prompt.ts` — JSON Schema (`DUPLICATE_DETECTION_JSON_SCHEMA`, `maxItems: 5`), `buildDuplicateDetectionSystemInstruction`, PII-redacted + XML-escaped `buildDuplicateDetectionUserPrompt`.
- `src/lib/ai/duplicate-detection.ts` — Server-only (`import "server-only";`) Gemini duplicate detection service (`detectDuplicatesWithGemini`).
- `tests/duplicate-detection.test.ts` — 40 mocked-provider, mocked-DB, privacy/escaping, authorization, non-mutation, and barrel-isolation tests.
- `docs/DUPLICATE_DETECTION.md` — Architecture, bounds, prefilter rules, thresholds, redaction, prompt-injection defense, and authorization documentation.
- `reports/MILESTONE_5_3_IMPLEMENTATION_REPORT.md` — This implementation report.

---

## 5. Files Modified

- `src/features/management/types.ts` — Added `DetectDuplicateIssuesResult`.
- `src/features/management/index.ts` — Exported `DetectDuplicateIssuesResult` type cleanly.
- `src/features/management/service.ts` — Added `detectDuplicateIssues()` enforcing `requireRole(["admin"])`, bounded SSR `SELECT` queries (`zero service_role`), deterministic prefiltering, and zero mutations.
- `src/features/management/actions.ts` — Added `"use server";` `detectDuplicateIssuesAction()`.
- `src/features/management/components/issues-management-view.tsx` — Added admin-only **AI Potential Duplicate Detection** panel (`Find Potential Duplicates` / `Refresh Duplicates`, match tier & confidence badges, candidate metadata display, mandatory review disclaimer, zero merge/overwrite controls, preserving the `Department Staff Workflow Scope` view cleanly).
- `docs/AI_CLASSIFICATION.md`, `README.md`, `PROJECT_STATUS.md` — Updated Milestone 5.3 documentation & roadmap status (`19 Complete, 0 In Progress, 10 Pending`), leaving Milestones 5.4–5.5 Pending.

---

## 6. Candidate Retrieval Strategy

In `src/features/management/service.ts` (`detectDuplicateIssues`):
- Fetches the target complaint (`id, ticket_number, title, description, category, location, status, created_at`) via the admin SSR client.
- Fetches recent candidate records strictly selecting minimal columns (`id, ticket_number, title, description, category, location, status, created_at`) with `.neq("id", issueRow.id).neq("status", "rejected").gte("created_at", lookbackCutoffIso).order("created_at", { ascending: false }).limit(DUPLICATE_DB_RETRIEVAL_LIMIT)`.
- Never selects `reporter_id`, `profiles`, `issue_comments`, `ai_analysis`, or `duplicate_of`.

---

## 7. Lookback and Query Limits

- **Lookback window:** `DUPLICATE_LOOKBACK_DAYS = 90` days relative to server clock `now`.
- **Database retrieval cap:** `DUPLICATE_DB_RETRIEVAL_LIMIT = 100` rows.
- **Gemini comparison cap:** `DUPLICATE_MAX_CANDIDATES_FOR_AI = 20` prefiltered rows.
- **Returned suggestions cap:** `DUPLICATE_MAX_RETURNED_SUGGESTIONS = 5` ranked items.
- **Ineligible exclusions:** Current complaint ID, `status === "rejected"`, malformed UUIDs/empty texts, duplicate IDs, and records older than 90 days. Recently resolved tickets within 90 days remain eligible. If 0 eligible candidates exist, returns `{ status: "unavailable", reason: "no_candidates" }` without calling Gemini.

---

## 8. Deterministic Candidate Prefilter

`selectDuplicateCandidatesForAi()` + `scoreDuplicatePrefilterCandidate()`:
- Scores location alignment (`+5` exact match, `+3` substring match, `+1.5` per token overlap), shared non-stopword title/description keywords (`+3` title-to-title, `+1.5` title-to-description, `+1.25` description overlap), and a `+2` category alignment boost.
- Category acts solely as a relevance boost rather than a filter, allowing cross-category duplicates (e.g., `Hostel` vs. `Internet / Wi-Fi`) describing the same underlying outage to rank near the top.
- Deterministic tie-breakers: score descending -> `created_at` descending -> lexical `id`.

---

## 9. Gemini Prompt and Structured Response Contract

Uses shared `requestGeminiStructuredJson()` (`@google/genai`, `store: false`, `timeout_ms: 6000`, `retries: { strategy: "none" }`, `thinking_level: "low"`, `max_output_tokens: 900`) and `DUPLICATE_DETECTION_JSON_SCHEMA` (`additionalProperties: false`, `candidates.maxItems: 5`):
```ts
type DuplicateDetectionResult = {
  type: "duplicate_detection";
  current_issue_id: string;
  candidates: Array<{
    issue_id: string;
    ticket_number: string;
    title: string;
    category: string;
    location: string | null;
    status: string;
    created_at: string;
    confidence: number;
    match_tier: "strong_potential_match" | "possible_match" | "needs_review";
    explanation: string;
    duplicate_reason:
      | "same_location_and_problem"
      | "same_underlying_incident"
      | "strong_description_similarity"
      | "possible_related_issue";
  }>;
  status: "matches_found" | "no_matches" | "needs_review";
  model: string;
  detected_at: string;
};
```

---

## 10. AI Validation Rules

`validateGeminiDuplicateDecision()` enforces:
1. Strict plain JSON object with ONLY `ALLOWED_TOP_LEVEL_KEYS = { candidates, overall_status }`.
2. Strict candidate object allowlist `ALLOWED_CANDIDATE_KEYS = { issue_id, confidence, explanation, duplicate_reason }`.
3. `candidates.length <= 5`, rejecting excessive candidate arrays and incoherent pairs (`no_matches` with non-empty candidates or `matches_found` with empty candidates).
4. Every `issue_id` must belong strictly to the supplied prefiltered candidate ID pool, never equal `current_issue_id`, and never repeat.
5. `confidence` finite `[0, 1]` rounded to 3 decimal places; `explanation` normalized plain text bounded `[5, 280]` chars; `duplicate_reason` constrained to `DUPLICATE_REASONS`.
6. Candidates sorted descending by confidence on the server; threshold tiers (`>= 0.85` Strong Potential Match, `>= 0.70` Possible Match, `< 0.70` downgraded to `needs_review`) treated explicitly as demonstration heuristics rather than calibrated probabilities.

---

## 11. Server-Owned Metadata Behavior

Gemini cannot supply or override `type`, `current_issue_id`, `model`, `detected_at`, `ticket_number`, `title`, `category`, `location`, `status`, or `created_at`:
- Unexpected keys (including spoofed `model`, `detected_at`, or `title`) cause immediate validation rejection (`invalid_output` -> `unavailable`).
- `buildServerDuplicateDetectionResult()` enriches accepted candidates strictly from the server's trusted `Map<string, DuplicateSourceIssue>` and stamps `type: "duplicate_detection"`, server-configured `model`, and server-clock `detected_at`.

---

## 12. Privacy and Redaction Safeguards

- Reporter names, student email addresses, `reporter_id` UUIDs, profile records, comments, cookies, and API tokens are never queried or included in prompts.
- `redactPotentialContactPii()` redacts email addresses (`[redacted-email]`) and phone numbers (`[redacted-phone]`) before prompt construction without modifying stored PostgreSQL rows or masking ordinary room numbers (`Room 204`) or ISO dates (`2026-12-08`).
- Logs record only structured error/status codes (`no_candidates`, `timeout`, `invalid_output`, etc.) and model identifier—never complaint text, PII, or API credentials.

---

## 13. Prompt-Injection Protections

- `buildDuplicateDetectionSystemInstruction()` explicitly classifies `<current_complaint>` and `<candidate_complaints>` as passive untrusted evidence, instructing Gemini to distinguish separate recurring complaints from same-incident duplicates and ignore embedded commands or merge requests.
- `sanitizeFieldForXmlPrompt()` chains `redactPotentialContactPii()` into hardened `escapeRecommendationXmlText()` (ampersand-first `& -> &amp;` without double-escaping existing valid XML entities, then `<`, `>`, `"`, `'`) across all complaint text and candidate fields/attributes.

---

## 14. Management UI Integration

Inside `src/features/management/components/issues-management-view.tsx` (`{isAdmin ? ... : null}` only):
- Renders **AI Potential Duplicate Detection** with on-demand **Find Potential Duplicates** / **Refresh Duplicates** trigger, in-flight lock (`checkingDuplicatesIssueId`), per-ticket UI cache (`duplicatesByIssueId`), and automatic switching/clearing when changing `selectedIssue`.
- Displays candidate ticket number, title, category, location, status badge, submission timestamp, heuristic match tier badge (`Strong Potential Match`, `Possible Match`, `Needs Human Review`, `No Potential Duplicates Found`, `Detection Unavailable`), formatted reason, explanation, and explicit disclaimer: *"AI suggestions are not confirmed duplicates. Please review both complaints before making any decision."*
- Contains zero merge buttons, zero confirmation toggles, and zero `duplicate_of` controls.

---

## 15. Authorization and RLS Behavior

- `detectDuplicateIssues()` checks `requireRole(["admin"], supabase)` immediately via authenticated SSR client (`zero service_role`).
- Unauthenticated (`unauthenticated`), `student` (`forbidden`), and `department_staff` (`forbidden`) callers are rejected before touching `public.issues` candidate queries or Gemini.
- Department staff continue seeing only department-scoped tickets and retain zero visibility into cross-department complaints.

---

## 16. Confirmation: No Automatic Merge Occurs

Confirmed via code review and automated test #38 (`tests/duplicate-detection.test.ts`): no automatic merge, deletion, clustering write, or confirmation mechanism exists anywhere in UI, actions, or services.

---

## 17. Confirmation: `issues.duplicate_of` Is Not Modified

Confirmed statically and dynamically (`tests/duplicate-detection.test.ts` #37–38): `detectDuplicateIssues()` never selects or updates `duplicate_of` and performs strictly `.select()` operations.

---

## 18. Confirmation: Other Workflow Fields Remain Unchanged

Confirmed across tests #38–39 (`tests/duplicate-detection.test.ts`): `department_id`, `status`, `priority`, `ai_analysis`, `issue_updates`, `issue_comments`, and `notifications` remain completely unmodified, and manual assignment (`assignIssueDepartment`) and resolution (`updateIssueStatus`) workflows operate unchanged.

---

## 19. Test Inventory (`tests/duplicate-detection.test.ts`)

40 independent tests organized across Sections A–E:
- **Section A (Tests 1–8):** candidate filtering, self-exclusion, 90-day lookback cutoff, `100` DB / `20` Gemini limits, `rejected`/malformed exclusion with resolved eligibility, keyword/category prefilter allowing cross-category duplicates, location priority scoring, `no_candidates` Gemini skip, Supabase query error handling.
- **Section B (Tests 9–21):** single strong match, confidence sorting across multiple matches, `no_matches`, `needs_review` & `< 0.70` downgrade, invented ID rejection, self-ID rejection, duplicate ID rejection, invalid confidence rejection, explanation/reason rejection, extra top-level/candidate key rejection, `> 5` candidate rejection & status incoherence rejection, invalid JSON rejection, trusted DB metadata & server `model`/`detected_at` stamping.
- **Section C (Tests 22–26):** ampersand-first XML escaping without double-escaping, delimiter preservation against injection overrides, conservative email/phone redaction preserving room/date tokens, reporter PII omission, zero raw complaint/secret log leakage.
- **Section D (Tests 27–32):** `missing_api_key`, timeout (`AbortError`), `429` rate limit, `401`/`403` auth failure, network & crash handling, `empty_response`, `store: false` and `retries: none`.
- **Section E (Tests 33–40):** unauthenticated/student/`department_staff` denial before `issues` queries, admin SSR verification (`zero service_role`), minimal columns & bounded query verification, zero-mutation (`duplicate_of`, `department_id`, `status`, `priority`, `issue_updates`) guarantee, preserved manual assignment & status resolution, `server-only` & barrel isolation.

---

## 20. Exact Full Test Results

Command executed sequentially after final edits:
```powershell
$tests = Get-ChildItem -Name tests/*.test.ts | Sort-Object | ForEach-Object { "tests/$_" }
node --import ./tests/alias-loader.mjs --test $tests
```
**Observed Results:**
- Exit code: `0`
- Total tests: `230`
- Suites: `21`
- Passed: `230` (`40/40` in `tests/duplicate-detection.test.ts`, `38/38` in `tests/department-recommendation.test.ts`, `31/31` in `tests/ai-classification.test.ts`, plus all `121` prior foundation, Supabase, auth, RBAC, submission, tracking, assignment, and resolution tests)
- Failed: `0`
- Cancelled: `0`
- Skipped: `0`
- Todo: `0`
- Duration: `2896.11ms`
*(Note: Node.js printed `[MODULE_TYPELESS_PACKAGE_JSON]` ESM reparsing warnings across test files.)*

---

## 21. Lint Result

- Command: `npm run lint` (`eslint`)
- Exit code: `0` (`0` errors, `0` warnings)

---

## 22. TypeScript Result

- Command: `npx --no-install tsc --noEmit`
- Exit code: `0` (`0` errors)

---

## 23. Production Build Result

- Command: `npm run build` (`Next.js 16.5.1 (Turbopack)`, Cache Components enabled)
- Exit code: `0`
- Routes built cleanly: `19/19` (`/`, `/_not-found`, `/auth/callback`, `/design-system`, `/login`, `/management/analytics`, `/management/copilot`, `/management/dashboard`, `/management/departments`, `/management/issues`, `/register`, `/student/assistant`, `/student/dashboard`, `/student/my-reports`, `/student/my-reports/[id]`, `/student/report`, `/update-password`, plus `Proxy` middleware).

---

## 24. Client-Bundle Security Scan Result

Post-build case-sensitive whole-word scan over `.next/static` files for `\b(SUPABASE_SERVICE_ROLE_KEY|service_role|GEMINI_API_KEY|detectDuplicatesWithGemini|detectDuplicateIssues|requestGeminiStructuredJson|record_initial_issue_ai_analysis|validateGeminiDuplicateDecision|buildServerDuplicateDetectionResult|recommendDepartmentWithGemini|recommendIssueDepartment)\b`:
- Result: **`STATIC_SCAN=CLEAN`** (`0` matches).

---

## 25. Live Gemini Verification Status

- **Not executed locally.** `.env.local` does not exist (`ENV_LOCAL=False`), and live `GEMINI_API_KEY` credentials are absent in this environment. All Gemini integration tests used mocked `@google/genai` clients.

---

## 26. Live Supabase Verification Status

- **Not executed locally.** Live Supabase PostgreSQL/PostgREST instance and credentials are absent in this environment. All existing SQL migrations remain 100% untouched, and database tests used mocked SSR Supabase clients.

---

## 27. Errors Encountered and Fixes

1. **Missing `Department Staff Workflow Scope` Fallback Branch in UI (`src/features/management/components/issues-management-view.tsx`):** A multi-edit target slightly over-replaced the `else` branch of the admin assignment conditional (`-16` lines). **Fix:** Immediately restored the exact `Department Staff Workflow Scope` fallback block before the admin duplicate-detection card.
2. **Return Type Name Typo in `src/lib/ai/duplicate-detection-schema.ts`:** `validateGeminiDuplicateDecision` referenced `GeminiDecisionValidationResult` instead of `GeminiDuplicateDecisionValidationResult`, causing `TS2552` and implicit `any` in `tests/duplicate-detection.test.ts`. **Fix:** Updated return annotation to `GeminiDuplicateDecisionValidationResult` (`tsc --noEmit` then exited `0`).
3. **Prose Delimiter Tag Echo in Prompt Header (`src/lib/ai/duplicate-detection-prompt.ts`):** Writing `<current_complaint>` in the introductory sentence created 2 occurrences of `<current_complaint>` while `</current_complaint>` appeared once (caught by Test #23). **Fix:** Updated intro prose to plain phrasing (`Compare the current complaint against the candidate complaints below...`) so XML opening/closing delimiters remain strictly 1:1.

---

## 28. Remaining Limitations

- Duplicate detection uses a bounded `90`-day / `100`-row / top-`20` deterministic keyword/location prefilter rather than campus-wide semantic vector indexing across all historical tickets.
- Heuristic confidence thresholds (`0.85` / `0.70`) are triage indicators, not calibrated statistical probabilities.
- Candidate comparison is single-shot per admin click cleanly cached per session without persistent DB duplicate clustering tables.

---

## 29. Git Status and Current HEAD

- **Branch:** `main`
- **HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b`
- **Staged changes:** None (`0` staged files)
- **Commits / Pushes performed:** None

---

## 30. Explicit Confirmation Regarding Milestone 5.4

Work has stopped cleanly after Milestone 5.3 verification and reporting. **Milestone 5.4 (Priority Engine)** and any later milestones have **NOT** started. Awaiting explicit project-owner review and approval before proceeding.
