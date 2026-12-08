# CAMPUSPULSE — Supabase Registration Rate-Limit Diagnostic Report

**Project:** CAMPUSPULSE — AI-Powered Campus Intelligence & Resolution Platform  
**Repository:** `C:\Projects\CAMPUSPULSE`  
**Route Under Investigation:** `/register`  
**Observed Error:** `"Too many authentication attempts. Please wait a moment and try again."`  
**Date:** 2026-12-08  

---

## 1. Confirmed Facts vs. Root-Cause Hypotheses

### Confirmed Facts (Directly Verified in Source, Migrations & Non-Auth Probe)
1. **Exact Source of Error String:** The string `"Too many authentication attempts. Please wait a moment and try again."` comes exclusively from [errors.ts](file:///c:/Projects/CAMPUSPULSE/src/lib/auth/errors.ts#L124-L135), inside `normalizeAuthError(error)`. It is triggered whenever Supabase Auth returns:
   - `code === "over_email_send_rate_limit"`, OR
   - `code === "over_request_rate_limit"`, OR
   - an error message containing `"rate limit"` or `"too many requests"` (case-insensitive).
2. **Email Confirmation Is Currently Enabled on the Connected Project:** A single read-only `GET /auth/v1/settings` probe using only the configured publishable `apikey` (zero authentication or signup requests issued) returned `HTTP 200`:
   - `disable_signup: false`
   - `mailer_autoconfirm: false` *(email confirmation required)*
   - `external.email: true`
3. **Zero Client or Server Duplicate Requests / Retries:**
   - [register-form.tsx](file:///c:/Projects/CAMPUSPULSE/src/features/authentication/components/register-form.tsx#L44-L108) prevents duplicate form submission (`if (isSubmitting) return;`, `disabled={isSubmitting}`) and calls `registerAction()` once per valid submit.
   - [actions.ts](file:///c:/Projects/CAMPUSPULSE/src/features/authentication/actions.ts#L25-L33) and [service.ts](file:///c:/Projects/CAMPUSPULSE/src/features/authentication/service.ts#L165-L280) call `supabase.auth.signUp(...)` **once** with zero retry loops.
   - Zero `useEffect` hooks on `/register` trigger signup requests, and Next.js proxy ([proxy.ts](file:///c:/Projects/CAMPUSPULSE/src/lib/supabase/proxy.ts#L65-L139)) only performs a read-only `supabase.auth.getUser()` check without loops or `signUp` calls.
4. **Environment Configuration Verified Without Leaking Secrets:** `.env.local` exists and contains valid non-placeholder values for `NEXT_PUBLIC_SUPABASE_URL` (valid `https://` URL, length `40`) and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_*` format, length `46`). `NEXT_PUBLIC_APP_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `GEMINI_API_KEY` are currently unset in `.env.local` (`NEXT_PUBLIC_APP_URL` falls back cleanly to `"http://localhost:3000"` in [public.ts](file:///c:/Projects/CAMPUSPULSE/src/lib/env/public.ts#L30-L51)).
5. **No `auth.users` Database Signup Trigger Exists:** All 4 SQL migrations use application-layer profile synchronization (`ensureStudentProfile()` in [profile.ts](file:///c:/Projects/CAMPUSPULSE/src/lib/auth/profile.ts#L108-L191)) rather than an `auth.users` PostgreSQL trigger.

### Root Cause Analysis (Distinguishing Confirmed Code Behavior from Upstream Supabase Hypothesis)
- **Most Likely Root Cause (`over_email_send_rate_limit`):** Because `mailer_autoconfirm` is **`false`** on this Supabase project, every `supabase.auth.signUp()` call instructs Supabase Auth (`GoTrue`) to dispatch a confirmation email to `emailRedirectTo`. Unless Custom SMTP is configured, Supabase's built-in shared email service enforces a **very strict project-wide hourly email send quota** (typically ~2–4 emails/hour across all signups and password resets on hosted free/default SMTP) plus a per-address cooldown (~60 seconds). Once that built-in SMTP quota or cooldown window is reached, Supabase Auth rejects the signup with HTTP `429` (`over_email_send_rate_limit`), and `normalizeAuthError()` maps it to `"Too many authentication attempts. Please wait a moment and try again."`.
- **Alternative Hypothesis (`over_request_rate_limit`):** If multiple rapid `/register` or `/login` requests originated from the same IP address / local browser or earlier test scripts within Supabase Auth's per-IP window, Supabase Auth returns `over_request_rate_limit` (`429`), which maps to the exact same message because `normalizeAuthError()` collapses both `over_email_send_rate_limit` and `over_request_rate_limit` into `code: "rate_limited"` without distinguishing them in the UI or server logs.
- **Confirmed Non-Cause:** This error is **not** caused by double React submits, Next.js SSR retries, proxy redirect loops, malformed env keys, or missing database migrations during `signUp()` itself (though migrations are still strictly required before confirmed login/profile sync can succeed).

---

## 2. Registration Request Flow

1. **Client Form (`RegisterForm`):** Validates 5 fields locally (`fullName`, `email`, `password`, `confirmPassword`, `acceptTerms`) in [register-form.tsx](file:///c:/Projects/CAMPUSPULSE/src/features/authentication/components/register-form.tsx#L53-L62), locks `isSubmitting = true`, and invokes `registerAction(...)` (always forcing `role: "student"`).
2. **Server Action (`registerAction` -> `registerStudentAccount`):** Re-validates inputs server-side, checks `getSupabaseConnectionStatus().isConfigured`, constructs SSR client via `createSupabaseServerClient()` ([server.ts](file:///c:/Projects/CAMPUSPULSE/src/lib/supabase/server.ts#L52-L78)), and executes **one** call:
   ```ts
   supabase.auth.signUp({
     email: normalizedEmail,
     password: rawPassword,
     options: {
       data: { full_name: normalizedName },
       emailRedirectTo: `${appUrl.replace(/\/+$/, "")}/auth/callback`,
     },
   });
   ```
3. **Branching After `signUp()`:**
   - **On error (e.g., `429` rate limit):** Returns `normalizeAuthError(error).message` (`"Too many authentication attempts. Please wait a moment and try again."`) immediately—zero retries.
   - **On success with email confirmation enabled (`!data.session`):** Returns `{ ok: true, requiresEmailConfirmation: true }`. **`public.profiles` is NOT inserted yet.**
   - **On email click -> [auth/callback/route.ts](file:///c:/Projects/CAMPUSPULSE/src/app/auth/callback/route.ts#L7-L9):** Exchanges PKCE `?code=` via `supabase.auth.exchangeCodeForSession(code)` -> runs `fetchVerifiedProfile()` -> if missing, reads `user_metadata.full_name` and calls `ensureStudentProfile()` to insert `{ id, full_name, role: "student", department_id: null }` into `public.profiles` under RLS policy `profiles_insert_student_self` -> redirects to `/student/dashboard`.

---

## 3. Duplicate Submission, Retry & Redirect Loop Audit

| Layer | Inspected File(s) | Result |
|---|---|---|
| UI Component | `src/features/authentication/components/register-form.tsx`, `src/app/register/page.tsx` | **Clean:** Single `onSubmit` handler guarded by `if (isSubmitting) return;`; submit button `disabled={isSubmitting}`; zero `useEffect` auto-submits. |
| Server Action / Service | `src/features/authentication/actions.ts`, `src/features/authentication/service.ts` | **Clean:** Single call to `supabase.auth.signUp()`, no retry loop or recursive call. |
| Supabase SSR Client | `src/lib/supabase/server.ts`, `src/lib/supabase/client.ts` | **Clean:** Standard `createServerClient` cookie adapter without custom retry transport; note browser client (`client.ts`) is not even used during `/register` SSR or submission. |
| Error Normalization | `src/lib/auth/errors.ts` | **Diagnostic Gap (Non-Retrying):** Does not retry, but collapses `over_email_send_rate_limit`, `over_request_rate_limit`, and `"rate limit"` / `"too many requests"` into one generic message without logging the upstream `error.code` / HTTP status (`429`) on the server. |
| Proxy / Routing | `src/proxy.ts`, `src/lib/supabase/proxy.ts`, `src/lib/auth/redirects.ts` | **Clean:** `/register` is treated as an unprotected route (`!isProtectedRoute("/register")`), so `updateSupabaseSession` runs read-only `getUser()` and returns `NextResponse.next()` with no redirect loop. |

---

## 4. Required Database Migrations & Application Order

All 4 migration files in `supabase/migrations/` **must be applied in exact filename/timestamp order** to the new Supabase project (`db push` or Supabase SQL Editor):

| Order | Migration File | Purpose & Registration / Auth Impact |
|---:|---|---|
| **1** | `supabase/migrations/20261207224500_initial_database_schema.sql` | Creates domain enums (`user_role`, `issue_priority`, `issue_status`, `notification_type`), sequence `issue_ticket_number_seq`, core tables (`departments`, `profiles` referencing `auth.users(id)`, `issues`, `issue_updates`, `issue_comments`, `notifications`), and `updated_at` triggers. Explicitly creates **zero** `auth.users` signup triggers. |
| **2** | `supabase/migrations/20261208084500_rbac_and_rls_policies.sql` | Creates `SECURITY DEFINER` helpers (`current_user_role()`, `current_user_department_id()`), `is_trusted_db_actor()`, immutability guard triggers, least-privilege column/table GRANTs (including `GRANT INSERT (id, full_name, role, department_id) ON public.profiles TO authenticated`), and RLS policies including `profiles_insert_student_self` (`id = auth.uid() AND role = 'student' AND department_id IS NULL`). **Required before `ensureStudentProfile()` or `/auth/callback` / portal login can insert or read `public.profiles`.** |
| **3** | `supabase/migrations/20261208103000_ai_analysis_write_once_helper.sql` | Creates write-once `SECURITY DEFINER` helper `record_initial_issue_ai_analysis()` for service-role AI analysis updates. |
| **4** | `supabase/migrations/20261208113000_notifications_events_and_outbox.sql` | Creates `issue_events`, `notification_outbox`, atomic RPCs (`assign_issue_department_atomic`, `transition_issue_status_atomic`), triggers, `dispatch_complaint_notifications()`, `sync_my_pending_notifications()`, and RLS/grants. |

*(Note: After applying migrations, remember that [seed data](file:///c:/Projects/CAMPUSPULSE/supabase/migrations/20261207224500_initial_database_schema.sql) does not insert sample `departments` or `staff`/`admin` profiles automatically; active `departments` rows and privileged `department_staff`/`admin` `public.profiles` rows must be provisioned separately once `auth.users` accounts exist.)*

---

## 5. Whether an Account Was Partially Created

- **For the rate-limited request (`429`):** **No partial account was created.** Supabase Auth aborts rate-limited `signUp()` requests before inserting into `auth.users` or dispatching email, and `registerStudentAccount()` exits immediately before touching `public.profiles`.
- **For any prior successful submission before hitting the quota:** Because `mailer_autoconfirm = false`, an earlier signup that returned HTTP `200` (without error) **did create an unconfirmed user in `auth.users`** with `full_name` in `raw_user_meta_data`, and **no row in `public.profiles` yet** (because `ensureStudentProfile()` waits for PKCE email confirmation at `/auth/callback` or a verified authenticated session). Trying to register again with that same email or re-sending confirmation emails consumes the same email rate-limit bucket.

---

## 6. Recommended Safe Next Actions (No Code/Config Bypass)

1. **Wait Out the Existing Rate-Limit Window:** Wait for Supabase's hourly email/IP quota window (~60 minutes for hosted built-in SMTP, or per Supabase Dashboard Auth Logs) before retrying `signUp()`. Do not repeatedly submit requests in a loop.
2. **Inspect Supabase Dashboard -> Logs -> Auth Logs:** Check the exact rejected HTTP `429` log entry (`error_code`: `over_email_send_rate_limit` vs `over_request_rate_limit`, plus any message) and inspect **Authentication -> Users** to verify whether an unconfirmed user from an earlier test already exists.
3. **Verify Redirect URL & Migrations on the New Project Before Testing Confirmation:**
   - Apply all 4 migrations cleanly in chronological order (`20261207224500` -> `20261208084500` -> `20261208103000` -> `20261208113000`).
   - In **Supabase Dashboard -> Authentication -> URL Configuration**, confirm **Site URL** is `http://localhost:3000` and **Redirect URLs** includes `http://localhost:3000/auth/callback` (matching `emailRedirectTo`).
4. **Configure Reliable Email Delivery for Development/Team Testing (Without Disabling Rate Limits):**
   - Because `mailer_autoconfirm: false` uses Supabase's severely restricted built-in SMTP by default, configure a **Custom SMTP provider** in Supabase Auth settings if the project requires email-verified onboarding across multiple test students—or manually create/confirm isolated QA test users in Supabase Dashboard / SQL with corresponding `public.profiles` rows rather than repeatedly invoking the public email-send signup endpoint.
5. **Restart/Rebuild Local Server After Env Changes:** Confirm `next dev` / `next start` was started *after* `.env.local` was saved (and add `SUPABASE_SERVICE_ROLE_KEY` / `GEMINI_API_KEY` if full AI & server notification dispatch tests will be run next).
6. **Optional Approved Improvement for Future Review:** In [errors.ts](file:///c:/Projects/CAMPUSPULSE/src/lib/auth/errors.ts#L124-L135), distinguish `over_email_send_rate_limit` (e.g., email verification quota temporarily reached) from `over_request_rate_limit` and log a non-PII structured auth diagnostic (`code`, `status`) server-side so future `429` causes are immediately identifiable without exposing credentials.
