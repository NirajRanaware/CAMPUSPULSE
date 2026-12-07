# CAMPUSPULSE — Architecture & Configuration Guide

> **CAMPUSPULSE — AI-Powered Campus Intelligence & Resolution Platform**  
> *"Every campus problem deserves an intelligent solution."*

This document defines the foundational architecture established in **Milestone 1.3** and clearly distinguishes **currently implemented foundations** from **planned future milestones**.

---

## 1. Project Overview

**CAMPUSPULSE** is a campus issue-reporting and resolution platform built for the **Campus & Industries | Build Smarter Ecosystems** hackathon (Campus vertical).

- **Implemented (Milestones 1.1–1.3):** Repository setup, Next.js 16 App Router baseline, minimal entry page, modular directory architecture, public/server environment validation, centralized domain configuration, shared TypeScript types, standardized error handling, and shared API/pagination utilities.
- **Planned (Phases 2–8):** Design system, authentication screens, student and management portals, Supabase database/Auth/RLS integration, complaint submission and resolution workflows, Gemini AI intelligence features, campus analytics, notifications, testing/hardening, and Vercel deployment.

---

## 2. Problem Being Addressed

Students often lack a unified, transparent channel to report campus issues (IT, electrical, housekeeping, facilities, water supply, library, classroom equipment), while campus management struggles with manual triage, misrouted complaints, duplicate tickets, and limited visibility into recurring campus bottlenecks.

CAMPUSPULSE addresses this by connecting students and campus management through:
- Structured issue submission and live status tracking (Planned — Phases 2 & 4).
- AI-assisted complaint classification, department recommendation, duplicate detection, priority scoring, and a management AI copilot (Planned — Phase 5).
- Role-based management dashboards and campus analytics (Planned — Phases 2, 4 & 6).

---

## 3. Technology Stack

