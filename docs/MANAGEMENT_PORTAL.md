# CAMPUSPULSE — Management Portal Documentation (Milestone 2.4)

## 1. Overview & Frontend-Only Scope

Milestone 2.4 introduces the **CAMPUSPULSE Management Portal**, a frontend-only administrative workspace under `/management/*` designed for campus coordinators and department leads.

- **Status:** Frontend UI Preview (Phase 2 — UI/UX & Frontend)
- **Strict Boundary:** Uses illustrative sample data (`MANAGEMENT_SAMPLE_ISSUES`, `SAMPLE_ISSUE_TREND_SERIES`) and browser-local preview state only. Live database persistence (Supabase), role-based authentication guards, backend API routes, real department dispatch/notifications, and Gemini AI Copilot integration are deferred to Phases 3–5.

---

## 2. Routes & Shared Shell Architecture

All five management routes share a common App Router layout (`src/app/management/layout.tsx`) wrapping `ManagementPortalShell`:

| Route | App Router File | View Component | Purpose |
| :--- | :--- | :--- | :--- |
| `/management/dashboard` | `src/app/management/dashboard/page.tsx` | `ManagementDashboardView` | Executive KPI summary, status distribution, department summary, recent issues, and activity feed |
| `/management/issues` | `src/app/management/issues/page.tsx` | `IssuesManagementView` | Multi-criteria issue filtering, search, detail drawer/panel, and local-only preview triage |
| `/management/departments` | `src/app/management/departments/page.tsx` | `DepartmentsView` | Department workload queues, closure indicators, search, and queue filters |
| `/management/analytics` | `src/app/management/analytics/page.tsx` | `AnalyticsView` | Illustrative trend chart and status, priority, category, and department comparisons |
| `/management/copilot` | `src/app/management/copilot/page.tsx` | `CopilotView` | Frontend AI Copilot preview with predefined prompt chips, validation, and reset |

### Shared Shell (`src/features/management/components/management-portal-shell.tsx`)

- **Desktop Sidebar (`lg:block`):** Displays CAMPUSPULSE branding (`Management Portal` subtitle), all five route links (`Dashboard`, `Issues`, `Departments`, `Analytics`, `AI Copilot`), active link highlighting via `aria-current="page"`, `Demo Coordinator` profile summary (`DC` avatar), and a quick link to `/login` (`Sign In Screen (UI Preview)`).
- **Collapsible Mobile & Tablet Drawer (`< lg`):** Renders a hamburger toggle button (`Open management navigation` / `Close management navigation` with `aria-expanded`), auto-closes on route changes, and prevents overflow on narrow screens.
- **Sticky Header:** Shows the active page title, concise page description, `Alerts: Preview` badge, `UI Preview` badge, and coordinator profile chip.

---

## 3. Shared UI Reuse

Milestone 2.4 builds on the existing Design System (`src/components/ui/`, `src/app/globals.css`) and introduces two reusable shared UI components under `src/components/shared/` (leaving `src/features/student/` untouched):

- `src/components/shared/issue-badges.tsx` — Exports `IssueStatusBadge` and `IssuePriorityBadge`, mapping canonical `ISSUE_STATUS_META` and `ISSUE_PRIORITY_META` values to `Badge` variants.
- `src/components/shared/preview-mode-banner.tsx` — Exports `PreviewModeBanner` (`role="note"`) for consistent preview disclaimers across management views.

---

## 4. Feature Details

### 4.1 Illustrative Sample Dataset (`src/features/management/data/sample-data.ts`)

- **`MANAGEMENT_SAMPLE_ISSUES` (`9` records, `MGMT-SAMPLE-209` through `MGMT-SAMPLE-201`):** Covers all `6` lifecycle statuses (`1` Submitted, `1` Under Review, `2` Assigned, `2` In Progress, `2` Resolved, `1` Rejected), all `4` priority tiers (`Low`, `Medium`, `High`, `Critical`), and all `6` campus departments (`IT Department`, `Electrical Maintenance`, `Housekeeping`, `Facilities`, `Library Administration`, `General Administration`).
- **`getManagementOverviewStats`:** Computes reconciled KPI counts (`9` total, `6` open, `3` open critical/high priority, `2` resolved, plus counts for every lifecycle status).
- **`getDepartmentSummaries`:** Aggregates per-department totals, open count, in-progress count, resolved count, illustrative closure rate (`resolutionRatePercent`), and sample target window labels.
- **`SAMPLE_ISSUE_TREND_SERIES`:** Six-period illustrative trend series (`Sample P1` through `Sample P6`) comparing reported vs. resolved volume.

