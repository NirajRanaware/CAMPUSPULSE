# CAMPUSPULSE — Milestone 6.2 Source-Level Security & Correctness Audit Report

**Project:** CAMPUSPULSE — AI-Powered Campus Intelligence & Resolution Platform  
**Milestone Audited:** 6.2 — Database-Backed In-App Notifications, Atomic Workflow Events & Durable Outbox  
**Repository:** `C:\Projects\CAMPUSPULSE`  
**Audit Date:** 2026-12-08  
**Audit Scope:** Source-level static inspection only (zero code, migration, or Git index changes performed)  
**Final Recommendation:** **CONDITIONAL PASS — limited unresolved risks (zero source-level security or correctness blockers; live PostgreSQL execution & multi-session runtime verification still required)**

---

## 1. Exact Source Files and Functions Inspected

### Database Migrations
- `supabase/migrations/20261208113000_notifications_events_and_outbox.sql` (lines 1–1278):
  - `public.guard_notification_immutability()` (lines 32–60)
  - `public.issue_events`, RLS policy `issue_events_select_scoped`, `public.prevent_issue_events_mutation()`, trigger `trg_prevent_issue_events_mutation` (lines 66–160)
  - `public.issue_updates.issue_event_id` FK & `uq_issue_updates_issue_event_id` (lines 166–172)
  - `public.notification_outbox` & grants/RLS (lines 178–207)
  - `public.format_issue_status_label(public.issue_status)` (lines 213–230)
  - `public.capture_issue_workflow_event()` & trigger `trg_capture_issue_workflow_event` (lines 232–552)
  - `public.assign_issue_department_atomic(uuid, uuid)` (lines 558–698)
  - `public.transition_issue_status_atomic(uuid, public.issue_status, public.issue_status, text)` (lines 700–916)
  - `public._deliver_locked_outbox_row(public.notification_outbox, uuid)` (lines 922–975)
  - `public.dispatch_complaint_notifications(uuid)` (lines 977–1058)
  - `public.retry_pending_complaint_notifications(integer)` (lines 1060–1149)
  - `public.get_notification_outbox_summary()` (lines 1151–1195)
  - `public.sync_my_pending_notifications(integer)` (lines 1197–1278)
- `supabase/migrations/20261207224500_initial_database_schema.sql` (lines 1–325):
  - Core tables `departments`, `profiles` (`id REFERENCES auth.users(id) ON DELETE CASCADE`), `issues` (`reporter_id REFERENCES public.profiles(id) ON DELETE RESTRICT`), `issue_updates` (`issue_id REFERENCES public.issues(id) ON DELETE CASCADE`), `issue_comments`, `notifications` (`user_id REFERENCES public.profiles(id) ON DELETE CASCADE`, `issue_id REFERENCES public.issues(id) ON DELETE SET NULL`).
- `supabase/migrations/20261208084500_rbac_and_rls_policies.sql` (lines 1–740):
  - `current_user_role()`, `current_user_department_id()`, `is_trusted_db_actor()`, `guard_issue_immutability()`, original `guard_notification_immutability()`, table/column grants on `issues`, `issue_updates`, `notifications`, and RLS policies (`issues_select_scoped`, `issues_insert_student`, `issues_insert_admin`, `issues_update_staff`, `issues_update_admin`, `issues_delete_admin`, `notifications_select_owner`, `notifications_update_owner`).
- `supabase/migrations/20261208103000_ai_analysis_write_once_helper.sql` (lines 1–64):
  - `record_initial_issue_ai_analysis()` interaction check against `capture_issue_workflow_event()`.

### Application Code
- `src/features/notifications/notification-service.ts` (lines 1–649):
  - `dispatchNotificationForEvent`, `dispatchSubmissionNotificationForIssue`, `getMyNotifications`, `markNotificationAsRead`, `markAllNotificationsAsRead`, `retryPendingNotificationsAdmin`
- `src/features/notifications/notification-schema.ts` (lines 1–163):
  - `resolveAuthorizedNotificationIssueHref`, `isValidNotificationUuid`, `formatUnreadNotificationBadge`
- `src/features/notifications/actions.ts` (lines 1–60):
  - `loadMyNotificationsAction`, `markNotificationReadAction`, `markAllNotificationsReadAction`, `retryPendingNotificationsAction`
