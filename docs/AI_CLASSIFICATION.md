# CAMPUSPULSE — AI Complaint Classification Architecture (Milestone 5.1)

**SDK:** `@google/genai` (`^3.8.0`)  
**Default Model:** `gemini-4-hydrogen` (configurable via server-only `GEMINI_MODEL`)  
**Status:** Statically & Unit Verified with Mocked Gemini & Mocked Supabase Clients; Live API & DB Execution Pending Environment Keys

---

## 1. Architecture Overview

1. Student submits a complaint via `/student/report` -> `submitStudentComplaintAction()` -> `submitStudentComplaint()`.
2. `submitStudentComplaint()` validates inputs cleanly and inserts the row via the **authenticated student SSR client** (`{ reporter_id, title, description, category, location, affected_count }`), strictly omitting `ai_analysis` to honor `issues_insert_student` (`AND ai_analysis IS NULL`).
3. Once PostgreSQL returns the confirmed `id` (`ticket_number`, `status`, `priority`), the server calls `classifyComplaintWithGemini()` (`src/lib/ai/gemini.ts`, `import "server-only";`).
4. `classifyComplaintWithGemini()` calls the `@google/genai` Interactions API (`ai.interactions.create`) with `store: false`, bounded timeout (`6000ms`), `retries: { strategy: "none" }`, strict `system_instruction`, and JSON `response_format` schema.
5. `validateAiClassificationResponse()` (`src/lib/ai/classification-schema.ts`) enforces strict category membership (`STUDENT_REPORT_CATEGORIES`), finite `0..1` confidence bounds, bounded plain-text explanation (`5..280` chars), ISO timestamp validity, and unexpected-key rejection.
6. Validated results invoke `persistInitialIssueAiClassification()` (`src/lib/supabase/ai-analysis-writer.ts`, `import "server-only";`), which uses `SUPABASE_SERVICE_ROLE_KEY` exclusively to invoke `public.record_initial_issue_ai_analysis` (write-once `SECURITY INVOKER` RPC updating `issues.ai_analysis` only when `id`, `reporter_id`, `status = 'submitted'`, and `ai_analysis IS NULL` match).
7. Any Gemini or RPC failure degrades gracefully to `unavailable`, never blocking student complaint submission or altering `category`, `status`, `priority`, or `department_id`.

---

## 2. Classification JSON Schema & Heuristic Threshold

Stored on `public.issues.ai_analysis`:

```json
{
  "type": "complaint_classification",
  "suggested_category": "Internet / Wi-Fi",
  "confidence": 0.91,
  "explanation": "Reports recurring campus wireless disconnects in hostel study area.",
  "model": "gemini-4-hydrogen",
  "status": "completed",
  "classified_at": "2026-12-08T10:15:00.000Z"
}
```

- **Heuristic Threshold (`AI_CLASSIFICATION_CONFIDENCE_THRESHOLD = 0.7`):** Demonstration routing heuristic only, **not** a calibrated statistical probability.
- Scores below `0.7`, ambiguous model results, or very brief/low-information complaints automatically set `status = "needs_review"`.
- Invalid JSON, unknown categories, timeouts, rate limits, or missing credentials return `unavailable` cleanly without fabricated scores.

---

## 3. Environment & Deployment Configuration

Configure on the server (never expose to client bundles; never commit `.env.local`):

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=your_supported_gemini_model
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
```

When `GEMINI_MODEL` is unset or a placeholder string (matching `your_*`), `requireGeminiEnv()` defaults to `gemini-4-hydrogen`.

---

## 4. Prompt-Injection, Privacy & Data Minimization

- Only trimmed `title`, trimmed `description`, and optional `submittedCategory` are sent to Gemini inside XML delimiters with `<`/`>` escaped (`buildClassificationUserPrompt`).
- Zero auth tokens, student names, emails, user IDs, or profile fields are sent to Gemini, and `store: false` prevents provider-side interaction retention.
- Logs never print API keys, service-role keys, full complaint text, or raw provider errors.

---

## 5. Authorization & Migration Security (`20261208103000_ai_analysis_write_once_helper.sql`)

- Existing student `INSERT`/`UPDATE` RLS policies and `guard_issue_immutability` trigger remain completely intact (`student` still has zero direct write privileges on `ai_analysis`).
- `public.record_initial_issue_ai_analysis` revokes execution from `PUBLIC`, `anon`, and `authenticated` and grants `EXECUTE` strictly to `service_role`.
- Read visibility inherits existing `issues_select_scoped` RLS across `admin` (campus-wide), `department_staff` (own department), and `student` (own tickets).
- Shared `@google/genai` request execution (`src/lib/ai/gemini-client.ts`) is reused cleanly by Milestone 5.2 AI department recommendation (`docs/DEPARTMENT_RECOMMENDATION.md`) and Milestone 5.3 AI duplicate detection (`docs/DUPLICATE_DETECTION.md`).
