# CAMPUSPULSE — Authentication Integration Guide (Milestone 3.3)

This document describes the Supabase Auth architecture, session lifecycle, student-only registration flow, password recovery, route protection, and security boundaries implemented in Milestone 3.3.

---

## 1. Architecture Overview

Milestone 3.3 connects CAMPUSPULSE to **Supabase Auth** using `@supabase/ssr` and `@supabase/supabase-js` with HTTP-only SSR cookies, Next.js 16 Proxy (`src/proxy.ts`), PKCE callback exchange (`/auth/callback`), and Server Actions (`src/features/authentication/actions.ts`).

| Layer | Files | Purpose |
| :--- | :--- | :--- |
| Public Redirect & Error Helpers | `src/lib/auth/redirects.ts`, `src/lib/auth/errors.ts`, `src/lib/auth/index.ts` | Safe route classification, open-redirect blocking, auth-loop prevention, safe error mapping. |
| Server Auth & Profile Sync | `src/lib/auth/profile.ts` | `import "server-only"` helpers verifying `supabase.auth.getUser()`, loading `public.profiles`, and synchronizing default `"student"` profiles. |
| Next.js 16 Session Proxy | `src/proxy.ts`, `src/lib/supabase/proxy.ts` | Refreshes Supabase SSR auth cookies on requests, enforces `/student/*` & `/management/*` guards, and checks role portal alignment. |
| PKCE Callback Handler | `src/app/auth/callback/route.ts`, `src/features/authentication/service.ts` | Exchanges auth/recovery PKCE `?code=...` grants for session cookies, routes recovery links safely to `/update-password`, and handles student profile fallback sync + portal redirects safely via `sanitizeRedirectPath`. |
| Password Update Route | `src/app/update-password/page.tsx`, `src/features/authentication/components/update-password-form.tsx` | Server-gated password recovery completion page requiring verified `supabase.auth.getUser()` session and invoking `updatePasswordAction` -> `supabase.auth.updateUser({ password })`. |
| Auth Service & Actions | `src/features/authentication/service.ts`, `src/features/authentication/actions.ts` | Server Actions & testable server workflows for login, student signup, password reset email, password update, PKCE callback, and sign out. |
| Auth UI Components & Pages | `src/features/authentication/components/*`, `src/app/login/page.tsx`, `src/app/register/page.tsx` | Connected `/login` (with forgot-password recovery panel) and `/register` (fixed `"student"` registration role). |
| Protected Portal Layouts | `src/app/student/layout.tsx`, `src/app/management/layout.tsx`, `src/components/shared/portal-shell.tsx` | Server-side `<Suspense>` auth gates + role enforcement + hydrated profile identity + authenticated Sign out controls. |

---

## 2. Public vs. Protected Routes

- **Public routes:** `/`, `/login`, `/register`, `/design-system`, `/auth/callback`
  - Accessible when unauthenticated and when Supabase credentials (`.env.local`) are not yet configured.
  - Note: on `/login` and `/register`, when Supabase credentials are absent, a clear configuration alert is shown without crashing the UI.
- **Protected routes (authentication required):**
  - `/update-password` — requires verified session (`supabase.auth.getUser()` via `src/proxy.ts` and `src/app/update-password/page.tsx`); unauthenticated visitors redirect cleanly to `/login?reason=auth_required`.
  - `/student/*` — requires verified session + `profile.role === "student"`.
  - `/management/*` — requires verified session + `profile.role` in `("department_staff", "admin")`.
  - Unauthenticated requests redirect to `/login?reason=auth_required` (plus `&redirectTo=<encoded-internal-path>` for portal routes).
  - Authenticated requests whose `public.profiles` row is missing or unreadable on portal routes redirect to `/login?reason=profile_unavailable`.
  - Authenticated requests to the wrong portal redirect to that verified role's default dashboard (`/student/dashboard` or `/management/dashboard`).

---