- `src/features/notifications/components/notification-center.tsx` (lines 1–342)
- `src/features/notifications/components/notifications-page-view.tsx` (lines 1–410)
- `src/app/notifications/page.tsx` (lines 1–112)
- `src/components/shared/portal-shell.tsx` (lines 120–250)
- `src/features/management/service.ts` (lines 140–900):
  - `getManagementWorkspaceData`, `assignIssueDepartment`, `updateIssueStatus`
- `src/features/management/actions.ts` (lines 1–120)
- `src/features/student/service.ts` (lines 1–587):
  - `submitStudentComplaint`, `getStudentTickets`, `getStudentTicketDetail`
- `src/app/student/my-reports/[id]/page.tsx` (lines 1–97)
- `src/app/management/issues/page.tsx` (lines 1–107)
- `src/app/student/layout.tsx` (lines 1–71) and `src/app/management/layout.tsx` (lines 1–71)

---

## 2. Audit Results by Section

### Audit 1 — Trigger Execution Privileges (`capture_issue_workflow_event()`)

**Result:** **PASS**

#### Exact Function & Binding Excerpt
From `supabase/migrations/20261208113000_notifications_events_and_outbox.sql` (lines 232–268 & 541–552):

```sql
CREATE OR REPLACE FUNCTION public.capture_issue_workflow_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_role public.user_role;
...
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_actor_id := COALESCE(auth.uid(), NEW.reporter_id);
  ELSE
    v_actor_id := auth.uid();
  END IF;

  IF v_actor_id IS NOT NULL THEN
    SELECT p.role
    INTO v_actor_role
    FROM public.profiles AS p
    WHERE p.id = v_actor_id
    LIMIT 1;
  END IF;
  ...
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_issue_workflow_event()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_capture_issue_workflow_event ON public.issues;
CREATE TRIGGER trg_capture_issue_workflow_event
  AFTER INSERT OR UPDATE ON public.issues
  FOR EACH ROW
  EXECUTE FUNCTION public.capture_issue_workflow_event();
```

#### Verification Findings
1. **Valid privilege model for authenticated writes:** In PostgreSQL, `EXECUTE` permission on a trigger function is checked at `CREATE TRIGGER` time, **not** when DML (`INSERT`/`UPDATE` on `public.issues`) fires the trigger at runtime. Therefore revoking `EXECUTE` from `PUBLIC`, `anon`, `authenticated`, and `service_role` prevents unauthorized/unexpected direct inspection while still allowing all legitimate inserts/updates on `public.issues` (both direct student `INSERT` and `SECURITY DEFINER` RPC updates) to fire `trg_capture_issue_workflow_event`.
2. **Safe insertion into `issue_events` and `notification_outbox`:** Both tables have `ENABLE ROW LEVEL SECURITY` with zero `INSERT` policies and `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role`. Because `capture_issue_workflow_event()` runs `SECURITY DEFINER` owned by the migration owner (`postgres` / `supabase_admin` in Supabase), execution switches to the table owner / `BYPASSRLS` role, allowing the trigger to insert into `issue_events` and `notification_outbox` and query `departments`/`profiles` cleanly without exposing any table DML privileges to clients or `service_role`.
3. **Owner & effective privileges:** Effective execution privileges are the migration owner (`postgres`/`supabase_admin`). `auth.uid()` resolves cleanly via schema qualification (`auth.uid()`) even under restricted `SET search_path = pg_catalog, public`. Inside `capture_issue_workflow_event()`, `public.format_issue_status_label(...)` is owned by the same role and retains implicit owner execution privileges.
4. **Fixed `search_path`:** `SET search_path = pg_catalog, public` is applied on `capture_issue_workflow_event()`, preventing search-path shadowing attacks. `pg_catalog.set_config(...)` and `public.format_issue_status_label(...)` are explicitly schema-qualified.
5. **Non-exploitability by authenticated users:**
   - Trigger functions (`RETURNS trigger`) cannot be called directly as RPCs.
   - Student direct `INSERT` on `public.issues` is constrained by `GRANT INSERT (reporter_id, title, description, category, location, affected_count)` and RLS `issues_insert_student` (`reporter_id = auth.uid()`, `status = 'submitted'`, `department_id IS NULL`), so students can only ever trigger one `'submitted'` event notifying only themselves.
   - `department_staff` cannot `INSERT` issues (`0` INSERT policies) and cannot modify `department_id` or `reporter_id` (`guard_issue_immutability()` + `issues_update_staff`). Direct PostgREST status updates by `department_staff` bypassing `transition_issue_status_atomic` cannot obtain an `issue_updates.issue_event_id` link (client `INSERT` grant on `issue_updates` excludes `issue_event_id`), so any forged non-RPC status transition fails closed at dispatch/self-sync verification.
   - `record_initial_issue_ai_analysis` (`20261208103000`) updates only `issues.ai_analysis`, leaving `OLD.department_id` and `OLD.status` unchanged so `capture_issue_workflow_event()` emits zero events.
