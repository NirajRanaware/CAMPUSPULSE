# CAMPUSPULSE — Student Portal Documentation

> **Milestone 2.3** — Frontend-only Student Portal routes (`/student/dashboard`, `/student/report`, `/student/my-reports`, `/student/assistant`) built with the CAMPUSPULSE Design System.

---

## 1. Student Portal Purpose

The Student Portal provides the student-facing interface of **CAMPUSPULSE**, enabling students to understand campus issue reporting workflows, preview complaint submission with client-side validation, search and filter illustrative sample tickets, and interact with a predefined reporting guide assistant.

In Milestone 2.3, all routes are **frontend-only** and clearly labelled as **Preview Mode**.

---

## 2. Routes Implemented

| Route | Component Type | File | Purpose |
| :--- | :--- | :--- | :--- |
| `/student/dashboard` | Server Page + Layout Shell | `src/app/student/dashboard/page.tsx` | Welcome banner, illustrative overview statistics, recent sample reports, activity feed, resolution progress, and reporting guidance. |
| `/student/report` | Server Page + Client Form | `src/app/student/report/page.tsx` | Validated campus issue report preview form paired with a static illustrative AI analysis preview card. |
| `/student/my-reports` | Server Page + Client Tracker | `src/app/student/my-reports/page.tsx` | Searchable, filterable sample complaint tracker with status/category filters, empty state, and inline sample detail viewer. |
| `/student/assistant` | Server Page + Client Chat | `src/app/student/assistant/page.tsx` | Predefined question-and-answer preview assistant with suggested prompt chips, empty-input validation, and reset action. |

Shared layout: `src/app/student/layout.tsx` wraps all four routes in `<StudentPortalShell>`.

---

## 3. Layout Structure (`StudentPortalShell`)

Implemented in `src/features/student/components/student-portal-shell.tsx`:
- **Desktop (`lg+`):** Fixed `w-64` left sidebar (`CAMPUSPULSE`, `Student Portal` label, 4 navigation items with `aria-current="page"` active highlighting, `Demo Student` profile footer, and `Sign In Screen (UI Preview)` link to `/login`) paired with a sticky top header and `max-w-6xl` main content container.
- **Tablet (`768px`) & Mobile (`390px`):** Collapsible navigation menu button (`Open student navigation` / `Close student navigation` with `aria-expanded`, `aria-controls`, `Escape` key handling, and auto-close on route click), sticky header showing active route title, inactive preview alerts indicator (`Alerts: Preview`), `UI Preview` badge, and `DS` avatar.

---

## 4. Architecture & Components Created (`src/features/student/`)

### Domain Modules
- `src/features/student/constants.ts` — `STUDENT_PORTAL_PREVIEW_NOTICE`, `STUDENT_REPORT_CATEGORIES` (`10` categories), `STUDENT_PORTAL_NAV_ITEMS`, and `STUDENT_FILTERABLE_STATUSES`.
- `src/features/student/types.ts` — Strict TypeScript interfaces for sample reports, overview stats, activity items, report form/filters, illustrative AI preview, and assistant messages.
- `src/features/student/data/sample-data.ts` — Isolated illustrative dataset, status breakdown calculators, and predefined assistant replies.
- `src/features/student/validation.ts` — Pure client-side validators, report filter helper, and static illustrative AI preview mapper.
- `src/features/student/index.ts` — Feature barrel export.

### UI Components (`src/features/student/components/`)
- `src/features/student/components/student-portal-shell.tsx` — Responsive sidebar + header + collapsible drawer shell.
- `src/features/student/components/preview-mode-banner.tsx` — Consistent `role="note"` preview disclaimer banner.
- `src/features/student/components/status-priority-badges.tsx` — `IssueStatusBadge` and `IssuePriorityBadge` mapping `IssueStatus`/`IssuePriority` to `@/components/ui` `Badge` variants and `ISSUE_STATUS_META`/`ISSUE_PRIORITY_META`.
- `src/features/student/components/student-dashboard-view.tsx` — Welcome card, 4 overview cards with status breakdown, recent sample reports (table on `md+`, stacked cards on `< md`), `Recent Sample Activity`, `Sample Resolution Progress`, and `Reporting Guidance`.
- `src/features/student/components/report-issue-form.tsx` — Client form (`ReportIssueForm`) with inline validation, non-functional attachment preview notice, preview-only submit banner, `Reset Form`, and static illustrative AI preview sidebar.
- `src/features/student/components/my-reports-view.tsx` — Client tracker (`MyReportsView`) with live search, status/category filters, `Clear` / `Clear Filters`, responsive table/cards, `EmptyState`, and accessible inline detail panel.
- `src/features/student/components/assistant-view.tsx` — Client assistant (`StudentAssistantView`) with 5 suggested prompts, `role="log"` transcript, empty-input validation, and `Reset Chat`.

