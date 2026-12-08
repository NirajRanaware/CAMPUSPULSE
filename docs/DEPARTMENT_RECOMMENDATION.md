# CAMPUSPULSE — AI Department Recommendation Architecture (Milestone 5.2)

**SDK:** `@google/genai` (`^3.8.0`, shared client helper in `src/lib/ai/gemini-client.ts`)  
**Default Model:** `gemini-4-hydrogen` (configurable via server-only `GEMINI_MODEL`)  
**Status:** Statically & Unit Verified with Mocked Gemini & Mocked Supabase Clients; Live API & DB Execution Pending Environment Keys

---

## 1. Architecture Overview

Milestone 5.2 adds an **advisory, on-demand department routing recommendation** for authorized campus administrators without writing to `public.issues` or requiring elevated database permissions:

1. An authenticated administrator inspects a complaint in `/management/issues` and clicks **Get AI Recommendation**, invoking `recommendIssueDepartmentAction({ issueId })` (`src/features/management/actions.ts`).
2. `recommendIssueDepartment()` (`src/features/management/service.ts`, `import "server-only";`) enforces `requireRole(["admin"], supabase)` using the user's authenticated Supabase SSR client (`createSupabaseServerClient()`). Unauthenticated users, `student` accounts, and `department_staff` accounts are rejected before querying complaints or active department lists.
3. The server loads the target complaint (`id, title, description, category`) and active departments (`is_active = true`) via PostgreSQL RLS (`issues_select_scoped`, `departments_select_authenticated`).
4. `recommendDepartmentWithGemini()` (`src/lib/ai/department-recommendation.ts`) validates candidate integrity (active only, valid UUIDs, non-duplicate IDs, non-empty pool) and calls `requestGeminiStructuredJson()` with `store: false`, `timeout_ms: 6000`, `retries: { strategy: "none" }`, and strict JSON Schema validation.
5. `validateDepartmentRecommendationResponse()` ensures `recommended_department_id` is either `null` or an exact match in the verified active candidates list, enforces finite `[0, 1]` confidence bounds, and flags uncertain or low-information tickets as `needs_review`.
6. The UI displays the advisory **Recommended** / **Needs Human Review** / **AI Unavailable** panel separately from the manual assignment control. Administrators may optionally load an active recommendation into the form draft selector, and must click **Assign Department** / **Reassign Department** (`assignIssueDepartmentAction`) to persist any change.

---

## 2. Recommendation JSON Contract & Threshold Policy

```json
{
  "type": "department_recommendation",
  "recommended_department_id": "dddddddd-dddd-4ddd-8ddd-111111111111",
  "confidence": 0.91,
  "explanation": "Classroom AV projector hardware issues align with IT & Network Support.",
  "status": "recommended",
  "model": "gemini-4-hydrogen",
  "recommended_at": "2026-12-08T10:35:00.000Z"
}
```

- **Heuristic Confidence Threshold (`AI_RECOMMENDATION_CONFIDENCE_THRESHOLD = 0.7`):** Demonstration routing heuristic only, **not** a statistically calibrated probability.
- Scores `< 0.7`, model-requested `needs_review`, `null` candidate picks, or sparse complaint descriptions (`< 4` alphanumeric words) automatically return `needs_review`.
- When zero active departments exist, credentials are missing, or Gemini fails/returns invalid output, the workflow returns `unavailable` cleanly without fabricated scores or workflow mutations.

---

## 3. Prompt-Injection, Privacy & Authorization Boundaries

- Prompts include only trimmed & XML-escaped `title`, `description`, optional `submittedCategory`, and sanitized active department candidates (`id`, `code`, `name`, `description`).
- Reporter names, emails, user IDs, auth tokens, session cookies, and location PII are never sent to Gemini (`store: false`).
- Zero SQL migrations, zero `SUPABASE_SERVICE_ROLE_KEY` usage, and zero automatic writes to `issues.department_id`, `status`, `priority`, or `ai_analysis` occur during recommendation.