6. **Abort semantics:** `capture_issue_workflow_event()` contains **zero** `EXCEPTION` handlers. Any failure writing `issue_events` or `notification_outbox` propagates out of the `AFTER INSERT OR UPDATE` trigger and aborts/rolls back the entire primary transaction.

---

### Audit 2 — Dispatcher Authorization for Every Event Type

**Result:** **PASS**

#### Inspected Sources & Supporting Excerpts
- `public.dispatch_complaint_notifications(p_event_id)` (`20261208113000` lines 977–1058):

```sql
  IF NOT (
    v_caller_role = 'admin'::public.user_role
    OR (v_event.actor_id = v_caller_id AND v_caller_role = v_event.actor_role_at_event)
  ) THEN
    RAISE EXCEPTION 'Not authorized to dispatch this workflow event.'
      USING ERRCODE = '42501';
  END IF;

  -- Historical audit verification without inspecting mutable current status/department.
  IF v_event.event_kind IN ('status_changed', 'resolved', 'rejected') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.issue_updates AS iu
      WHERE iu.issue_event_id = v_event.id
        AND iu.issue_id = v_event.issue_id
        AND iu.actor_id = v_event.actor_id
        AND iu.previous_status = v_event.previous_status
        AND iu.new_status = v_event.new_status
    ) THEN
      RAISE EXCEPTION 'Historical audit verification failed for workflow event.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
```

- `public._deliver_locked_outbox_row` (lines 974–975): `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role;` (completely unreachable via RPC).
- `dispatchSubmissionNotificationForIssue` (`notification-service.ts` lines 100–145): queries `issue_events` via the authenticated user's SSR client under RLS `issue_events_select_scoped` (`actor_id = auth.uid()` + `i.reporter_id = auth.uid()`), then calls `dispatchNotificationForEvent(eventRow.id, supabase)`.
- `dispatchNotificationForEvent` (`notification-service.ts` lines 45–94): validates UUID format then calls `supabase.rpc("dispatch_complaint_notifications", { p_event_id })`.

#### Per-Event Authorization Evidence Table

| `event_kind` | Creation Source | Caller Eligibility Check in `dispatch_complaint_notifications` | `issue_updates` Audit Proof Required? | Other Paths (`retry` / `sync_my`) |
| :--- | :--- | :--- | :--- | :--- |
| `submitted` | Trigger `AFTER INSERT ON issues` | `v_caller_role = 'admin'` OR (`v_event.actor_id = auth.uid()` AND `v_caller_role = v_event.actor_role_at_event` [e.g. `'student'`]) | **No** (excluded from `IF v_event.event_kind IN ('status_changed', 'resolved', 'rejected')`) | Admin `retry`: admin-only.<br>`sync_my`: `recipient_id = auth.uid()` only. |
| `assigned` | Trigger `AFTER UPDATE` (`OLD.department_id IS NULL`, `NEW.department_id IS NOT NULL`) or pre-assigned `INSERT` | `v_caller_role = 'admin'` OR (`v_event.actor_id = auth.uid()` AND `v_caller_role = v_event.actor_role_at_event` [`'admin'`]) | **No** (neither submission nor department assignment creates `issue_updates`) | Admin `retry`: admin-only.<br>`sync_my`: `recipient_id = auth.uid()` only. |
| `reassigned` | Trigger `AFTER UPDATE` (`OLD.department_id IS DISTINCT FROM NEW.department_id`, both non-null) | `v_caller_role = 'admin'` OR (`v_event.actor_id = auth.uid()` AND `v_caller_role = v_event.actor_role_at_event` [`'admin'`]) | **No** | Admin `retry`: admin-only.<br>`sync_my`: `recipient_id = auth.uid()` only. |
| `status_changed` | Trigger `AFTER UPDATE` (`NEW.status` in `under_review`, `assigned`, `in_progress`) + `transition_issue_status_atomic` | `v_caller_role = 'admin'` OR (`v_event.actor_id = auth.uid()` AND `v_caller_role = v_event.actor_role_at_event`) | **Yes** — exact 1:1 row `iu.issue_event_id = v_event.id` matching `issue_id`, `actor_id`, `previous_status`, `new_status` | Identical `issue_updates` 1:1 proof enforced in `retry_pending_complaint_notifications` & `sync_my_pending_notifications`. |
| `resolved` | Trigger `AFTER UPDATE` (`NEW.status = 'resolved'`) + `transition_issue_status_atomic` | Same as `status_changed` | **Yes** — exact 1:1 `issue_updates` match | Identical `issue_updates` 1:1 proof enforced across all 3 paths. |
| `rejected` | Trigger `AFTER UPDATE` (`NEW.status = 'rejected'`) + `transition_issue_status_atomic` | Same as `status_changed` | **Yes** — exact 1:1 `issue_updates` match | Identical `issue_updates` 1:1 proof enforced across all 3 paths. |

