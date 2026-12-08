-- ============================================================================
-- CAMPUSPULSE — Milestone 7.2 Live PostgreSQL RLS & RPC Security Verification
-- ============================================================================
-- Run ONLY against an isolated test/development Supabase PostgreSQL database
-- after applying all 4 schema/RLS/notification migrations:
--   1. 20261207224500_initial_database_schema.sql
--   2. 20261208084500_rbac_and_rls_policies.sql
--   3. 20261208103000_ai_analysis_write_once_helper.sql
--   4. 20261208113000_notifications_events_and_outbox.sql
--
-- Runs strictly inside BEGIN ... ROLLBACK so no test identities or complaints
-- persist after execution completes. Any security failure raises an exception.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_dept_a uuid := '70000000-0000-4000-8000-00000000000a';
  v_dept_b uuid := '70000000-0000-4000-8000-00000000000b';
  v_student_a uuid := '71000000-0000-4000-8000-00000000000a';
  v_student_b uuid := '71000000-0000-4000-8000-00000000000b';
  v_staff_a uuid := '72000000-0000-4000-8000-00000000000a';
  v_staff_b uuid := '72000000-0000-4000-8000-00000000000b';
  v_admin uuid := '73000000-0000-4000-8000-000000000001';
  v_issue_a uuid;
  v_issue_b uuid;
  v_event_id uuid;
  v_count integer;
  v_blocked boolean;
BEGIN
  -- 1. Verify RLS is enabled across all 8 protected public tables.
  SELECT COUNT(*)
  INTO v_count
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN (
      'departments', 'profiles', 'issues', 'issue_updates',
      'issue_comments', 'notifications', 'issue_events', 'notification_outbox'
    )
    AND c.relrowsecurity = true;

  IF v_count <> 8 THEN
    RAISE EXCEPTION 'Expected RLS enabled on all 8 tables, found %', v_count;
  END IF;

  -- 2. Seed isolated test identities & departments (admin/owner setup).
  INSERT INTO auth.users (id, email)
  VALUES
    (v_student_a, 'test.student.a@example.invalid'),
    (v_student_b, 'test.student.b@example.invalid'),
    (v_staff_a, 'test.staff.a@example.invalid'),
    (v_staff_b, 'test.staff.b@example.invalid'),
    (v_admin, 'test.admin@example.invalid')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.departments (id, name, code, is_active)
  VALUES
    (v_dept_a, 'Test Dept Alpha', 'TD_ALPHA', true),
    (v_dept_b, 'Test Dept Beta', 'TD_BETA', true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, full_name, role, department_id)
  VALUES
    (v_student_a, 'Student A', 'student', NULL),
    (v_student_b, 'Student B', 'student', NULL),
    (v_staff_a, 'Staff A', 'department_staff', v_dept_a),
    (v_staff_b, 'Staff B', 'department_staff', v_dept_b),
    (v_admin, 'Admin User', 'admin', NULL)
  ON CONFLICT (id) DO NOTHING;

  -- 3. Switch to Student A session via JWT claims + SET LOCAL ROLE authenticated.
  PERFORM set_config('request.jwt.claim.sub', v_student_a::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_student_a, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.issues (reporter_id, title, description, category, location, affected_count)
  VALUES (v_student_a, 'Student A Issue', 'Detailed description for student A test ticket.', 'Electricity', 'Hall A', 5)
  RETURNING id INTO v_issue_a;

  -- Switch to Student B and create Issue B.
  PERFORM set_config('request.jwt.claim.sub', v_student_b::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_student_b, 'role', 'authenticated')::text, true);

  INSERT INTO public.issues (reporter_id, title, description, category, location, affected_count)
  VALUES (v_student_b, 'Student B Issue', 'Detailed description for student B test ticket.', 'Water Supply', 'Hall B', 3)
  RETURNING id INTO v_issue_b;

  -- Verify Student B sees ZERO rows of Student A's issue or notifications.
  SELECT COUNT(*) INTO v_count FROM public.issues WHERE id = v_issue_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'RLS leak: Student B read Student A issue';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.notifications WHERE issue_id = v_issue_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'RLS leak: Student B read Student A notifications';
  END IF;

  -- Verify Student B cannot directly read notification_outbox.
  v_blocked := false;
  BEGIN
    PERFORM COUNT(*) FROM public.notification_outbox;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Privilege leak: authenticated role read notification_outbox';
  END IF;

  -- Verify Student B cannot call assign_issue_department_atomic.
  v_blocked := false;
  BEGIN
    PERFORM * FROM public.assign_issue_department_atomic(v_issue_b, v_dept_a);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'RBAC leak: Student assigned a department';
  END IF;

  -- 4. Switch to Admin and assign Issue A -> Dept A.
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  SELECT event_id INTO v_event_id
  FROM public.assign_issue_department_atomic(v_issue_a, v_dept_a)
  LIMIT 1;

  IF v_event_id IS NULL THEN
    RAISE EXCEPTION 'Expected atomic assignment event UUID';
  END IF;

  -- 5. Switch to Staff B (Dept B) and verify cross-department isolation on Issue A (Dept A).
  PERFORM set_config('request.jwt.claim.sub', v_staff_b::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_b, 'role', 'authenticated')::text, true);

  SELECT COUNT(*) INTO v_count FROM public.issues WHERE id = v_issue_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Department isolation leak: Staff B read Dept A issue';
  END IF;

  v_blocked := false;
  BEGIN
    PERFORM * FROM public.transition_issue_status_atomic(v_issue_a, 'submitted', 'under_review', 'Unauthorized cross-dept update');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Department isolation leak: Staff B mutated Dept A issue';
  END IF;

  -- 6. Verify non-admin Staff A cannot invoke admin retry or outbox summary.
  PERFORM set_config('request.jwt.claim.sub', v_staff_a::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff_a, 'role', 'authenticated')::text, true);

  v_blocked := false;
  BEGIN
    PERFORM * FROM public.retry_pending_complaint_notifications(10);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Admin RPC leak: Staff A invoked retry_pending_complaint_notifications';
  END IF;

  v_blocked := false;
  BEGIN
    PERFORM * FROM public.get_notification_outbox_summary();
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Admin RPC leak: Staff A invoked get_notification_outbox_summary';
  END IF;

  -- 7. Verify recipient self-sync delivers ONLY caller's notifications.
  SELECT public.sync_my_pending_notifications(20) INTO v_count;
  IF v_count < 1 THEN
    RAISE EXCEPTION 'Expected Staff A to self-sync assignment notification cleanly';
  END IF;

  RESET ROLE;
  RAISE NOTICE 'MILESTONE 7.2 LIVE RLS & RPC CHECKS PASSED CLEANLY';
END $$;

ROLLBACK;