## 2.1 Password Recovery Flow (`/update-password`)

1. User requests a reset link via `"Forgot password?"` on `/login` (`requestPasswordResetAction` -> `sendPasswordResetEmail`), which configures `redirectTo: <appUrl>/auth/callback?next=/update-password`.
2. Opening the recovery link hits `/auth/callback?code=...&next=/update-password`, exchanges the PKCE grant via `exchangeCodeForSession(code)` (preserving HTTP-only SSR session cookies), and redirects strictly to `/update-password` without skipping straight to a portal dashboard.
3. `/update-password` verifies `supabase.auth.getUser()` inside a server `<Suspense>` gate and inside `updateAccountPassword()` (`updatePasswordAction`), executes `supabase.auth.updateUser({ password })`, and offers a safe post-update continuation path (role home if a verified profile exists, otherwise `/login`).
4. **Architectural limitation note:** Standard Supabase `auth.getUser()` responses do not universally distinguish a recovery-originated session from an ordinary signed-in session across all project configurations. Accordingly, `/update-password` strictly enforces a valid server-verified user session (blocking unauthenticated access), rather than claiming exclusive `amr: recovery`-only session discrimination.

---

## 3. Registration & Role Security

- Public registration (`/register` -> `registerAction` -> `registerStudentAccount`) **exclusively** creates `"student"` accounts.
- No role selector appears on `/register`, and server actions explicitly ignore any client-supplied role override.
- When `signUp` returns an immediate session, `ensureStudentProfile()` attempts an idempotent insert into `public.profiles` with `role: "student"` and `department_id: null` (never overwriting existing roles).
- When email confirmation is enabled on Supabase Auth (`session === null`), `/register` displays confirmation instructions, and profile sync executes after confirmation inside `/auth/callback` via `ensureStudentProfile()`.
- Staff (`department_staff`) and administrator (`admin`) accounts are provisioned out-of-band / via administrative SQL, never via public sign-up.

---

## 4. Supabase Dashboard Configuration Checklist (Live Testing)

Before testing live email/password sign-up, login, and password resets against a hosted Supabase project:

1. Configure `.env.local` with:
   ```env
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
   ```
2. In **Supabase Dashboard -> Authentication -> URL Configuration**:
   - **Site URL:** `http://localhost:3000` (or your deployed production origin).
   - **Redirect URLs:** include `http://localhost:3000/auth/callback` (and your production `/auth/callback`).
3. Apply database schema migration (`supabase/migrations/20261207224500_initial_database_schema.sql`) and **Milestone 3.4 RLS policies** (for `public.profiles` SELECT / self-INSERT rules).

> [!NOTE]
> Database-level Row Level Security policies for `public.profiles` (`SELECT` self/admin and `INSERT` student self-registration) and all other CAMPUSPULSE tables are defined in Milestone 3.4 (`supabase/migrations/20261208084500_rbac_and_rls_policies.sql` and `src/lib/auth/rbac.ts`; see [docs/RBAC_AND_RLS.md](./RBAC_AND_RLS.md)). Until migrations are applied to a live Supabase project, `ensureStudentProfile()` and login profile checks detect `42501`/missing rows safely and fail closed.

---

## 5. Security Guarantees

- **Zero `SUPABASE_SERVICE_ROLE_KEY` usage:** Authentication, proxy refresh, callback exchange, and profile synchronization use `@supabase/ssr` with the public publishable key + verified user session only.
- **Server-only guards:** `src/lib/auth/profile.ts`, `src/lib/supabase/proxy.ts`, and `src/features/authentication/service.ts` begin with `import "server-only";`.
- **Open-redirect protection:** `sanitizeRedirectPath()` rejects protocol-relative paths (`//evil.com`), external origins, backslashes, control characters, and `/login`/`/register`/`/auth/*` loops.
- **No `getSession()` trust on server decisions:** Server checks rely on `supabase.auth.getUser()` and authoritative database reads from `public.profiles`.