#### Confirmation Against Event UUID Probing
- Knowing another user's `event_id` UUID does **not** authorize dispatch: a non-admin caller whose `auth.uid()` differs from `v_event.actor_id` (or whose current role no longer matches `v_event.actor_role_at_event`) immediately hits `RAISE EXCEPTION 'Not authorized to dispatch this workflow event.' USING ERRCODE = '42501'`. Even `issue_events_select_scoped` RLS prevents non-admin users from enumerating other actors' event UUIDs.

---

### Audit 3 — Append-Only Event Ledger and Deletion Behavior

**Result:** **PASS (with 1 low-severity defense-in-depth note)**

#### Exact Source & FK Excerpts
From `supabase/migrations/20261208113000_notifications_events_and_outbox.sql` (lines 66–81, 126–168, 180–181):
- `issue_events.issue_id uuid NOT NULL REFERENCES public.issues (id) ON DELETE CASCADE`
- `issue_events.target_reporter_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE`
- `issue_updates.issue_event_id uuid REFERENCES public.issue_events (id) ON DELETE SET NULL`
- `notification_outbox.event_id uuid NOT NULL REFERENCES public.issue_events (id) ON DELETE CASCADE`
- Guard function & trigger (lines 126–160):

```sql
CREATE OR REPLACE FUNCTION public.prevent_issue_events_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'issue_events ledger records are immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF EXISTS (
      SELECT 1
      FROM public.issues AS i
      WHERE i.id = OLD.issue_id
    ) THEN
      RAISE EXCEPTION 'issue_events ledger records cannot be deleted directly.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN OLD;
END;
$$;
```

#### Exact PostgreSQL Cascade & Guard Semantics
1. **Direct `UPDATE` / `DELETE` against `public.issue_events`:**
   - First, `REVOKE ALL ON TABLE public.issue_events FROM PUBLIC, anon, authenticated, service_role; GRANT SELECT ON TABLE public.issue_events TO authenticated;` removes all `INSERT`, `UPDATE`, and `DELETE` privileges for `PUBLIC`, `anon`, `authenticated`, and `service_role`.
   - Second, even if executed by a superuser/owner directly against `public.issue_events`:
     - Any `UPDATE` raises `42501` unconditionally (`TG_OP = 'UPDATE'`).
     - Any direct `DELETE` sees the parent `public.issues` row still present (`EXISTS (...)` = `TRUE`) and raises `42501`.
2. **Parent `DELETE FROM public.issues WHERE id = X` (`ON DELETE CASCADE`):**
   - PostgreSQL does **not** bypass child `BEFORE DELETE` triggers during `ON DELETE CASCADE`. Rather, PostgreSQL removes the parent row from `public.issues` first, and then its internal `AFTER DELETE` referential-integrity trigger (`RI_FKey_cascade_del`) fires `DELETE FROM public.issue_events WHERE issue_id = OLD.id`.
   - Inside that cascaded `DELETE`, `trg_prevent_issue_events_mutation` runs when the parent row is **already gone** from `public.issues`. Consequently, `EXISTS (SELECT 1 FROM public.issues AS i WHERE i.id = OLD.issue_id)` evaluates to `FALSE`, `RETURN OLD` executes cleanly, `notification_outbox` rows referencing `issue_events.id` cascade-delete cleanly (`ON DELETE CASCADE`), and `notifications.issue_id` sets cleanly to `NULL` (`ON DELETE SET NULL`) without losing notification history.
