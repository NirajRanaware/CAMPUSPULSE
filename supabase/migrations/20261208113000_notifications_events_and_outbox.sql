-- ============================================================================
-- CAMPUSPULSE — Milestone 6.2 Database-Backed In-App Notifications,
-- Atomic Workflow Events, Exact Audit Correlation, and Durable Outbox
-- ============================================================================
-- Purpose:
--   1. Adds idempotency protection (notifications.event_key + unique index)
--      while preserving all Milestone 3.4 notification RLS & immutability rules.
--   2. Adds append-only public.issue_events workflow event ledger populated
--      synchronously by capture_issue_workflow_event().
--   3. Adds 1:1 public.issue_updates.issue_event_id FK set atomically inside
--      transition_issue_status_atomic() (zero timestamp-window inference).
--   4. Adds durable public.notification_outbox created atomically in the same
--      transaction as workflow events.
--   5. Implements atomic RPCs (assign_issue_department_atomic,
--      transition_issue_status_atomic) and historical/outbox notification
--      delivery (dispatch_complaint_notifications, retry_pending_complaint_notifications,
--      sync_my_pending_notifications) via a non-exported internal helper.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Notifications Table Idempotency Key & Immutability Guard Update
-- ----------------------------------------------------------------------------

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS event_key text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_user_event_key
  ON public.notifications (user_id, event_key)
  WHERE event_key IS NOT NULL;

-- Preserve Milestone 3.4 immutability semantics while locking event_key as well.
CREATE OR REPLACE FUNCTION public.guard_notification_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF public.is_trusted_db_actor() THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.issue_id IS DISTINCT FROM OLD.issue_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.message IS DISTINCT FROM OLD.message
     OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.event_key IS DISTINCT FROM OLD.event_key
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only notification read_at status may be updated.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_notification_immutability()
  FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Append-Only Workflow Event Ledger (public.issue_events)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.issue_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES public.issues (id) ON DELETE CASCADE,
  event_kind text NOT NULL CHECK (
    event_kind IN ('submitted', 'assigned', 'reassigned', 'status_changed', 'resolved', 'rejected')
  ),
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  actor_role_at_event public.user_role,
  ticket_number text NOT NULL CHECK (char_length(btrim(ticket_number)) > 0),
  target_reporter_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  previous_department_id uuid REFERENCES public.departments (id) ON DELETE SET NULL,
  new_department_id uuid REFERENCES public.departments (id) ON DELETE SET NULL,
  previous_status public.issue_status,
  new_status public.issue_status,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_issue_events_issue_created
  ON public.issue_events (issue_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_issue_events_submitted
  ON public.issue_events (issue_id)
  WHERE event_kind = 'submitted';

-- Least privilege: zero INSERT, UPDATE, or DELETE grants for PUBLIC, anon, authenticated, or service_role.
REVOKE ALL ON TABLE public.issue_events
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.issue_events TO authenticated;

ALTER TABLE public.issue_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS issue_events_select_scoped ON public.issue_events;
CREATE POLICY issue_events_select_scoped
  ON public.issue_events
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_role() = 'admin'::public.user_role
    OR (
      actor_id = (SELECT auth.uid())
      AND EXISTS (
        SELECT 1
        FROM public.issues AS i
        WHERE i.id = issue_events.issue_id
          AND (
            (
              public.current_user_role() = 'student'::public.user_role
              AND i.reporter_id = (SELECT auth.uid())
            )
            OR (
              public.current_user_role() = 'department_staff'::public.user_role
              AND i.department_id IS NOT NULL
              AND i.department_id = public.current_user_department_id()
            )
          )
      )
    )
  );

-- Prevent any UPDATE or direct DELETE on public.issue_events while permitting parent cascade deletes.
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

REVOKE ALL ON FUNCTION public.prevent_issue_events_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_prevent_issue_events_mutation ON public.issue_events;
CREATE TRIGGER trg_prevent_issue_events_mutation
  BEFORE UPDATE OR DELETE ON public.issue_events
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_issue_events_mutation();

-- ----------------------------------------------------------------------------
-- 3. Exact 1:1 Event-to-Audit Correlation on public.issue_updates
-- ----------------------------------------------------------------------------

