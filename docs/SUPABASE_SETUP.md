# CAMPUSPULSE — Supabase Connection Setup Guide (Milestone 3.1)

This guide explains how to configure a Supabase project for **CAMPUSPULSE** and describes the client/server connection layer implemented in Milestone 3.1.

---

## 1. Current Scope (Milestone 3.1)

- **Implemented:**
  - Official `@supabase/supabase-js` (`^2.120.0`) and `@supabase/ssr` (`^0.12.7`) integration.
  - Shared public environment validation for `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (with optional fallback support for legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
  - Separated browser client (`src/lib/supabase/client.ts`), SSR server client + safe Auth health probe (`src/lib/supabase/server.ts`), readiness inspector (`src/lib/supabase/config.ts`), and placeholder `Database` schema type (`src/types/database/index.ts`).
- **Deferred to Upcoming Phase 3 Milestones:**
  - Database schema, tables, and SQL migrations (**Milestone 3.2**)
  - Authentication login/signup integration and session middleware (**Milestone 3.3**)
  - Role-Based Access Control (RBAC) and Row Level Security (RLS) policies (**Milestone 3.4**)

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
| `src/lib/supabase/index.ts` | Browser-safe barrel exporting only `config.ts` and `client.ts`. | Prevents client bundles from importing `server.ts` or `next/headers`. |

Frontend preview routes (`/student/*`, `/management/*`, `/login`, `/register`, `/`) continue operating cleanly when Supabase environment variables are absent.