3. **Edge Cases Identified:**
   - **Defense-in-depth note on `SECURITY INVOKER`:** `prevent_issue_events_mutation()` is `SECURITY INVOKER`. While all client/app roles (`authenticated`, `anon`, `service_role`) currently hold zero `DELETE` privileges on `issue_events` and `admin` holds unrestricted `SELECT` under `issues_select_scoped` (so parent cascade deletes by `admin` or `postgres` work accurately), if a future migration ever granted `DELETE` on `issue_events` to a non-admin user lacking visibility to `public.issues`, RLS filtering on `SELECT 1 FROM public.issues` would return `FALSE` and bypass the trigger check. Declaring it `SECURITY DEFINER` with `SET search_path = pg_catalog, public` would remove that dependency completely.
   - **`target_reporter_id ... ON DELETE CASCADE`:** `public.issues.reporter_id` references `public.profiles(id) ON DELETE RESTRICT` (`20261207224500` line 175). Therefore deleting a user profile that still owns issues is blocked before `issue_events.target_reporter_id` cascade can occur while `issues` still exists.

---

### Audit 4 — Historical Recipient Isolation

**Result:** **PASS**

#### Supporting SQL Snapshot Predicates (`capture_issue_workflow_event()`)
- Reporter submission (`20261208113000` lines 298–312): `recipient_id = NEW.reporter_id`, `notification_type = 'issue_submitted'`, `event_key = 'issue_submitted:' || v_submit_event_id::text`.
- Department assignment / reassignment (`20261208113000` lines 354–380 & 437–471):
  - Reporter snapshot: `recipient_id = NEW.reporter_id`, `event_key = 'issue_assigned_reporter:' || v_assign_event_id::text`.
  - Target department staff snapshot:
    ```sql
    INSERT INTO public.notification_outbox (
      event_id, recipient_id, notification_type, title, message, event_key
    )
    SELECT
      v_assign_event_id,
      p.id,
      'issue_assigned'::public.notification_type,
      v_staff_title,
      v_staff_message,
      'issue_assigned_staff:' || v_assign_event_id::text
    FROM public.profiles AS p
    WHERE p.role = 'department_staff'::public.user_role
      AND p.department_id = NEW.department_id
      AND p.id <> NEW.reporter_id
    ON CONFLICT (event_id, recipient_id) DO NOTHING;
    ```
- Status / resolution / rejection updates (`lines 473–538`): `recipient_id = NEW.reporter_id` only (`OLD.department_id` and staff receive nothing).

#### Verification Points
1. **Reporters captured accurately:** `NEW.reporter_id` is snapshotted directly into `notification_outbox` for `submitted`, `assigned`, `reassigned`, `status_changed`, `resolved`, and `rejected`.
2. **Only active target-department staff snapshotted:** Note that `public.profiles` (`20261207224500` lines 131–144) has no per-user `is_active` column; staff membership is determined by `p.role = 'department_staff' AND p.department_id = NEW.department_id` (while `assign_issue_department_atomic` validates `d.is_active = true`). `p.id <> NEW.reporter_id` + `ON CONFLICT DO NOTHING` prevents self-duplicate conflicts if a staff member reported the complaint.
3. **Previous departments excluded:** Assignment/reassignment staff queries filter solely on `p.department_id = NEW.department_id`; `OLD.department_id` is never queried.
4. **Independence from current mutable state:** Delivery helpers (`dispatch_complaint_notifications`, `retry_pending_complaint_notifications`, `sync_my_pending_notifications`) read frozen `notification_outbox` payloads (`recipient_id`, `title`, `message`, `notification_type`, `event_key`) and verify immutable historical `issue_events` / `issue_updates`, never comparing `issues.department_id` or `issues.status`.
5. **Department transfer isolation:** Moving a staff member *into* a department later does not add rows to past `notification_outbox` snapshots; delivery paths never re-evaluate `profiles.department_id`. Moving a staff member *out* after an event leaves their original entitlement intact while `getMyNotifications()` dynamically strips ticket navigation (`issueHref = null`) for issues outside their current department.
6. **Deleted recipient safety:** `notification_outbox.recipient_id REFERENCES public.profiles (id) ON DELETE CASCADE` and `notifications.user_id REFERENCES public.profiles (id) ON DELETE CASCADE`. Deleting a recipient removes pending outbox rows cleanly so poisoned retries cannot block delivery; if a concurrent recipient deletion ever occurred mid-delivery, `_deliver_locked_outbox_row`'s `EXCEPTION WHEN OTHERS` subtransaction captures it cleanly as `failed`.

