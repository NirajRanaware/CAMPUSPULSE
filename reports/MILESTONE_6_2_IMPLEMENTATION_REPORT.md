# CAMPUSPULSE — Milestone 6.2 Implementation Report
## Database-Backed In-App Notifications with Atomic Workflow Events & Durable Outbox

**Milestone:** 6.2 — Notifications  
**Project:** CAMPUSPULSE — AI-Powered Campus Intelligence & Resolution Platform  
**Repository:** `C:\Projects\CAMPUSPULSE`  
**Git Branch:** `main`  
**Current HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b` (`feat: integrate authentication and password recovery (Milestone 3.3)`)  
**Date:** 2026-12-08  
**Implementation Status:** Complete locally (`394/394` unit/integration tests passing across `25` suites with mocked Supabase SSR clients and static SQL migration validation, `0` ESLint/TypeScript errors, clean Next.js `16.5.1` production build across `20/20` routes, clean `.next/static` security scan). Live PostgreSQL/Supabase execution & multi-user browser verification remain pending target environment credentials.

---

## 1. Files Created and Modified

### Created
- `supabase/migrations/20261208113000_notifications_events_and_outbox.sql` — Milestone 6.2 database migration (append-only `issue_events`, 1:1 `issue_updates.issue_event_id`, durable `notification_outbox`, `notifications.event_key`, synchronous trigger `capture_issue_workflow_event`, atomic RPCs, private `_deliver_locked_outbox_row`, dispatcher, admin retry, outbox summary, and recipient self-sync).
- `src/features/notifications/notification-schema.ts` — Pure constants, badge formatter (`99+` cap), UUID validator, authorized `resolveAuthorizedNotificationIssueHref()` helper, timestamp formatter, and TypeScript contracts.
- `src/features/notifications/notification-service.ts` — Server-only (`import "server-only";`) notification service (`getMyNotifications`, `markNotificationAsRead`, `markAllNotificationsAsRead`, `dispatchNotificationForEvent`, `dispatchSubmissionNotificationForIssue`, `retryPendingNotificationsAdmin`).
- `src/features/notifications/actions.ts` — Next.js `"use server";` actions (`loadMyNotificationsAction`, `markNotificationReadAction`, `markAllNotificationsReadAction`, `retryPendingNotificationsAction`).
- `src/features/notifications/index.ts` — Safe public barrel (client UI components, schemas, and types only; never exposes `notification-service`).
- `src/features/notifications/components/notification-center.tsx` — Live header Notification Bell + unread counter (`99+`) + accessible dropdown panel with mark-read, mark-all-read, refresh, and complaint navigation.
- `src/features/notifications/components/notifications-page-view.tsx` — Full `/notifications` history UI with pagination (`Load older notifications`), empty/loading/error states, read/unread actions, safe ticket links, and admin outbox retry banner.
- `src/app/notifications/page.tsx` & `src/app/notifications/loading.tsx` — Auth-gated Suspense SSR route wrapping role-appropriate portal shells (`StudentPortalShell` / `ManagementPortalShell`).
- `tests/notifications.test.ts` — 37 static SQL, workflow integration, historical dispatch, outbox retry, recipient self-sync, RLS/privacy, and UI helper tests.
- `docs/NOTIFICATIONS.md` — Technical documentation covering schema, atomic RPCs, delivery/retry, self-sync, security boundaries, and live validation checklist.
- `reports/MILESTONE_6_2_IMPLEMENTATION_REPORT.md` — This implementation report.

### Modified
- `src/types/database/index.ts` — Added `issue_updates.issue_event_id`, `notifications.event_key`, `issue_events`, `notification_outbox`, and all Milestone 6.2 RPC definitions.
- `src/features/management/service.ts` & `src/features/management/types.ts` — Replaced split department assignment and split status+audit update workflows with `assign_issue_department_atomic` and `transition_issue_status_atomic`, removed compensating rollback code, and added non-blocking secondary `dispatchNotificationForEvent()` calls.
- `src/features/management/actions.ts` & `src/features/student/actions.ts` — Added `/notifications` route revalidation on mutations.
- `src/features/student/service.ts` — Integrated isolated secondary `dispatchSubmissionNotificationForIssue()` after confirmed complaint insertion without altering submission receipts or AI classification.
- `src/lib/auth/redirects.ts` — Registered `/notifications` (`NOTIFICATIONS_ROUTE`) in `PROTECTED_ROUTE_PREFIXES`.
- `src/components/shared/portal-shell.tsx`, `src/features/student/components/student-portal-shell.tsx`, `src/features/management/components/management-portal-shell.tsx`, `src/app/student/layout.tsx`, & `src/app/management/layout.tsx` — Replaced `Alerts: Preview` placeholder with live `NotificationCenter` hydrated safely from SSR `getMyNotifications()`.
- `tests/department-assignment.test.ts`, `tests/resolution-workflow.test.ts`, `tests/department-recommendation.test.ts`, & `tests/duplicate-detection.test.ts` — Updated Supabase mock `.rpc()` handlers to support atomic workflow RPCs cleanly.
- `PROJECT_STATUS.md` — Updated Milestone 6.2 to Complete locally (`23 Complete, 0 In Progress, 6 Pending`).

---

## 2. Migration Name and Full Database Changes

**Migration file:** `supabase/migrations/20261208113000_notifications_events_and_outbox.sql` *(all earlier migrations untouched)*:
- **`public.notifications`:** Added nullable `event_key text`, partial unique index `uq_notifications_user_event_key ON (user_id, event_key) WHERE event_key IS NOT NULL`, and updated `guard_notification_immutability()` to lock `event_key`. Existing RLS policies (`notifications_select_owner`, `notifications_update_owner`), `GRANT SELECT`, `GRANT UPDATE (read_at)`, and `notification_type` enum remain intact (`rejected` events use `'status_changed'` cleanly).
- **`public.issue_events`:** Append-only workflow ledger capturing `id`, `issue_id`, `event_kind` (`submitted`, `assigned`, `reassigned`, `status_changed`, `resolved`, `rejected`), `actor_id`, `actor_role_at_event`, `ticket_number`, `target_reporter_id`, `previous_department_id`, `new_department_id`, `previous_status`, `new_status`, `created_at`. Protected with `REVOKE ALL` (read-only `SELECT` granted to `authenticated` under `issue_events_select_scoped`) and `trg_prevent_issue_events_mutation` (`BEFORE UPDATE OR DELETE`, allowing parent FK `ON DELETE CASCADE` only).
- **`public.issue_updates`:** Added nullable `issue_event_id uuid REFERENCES public.issue_events(id) ON DELETE SET NULL` and `uq_issue_updates_issue_event_id` partial unique index (client INSERT grants remain strictly `(issue_id, actor_id, previous_status, new_status, description)`).
- **`public.notification_outbox`:** Durable outbox with `(event_id, recipient_id)` uniqueness, `status IN ('pending', 'delivered', 'failed')`, `attempt_count`, `last_error_code`, timestamps, undelivered indexes, and `REVOKE ALL` from `PUBLIC`, `anon`, `authenticated`, and `service_role`.

---

## 3. Atomic Workflow RPC Implementation

- **`public.assign_issue_department_atomic(p_issue_id, p_department_id)`:** Derives `auth.uid()`, enforces `role = 'admin'`, validates active target department, locks target `issues` row (`FOR UPDATE`), detects unchanged assignment cleanly (`outcome = 'unchanged'`, zero events), resets transaction-local `'campuspulse.last_assign_event_id'`, updates `issues.department_id`, retrieves exact `v_event_id` via `NULLIF(pg_catalog.current_setting(...), '')::uuid`, and returns committed metadata + `event_id`.
- **`public.transition_issue_status_atomic(p_issue_id, p_expected_status, p_target_status, p_description)`:** Derives `auth.uid()`, enforces `admin` or owning `department_staff`, validates note bounds (`1..2000`, min `10` for `resolved`/`rejected`), locks `issues` (`FOR UPDATE`), checks `p_expected_status` (`status_conflict` on race), validates exact lifecycle state machine (`invalid_transition`), updates `issues.status` (+ `resolved_at`), captures synchronous `v_event_id` from `'campuspulse.last_status_event_id'`, inserts linked `public.issue_updates (..., issue_event_id)` in the same ACID transaction, and rolls back everything atomically if any step fails.

---

## 4. Event-to-Audit Correlation Implementation

Zero timestamp-window matching (`link_issue_update_to_event` was removed entirely). `transition_issue_status_atomic` clears transaction-local `pg_catalog.set_config('campuspulse.last_status_event_id', '', true)`, executes `UPDATE public.issues`, receives the exact `v_event_id` populated synchronously by `AFTER UPDATE` trigger `capture_issue_workflow_event()`, asserts non-null via `NULLIF(...)`, and writes `issue_event_id = v_event_id` into `public.issue_updates` inside the same PostgreSQL transaction (`uq_issue_updates_issue_event_id` enforces 1:1 association).

---

## 5. Outbox Recipient Snapshot Behavior

`capture_issue_workflow_event()` (`AFTER INSERT OR UPDATE ON public.issues`, zero exception suppression so failures abort primary writes) atomically populates `public.notification_outbox` with historical templates & recipients:
- **Submission (`INSERT`):** Reporter (`issue_submitted`); plus if `department_id` is already non-null on `INSERT` (e.g., admin pre-assigned intake), captures `'assigned'` and snapshots both reporter and active `department_staff` of `NEW.department_id`.
- **Assignment / Reassignment (`UPDATE`):** Reporter (`issue_assigned_reporter:<event_id>`) and active `department_staff` currently belonging to `NEW.department_id` at commit time (`issue_assigned_staff:<event_id>`), preventing historical notifications from leaking to subsequently reassigned departments.
- **Status / Resolved / Rejected (`UPDATE`):** Reporter only (`status_changed` / `issue_resolved` / rejected via `status_changed`), excluding private internal staff notes.

---

## 6. Dispatcher, Retry, and Self-Sync Implementation

- **`_deliver_locked_outbox_row(p_outbox, p_issue_id)`:** Internal helper (`REVOKE ALL` from all external roles) executing per-recipient subtransaction savepoints (`ON CONFLICT (user_id, event_key) WHERE event_key IS NOT NULL DO NOTHING`), marking `delivered` or capturing safe `SQLSTATE` error codes in `failed` rows without rolling back sibling deliveries.
- **`dispatch_complaint_notifications(p_event_id)`:** Accepts only `p_event_id`, allows verified original actor or `admin`, verifies immutable historical `issue_updates.issue_event_id` proof (never requiring current issue state to match older events), and locks undelivered outbox rows via `FOR UPDATE OF o SKIP LOCKED`.
- **`retry_pending_complaint_notifications(p_limit)` & `get_notification_outbox_summary()`:** Admin-only bounded outbox retry (`1..200`) returning strictly aggregate counts.
- **`sync_my_pending_notifications(p_limit)`:** Accessible to authenticated users with zero parameters for recipient/event targeting; processes strictly `WHERE o.recipient_id = auth.uid() AND o.status <> 'delivered' FOR UPDATE OF o SKIP LOCKED` and returns only an integer delivered count.

---

## 7. Security and RLS Verification

- Zero `SUPABASE_SERVICE_ROLE_KEY` or privileged service clients introduced (`service_role` excluded from all tables/helpers added in Milestone 6.2).
- Existing `public.notifications` owner-only `SELECT` / `UPDATE (read_at)` RLS policies and `guard_notification_immutability` preserved cleanly.
- All `SECURITY DEFINER` RPCs use `SET search_path = pg_catalog, public`, valid `COALESCE`/`NULLIF` syntax, `auth.uid()` + `public.profiles` role validation, and SQLSTATE `42501` rejections for unauthorized calls.
- Role-safe complaint navigation verified in `resolveAuthorizedNotificationIssueHref()` (`department_staff` loses ticket links cleanly when an issue moves outside their department).

---

## 8. Application Service Changes

- `src/features/management/service.ts`: `assignIssueDepartment()` and `updateIssueStatus()` call atomic RPCs (`assign_issue_department_atomic`, `transition_issue_status_atomic`), removed split compensating rollback handlers, and emit post-commit notifications as secondary non-blocking operations (`notificationWarning` surfaced without failing primary updates).
- `src/features/student/service.ts`: `submitStudentComplaint()` retains existing submission + Gemini AI flow and runs secondary `dispatchSubmissionNotificationForIssue()` safely inside try/catch.
- `src/features/notifications/notification-service.ts`: Implements SSR `getMyNotifications()` (with recipient self-sync + exact head unread count + bounded 20-item range pagination), `markNotificationAsRead()`, `markAllNotificationsAsRead()`, and `retryPendingNotificationsAdmin()`.

---

## 9. Notification UI Changes

- Replaced static `Alerts: Preview` in `PortalShell` (`src/components/shared/portal-shell.tsx`) with live [notification-center.tsx](file:///c:/Projects/CAMPUSPULSE/src/features/notifications/components/notification-center.tsx), wired cleanly into `StudentPortalLayout` and `ManagementPortalLayout`.
- Added protected `/notifications` page (`src/app/notifications/page.tsx`, `loading.tsx`, and `notifications-page-view.tsx`) with unread counters (`99+` badge cap), mark-read, mark-all-read, pagination (`Load older notifications`), refresh/self-sync, admin outbox retry card, empty state, and error handling.

---

## 10. Tests Added and Full Test Results

- **Added:** `tests/notifications.test.ts` (**37 tests** covering SQL migration integrity, atomic RPC workflows, failure isolation, delayed historical dispatch, historical snapshot isolation, replay idempotency, partial recipient failures & retry, recipient self-sync, RBAC/owner-only read/write guards, pagination, badge capping, and UI route safety).
- **Standalone Milestone 6.2 test run (`tests/notifications.test.ts`):** `37` passed, `0` failed (`384.0175ms`).
- **Full repository test suite (`node --import ./tests/alias-loader.mjs --test tests/*.test.ts`):**
  - Exit code: `0`
  - Total tests: `394` across `25` suites
  - Passed: `394`
  - Failed / Cancelled / Skipped / Todo: `0`
  - Duration: `4413.211ms`

---

## 11. Lint, TypeScript, Build, and Static Scan Results

- **`npm run lint` (`eslint`):** Exit `0` (`0` errors, `0` warnings).
- **`npx --no-install tsc --noEmit`:** Exit `0` (`0` errors).
- **`npm run build` (`Next.js 16.5.1 (Turbopack)`):** Exit `0`, `20/20` routes compiled cleanly (including `/notifications`).
- **Static `.next/static/**/*.js` security scan:** `CLEAN` (`0` matches for `SUPABASE_SERVICE_ROLE_KEY`, `service_role`, `GEMINI_API_KEY`, server-only notification/auth/AI services, or `_deliver_locked_outbox_row`).

---

## 12. Live PostgreSQL/Supabase Verification Status

- **Not executed against live PostgreSQL/Supabase locally.** `.env.local`, live Supabase credentials, and standalone `psql`/Supabase CLI binaries are absent in this local workspace. SQL migration syntax, trigger/RPC logic, and RLS semantics were statically audited against PostgreSQL 15+ specifications; live SQL execution & multi-session browser E2E checks remain pending project linkage.

---

## 13. Remaining Limitations and Known Risks

1. **No Autonomous Background Scheduler:** Retry recovery of failed outbox deliveries occurs on-demand when an admin invokes retry (`retry_pending_complaint_notifications`) or the recipient loads/refreshes notifications (`sync_my_pending_notifications`).
2. **Pre-Assigned Admin Inserts (`department_id IS NOT NULL`):** Captured with both `'submitted'` and `'assigned'` events atomically at `INSERT`; callers performing admin pre-assigned inserts should dispatch both events if immediate eager delivery before user self-sync is desired.
3. **Simulated Database Mock Fidelity:** All `394` passing tests ran against TypeScript Supabase mocks; real PostgreSQL PL/pgSQL execution (`FOR UPDATE`, triggers, constraints, RLS) requires validation once connected to the target Supabase database.

---

## 14. Git Status & Current HEAD

- **Branch:** `main`
- **HEAD:** `f469dbbb5bab011dc6858d4d94ff59026733488b`
- **Staged changes:** None (`0` staged files)
- **Commits / Pushes performed:** None

---

## 15. Explicit Confirmation Milestone 6.3 Was Not Started

Only **Milestone 6.2 (Database-Backed In-App Notifications)** was implemented and verified locally. **Milestone 6.3 (Full System Integration)** and later milestones have **NOT** started. Awaiting project-owner review and live Supabase validation approval before proceeding.
