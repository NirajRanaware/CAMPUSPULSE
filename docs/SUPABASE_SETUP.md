# CAMPUSPULSE — Supabase Connection Setup Guide (Milestone 3.1)

This guide explains how to configure a Supabase project for **CAMPUSPULSE** and describes the client/server connection layer implemented in Milestone 3.1.

---

## 1. Current Scope (Milestones 3.1–3.3)

- **Implemented:**
  - Official `@supabase/supabase-js` (`^2.120.0`) and `@supabase/ssr` (`^0.12.7`) integration.
  - Shared public environment validation for `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (with optional fallback support for legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
  - Separated browser client (`src/lib/supabase/client.ts`), SSR server client + safe Auth health probe (`src/lib/supabase/server.ts`), readiness inspector (`src/lib/supabase/config.ts`), Next.js 16 session refresh proxy (`src/lib/supabase/proxy.ts` & `src/proxy.ts`), PKCE callback route (`/auth/callback`), and typed `Database` schema (`src/types/database/index.ts`).
  - Email/password authentication, student-only registration, password recovery emails, logout, and protected `/student/*` & `/management/*` route gates (`docs/AUTHENTICATION.md`).
- **Deferred to Upcoming Phase 3+ Milestones:**
  - Role-Based Access Control (RBAC) and Row Level Security (RLS) policies (**Milestone 3.4**)
  - Core complaint, tracking, assignment, and resolution backend endpoints (**Phase 4**)

---

## 2. Creating and Configuring Your Supabase Project

1. Sign in to the Supabase Dashboard and create a new project for CAMPUSPULSE.
2. Open **Project Settings -> Data API / API Keys** in the Supabase Dashboard.
3. Copy:
   - **Project URL** -> `NEXT_PUBLIC_SUPABASE_URL`
   - **Publishable key** (`sb_publishable_...`) -> `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
4. Copy `.env.example` to `.env.local` in the project root (`C:\Projects\CAMPUSPULSE\.env.local`):
   ```env
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
   ```
5. Keep `.env.local` strictly local—`.gitignore` excludes all `.env*` files except `.env.example`.

> [!IMPORTANT]
> Never expose `SUPABASE_SERVICE_ROLE_KEY` or `GEMINI_API_KEY` in client components, `NEXT_PUBLIC_*` variables, logs, or version control. Standard browser and SSR clients use only the public URL and publishable key.

---

## 3. Connection Architecture (`src/lib/supabase/`)

| File | Responsibility | Secret Exposure Safety |
| :--- | :--- | :--- |
| `src/lib/supabase/config.ts` | Non-throwing `getSupabaseConnectionStatus()` and throwing `getRequiredSupabaseConfig()`. | Never logs or returns raw key values in errors. |
| `src/lib/supabase/client.ts` | `createSupabaseBrowserClient()` and graceful `createOptionalSupabaseBrowserClient()` using `@supabase/ssr` `createBrowserClient`. | Imports public config only; zero server/secret imports. |
| `src/lib/supabase/server.ts` | Per-request `createSupabaseServerClient()` wired to Next.js `cookies()` (`getAll`/`setAll`), plus table-free `checkSupabaseConnectivity()`. | Protected with `import "server-only";` + `assertServerContext()`; never exported from `@/lib/supabase`. |
| `src/lib/supabase/index.ts` | Browser-safe barrel exporting only `config.ts` and `client.ts`. | Prevents client bundles from importing `server.ts`, `proxy.ts`, or `next/headers`. |
| `src/lib/supabase/proxy.ts` | Request-level `updateSupabaseSession()` for Next.js 16 `src/proxy.ts`, refreshing cookies via `getUser()` and guarding `/student/*` and `/management/*`. | Protected with `import "server-only";`; uses publishable key only (no service-role key). |

Public routes (`/`, `/login`, `/register`, `/design-system`, `/auth/callback`) continue rendering cleanly when Supabase environment variables are absent, while protected portals (`/student/*`, `/management/*`) fail closed and redirect unauthenticated users to `/login`. See [docs/AUTHENTICATION.md](./AUTHENTICATION.md) for Supabase Auth callback URL configuration and authentication flows.
