# CAMPUSPULSE — Database-Backed In-App Notifications (Milestone 6.2)

**Status:** Implemented Locally & Verified with Mocked Supabase Clients + Static SQL Migration Audit (Live PostgreSQL Execution Pending `.env.local` / Target Supabase Project)  
**Migration:** [20261208113000_notifications_events_and_outbox.sql](file:///c:/Projects/CAMPUSPULSE/supabase/migrations/20261208113000_notifications_events_and_outbox.sql)

---

## 1. Architecture Overview

Milestone 6.2 implements database-backed in-app notifications driven by genuine persisted complaint events without exposing `SUPABASE_SERVICE_ROLE_KEY` or breaking existing workflow security:

1. **Append-Only Event Ledger (`public.issue_events`):** Records immutable workflow events (`submitted`, `assigned`, `reassigned`, `status_changed`, `resolved`, `rejected`) synchronously via `capture_issue_workflow_event()` (`AFTER INSERT OR UPDATE ON public.issues`), snapshotting `ticket_number`, `target_reporter_id`, `actor_id`, `actor_role_at_event`, departments, and statuses at commit time.
2. **Exact Event-to-Audit Correlation (`public.issue_updates.issue_event_id`):** Links each status update audit record 1:1 to its committed `issue_events.id` synchronously inside `transition_issue_status_atomic()` using transaction-local `pg_catalog.set_config(..., true)` + `NULLIF(pg_catalog.current_setting(...), '')` (zero timestamp-window inference).
3. **Transactional Outbox (`public.notification_outbox`):** Materializes historical recipient delivery rows (`status = 'pending' | 'delivered' | 'failed'`) inside the exact same primary PostgreSQL transaction. Failure creating outbox targets aborts and rolls back the primary workflow transaction cleanly; once committed, notification delivery failures are isolated per recipient in subtransactions without reversing committed complaints.
4. **Atomic Workflow RPCs (`assign_issue_department_atomic`, `transition_issue_status_atomic`):** Execute row-locked (`SELECT ... FOR UPDATE`) mutations, transition validation, event capture, audit linking, and outbox creation in a single ACID database transaction, replacing split PostgREST update+insert compensating rollback logic.

---

## 2. Notification Delivery, Retry & Self-Sync

- **Internal Delivery Helper (`_deliver_locked_outbox_row`):** Non-exported (`REVOKE ALL FROM PUBLIC, anon, authenticated, service_role`), executes per-recipient subtransactions (`ON CONFLICT (user_id, event_key) WHERE event_key IS NOT NULL DO NOTHING`), marks `delivered`, and captures safe `SQLSTATE` error codes on failure.
- **Event Dispatcher (`dispatch_complaint_notifications(p_event_id)`):** Validates caller (`admin` or verified original event actor), validates historical event & audit proof (never requiring current issue state to match older events), and dispatches undelivered outbox rows under `FOR UPDATE OF o SKIP LOCKED`.
- **Admin Retry (`retry_pending_complaint_notifications(p_limit)` & `get_notification_outbox_summary()`):** Admin-only SSR retry and aggregate pending/failed diagnostics without exposing other users' PII.
- **Recipient Self-Sync (`sync_my_pending_notifications(p_limit)`):** Called cleanly during authenticated SSR notification loading (`getMyNotifications`); derives `recipient_id = auth.uid()` strictly and delivers only the caller's own undelivered outbox rows.

---

## 3. UI Integration & Access Boundaries

- Replaced static `Alerts: Preview` in `PortalShell` with live [NotificationCenter](file:///c:/Projects/CAMPUSPULSE/src/features/notifications/components/notification-center.tsx) showing exact unread count (`99+` cap), dropdown alerts, `Mark read`, `Mark all read`, `Refresh`, and link to `/notifications`.
- Added `/notifications` ([page.tsx](file:///c:/Projects/CAMPUSPULSE/src/app/notifications/page.tsx)) protected in middleware (`PROTECTED_ROUTE_PREFIXES`), supporting bounded 20-item pages (`Load older notifications`), empty/loading/error states, and role-safe issue navigation (`student` -> `/student/my-reports/[id]`, `admin` -> `/management/issues`, `department_staff` -> verified currently accessible `/management/issues` only).

---

## 4. Known Limitations & Live Validation Checklist

- **No Autonomous Background Scheduler:** Without external workers or `service_role` crons, retries of failed deliveries run on-demand via admin retry or recipient portal/notifications refresh (`sync_my_pending_notifications`).
- **Pre-Assigned Admin Inserts (`department_id IS NOT NULL`):** Captured with both `'submitted'` and `'assigned'` events in `capture_issue_workflow_event()`.
- **Rejection Type Mapping:** Uses existing `notification_type = 'status_changed'` alongside rejection-specific `event_key` (`rejected:<event_id>`), title, and message without modifying the existing Postgres enum.
- **Live PostgreSQL Verification Checklist (When Supabase Project Linked):**
  1. Apply `20261208113000_notifications_events_and_outbox.sql`.
  2. Verify `student` submit, `admin` assign/reassign, `staff` status transitions, concurrent `FOR UPDATE` locking, partial retry, and `sync_my_pending_notifications()` under distinct authenticated sessions.
  3. Confirm direct `INSERT`/`UPDATE`/`DELETE` attempts on `public.issue_events`, `public.notification_outbox`, and `public.notifications` fail with `42501`.