---

### Audit 5 — Concurrent and Idempotent Delivery

**Result:** **PASS (with 1 minor operational retry-ordering note)**

#### Transaction & Savepoint Mechanics
1. **`FOR UPDATE OF o SKIP LOCKED` locking:** Applied uniformly across `dispatch_complaint_notifications` (line 1044), `retry_pending_complaint_notifications` (line 1109), and `sync_my_pending_notifications` (line 1241). In PostgreSQL execution plans, `LockRows` acquires row-level locks while skipping currently locked rows before `LIMIT` stops, preventing two concurrent transactions from claiming the same outbox row or blocking on one another.
2. **Notification uniqueness:** `uq_notifications_user_event_key ON public.notifications (user_id, event_key) WHERE event_key IS NOT NULL` paired with `ON CONFLICT (user_id, event_key) WHERE event_key IS NOT NULL DO NOTHING` (`_deliver_locked_outbox_row`, line 948) guarantees zero duplicate user notifications even under replayed RPCs or mixed dispatch/self-sync ordering.
3. **Per-recipient failure isolation via subtransactions:**
   ```sql
   BEGIN
     INSERT INTO public.notifications (...) VALUES (...)
     ON CONFLICT (user_id, event_key) WHERE event_key IS NOT NULL DO NOTHING;

     UPDATE public.notification_outbox
     SET status = 'delivered', attempt_count = attempt_count + 1, ...
     WHERE id = p_outbox.id;
     RETURN true;
   EXCEPTION WHEN OTHERS THEN
     UPDATE public.notification_outbox
     SET status = 'failed', attempt_count = attempt_count + 1,
         last_error_code = SQLSTATE, last_attempted_at = pg_catalog.now()
     WHERE id = p_outbox.id;
     RETURN false;
   END;
   ```
   In PL/pgSQL, `BEGIN ... EXCEPTION WHEN OTHERS` opens an implicit subtransaction (savepoint). Any error on Recipient B rolls back **only** Recipient B's attempted insert, updates `notification_outbox.status = 'failed'` with safe `SQLSTATE`, and lets Recipient A's insert remain committed in the outer transaction.
4. **Bounded & retryable delivery:** `WHERE o.status <> 'delivered'` includes both `'pending'` and `'failed'` rows. `retry_pending_complaint_notifications` clamps batch size via `LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)` and `sync_my_pending_notifications` via `LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100)`.
5. **Outbox isolation:** `REVOKE ALL ON TABLE public.notification_outbox FROM PUBLIC, anon, authenticated, service_role;` + `ENABLE ROW LEVEL SECURITY` (zero policies) + `REVOKE ALL ON FUNCTION public._deliver_locked_outbox_row(...) FROM PUBLIC, anon, authenticated, service_role;` blocks all direct reads/writes by client roles and `service_role`.
6. **Minor operational note:** `ORDER BY o.created_at ASC, o.id ASC LIMIT v_bound_limit` without `last_attempted_at` ordering or a max-attempt ceiling means that if >200 unrecoverable `'failed'` rows accumulated with older `created_at` timestamps, they would stay ahead of newer `'pending'` rows during bounded admin retries.

---

### Audit 6 — Atomic Workflow Correctness

**Result:** **PASS**

#### Supporting Verification (`assign_issue_department_atomic`, `transition_issue_status_atomic`, `management/service.ts`)
1. **Lock before state validation:**
   - `assign_issue_department_atomic` locks `SELECT i.* INTO v_issue FROM public.issues AS i WHERE i.id = p_issue_id FOR UPDATE` (lines 627–631) *before* checking `v_issue.department_id IS NOT DISTINCT FROM v_dept.id` (line 648) or executing `UPDATE`.
   - `transition_issue_status_atomic` locks `SELECT i.* INTO v_issue FROM public.issues AS i WHERE i.id = p_issue_id FOR UPDATE` (lines 775–779) *before* checking `v_issue.department_id` authorization (line 799), `v_issue.status IS DISTINCT FROM p_expected_status` (line 804), and workflow transition validity (lines 821–852).
