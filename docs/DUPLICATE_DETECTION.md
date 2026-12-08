# CAMPUSPULSE — AI Potential Duplicate Complaint Detection Architecture (Milestone 5.3)

**SDK:** `@google/genai` (`^3.8.0`, shared helper `src/lib/ai/gemini-client.ts`)  
**Default Model:** `gemini-4-hydrogen` (configurable via server-only `GEMINI_MODEL`)  
**Status:** Statically & Unit Verified with Mocked Gemini & Mocked Supabase Clients; Live API & DB Execution Pending Environment Keys

---

## 1. Architecture Overview

Milestone 5.3 adds an **advisory, administrator-only potential duplicate detection workflow** without modifying `issues.duplicate_of`, merging tickets, or expanding database privileges:

1. An authenticated administrator inspects a complaint on `/management/issues` and clicks **Find Potential Duplicates**, invoking `detectDuplicateIssuesAction({ issueId })` (`src/features/management/actions.ts`).
2. `detectDuplicateIssues()` (`src/features/management/service.ts`, `import "server-only";`) enforces `requireRole(["admin"], supabase)` using the user's authenticated Supabase SSR client (`createSupabaseServerClient()`). Unauthenticated users, `student` accounts, and `department_staff` accounts are rejected before querying complaints or calling Gemini.
3. The server loads the target complaint (`id, ticket_number, title, description, category, location, status, created_at`) and retrieves up to **100** non-`rejected` complaints created within the **90-day** lookback window (`DUPLICATE_LOOKBACK_DAYS = 90`, `DUPLICATE_DB_RETRIEVAL_LIMIT = 100`), excluding the current issue.
4. `selectDuplicateCandidatesForAi()` applies a deterministic multi-signal prefilter (exact/partial location overlap, meaningful keyword overlap across title & description, light category boost—never excluding cross-category duplicates) and picks the top **20** candidates (`DUPLICATE_MAX_CANDIDATES_FOR_AI = 20`). If `0` candidates remain, Gemini is skipped and `no_candidates` is returned safely.
5. `detectDuplicatesWithGemini()` (`src/lib/ai/duplicate-detection.ts`) redacts obvious email addresses and phone numbers conservatively (`redactPotentialContactPii`), applies hardened XML escaping (`escapeRecommendationXmlText`), calls `requestGeminiStructuredJson()` with `store: false` and `retries: { strategy: "none" }`, validates output strictly via `validateGeminiDuplicateDecision()`, enriches candidate metadata exclusively from trusted DB rows (`buildServerDuplicateDetectionResult`), stamps server-owned `type`, `model`, and `detected_at`, sorts highest confidence first (max `5` items), and returns an advisory result.
6. The management UI displays ranked suggestions with heuristic tiers (`Strong Potential Match`, `Possible Match`, `Needs Human Review`, `No Potential Duplicates Found`, `Detection Unavailable`) and clearly states: *"AI suggestions are not confirmed duplicates. Please review both complaints before making any decision."*

---

## 2. Candidate Bounds, Prefilter & Known Limitations

- **Lookback Window:** `90` days (`DUPLICATE_LOOKBACK_DAYS`).
- **Database Pool Cap:** `100` recent non-`rejected` complaints (`DUPLICATE_DB_RETRIEVAL_LIMIT`).
- **Gemini Candidate Limit:** `20` prefiltered complaints (`DUPLICATE_MAX_CANDIDATES_FOR_AI`).
- **Returned Suggestion Cap:** `5` items sorted descending by heuristic confidence (`DUPLICATE_MAX_RETURNED_SUGGESTIONS`).
- **Ineligible Records:** Self (`current_issue.id`), `status = 'rejected'`, malformed IDs/empty texts, duplicate IDs, and rows older than `90` days are excluded. Resolved tickets inside the `90`-day window remain eligible so administrators can spot re-reported resolved incidents.
- **Limitation:** Bounded deterministic prefiltering is a pragmatic triage scope, not an exhaustive semantic search or vector index across all historical campus records.

---

## 3. Confidence Thresholds & Strict Response Validation

- **Strong Potential Match:** `>= 0.85` (`DUPLICATE_STRONG_MATCH_THRESHOLD`)
- **Possible Match:** `>= 0.70` and `< 0.85` (`DUPLICATE_POSSIBLE_MATCH_THRESHOLD`)
- **Needs Human Review:** `< 0.70` or model-flagged `needs_review`

Confidence scores are **demonstration triage heuristics**, not calibrated probabilities or proof of duplication. Gemini returns only `{ candidates: [{ issue_id, confidence, explanation, duplicate_reason }], overall_status }`; any extra top-level or candidate keys, invented `issue_id`, self-ID, duplicate `issue_id`, >5 candidates, or unapproved `duplicate_reason` is rejected (`invalid_output` -> `unavailable`).

---

## 4. Privacy, Prompt-Injection & Security Boundaries

- Never retrieves or transmits student names, reporter UUIDs, reporter emails, profiles, comments, auth tokens, or session cookies.
- Redacts email addresses and phone-like digit sequences conservatively before sending text to Gemini (`store: false`).
- Uses hardened ampersand-first XML escaping (`&`, `<`, `>`, `"`, `'`) with passive untrusted evidence instructions.
- Zero `SUPABASE_SERVICE_ROLE_KEY`, zero RLS changes, zero SQL migrations, and **zero automatic merges or writes** to `issues.duplicate_of`, `department_id`, `status`, `priority`, `ai_analysis`, or `issue_updates`.
