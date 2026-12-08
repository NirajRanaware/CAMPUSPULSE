# CAMPUSPULSE — AI-Powered Campus Intelligence & Resolution Platform

> "Every campus problem deserves an intelligent solution."

## Overview

**CAMPUSPULSE** is a campus issue-reporting and resolution platform built for the **Campus & Industries | Build Smarter Ecosystems** hackathon (Campus vertical).

It connects students and campus management through an intelligent complaint and resolution workflow:
- **Students** can report campus problems, receive AI-assisted categorization and recommendations, and track resolution progress.
- **Campus Management** can manage incoming complaints, assign departments, oversee resolution workflows, and view campus analytics.

## Technology Stack

- **Frontend & Full-Stack Framework:** Next.js (`16.5.1`, App Router)
- **Language:** TypeScript (`strict: true`)
- **Styling:** Tailwind CSS v4
- **Database & Authentication:** Supabase (`@supabase/supabase-js`, `@supabase/ssr` connection foundation in Milestone 3.1; normalized 6-table PostgreSQL schema & migration in `supabase/migrations/` in Milestone 3.2; Supabase Auth, Next.js 16 `src/proxy.ts`, `/auth/callback`, and `/update-password` in Milestone 3.3; PostgreSQL RBAC & RLS policies, immutability triggers, least-privilege grants, and server-side RBAC guards in Milestone 3.4; real Supabase complaint-submission persistence via `/student/report` in Milestone 4.1; database-backed student ticket tracking via `/student/dashboard`, `/student/my-reports`, and `/student/my-reports/[id]` in Milestone 4.2; admin department assignment/reassignment and staff department-scoped queues across `/management/issues`, `/management/departments`, and `/management/dashboard` in Milestone 4.3; validated status progression, resolution/rejection notes, and persistent `issue_updates` history in Milestone 4.4 — statically/unit verified locally, live DB execution pending `.env.local`)
- **AI Intelligence:** Gemini API & Deterministic Scoring (`@google/genai` shared server-only Interactions client using `GEMINI_API_KEY` / `GEMINI_MODEL` across Milestone 5.1 complaint classification with write-once persistence, Milestone 5.2 advisory department recommendation, Milestone 5.3 advisory potential duplicate detection, and Milestone 5.5 read-only administrator Management AI Copilot at `/management/copilot` with bounded SSR aggregation & deterministic fallback; plus Milestone 5.4 deterministic rule-based Priority Engine `P = 0.35×U + 0.30×I + 0.20×A + 0.15×D`)
- **Deployment:** Vercel (Planned — Phase 8)

## Local Setup & Supabase Connection

1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional local Supabase environment configuration (not required for frontend preview mode):
   ```bash
   cp .env.example .env.local
   ```
   Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` inside `.env.local` (never commit `.env.local` or secret keys). See [docs/SUPABASE_SETUP.md](./docs/SUPABASE_SETUP.md) for environment setup, [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md) for schema & migration documentation, [docs/AUTHENTICATION.md](./docs/AUTHENTICATION.md) for Supabase Auth workflows and route protection, and [docs/RBAC_AND_RLS.md](./docs/RBAC_AND_RLS.md) for PostgreSQL RBAC & Row Level Security policies.
3. Run locally:
   ```bash
   npm run dev
   ```

## Project Status

See [PROJECT_STATUS.md](./PROJECT_STATUS.md) for the current milestone tracker (8 phases, 29 milestones).