2. **Stale transition protection (`p_expected_status`):** Enforced both by `IF v_issue.status IS DISTINCT FROM p_expected_status THEN RETURN 'status_conflict'` (line 804) and `WHERE i.id = v_issue.id AND i.status = p_expected_status` (lines 864–865). Even though `updateIssueStatus()` in `management/service.ts` reads `existingIssue` before calling the RPC, concurrent mutations between that `SELECT` and the RPC call are safely rejected as `'status_conflict'` or `'42501'` after `FOR UPDATE`.
3. **Exact trigger UUID correlation:** `transition_issue_status_atomic` clears `pg_catalog.set_config('campuspulse.last_status_event_id', '', true)` before `UPDATE`, retrieves the exact `v_event_id` set synchronously by `capture_issue_workflow_event()` in the same transaction, aborts with `40001` if `NULL`, and writes `issue_event_id = v_event_id` directly into `public.issue_updates` (lines 854–895, guarded by unique index `uq_issue_updates_issue_event_id`).
4. **Full transaction rollback:** Event insertion, outbox snapshot creation, status update, and audit insertion share a single ACID transaction; zero TS compensating rollback remains in `src/features/management/service.ts`.
5. **Unchanged assignment behavior:** `assign_issue_department_atomic` returns `'unchanged'` with `event_id = NULL` (no `UPDATE`), `capture_issue_workflow_event()` checks `NEW.department_id IS DISTINCT FROM OLD.department_id`, and `assignIssueDepartment()` skips dispatch on `'unchanged'`.
6. **Department authorization:** Enforced identically across `management/service.ts` (`requireDepartmentAccess` + `canProfileAccessIssue`), `transition_issue_status_atomic` (lines 747–802 raising `42501`), and `issues_update_staff` RLS / `guard_issue_immutability()`. Only `'admin'` can call `assign_issue_department_atomic` (`42501`).

---

### Audit 7 — Notification UI and Destination Authorization

**Result:** **PASS**

#### Supporting Verification (`notification-service.ts`, UI Components, Destination Pages)
1. **Owner-only notification reads:**
   - `getMyNotifications()` (`notification-service.ts` lines 187–246) resolves identity via `requireAuthenticatedUser(supabase)` and filters `.eq("user_id", profile.id)`, backed by PostgreSQL RLS `notifications_select_owner (user_id = (SELECT auth.uid()))`.
2. **`read_at`-only updates & cross-user protection:**
   - `markNotificationAsRead()` verifies `.eq("id", notificationId).eq("user_id", userId)` before returning `"not_found"` (does not leak existence of foreign notification UUIDs), then updates strictly `{ read_at: nowIso }`.
   - `markAllNotificationsAsRead()` updates strictly `{ read_at: nowIso }` with `.eq("user_id", authResult.value.id).is("read_at", null)`.
   - PostgreSQL enforces column-restricted `GRANT UPDATE (read_at) ON TABLE public.notifications TO authenticated`, RLS `notifications_update_owner (user_id = auth.uid())`, and `guard_notification_immutability()` raising `42501` if any other column (including `event_key`) is changed.
3. **Staff link filtering (`resolveAuthorizedNotificationIssueHref()`):**
   - For `department_staff`, `getMyNotifications()` queries `.from("issues").select("id").eq("department_id", profile.departmentId).in("id", distinctIssueIds)` and `resolveAuthorizedNotificationIssueHref()` (`notification-schema.ts` lines 123–148) returns `null` when an issue is no longer in the staff user's department (or when `departmentId` is null).
4. **Link hiding is NOT relied on as the security boundary:**
   - Student route `/student/my-reports/[id]` (`src/app/student/layout.tsx` + `src/app/student/my-reports/[id]/page.tsx` + `getStudentTicketDetail()` in `src/features/student/service.ts` lines 456–506) enforces `isAllowedRouteForRole("/student", ...)`, `requireRole(["student"])`, `.eq("reporter_id", auth.studentId)`, and RLS `issues_select_scoped (reporter_id = auth.uid())`. Unauthorized users receive redirect or `notFound()`.
   - Management route `/management/issues` (`src/app/management/layout.tsx` + `src/app/management/issues/page.tsx` + `getManagementWorkspaceData()` in `src/features/management/service.ts` lines 138–201) enforces `isAllowedRouteForRole("/management", ...)`, `requireDepartmentAccess()`, explicit `.eq("department_id", profile.departmentId)` for `department_staff`, and RLS `issues_select_scoped`. Direct navigation with `?departmentId=<other>` only sets a client filter dropdown over already RLS-filtered `workspace.issues`.
   - Both `notification-center.tsx` and `notifications-page-view.tsx` render text inside JSX nodes (React HTML escaping, no `dangerouslySetInnerHTML`).