### 4.2 Management Dashboard (`ManagementDashboardView`)

- Renders `PreviewModeBanner`, `Welcome, Demo Coordinator` hero card with quick shortcuts to all sub-routes, `4` KPI metric cards with the complete 6-status reconciliation summary, `Issue Status Overview` bars, `Department-Level Summary` grid, `Recent Sample Issue Reports` (desktop table / mobile stacked cards for the top `4` issues), and `Recent Activity`.

### 4.3 Issues Management (`IssuesManagementView`)

- **Filtering & Search:** Filter dynamically by search text (`ticketId`, `title`, `location`, `reporterLabel`), `Status`, `Priority`, `Category`, or `Department` via `filterManagementIssues` (`src/features/management/validation.ts`), with `Clear Filters` and an accessible `EmptyState` when 0 items match.
- **Responsive List:** Desktop/tablet (`md+`) renders a semantic table inside an `overflow-x-auto` wrapper; mobile (`< md`) renders stacked issue cards so nothing overflows vertically or horizontally on `390px` screens.
- **Local Preview Inspection & Triage:** Selecting any issue opens an inline detail panel badged `Not Saved to Database`, allowing local in-memory preview changes to `Preview Status` and `Preview Department` with a `Reset Preview Changes` action.

### 4.4 Departments (`DepartmentsView`)

- Lists all `6` campus departments from `getDepartmentSummaries` with open-queue badges, `Total`, `Open`, `In Progress`, and `Resolved` stats, accessible closure-rate `progressbar` indicators, and target window labels.
- Supports search by department name/description and `Sample Queue Status` filtering (`All Workloads`, `Active Open Issues`, `No Open Issues`) via `filterDepartments`, with `Clear Filters` and an `EmptyState` fallback.

### 4.5 Illustrative Analytics (`AnalyticsView`)

Displays five illustrative visualizations using existing CSS tokens and zero added charting libraries:

1. **Sample Reported vs. Resolved Trend:** Accessible inline SVG grouped bar chart (`role="img"`, numeric value labels, `Reported (Sample)` / `Resolved (Sample)` legend) paired with 6 summary tiles (`Sample P1`–`Sample P6`).
2. **Sample Status Distribution:** Semantic horizontal bars across all 6 workflow statuses (`getStatusDistribution`).
3. **Sample Priority Distribution:** Semantic urgency bars across `Low`, `Medium`, `High`, and `Critical` (`getPriorityDistribution`).
4. **Sample Category Distribution:** Category breakdown across all 8 campus categories (`getCategoryDistribution`).
5. **Department Open vs. Closed Comparison:** Stacked horizontal bars comparing open items against closed (`Resolved` / `Rejected`) items for each of the 6 departments.

### 4.6 Management AI Copilot Preview (`CopilotView`)

- Clearly badged `UI Preview · Not Live AI` with a `PreviewModeBanner`.
- Provides `5` suggested management prompts (`COPILOT_SUGGESTED_PROMPTS`), an interactive `role="log"` transcript, `validateCopilotMessage` (non-empty check + `500`-character limit), deterministic keyword/prompt-matched predefined local replies (`getPredefinedCopilotReply`), and `Reset Chat`.

---

## 5. Automated Verification & Deferred Work

- **Unit Tests (`tests/management-portal.test.ts`):** `7` tests covering route definitions, 6-status KPI reconciliation, 6-department aggregation, analytics distributions & trends, multi-criteria issue filtering, department workload filtering, and copilot validation/predefined reply matching.
- **Deferred to Later Milestones:** Real authentication and role-based route protection (Phase 3), PostgreSQL/Supabase queries and persistent issue assignment/triage updates (Phase 4), live chart aggregations over production data, and Gemini API Copilot tool-calling/reasoning (Phase 5).