| Layer | Technology | Current State |
| :--- | :--- | :--- |
| Framework | Next.js `16.5.1` (App Router, Turbopack) | **Implemented** |
| UI Library | React `19.3.1` | **Implemented** |
| Language | TypeScript `^5` (`strict: true`) | **Implemented** |
| Styling | Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`) | **Implemented** |
| Linting | ESLint `^10` + `eslint-config-next` `16.5.1` | **Implemented** |
| Database & Auth | Supabase (PostgreSQL, Auth, RLS) | **Planned (Phase 3)** |
| AI Engine | Gemini API | **Planned (Phase 5)** |
| Hosting | Vercel | **Planned (Phase 8)** |

---

## 4. Folder Structure

```text
CAMPUSPULSE/
├── docs/
│   └── ARCHITECTURE.md          # System architecture & conventions (Implemented)
├── reports/                     # Milestone verification reports (Implemented)
├── tests/                       # Verification & test suites (Implemented / Expanding)
├── src/
│   ├── app/                     # Next.js App Router pages, layouts, and future route handlers
│   ├── components/
│   │   ├── ui/                  # Reusable primitive UI components (Planned — Phase 2)
│   │   ├── layout/              # Shell, navigation, header/sidebar components (Planned — Phase 2)
│   │   └── shared/              # Cross-feature UI components (Planned — Phase 2)
│   ├── config/                  # Canonical app metadata & domain constants (Implemented)
│   ├── features/
│   │   ├── authentication/      # Auth flows & role guards (Planned — Phases 2–3)
│   │   ├── complaints/          # Student submission & ticket tracking (Planned — Phases 2 & 4)
│   │   ├── management/          # Staff/admin triage & assignment (Planned — Phases 2 & 4)
│   │   ├── intelligence/        # Gemini AI classification & copilot (Planned — Phase 5)
│   │   └── notifications/       # Status updates & alerts (Planned — Phase 6)
│   ├── lib/
│   │   ├── config/              # Typed runtime config & domain lookup helpers (Implemented)
│   │   ├── env/                 # Public & server-only env validation (Implemented)
│   │   ├── errors/              # AppError class, error codes, safe serializers (Implemented)
│   │   └── utils/               # Pagination & standardized API response helpers (Implemented)
│   └── types/
│       ├── common/              # Shared domain, pagination, error & API types (Implemented)
│       └── database/            # Supabase schema & row types (Planned — Phase 3)
├── .env.example                 # Placeholder environment variable template (Implemented)
├── .gitignore                   # Excludes .env*, node_modules, .next, secrets (Implemented)
├── PROJECT_STATUS.md            # 8-phase, 29-milestone tracker (Implemented)
└── README.md                    # Project overview and planned stack (Implemented)
```

---

## 5. Frontend Architecture

- **Implemented:** App Router entry under `src/app/` (`layout.tsx`, `page.tsx`, `globals.css`) configured with Tailwind CSS v4, `Geist` fonts, and the `@/*` path alias (`./src/*`).
- **Conventions:**
  - Prefer **React Server Components** by default; add `"use client"` only when browser interactivity, event listeners, or client hooks are required.
  - Place feature-specific UI and client hooks inside `src/features/<feature>/` and reusable cross-cutting primitives in `src/components/{ui,layout,shared}/` (Planned — Phase 2).
  - Never import `@/lib/env/server` from Client Components.

---

## 6. Planned Backend & API Organization

Backend API routes and server actions are **planned for Phases 3–6** (not implemented in Milestone 1.3):
- Route handlers will live under `src/app/api/<domain>/route.ts` (e.g., complaints, assignments, intelligence, analytics).
- Route handlers will remain thin: validate input, verify auth/role context, delegate to domain services in `src/features/*`, and return standardized `ApiResponse<T>` payloads using `createSuccessResponse` and `createErrorResponse`.
- All AI calls (Gemini) and privileged Supabase operations (`SUPABASE_SERVICE_ROLE_KEY`) will execute strictly on the server.

---

## 7. Environment Configuration

Implemented in `src/lib/env/`:
- **`src/lib/env/helpers.ts`:** Pure validators (`isPlaceholderValue`, `readOptionalEnvValue`, `validateHttpUrlEnv`, `requireEnvValue`). Detects `.env.example` placeholder strings (e.g. `your_*`) without ever logging secret values.
- **`src/lib/env/public.ts`:** Reads only `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY` via static dot-notation access. External credentials remain optional at build time (`getPublicEnv()`), and `requirePublicSupabaseEnv()` validates on demand when Supabase is invoked.
- **`src/lib/env/server.ts`:** Reads `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY`. Enforces a runtime guard (`typeof window !== "undefined"` throws `AppError` with `CLIENT_CONTEXT_ERROR`). Provides `getServerEnv()`, `requireSupabaseAdminEnv()`, `requireGeminiEnv()`, and boolean-only `getServerIntegrationStatus()`.
- **`src/lib/env/index.ts`:** Deliberately re-exports **only** `public.ts` and `helpers.ts` so barrel imports cannot accidentally pull `server.ts` into client bundles.

---

## 8. Type & Configuration Organization

- **Single Source of Truth (`src/config/`):**
  - `src/config/app.ts` defines `APP_IDENTITY` and `PAGINATION_DEFAULTS`.
  - `src/config/domain.ts` defines `as const` tuples for `USER_ROLES`, `ISSUE_STATUSES`, `ISSUE_PRIORITIES`, `ISSUE_CATEGORIES`, `DEPARTMENT_NAMES`, plus typed metadata (`USER_ROLE_LABELS`, `ISSUE_STATUS_META`, `ISSUE_PRIORITY_META`).
- **Shared Types (`src/types/common/`):**
  - `domain.ts` derives `UserRole`, `IssueStatus`, `IssuePriority`, `IssueCategory`, and `DepartmentName` directly from the `as const` arrays in `src/config/domain.ts`, avoiding duplicated definitions.
  - `api.ts` defines `PaginationParams`, `NormalizedPagination`, `PaginationMeta`, `PaginatedResult<T>`, `CommonAppError`, `ApiSuccessResponse<T>`, `ApiErrorResponse`, and `ApiResponse<T>`.
- **Runtime Config Helpers (`src/lib/config/app-config.ts`):**
  - Exposes `getAppRuntimeConfig()`, type guards (`isValidUserRole`, `isValidIssueStatus`, `isValidIssuePriority`, `isValidIssueCategory`, `isValidDepartmentName`), and metadata getters.

---

## 9. Error Handling

Implemented in `src/lib/errors/`:
- **`ERROR_CODES` (`error-codes.ts`):** Typed error codes (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `CONFIGURATION_ERROR`, `EXTERNAL_SERVICE_ERROR`, `CLIENT_CONTEXT_ERROR`, `INTERNAL_ERROR`) mapped to default HTTP status codes and safe fallback messages.
- **`AppError` (`app-error.ts`):** Separates `userMessage` (safe for UI/API responses) from `internalMessage`, `details`, and `cause` (for server diagnostics).
  - `toPublicPayload()` returns only `{ code, message, statusCode }` — never stack traces, cause chains, or credentials.
  - `normalizeAppError()` ensures unknown thrown values are converted safely without silently swallowing errors.
- **`createErrorResponse` (`src/lib/utils/api-response.ts`):** Wraps `toPublicError()` into `{ success: false, error }`.

---

## 10. Security Principles

1. **Strict Secret Isolation:** `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are only read inside `src/lib/env/server.ts`, guarded against browser execution, and never exported from `src/lib/env/index.ts`.
2. **No Secret Logging:** Env validators and `AppError` records reference only variable names (e.g., `GEMINI_API_KEY`), never raw values.
3. **Safe Error Serialization:** `toPublicPayload()` and `createErrorResponse()` strip stack traces, internal messages, and database internals.
4. **Placeholder Rejection:** `.env.example` placeholder strings are treated as unconfigured so misconfigured deployments fail explicitly when an integration is invoked.
5. **Least Privilege (Planned — Phase 3):** Supabase Row Level Security (RLS) will enforce `student`, `staff`, and `admin` access boundaries at the database layer.

---

## 11. Future Supabase Integration (Planned — Phase 3)

- Browser and server Supabase clients will be added under `src/lib/supabase/` (or `src/features/authentication/`) using `requirePublicSupabaseEnv()` for standard SSR/client requests and `requireSupabaseAdminEnv()` strictly for privileged server tasks.
- Database table types generated from migrations will live in `src/types/database/`.
- Role enforcement (`student`, `staff`, `admin`) will be backed by Supabase Auth claims and PostgreSQL RLS policies.

---

## 12. Future Gemini Integration (Planned — Phase 5)

- Server-only Gemini AI services will live under `src/features/intelligence/` and validate `GEMINI_API_KEY` via `requireGeminiEnv()` at call time.
- Planned capabilities include complaint classification (`IssueCategory`), department recommendation (`DepartmentName`), duplicate complaint detection, priority recommendation (`IssuePriority`), and the management AI copilot.
- All AI outputs will be validated against the canonical domain constants in `src/config/domain.ts` before persistence or display.

---

## 13. Development & Testing Conventions

- **Package Manager:** `npm` (`package-lock.json` only).
- **Required Checks Before Approval:**
  - `npm run lint` (ESLint)
  - `npx --no-install tsc --noEmit` (TypeScript strict check)
  - `npm run build` (Next.js production build)
  - Foundation verification tests in `tests/`
- **Workflow:** `IMPLEMENT → TEST → INSPECT → FIX → REPORT → REVIEW → APPROVE → COMMIT → NEXT MILESTONE`
- **Git Rules:** Work on `main` milestone-by-milestone; never commit secrets, `.env*` files, `node_modules/`, or `.next/`.