---

## 3. Confirmed Defects

- **Zero security or correctness blockers confirmed in source code.**

---

## 4. Potential Risks and Unresolved Questions

1. **`prevent_issue_events_mutation()` `SECURITY INVOKER` + RLS Interaction (Low Defense-in-Depth Risk):**  
   While all client/app roles (`PUBLIC`, `anon`, `authenticated`, `service_role`) currently have zero `DELETE` or `UPDATE` privileges on `public.issue_events`, changing `prevent_issue_events_mutation()` in a future hardening pass to `SECURITY DEFINER` (`SET search_path = pg_catalog, public`) ensures parent-existence checks (`EXISTS (SELECT 1 FROM public.issues ...)`) cannot be masked by caller RLS even if table grants ever change.
2. **Retry Head-of-Line Starvation Under Persistent Failure (Low Operational Risk):**  
   `retry_pending_complaint_notifications` (`LIMIT <= 200`) and `sync_my_pending_notifications` (`LIMIT <= 100`) sort `ORDER BY o.created_at ASC, o.id ASC`. If an unusually large number of unrecoverable `'failed'` rows exceeded `LIMIT`, they would sit ahead of newer `'pending'` rows because `last_attempted_at` / max-attempt cutoffs are not used for ordering.
3. **Direct PostgREST Status Updates Bypassing `transition_issue_status_atomic` (Operational Hygiene):**  
   Because Milestone 3.4 grants `department_staff` `UPDATE (status, ...)` on `public.issues`, a buggy client script updating `issues.status` directly without `transition_issue_status_atomic` cannot forge a status notification (good — `issue_updates.issue_event_id` cannot be set by client grants), but would leave an undeliverable `pending` row in `notification_outbox`.
4. **`public.profiles` Has No `is_active` Column:**  
   Deactivated staff accounts (if introduced later) are not modeled via `profiles.is_active`; disabling notifications for former staff currently depends on clearing `profiles.department_id` or deleting/changing their `profiles.role` / Auth user.
5. **Unresolved Runtime Question (Live PostgreSQL Execution):**  
   Trigger `SECURITY DEFINER` privilege interactions, `pg_catalog.set_config(..., true)` correlation under concurrent transactions, `FOR UPDATE OF o SKIP LOCKED` locking order, `ON DELETE CASCADE` timing with `trg_prevent_issue_events_mutation`, and real authenticated SSR cookie/RLS flows have not yet been executed against a live Supabase PostgreSQL instance.

---

## 5. Source-Level Security Blocker Determination

- **Any source-level security blocker exists?** **NO** — Zero privilege escalation paths, zero broken RLS boundaries, zero cross-user data leaks, zero service-role key exposure, and zero fabricated-notification vectors were identified in the audited Milestone 6.2 source and migration SQL.

---

## 6. Live PostgreSQL Testing Requirement

- **Is live PostgreSQL/Supabase testing still required?** **YES (Mandatory before Milestone 6.3 sign-off)** — Local testing in Milestone 6.2 relied exclusively on TypeScript Supabase mocks and static SQL inspection. Real PostgreSQL engine behavior (`SECURITY DEFINER` triggers, `ON DELETE CASCADE` RI trigger order vs `trg_prevent_issue_events_mutation`, subtransaction savepoints in `_deliver_locked_outbox_row`, `FOR UPDATE SKIP LOCKED`, RLS policies across `student` / `department_staff` / `admin` sessions, and live `/notifications` UI flows) remains unverified at runtime until applied and exercised on a live Supabase database.

---

## 7. Final Audit Recommendation

**CONDITIONAL PASS** — *No source-level security or correctness blockers found; minor defense-in-depth / operational improvements noted above, and live Supabase PostgreSQL migration + multi-role runtime verification remain required prior to production / Milestone 6.3 sign-off.*