ALTER TABLE public.issue_updates
  ADD COLUMN IF NOT EXISTS issue_event_id uuid
  REFERENCES public.issue_events (id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_issue_updates_issue_event_id
  ON public.issue_updates (issue_event_id)
  WHERE issue_event_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. Durable Notification Outbox (public.notification_outbox)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.issue_events (id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  notification_type public.notification_type NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) > 0),
  message text NOT NULL CHECK (char_length(btrim(message)) > 0),
  event_key text NOT NULL CHECK (char_length(btrim(event_key)) > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_error_code text,
  last_attempted_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT uq_notification_outbox_event_recipient UNIQUE (event_id, recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_notification_outbox_undelivered
  ON public.notification_outbox (status, created_at ASC)
  WHERE status <> 'delivered';

CREATE INDEX IF NOT EXISTS idx_notification_outbox_recipient_undelivered
  ON public.notification_outbox (recipient_id, created_at ASC)
  WHERE status <> 'delivered';

-- Completely isolate table privileges from PUBLIC, anon, authenticated, and service_role.
REVOKE ALL ON TABLE public.notification_outbox
  FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 5. Internal Status Formatter & Synchronous Event/Outbox Capture Trigger
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.format_issue_status_label(p_status public.issue_status)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT CASE p_status
    WHEN 'submitted'::public.issue_status THEN 'Submitted'
    WHEN 'under_review'::public.issue_status THEN 'Under Review'
    WHEN 'assigned'::public.issue_status THEN 'Assigned'
    WHEN 'in_progress'::public.issue_status THEN 'In Progress'
    WHEN 'resolved'::public.issue_status THEN 'Resolved'
    WHEN 'rejected'::public.issue_status THEN 'Rejected'
  END;
$$;

REVOKE ALL ON FUNCTION public.format_issue_status_label(public.issue_status)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.capture_issue_workflow_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_role public.user_role;
  v_submit_event_id uuid;
  v_assign_event_id uuid;
  v_status_event_id uuid;
  v_assign_kind text;
  v_status_kind text;
  v_dept_name text;
  v_notif_title text;
  v_notif_message text;
  v_notif_type public.notification_type;
  v_staff_title text;
  v_staff_message text;
  v_prev_label text;
  v_new_label text;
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

  -- A. Initial Complaint Submission Event + Outbox Targets
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.issue_events (
      issue_id,
      event_kind,
      actor_id,
      actor_role_at_event,
      ticket_number,
      target_reporter_id,
      new_department_id,
      new_status
    ) VALUES (
      NEW.id,
      'submitted',
      v_actor_id,
      v_actor_role,
      NEW.ticket_number,
      NEW.reporter_id,
      NEW.department_id,
      NEW.status
    )
    RETURNING id INTO v_submit_event_id;

    PERFORM pg_catalog.set_config(
      'campuspulse.last_submitted_event_id',
      v_submit_event_id::text,
      true
    );

    INSERT INTO public.notification_outbox (
      event_id,
      recipient_id,
      notification_type,
      title,
      message,
      event_key
    ) VALUES (
      v_submit_event_id,
      NEW.reporter_id,
      'issue_submitted'::public.notification_type,
      'Complaint Submitted (' || NEW.ticket_number || ')',
      'Your complaint ' || NEW.ticket_number || ' has been submitted and queued for review.',
      'issue_submitted:' || v_submit_event_id::text
    );

    -- If created pre-assigned (department_id already non-null, e.g., admin insert),
    -- snapshot the initial assignment event and staff recipients atomically as well.
    IF NEW.department_id IS NOT NULL THEN
      SELECT d.name
      INTO v_dept_name
      FROM public.departments AS d
      WHERE d.id = NEW.department_id
      LIMIT 1;

      v_dept_name := COALESCE(v_dept_name, 'Assigned Department');

      INSERT INTO public.issue_events (
        issue_id,
        event_kind,
        actor_id,
        actor_role_at_event,
        ticket_number,
        target_reporter_id,
        previous_department_id,
        new_department_id,
        new_status
      ) VALUES (
        NEW.id,
        'assigned',
        v_actor_id,
        v_actor_role,
        NEW.ticket_number,
        NEW.reporter_id,
        NULL,
        NEW.department_id,
        NEW.status
      )
      RETURNING id INTO v_assign_event_id;

      PERFORM pg_catalog.set_config(
        'campuspulse.last_assign_event_id',
        v_assign_event_id::text,
        true
      );

      INSERT INTO public.notification_outbox (
        event_id, recipient_id, notification_type, title, message, event_key
      ) VALUES (
        v_assign_event_id,
        NEW.reporter_id,
        'issue_assigned'::public.notification_type,
        'Department Assigned (' || NEW.ticket_number || ')',
        'Your complaint ' || NEW.ticket_number || ' has been assigned to ' || v_dept_name || '.',
        'issue_assigned_reporter:' || v_assign_event_id::text
      );

      INSERT INTO public.notification_outbox (
        event_id, recipient_id, notification_type, title, message, event_key
      )
      SELECT
        v_assign_event_id,
        p.id,
        'issue_assigned'::public.notification_type,
        'New Department Assignment (' || NEW.ticket_number || ')',
        'Ticket ' || NEW.ticket_number || ' has been assigned to ' || v_dept_name || ' for review.',
        'issue_assigned_staff:' || v_assign_event_id::text
      FROM public.profiles AS p
      WHERE p.role = 'department_staff'::public.user_role
        AND p.department_id = NEW.department_id
        AND p.id <> NEW.reporter_id
      ON CONFLICT (event_id, recipient_id) DO NOTHING;
    END IF;

    RETURN NEW;
  END IF;

  -- B. Updates on public.issues (Assignment / Reassignment + Status Transitions)
  IF TG_OP = 'UPDATE' THEN
    IF NEW.department_id IS DISTINCT FROM OLD.department_id
       AND NEW.department_id IS NOT NULL THEN
      v_assign_kind := CASE WHEN OLD.department_id IS NULL THEN 'assigned' ELSE 'reassigned' END;

      SELECT d.name
      INTO v_dept_name
      FROM public.departments AS d
      WHERE d.id = NEW.department_id
      LIMIT 1;

      v_dept_name := COALESCE(v_dept_name, 'Assigned Department');

      INSERT INTO public.issue_events (
        issue_id,
        event_kind,
        actor_id,
        actor_role_at_event,
        ticket_number,
        target_reporter_id,
        previous_department_id,
        new_department_id,
        previous_status,
        new_status
      ) VALUES (
        NEW.id,
        v_assign_kind,
        v_actor_id,
        v_actor_role,
        NEW.ticket_number,
        NEW.reporter_id,
        OLD.department_id,
        NEW.department_id,
        OLD.status,
        NEW.status
      )
      RETURNING id INTO v_assign_event_id;

      PERFORM pg_catalog.set_config(
        'campuspulse.last_assign_event_id',
        v_assign_event_id::text,
        true
      );

      v_notif_title := CASE
        WHEN v_assign_kind = 'reassigned'
          THEN 'Complaint Reassigned (' || NEW.ticket_number || ')'
        ELSE 'Department Assigned (' || NEW.ticket_number || ')'
      END;
      v_notif_message := 'Your complaint ' || NEW.ticket_number || ' has been assigned to ' || v_dept_name || '.';

      INSERT INTO public.notification_outbox (
        event_id, recipient_id, notification_type, title, message, event_key
      ) VALUES (
        v_assign_event_id,
        NEW.reporter_id,
        'issue_assigned'::public.notification_type,
        v_notif_title,
        v_notif_message,
        'issue_assigned_reporter:' || v_assign_event_id::text
      );

      v_staff_title := CASE
        WHEN v_assign_kind = 'reassigned'
          THEN 'Ticket Reassigned to Department (' || NEW.ticket_number || ')'
        ELSE 'New Department Assignment (' || NEW.ticket_number || ')'
      END;
      v_staff_message := 'Complaint ' || NEW.ticket_number || ' has been assigned to ' || v_dept_name || ' for review and resolution.';

      -- Snapshot active staff recipients in the newly assigned department at commit time.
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
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      v_status_kind := CASE
        WHEN NEW.status = 'resolved'::public.issue_status THEN 'resolved'
        WHEN NEW.status = 'rejected'::public.issue_status THEN 'rejected'
        ELSE 'status_changed'
      END;

      INSERT INTO public.issue_events (
        issue_id,
        event_kind,
        actor_id,
        actor_role_at_event,
        ticket_number,
        target_reporter_id,
        previous_department_id,
        new_department_id,
        previous_status,
        new_status
      ) VALUES (
        NEW.id,
        v_status_kind,
        v_actor_id,
        v_actor_role,
        NEW.ticket_number,
        NEW.reporter_id,
        OLD.department_id,
        NEW.department_id,
        OLD.status,
        NEW.status
      )
      RETURNING id INTO v_status_event_id;

      PERFORM pg_catalog.set_config(
        'campuspulse.last_status_event_id',
        v_status_event_id::text,
        true
      );

      v_prev_label := public.format_issue_status_label(OLD.status);
      v_new_label := public.format_issue_status_label(NEW.status);

      IF v_status_kind = 'resolved' THEN
        v_notif_type := 'issue_resolved'::public.notification_type;
        v_notif_title := 'Complaint Resolved (' || NEW.ticket_number || ')';
        v_notif_message := 'Your complaint ' || NEW.ticket_number || ' has been marked as Resolved.';
      ELSIF v_status_kind = 'rejected' THEN
        v_notif_type := 'status_changed'::public.notification_type;
        v_notif_title := 'Complaint Rejected (' || NEW.ticket_number || ')';
        v_notif_message := 'Your complaint ' || NEW.ticket_number || ' has been marked as Rejected.';
      ELSE
        v_notif_type := 'status_changed'::public.notification_type;
        v_notif_title := 'Complaint Status Updated (' || NEW.ticket_number || ')';
        v_notif_message := 'Your complaint ' || NEW.ticket_number || ' moved from ' || v_prev_label || ' to ' || v_new_label || '.';
      END IF;

      INSERT INTO public.notification_outbox (
        event_id, recipient_id, notification_type, title, message, event_key
      ) VALUES (
        v_status_event_id,
        NEW.reporter_id,
        v_notif_type,
        v_notif_title,
        v_notif_message,
        v_status_kind || ':' || v_status_event_id::text
      );
    END IF;
  END IF;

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

-- ----------------------------------------------------------------------------
-- 6. Atomic Workflow RPCs
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.assign_issue_department_atomic(
  p_issue_id uuid,
  p_department_id uuid
)
RETURNS TABLE (
  outcome text,
  issue_id uuid,
  ticket_number text,
  department_id uuid,
  department_name text,
  department_code text,
  status public.issue_status,
  priority public.issue_priority,
  reassigned boolean,
  event_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_role public.user_role;
  v_dept public.departments%ROWTYPE;
  v_issue public.issues%ROWTYPE;
  v_reassigned boolean := false;
  v_event_id uuid;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role
  INTO v_caller_role
  FROM public.profiles AS p
  WHERE p.id = v_caller_id
  LIMIT 1;

  IF v_caller_role IS DISTINCT FROM 'admin'::public.user_role THEN
    RAISE EXCEPTION 'Only campus administrators may assign departments.'
      USING ERRCODE = '42501';
  END IF;

  IF p_issue_id IS NULL OR p_department_id IS NULL THEN
    RAISE EXCEPTION 'Issue and department identifiers are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT d.*
  INTO v_dept
  FROM public.departments AS d
  WHERE d.id = p_department_id
  LIMIT 1;

  IF NOT FOUND OR v_dept.is_active IS DISTINCT FROM true THEN
    RETURN QUERY SELECT
      'invalid_department'::text,
      p_issue_id,
      NULL::text,
      p_department_id,
      NULL::text,
      NULL::text,
      NULL::public.issue_status,
      NULL::public.issue_priority,
      false,
      NULL::uuid;
    RETURN;
  END IF;

  SELECT i.*
  INTO v_issue
  FROM public.issues AS i
  WHERE i.id = p_issue_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'not_found'::text,
      p_issue_id,
      NULL::text,
      p_department_id,
      NULL::text,
      NULL::text,
      NULL::public.issue_status,
      NULL::public.issue_priority,
      false,
      NULL::uuid;
    RETURN;
  END IF;

  IF v_issue.department_id IS NOT DISTINCT FROM v_dept.id THEN
    RETURN QUERY SELECT
      'unchanged'::text,
      v_issue.id,
      v_issue.ticket_number,
      v_dept.id,
      v_dept.name,
      v_dept.code,
      v_issue.status,
      v_issue.priority,
      (v_issue.department_id IS NOT NULL),
      NULL::uuid;
    RETURN;
  END IF;

  v_reassigned := (v_issue.department_id IS NOT NULL);

  PERFORM pg_catalog.set_config('campuspulse.last_assign_event_id', '', true);

  UPDATE public.issues AS i
  SET department_id = v_dept.id
  WHERE i.id = v_issue.id;

  v_event_id := NULLIF(
    pg_catalog.current_setting('campuspulse.last_assign_event_id', true),
    ''
  )::uuid;

  IF v_event_id IS NULL THEN
    RAISE EXCEPTION 'Department assignment event verification failed.'
      USING ERRCODE = '40001';
  END IF;

  RETURN QUERY SELECT
    'assigned'::text,
    v_issue.id,
    v_issue.ticket_number,
    v_dept.id,
    v_dept.name,
    v_dept.code,
    v_issue.status,
    v_issue.priority,
    v_reassigned,
    v_event_id;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_issue_department_atomic(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assign_issue_department_atomic(uuid, uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.transition_issue_status_atomic(
  p_issue_id uuid,
  p_expected_status public.issue_status,
  p_target_status public.issue_status,
  p_description text
)
RETURNS TABLE (
  outcome text,
  issue_id uuid,
  ticket_number text,
  department_id uuid,
  previous_status public.issue_status,
  new_status public.issue_status,
  priority public.issue_priority,
  resolved_at timestamptz,
  updated_at timestamptz,
  update_id uuid,
  update_created_at timestamptz,
  event_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_role public.user_role;
  v_caller_dept uuid;
  v_issue public.issues%ROWTYPE;
  v_note text;
  v_transition_allowed boolean := false;
  v_event_id uuid;
  v_resolved_at timestamptz;
  v_updated_at timestamptz;
  v_update_id uuid;
  v_update_created_at timestamptz;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role, p.department_id
  INTO v_caller_role, v_caller_dept
  FROM public.profiles AS p
  WHERE p.id = v_caller_id
  LIMIT 1;

  IF v_caller_role IS NULL
     OR v_caller_role NOT IN ('admin'::public.user_role, 'department_staff'::public.user_role) THEN
    RAISE EXCEPTION 'Only authorized department staff or administrators may update complaint status.'
      USING ERRCODE = '42501';
  END IF;

  IF v_caller_role = 'department_staff'::public.user_role AND v_caller_dept IS NULL THEN
    RAISE EXCEPTION 'Assigned department required before updating complaint status.'
      USING ERRCODE = '42501';
  END IF;

  IF p_issue_id IS NULL OR p_expected_status IS NULL OR p_target_status IS NULL THEN
    RAISE EXCEPTION 'Issue and workflow status parameters are required.'
      USING ERRCODE = '22023';
  END IF;

  v_note := pg_catalog.btrim(COALESCE(p_description, ''));
  IF pg_catalog.char_length(v_note) = 0 OR pg_catalog.char_length(v_note) > 2000 THEN
    RAISE EXCEPTION 'A valid status explanation between 1 and 2000 characters is required.'
      USING ERRCODE = '23514';
  END IF;

  IF p_target_status IN ('resolved'::public.issue_status, 'rejected'::public.issue_status)
     AND pg_catalog.char_length(v_note) < 10 THEN
    RAISE EXCEPTION 'Resolution and rejection explanations require at least 10 characters.'
      USING ERRCODE = '23514';
  END IF;

  SELECT i.*
  INTO v_issue
  FROM public.issues AS i
  WHERE i.id = p_issue_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'not_found'::text,
      p_issue_id,
      NULL::text,
      NULL::uuid,
      NULL::public.issue_status,
      NULL::public.issue_status,
      NULL::public.issue_priority,
      NULL::timestamptz,
      NULL::timestamptz,
      NULL::uuid,
      NULL::timestamptz,
      NULL::uuid;
    RETURN;
  END IF;

  IF v_caller_role = 'department_staff'::public.user_role
     AND (v_issue.department_id IS NULL OR v_issue.department_id IS DISTINCT FROM v_caller_dept) THEN
    RAISE EXCEPTION 'You are not authorized to update complaints outside your assigned department.'
      USING ERRCODE = '42501';
  END IF;

  IF v_issue.status IS DISTINCT FROM p_expected_status THEN
    RETURN QUERY SELECT
      'status_conflict'::text,
      v_issue.id,
      v_issue.ticket_number,
      v_issue.department_id,
      v_issue.status,
      p_target_status,
      v_issue.priority,
      v_issue.resolved_at,
      v_issue.updated_at,
      NULL::uuid,
      NULL::timestamptz,
      NULL::uuid;
    RETURN;
  END IF;

  v_transition_allowed := CASE v_issue.status
    WHEN 'submitted'::public.issue_status THEN
      p_target_status IN ('under_review'::public.issue_status, 'assigned'::public.issue_status, 'rejected'::public.issue_status)
    WHEN 'under_review'::public.issue_status THEN
      p_target_status IN ('assigned'::public.issue_status, 'in_progress'::public.issue_status, 'rejected'::public.issue_status)
    WHEN 'assigned'::public.issue_status THEN
      p_target_status IN ('in_progress'::public.issue_status, 'rejected'::public.issue_status)
    WHEN 'in_progress'::public.issue_status THEN
      p_target_status IN ('resolved'::public.issue_status, 'rejected'::public.issue_status)
    ELSE false
  END;

  IF p_target_status = 'assigned'::public.issue_status AND v_issue.department_id IS NULL THEN
    v_transition_allowed := false;
  END IF;

  IF NOT v_transition_allowed THEN
    RETURN QUERY SELECT
      'invalid_transition'::text,
      v_issue.id,
      v_issue.ticket_number,
      v_issue.department_id,
      v_issue.status,
      p_target_status,
      v_issue.priority,
      v_issue.resolved_at,
      v_issue.updated_at,
      NULL::uuid,
      NULL::timestamptz,
      NULL::uuid;
    RETURN;
  END IF;

  PERFORM pg_catalog.set_config('campuspulse.last_status_event_id', '', true);

  UPDATE public.issues AS i
  SET
    status = p_target_status,
    resolved_at = CASE
      WHEN p_target_status = 'resolved'::public.issue_status
        THEN COALESCE(i.resolved_at, pg_catalog.now())
      ELSE i.resolved_at
    END
  WHERE i.id = v_issue.id
    AND i.status = p_expected_status
  RETURNING i.resolved_at, i.updated_at
  INTO v_resolved_at, v_updated_at;

  v_event_id := NULLIF(
    pg_catalog.current_setting('campuspulse.last_status_event_id', true),
    ''
  )::uuid;

  IF v_event_id IS NULL THEN
    RAISE EXCEPTION 'Workflow status event capture failed.'
      USING ERRCODE = '40001';
  END IF;

  INSERT INTO public.issue_updates (
    issue_id,
    actor_id,
    previous_status,
    new_status,
    description,
    issue_event_id
  ) VALUES (
    v_issue.id,
    v_caller_id,
    v_issue.status,
    p_target_status,
    v_note,
    v_event_id
  )
  RETURNING id, created_at
  INTO v_update_id, v_update_created_at;

  RETURN QUERY SELECT
    'updated'::text,
    v_issue.id,
    v_issue.ticket_number,
    v_issue.department_id,
    v_issue.status,
    p_target_status,
    v_issue.priority,
    v_resolved_at,
    v_updated_at,
    v_update_id,
    v_update_created_at,
    v_event_id;
END;
$$;

REVOKE ALL ON FUNCTION public.transition_issue_status_atomic(uuid, public.issue_status, public.issue_status, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transition_issue_status_atomic(uuid, public.issue_status, public.issue_status, text)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Internal Delivery Helper, Event Dispatcher, Admin Retry & Self-Sync
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._deliver_locked_outbox_row(
  p_outbox public.notification_outbox,
  p_issue_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  BEGIN
    INSERT INTO public.notifications (
      user_id,
      issue_id,
      title,
      message,
      type,
      event_key
    ) VALUES (
      p_outbox.recipient_id,
      p_issue_id,
      p_outbox.title,
      p_outbox.message,
      p_outbox.notification_type,
      p_outbox.event_key
    )
    ON CONFLICT (user_id, event_key) WHERE event_key IS NOT NULL DO NOTHING;

    UPDATE public.notification_outbox
    SET
      status = 'delivered',
      attempt_count = attempt_count + 1,
      last_error_code = NULL,
      last_attempted_at = pg_catalog.now(),
      delivered_at = pg_catalog.now()
    WHERE id = p_outbox.id;

    RETURN true;
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.notification_outbox
    SET
      status = 'failed',
      attempt_count = attempt_count + 1,
      last_error_code = SQLSTATE,
      last_attempted_at = pg_catalog.now()
    WHERE id = p_outbox.id;

    RETURN false;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public._deliver_locked_outbox_row(public.notification_outbox, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.dispatch_complaint_notifications(
  p_event_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_role public.user_role;
  v_event public.issue_events%ROWTYPE;
  v_outbox public.notification_outbox%ROWTYPE;
  v_delivered integer := 0;
BEGIN
  IF v_caller_id IS NULL OR p_event_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized notification dispatch request.'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.role
  INTO v_caller_role
  FROM public.profiles AS p
  WHERE p.id = v_caller_id
  LIMIT 1;

  SELECT e.*
  INTO v_event
  FROM public.issue_events AS e
  WHERE e.id = p_event_id
  LIMIT 1;

  IF NOT FOUND OR v_caller_role IS NULL THEN
    RAISE EXCEPTION 'Unauthorized notification dispatch request.'
      USING ERRCODE = '42501';
  END IF;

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

  FOR v_outbox IN
    SELECT o.*
    FROM public.notification_outbox AS o
    WHERE o.event_id = v_event.id
      AND o.status <> 'delivered'
    ORDER BY o.created_at ASC, o.id ASC
    FOR UPDATE OF o SKIP LOCKED
  LOOP
    IF public._deliver_locked_outbox_row(v_outbox, v_event.issue_id) THEN
      v_delivered := v_delivered + 1;
    END IF;
  END LOOP;

  RETURN v_delivered;
END;
$$;

REVOKE ALL ON FUNCTION public.dispatch_complaint_notifications(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.dispatch_complaint_notifications(uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.retry_pending_complaint_notifications(
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  processed_count integer,
  delivered_count integer,
  failed_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_role public.user_role;
  v_bound_limit integer;
  v_outbox public.notification_outbox%ROWTYPE;
  v_issue_id uuid;
  v_event_kind text;
  v_actor_id uuid;
  v_prev_status public.issue_status;
  v_new_status public.issue_status;
  v_processed integer := 0;
  v_delivered integer := 0;
  v_failed integer := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role
  INTO v_caller_role
  FROM public.profiles AS p
  WHERE p.id = v_caller_id
  LIMIT 1;

  IF v_caller_role IS DISTINCT FROM 'admin'::public.user_role THEN
    RAISE EXCEPTION 'Only campus administrators may retry pending notification deliveries.'
      USING ERRCODE = '42501';
  END IF;

  v_bound_limit := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);

  FOR v_outbox IN
    SELECT o.*
    FROM public.notification_outbox AS o
    WHERE o.status <> 'delivered'
    ORDER BY o.created_at ASC, o.id ASC
    LIMIT v_bound_limit
    FOR UPDATE OF o SKIP LOCKED
  LOOP
    SELECT e.issue_id, e.event_kind, e.actor_id, e.previous_status, e.new_status
    INTO v_issue_id, v_event_kind, v_actor_id, v_prev_status, v_new_status
    FROM public.issue_events AS e
    WHERE e.id = v_outbox.event_id;

    IF v_issue_id IS NULL THEN
      CONTINUE;
    END IF;

    IF v_event_kind IN ('status_changed', 'resolved', 'rejected') THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.issue_updates AS iu
        WHERE iu.issue_event_id = v_outbox.event_id
          AND iu.issue_id = v_issue_id
          AND iu.actor_id = v_actor_id
          AND iu.previous_status = v_prev_status
          AND iu.new_status = v_new_status
      ) THEN
        CONTINUE;
      END IF;
    END IF;

    v_processed := v_processed + 1;
    IF public._deliver_locked_outbox_row(v_outbox, v_issue_id) THEN
      v_delivered := v_delivered + 1;
    ELSE
      v_failed := v_failed + 1;
    END IF;
  END LOOP;

  RETURN QUERY SELECT v_processed, v_delivered, v_failed;
END;
$$;

REVOKE ALL ON FUNCTION public.retry_pending_complaint_notifications(integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.retry_pending_complaint_notifications(integer)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.get_notification_outbox_summary()
RETURNS TABLE (
  pending_count integer,
  failed_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_role public.user_role;
  v_pending integer := 0;
  v_failed integer := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role
  INTO v_caller_role
  FROM public.profiles AS p
  WHERE p.id = v_caller_id
  LIMIT 1;

  IF v_caller_role IS DISTINCT FROM 'admin'::public.user_role THEN
    RAISE EXCEPTION 'Only campus administrators may inspect aggregate outbox counts.'
      USING ERRCODE = '42501';
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE o.status = 'pending')::integer,
    COUNT(*) FILTER (WHERE o.status = 'failed')::integer
  INTO v_pending, v_failed
  FROM public.notification_outbox AS o
  WHERE o.status <> 'delivered';

  RETURN QUERY SELECT COALESCE(v_pending, 0), COALESCE(v_failed, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.get_notification_outbox_summary()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_notification_outbox_summary()
  TO authenticated;

CREATE OR REPLACE FUNCTION public.sync_my_pending_notifications(
  p_limit integer DEFAULT 20
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_exists boolean := false;
  v_bound_limit integer;
  v_outbox public.notification_outbox%ROWTYPE;
  v_issue_id uuid;
  v_event_kind text;
  v_actor_id uuid;
  v_prev_status public.issue_status;
  v_new_status public.issue_status;
  v_delivered integer := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = v_caller_id
  )
  INTO v_caller_exists;

  IF NOT v_caller_exists THEN
    RAISE EXCEPTION 'Verified user profile required.' USING ERRCODE = '42501';
  END IF;

  v_bound_limit := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);

  FOR v_outbox IN
    SELECT o.*
    FROM public.notification_outbox AS o
    WHERE o.recipient_id = v_caller_id
      AND o.status <> 'delivered'
    ORDER BY o.created_at ASC, o.id ASC
    LIMIT v_bound_limit
    FOR UPDATE OF o SKIP LOCKED
  LOOP
    SELECT e.issue_id, e.event_kind, e.actor_id, e.previous_status, e.new_status
    INTO v_issue_id, v_event_kind, v_actor_id, v_prev_status, v_new_status
    FROM public.issue_events AS e
    WHERE e.id = v_outbox.event_id;

    IF v_issue_id IS NULL THEN
      CONTINUE;
    END IF;

    IF v_event_kind IN ('status_changed', 'resolved', 'rejected') THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.issue_updates AS iu
        WHERE iu.issue_event_id = v_outbox.event_id
          AND iu.issue_id = v_issue_id
          AND iu.actor_id = v_actor_id
          AND iu.previous_status = v_prev_status
          AND iu.new_status = v_new_status
      ) THEN
        CONTINUE;
      END IF;
    END IF;

    IF public._deliver_locked_outbox_row(v_outbox, v_issue_id) THEN
      v_delivered := v_delivered + 1;
    END IF;
  END LOOP;

  RETURN v_delivered;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_my_pending_notifications(integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_my_pending_notifications(integer)
  TO authenticated;
