# CAMPUSPULSE — Shared Components, Accessibility & Responsive Design (Milestone 2.5)

## 1. Overview

Milestone 2.5 completes **Phase 2 — UI/UX & Frontend** by consolidating duplicated Student and Management Portal UI components under `src/components/shared/`, standardizing responsive breakpoints across Mobile (`390 × 844`), Tablet (`768 × 1024`), and Desktop (`1280 × 800`), and strengthening keyboard/screen-reader accessibility across all nine portal routes.

---

## 2. Shared Component Architecture (`src/components/shared/`)

| Component / Helper | File | Purpose & Reused Consumers |
| :--- | :--- | :--- |
| `PortalShell` | `src/components/shared/portal-shell.tsx` | Unified sidebar + sticky header + collapsible `< lg` drawer wrapped by `StudentPortalShell` and `ManagementPortalShell`. Includes Skip link (`#portal-main-content`) and `Escape` key focus restoration. |
| `PreviewModeBanner` | `src/components/shared/preview-mode-banner.tsx` | Single accessible `role="note"` banner reused by all Student Portal and Management Portal views. |
| `IssueStatusBadge`, `IssuePriorityBadge` | `src/components/shared/issue-badges.tsx` | Canonical semantic issue badges mapped from `ISSUE_STATUS_META` and `ISSUE_PRIORITY_META`. |
| `ISSUE_STATUS_BADGE_VARIANTS`, `ISSUE_PRIORITY_BADGE_VARIANTS` | `src/components/shared/badge-variants.ts` | Pure TypeScript badge variant mappings decoupled from JSX for Node unit testing. |
| `index.ts` | `src/components/shared/index.ts` | Shared module barrel preserving Student and Management exports. |

Two redundant Student Portal copies (`src/features/student/components/preview-mode-banner.tsx` and `src/features/student/components/status-priority-badges.tsx`) were removed, with `src/features/student/index.ts` re-exporting from `@/components/shared`.

---

## 3. Responsive Breakpoint & Layout Conventions

| Viewport Range | Navigation Pattern | Issue Lists & Dashboard Tables | Filter Grids | Touch Targets |
| :--- | :--- | :--- | :--- | :--- |
| **Mobile (`< 768px`, tested `390 × 844`)** | Collapsible drawer (`< lg`) with `44px` (`min-h-11`) links | Single-column card stack (`grid-cols-1`) | Single-column stacked inputs & selects; full-width Clear/Inspect buttons | `Button size="sm"` uses `min-h-10` (`40px`) on mobile; prompt chips `min-h-10` |
| **Tablet (`768px – 1023px`, tested `768 × 1024`)** | Collapsible drawer (`< lg`) in 2-column grid | **Two-column card grid (`md:grid-cols-2 lg:hidden`)** replacing horizontal-scrolling wide tables | Spacious 2-column filter controls; `md:col-span-2` Clear button (`~96px` wide) | Drawer toggle `40×40px`; all action buttons `40px` tall |
| **Desktop (`>= 1024px`, tested `1280 × 800`)** | Fixed `256px` left sidebar (`lg:w-64`) with active `aria-current="page"` indicator | Full semantic `<table>` (`hidden lg:block`) with `<caption className="sr-only">` & `scope="col"` | Balanced 2-row filter bar on `/management/issues` (`lg:col-span-6` for Category & Department, eliminating option wrapping) | Crisp `32px` (`sm`) and `40px` (`md`) desktop buttons |

---

## 4. Accessibility Enhancements

1. **Keyboard Skip-to-Content Link:** `PortalShell` renders a focus-revealed `<a href="#portal-main-content">` link targeting `<main id="portal-main-content" tabIndex={-1}>`.
2. **Escape Drawer Focus Restoration:** Pressing `Escape` while the tablet/mobile navigation drawer is open closes the drawer and returns focus directly to `menuButtonRef`.
3. **Strict Heading Hierarchy (`h1 -> h2 -> h3`):** Added `as?: "h2" | "h3" | "h4"` on `CardTitle` (`src/components/ui/card.tsx`) and applied `as="h2"` on top-level cards (`Sample Complaint Tracker`, `Campus Issue Report Form`, `AI Analysis Preview`, `Campus Reporting Guide Assistant`, `Sample Issues Queue`, `CAMPUSPULSE Management AI Copilot`) under the header `<h1>`.
4. **Screen-Reader Table & Progress Semantics:** Added `<caption className="sr-only">` and `scope="col"` to every data table column header across both portals, plus `role="progressbar"` with `aria-label`, `aria-valuemin={0}`, `aria-valuemax={100}`, and `aria-valuenow` on `ManagementDashboardView` and `AnalyticsView` bars.

---

## 5. Verification Coverage

- Automated checks (`npm run lint`, `tsc --noEmit`, `27` unit tests across `5` files including `tests/shared-components.test.ts`, and `npm run build` generating `16` static routes) all passed.
- Live browser checks across all **9** portal routes at **Desktop (`1280 × 800`)**, **Tablet (`768 × 1024`)**, and **Mobile (`390 × 844`)** passed with HTTP `200`, `0` console/page/hydration errors, and `0` horizontal page overflow.
