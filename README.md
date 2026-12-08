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
- **Database & Authentication:** Supabase (`@supabase/supabase-js`, `@supabase/ssr` connection foundation in Milestone 3.1; normalized 6-table PostgreSQL schema & migration in `supabase/migrations/` statically validated in Milestone 3.2; Supabase Auth integration, Next.js 16 `src/proxy.ts` session refresh, `/auth/callback` PKCE exchange, `/update-password` recovery flow, protected portal layouts, and student registration in Milestone 3.3, live DB/Auth execution pending `.env.local` and Milestone 3.4 RLS policies)
- **AI Intelligence:** Gemini API (Planned — Phase 5)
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
   Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` inside `.env.local` (never commit `.env.local` or secret keys). See [docs/SUPABASE_SETUP.md](./docs/SUPABASE_SETUP.md) for environment setup, [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md) for schema & migration documentation, and [docs/AUTHENTICATION.md](./docs/AUTHENTICATION.md) for Supabase Auth workflows and route protection.
3. Run locally:
   ```bash
   npm run dev
   ```

## Project Status

See [PROJECT_STATUS.md](./PROJECT_STATUS.md) for the current milestone tracker (8 phases, 29 milestones).