---

## 5. Demo-Data Approach & Status Breakdown

- All illustrative data is isolated in `src/features/student/data/sample-data.ts`:
  - `DEMO_STUDENT_PROFILE` (`"Demo Student"`, `"Sample Student Profile (UI Preview)"`)
  - `SAMPLE_STUDENT_REPORTS` (`6` illustrative records `SAMPLE-104` through `SAMPLE-099`, covering `submitted`, `under_review`, `in_progress`, `resolved`, and `rejected` statuses plus `low`, `medium`, `high`, and `critical` priorities)
  - `getReportStatusBreakdown()` and `getOverviewStatsFromReports()` compute overview counts directly from `SAMPLE_STUDENT_REPORTS` (`6` total: `2` Pending Review [`submitted` + `under_review`], `2` In Progress, `1` Resolved, and `1` Rejected [`SAMPLE-099`])
  - `SAMPLE_ACTIVITY_FEED`, `REPORTING_GUIDANCE_TIPS`, and `ASSISTANT_PREDEFINED_REPLIES`
- Every screen renders `PreviewModeBanner` stating:
  `"Preview Mode — This portal currently uses illustrative sample data. Real accounts, complaint submission, and live tracking will be enabled in later milestones."`

---

## 6. Frontend Interactions & Validation Behaviour

Implemented in `src/features/student/validation.ts` and `src/features/student/data/sample-data.ts`:
- **`validateReportForm` & `getIllustrativeAiPreview` (`/student/report`):**
  - `title`: Required, minimum `5` trimmed characters.
  - `category`: Required, must match one of `STUDENT_REPORT_CATEGORIES` (`10` categories).
  - `location`: Required, minimum `2` trimmed characters.
  - `description`: Required, minimum `15` trimmed characters.
  - `affectedCount`: Optional; when provided, must be a whole number from `1` to `5000`.
  - Valid submission displays a `role="status"` preview banner confirming no complaint was saved or ticketed; `Reset Form` restores initial empty state; attachments are explicitly shown as a non-functional preview notice.
  - `getIllustrativeAiPreview` provides a static rule-based example of suggested category, department, and priority (treating `Safety` as `critical`, `Electricity`/`Water Supply` or `>= 25` affected as `high`, others as `medium`) with zero live AI calls.
- **`filterSampleReports` & inline details (`/student/my-reports`):**
  - Filters `SAMPLE_STUDENT_REPORTS` locally by case-insensitive query (`ticketId`, `title`, `category`, `location`), status (`submitted`, `under_review`, `in_progress`, `resolved`, `rejected`), and category (`10` categories).
  - Selecting `Inspect` / `View Sample Details` toggles an accessible detail region displaying the item's description, illustrative department, and sample update note; `Clear` / `Clear Filters` restores all `6` items.
- **`validateAssistantMessage` & `getPredefinedAssistantReply` (`/student/assistant`):**
  - Rejects blank input (`"Please enter a question or choose a suggested prompt."`) and caps length at `500` characters.
  - Supports 5 suggested prompts (how to report an issue, how to track complaints, Wi-Fi/IT department routing, complaint status meanings, and priority determination), matches exact or keyword queries to predefined answers with a transparent fallback, and supports `Reset Chat`.

---

## 7. Accessibility and Responsiveness

- **Navigation & Semantics:** Landmark `<aside>`, `<header>`, `<nav>`, `<main>`, active `aria-current="page"` links, `aria-expanded`/`aria-controls` on mobile drawer and detail toggles, and `role="log"` / `aria-live="polite"` on the assistant transcript.
- **Form Accessibility:** All inputs reuse `Input`, `Select`, and `Textarea` (`FieldWrapper` with `useId()`, `<label htmlFor>`, `aria-invalid`, `aria-describedby`, `role="alert"`).
- **Responsive Design:** Tested at Desktop (`1280 × 800`), Tablet (`768 × 1024`), and Mobile (`390 × 844`) across all four `/student/*` routes with zero page-level horizontal overflow. Mobile switches report tables into stacked cards (`md:hidden` / `hidden md:block`).

---

## 8. Current Limitations & Future Integration Points

- **Limitations:** No authentication guard, no Supabase queries or persistence, no API routes, no file storage uploads, no live notifications, and no Gemini API calls.
- **Future Integration Points:**
  - **Phase 3 (Database & Auth):** Protect `/student/*` routes via Supabase Auth sessions and load authenticated student profile & RLS-scoped tickets.
  - **Phase 4 (Core Backend):** Connect `/student/report` to `POST /api/complaints` and `/student/my-reports` to live complaint queries.
  - **Phase 5 (AI Intelligence Engine):** Replace static `getIllustrativeAiPreview` and `getPredefinedAssistantReply` with server-side Gemini API classification, department recommendation, duplicate detection, priority engine, and campus assistant endpoints.
