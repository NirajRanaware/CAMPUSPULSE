# CAMPUSPULSE — Management AI Copilot Architecture (Milestone 5.5)

**SDK:** `@google/genai` (`^3.8.0`, shared transport `src/lib/ai/gemini-client.ts`)  
**Default Model:** `gemini-4-hydrogen` (configurable via server-only `GEMINI_MODEL`)  
**Status:** Statically & Unit Verified with Mocked Gemini & Mocked Supabase Clients; Live API & DB Execution Pending Environment Keys

---

## 1. Purpose & Architecture

Milestone 5.5 implements an administrator-only, strictly read-only **Management AI Copilot** at `/management/copilot`:

1. `/management/copilot` verifies administrator access via `verifyManagementCopilotAccess()` (`src/features/management/copilot-service.ts`) inside Next.js `<Suspense>` streaming (redirecting unauthenticated visitors to `/login` and showing a restricted error card for students or `department_staff`).
2. Submitting a question invokes `askManagementCopilotAction({ question, recentHistory })` -> `askManagementCopilot()`.
3. `askManagementCopilot()` validates the question (`<= 500` characters), verifies `requireRole(["admin"], supabase)` via the authenticated SSR client (`zero service_role`), screens free-text questions via `inspectCopilotQuestionForIdentifiers()` for obvious personal identifiers (emails, phones, UUIDs, student/roll IDs, and heuristic person-name patterns), retrieves up to **500** non-identifying complaint metadata rows (`ticket_number, category, priority, status, department_id, created_at`) and active departments, and computes exact counts in TypeScript (`aggregateManagementCopilotContext()`).
4. `generateManagementCopilotResponse()` (`src/lib/ai/management-copilot.ts`) re-verifies question screening, strips any flagged history turns, and sends the non-identifying context snapshot (excluding complaint `title`, `id`, `description`, `comments`, and `reporter_id`) + screened question + bounded recent session turns (`<= 4`) to Gemini (`store: false`, `retries: { strategy: "none" }`, `timeout_ms: 6000`).
5. `validateGeminiCopilotResponse()` rejects unexpected keys, oversized answers, invalid `answerType` enums, or excessive bullets, and `buildServerCopilotReply()` enforces dataset-completeness disclosures when records exceed 500 rows.
6. When Gemini is unavailable (missing API key, timeout, rate limit, network error, invalid output), `buildDeterministicCopilotFallback()` returns real TypeScript-computed counts so administrators still receive factual campus intelligence.

---

## 2. Query Limits & Completeness Disclosure

- **Database complaint snapshot limit:** `500` newest rows (`COPILOT_DB_ISSUE_LIMIT`, queried as `limit + 1` to detect overflow explicitly).
- **Recent complaint preview cap:** `30` tickets (`COPILOT_RECENT_COMPLAINTS_LIMIT`).
- **Critical & aging detail lists:** `20` items max each.
- **Trend lookback comparison window:** `90` days (`COPILOT_TREND_LOOKBACK_DAYS`, contrasting last 30 days vs. prior 30 days).
- **Completeness Rule:** Whenever `isBoundedDataset === true`, limitations explicitly disclose that calculations cover the latest `500` retrieved records rather than an unbounded historical scan.

---

## 3. Privacy, Prompt-Injection & Read-Only Boundaries

- Excludes raw complaint `title`, internal complaint `id`, `reporter_id`, student names, student emails, `profiles` student rows, raw complaint `description`, `ai_analysis`, and `issue_comments` from Copilot queries and Gemini prompts (forwarding only `ticketNumber`, `category`, `priority`, `status`, department label, timestamps/age, and aggregate counts).
- Screens administrator questions and recent session turns via `inspectCopilotQuestionForIdentifiers()` for obvious emails, phone numbers, UUIDs, student/roll IDs, and heuristic person-name phrases before calling Gemini; flagged questions return rephrase guidance without logging raw input. Because regex/heuristic screening cannot guarantee detection of all possible ambiguous PII phrasings, prompts must still be treated conservatively.
- Redacts accidental contact details, UUIDs, and explicit ID tokens (`redactCopilotIdentifiers`) and escapes XML delimiters (`escapeRecommendationXmlText`) inside `<admin_question>`, `<recent_session_turns>`, and `<campus_complaint_context>`.
- Zero arbitrary SQL generation/execution; zero `service_role` access; zero mutations to `issues`, `departments`, `issue_updates`, `issue_comments`, `notifications`, or `profiles`.
- Conversation history resides solely in client session state (never persisted to PostgreSQL).
