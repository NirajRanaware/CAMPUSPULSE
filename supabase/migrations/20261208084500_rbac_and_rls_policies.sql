-- ============================================================================
-- CAMPUSPULSE — Milestone 3.4 Role-Based Access Control (RBAC) & Row Level Security (RLS)
-- ============================================================================
-- Purpose:
--   Enforces defense-in-depth authorization directly inside PostgreSQL across
--   all six core CAMPUSPULSE tables:
--     1. public.departments
--     2. public.profiles
--     3. public.issues
--     4. public.issue_updates
--     5. public.issue_comments
--     6. public.notifications
--
-- Security Model:
--   - Least-privilege REVOKE/GRANT rules deny all access to PUBLIC and anon,
--     and grant strictly minimal table/column/sequence privileges to authenticated.
--   - Zero-argument SECURITY DEFINER helpers resolve the caller's persisted role
--     and department_id via auth.uid() without triggering recursive RLS (42P17).
--   - BEFORE UPDATE triggers lock immutable identity, ownership, assignment,
--     and audit fields so direct Supabase PostgREST calls cannot bypass checks.
--   - Append-only audit semantics forbid UPDATE and DELETE on issue_updates.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Current-User Security-Definer Helpers (Anti-Recursion & Least-Privilege)
-- ----------------------------------------------------------------------------
-- Why SECURITY DEFINER is required:
--   RLS policies on public.profiles (and downstream tables referencing roles)
--   cannot safely subquery public.profiles under caller RLS without risking
--   infinite recursion (PostgreSQL error 42P17).
--
-- Ownership & Hardening:
--   - Executed with the migration owner's privileges (postgres / supabase_admin),
--     bypassing recursive RLS solely to read the caller's own row.
--   - Fixed search_path = pg_catalog, public blocks search-path shadowing.
--   - Zero parameters ensure callers cannot enumerate arbitrary user IDs.
--   - Returns NULL safely when auth.uid() is NULL or no profile row exists,
--     causing all downstream role/department RLS checks to fail closed.

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT p.role
  FROM public.profiles AS p
  WHERE p.id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_department_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT p.department_id
  FROM public.profiles AS p
  WHERE p.id = auth.uid()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.current_user_department_id() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_department_id() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. BEFORE UPDATE Immutability Guard Triggers
-- ----------------------------------------------------------------------------
-- PostgreSQL WITH CHECK expressions evaluate the candidate NEW row only and
-- cannot compare NEW vs OLD column values across non-key fields cleanly without
-- trigger guards or restrictive column privileges. These triggers work together
-- with RLS and column-level GRANTs to prevent horizontal/vertical escalation.

-- SECURITY INVOKER is mandatory here so current_user reflects the actual
-- calling role (authenticated vs service_role vs postgres). Granting EXECUTE to
-- both authenticated and service_role ensures service_role DML invokes
-- BEFORE UPDATE triggers cleanly without 42501 permission failures.
CREATE OR REPLACE FUNCTION public.is_trusted_db_actor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
  SELECT
    current_user IN ('postgres', 'supabase_admin', 'service_role')
    OR public.current_user_role() = 'admin';
$$;

REVOKE ALL ON FUNCTION public.is_trusted_db_actor() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_trusted_db_actor() TO authenticated, service_role;

-- 2A. Profiles privilege guard:
--     Non-admin authenticated users may update full_name only; id, role,
--     department_id, and created_at are strictly immutable to them.
CREATE OR REPLACE FUNCTION public.guard_profile_privilege_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF public.is_trusted_db_actor() THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Profile ID cannot be modified.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Only administrators may modify profile roles.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.department_id IS DISTINCT FROM OLD.department_id THEN
    RAISE EXCEPTION 'Only administrators may modify profile department assignments.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Profile creation timestamp cannot be modified.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_profiles_privilege_columns ON public.profiles;
CREATE TRIGGER guard_profiles_privilege_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_privilege_columns();

-- 2B. Issues immutability guard:
--     Students cannot update submitted issues (blocked by RLS + this trigger).
--     Department staff can update only approved triage/workflow columns
--     (status, priority, duplicate_of, resolved_at) on issues belonging to
--     their own department; cross-department reassignment is admin-only.
CREATE OR REPLACE FUNCTION public.guard_issue_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF public.is_trusted_db_actor() THEN
    RETURN NEW;
  END IF;

  IF public.current_user_role() IS DISTINCT FROM 'department_staff'
     OR OLD.department_id IS NULL
     OR OLD.department_id IS DISTINCT FROM public.current_user_department_id() THEN
    RAISE EXCEPTION 'Only authorized department staff or admins may update this issue.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.ticket_number IS DISTINCT FROM OLD.ticket_number
     OR NEW.reporter_id IS DISTINCT FROM OLD.reporter_id
     OR NEW.department_id IS DISTINCT FROM OLD.department_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.category IS DISTINCT FROM OLD.category
     OR NEW.location IS DISTINCT FROM OLD.location
     OR NEW.affected_count IS DISTINCT FROM OLD.affected_count
     OR NEW.ai_analysis IS DISTINCT FROM OLD.ai_analysis
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Department staff cannot modify ownership, content, department assignment, or AI fields.'
      USING ERRCODE = '42501';
  END IF;

  -- Restrict newly linked duplicate_of targets for department_staff to issues
  -- within their assigned department (preventing cross-department linking and
  -- foreign-key existence probing while preserving NULL, existing Admin/AI
  -- duplicate links, and full Admin/service_role cross-department linking).
  IF NEW.duplicate_of IS NOT NULL
     AND NEW.duplicate_of IS DISTINCT FROM OLD.duplicate_of THEN
    IF NEW.duplicate_of = NEW.id
       OR NOT EXISTS (
         SELECT 1
         FROM public.issues AS target
         WHERE target.id = NEW.duplicate_of
           AND target.department_id IS NOT NULL
           AND target.department_id = public.current_user_department_id()
       ) THEN
      RAISE EXCEPTION 'Department staff may only link duplicate_of to issues within their assigned department.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_issues_immutability ON public.issues;
CREATE TRIGGER guard_issues_immutability
  BEFORE UPDATE ON public.issues
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_issue_immutability();

-- 2C. Issue comment immutability guard:
--     Comment authors may update body only; id, issue_id, author_id, and
--     created_at are immutable.
CREATE OR REPLACE FUNCTION public.guard_issue_comment_immutability()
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
     OR NEW.issue_id IS DISTINCT FROM OLD.issue_id
     OR NEW.author_id IS DISTINCT FROM OLD.author_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Comment ownership, issue link, and timestamps cannot be modified.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_issue_comments_immutability ON public.issue_comments;
CREATE TRIGGER guard_issue_comments_immutability
  BEFORE UPDATE ON public.issue_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_issue_comment_immutability();

-- 2D. Notification immutability guard:
--     Notification recipients may modify read_at only.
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
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only notification read_at status may be updated.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_notifications_immutability ON public.notifications;
CREATE TRIGGER guard_notifications_immutability
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_notification_immutability();

REVOKE ALL ON FUNCTION
  public.guard_profile_privilege_columns(),
  public.guard_issue_immutability(),
  public.guard_issue_comment_immutability(),
  public.guard_notification_immutability()
FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Least-Privilege Database & Column Grants
-- ----------------------------------------------------------------------------
-- Revoke default schema privileges from PUBLIC, anon, and authenticated first,
-- then grant strictly minimal operations to authenticated. anon retains ZERO access.

REVOKE ALL ON TABLE
  public.departments,
  public.profiles,
  public.issues,
  public.issue_updates,
  public.issue_comments,
  public.notifications
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON SEQUENCE public.issue_ticket_number_seq
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.generate_issue_ticket_number()
FROM PUBLIC, anon, authenticated;

-- Sequence & ticket generation needed for student/admin issue INSERT defaults.
GRANT USAGE, SELECT ON SEQUENCE public.issue_ticket_number_seq TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_issue_ticket_number() TO authenticated;

-- departments: authenticated read scoped rows; mutations restricted to admin RLS
-- with generated id/created_at/updated_at excluded from client INSERT/UPDATE.
GRANT SELECT, DELETE ON TABLE public.departments TO authenticated;
GRANT INSERT (name, code, description, is_active) ON TABLE public.departments TO authenticated;
GRANT UPDATE (name, code, description, is_active) ON TABLE public.departments TO authenticated;

-- profiles: owner/admin SELECT; column-restricted INSERT & UPDATE protect
-- created_at, updated_at, id (on UPDATE), and non-admin role/department_id.
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT INSERT (id, full_name, role, department_id) ON TABLE public.profiles TO authenticated;
GRANT UPDATE (full_name, role, department_id) ON TABLE public.profiles TO authenticated;

-- issues: column-restricted INSERT protects DB-generated & workflow columns
-- (id, ticket_number, department_id, priority, status, duplicate_of,
-- ai_analysis, created_at, updated_at, resolved_at). Trusted pre-triaged
-- inserts use service_role.
GRANT SELECT, DELETE ON TABLE public.issues TO authenticated;
GRANT INSERT (
  reporter_id,
  title,
  description,
  category,
  location,
  affected_count
) ON TABLE public.issues TO authenticated;
GRANT UPDATE (
  department_id,
  title,
  description,
  category,
  location,
  priority,
  status,
  affected_count,
  duplicate_of,
  ai_analysis,
  resolved_at
) ON TABLE public.issues TO authenticated;

-- issue_updates: append-only audit log (no UPDATE or DELETE granted;
-- DB-generated id and created_at excluded from client INSERT).
GRANT SELECT ON TABLE public.issue_updates TO authenticated;
GRANT INSERT (
  issue_id,
  actor_id,
  previous_status,
  new_status,
  description
) ON TABLE public.issue_updates TO authenticated;

-- issue_comments: author INSERT restricted to content & link; UPDATE restricted
-- to body only; moderation DELETE gated to admin RLS.
GRANT SELECT, DELETE ON TABLE public.issue_comments TO authenticated;
GRANT INSERT (issue_id, author_id, body) ON TABLE public.issue_comments TO authenticated;
GRANT UPDATE (body) ON TABLE public.issue_comments TO authenticated;

-- notifications: recipient SELECT and read_at-only UPDATE (no client INSERT/DELETE).
GRANT SELECT ON TABLE public.notifications TO authenticated;
GRANT UPDATE (read_at) ON TABLE public.notifications TO authenticated;

-- Ensure service_role maintains server-side administrative privileges across
-- tables, ticket sequence, and helper functions.
GRANT ALL ON TABLE
  public.departments,
  public.profiles,
  public.issues,
  public.issue_updates,
  public.issue_comments,
  public.notifications
TO service_role;

GRANT USAGE, SELECT ON SEQUENCE public.issue_ticket_number_seq TO service_role;
GRANT EXECUTE ON FUNCTION public.generate_issue_ticket_number() TO service_role;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO service_role;
GRANT EXECUTE ON FUNCTION public.current_user_department_id() TO service_role;
GRANT EXECUTE ON FUNCTION public.is_trusted_db_actor() TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Enable Row Level Security (RLS) on All Six Tables
-- ----------------------------------------------------------------------------

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issue_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issue_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 5. Table Policies (Explicit, Operation-Specific, Fail-Closed)
-- ----------------------------------------------------------------------------

-- === A. public.departments ===
DROP POLICY IF EXISTS departments_select_authenticated ON public.departments;
CREATE POLICY departments_select_authenticated
  ON public.departments
  FOR SELECT
  TO authenticated
  USING (
    is_active = true
    OR id = public.current_user_department_id()
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS departments_insert_admin ON public.departments;
CREATE POLICY departments_insert_admin
  ON public.departments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS departments_update_admin ON public.departments;
CREATE POLICY departments_update_admin
  ON public.departments
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS departments_delete_admin ON public.departments;
CREATE POLICY departments_delete_admin
  ON public.departments
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
  );

-- === B. public.profiles ===
DROP POLICY IF EXISTS profiles_select_self_or_admin ON public.profiles;
CREATE POLICY profiles_select_self_or_admin
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS profiles_insert_student_self ON public.profiles;
CREATE POLICY profiles_insert_student_self
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    id = (SELECT auth.uid())
    AND role = 'student'
    AND department_id IS NULL
  );

DROP POLICY IF EXISTS profiles_insert_admin ON public.profiles;
CREATE POLICY profiles_insert_admin
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    id = (SELECT auth.uid())
  )
  WITH CHECK (
    id = (SELECT auth.uid())
    AND role = public.current_user_role()
    AND department_id IS NOT DISTINCT FROM public.current_user_department_id()
  );

DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;
CREATE POLICY profiles_update_admin
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
  );

-- === C. public.issues ===
DROP POLICY IF EXISTS issues_select_scoped ON public.issues;
CREATE POLICY issues_select_scoped
  ON public.issues
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'student'
      AND reporter_id = (SELECT auth.uid())
    )
    OR (
      public.current_user_role() = 'department_staff'
      AND department_id IS NOT NULL
      AND department_id = public.current_user_department_id()
    )
  );

DROP POLICY IF EXISTS issues_insert_student ON public.issues;
CREATE POLICY issues_insert_student
  ON public.issues
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'student'
    AND reporter_id = (SELECT auth.uid())
    AND status = 'submitted'
    AND priority = 'medium'
    AND department_id IS NULL
    AND duplicate_of IS NULL
    AND ai_analysis IS NULL
    AND resolved_at IS NULL
  );

DROP POLICY IF EXISTS issues_insert_admin ON public.issues;
CREATE POLICY issues_insert_admin
  ON public.issues
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'admin'
  );

-- Students have zero UPDATE policies (submitted issues are immutable to reporters).
DROP POLICY IF EXISTS issues_update_staff ON public.issues;
CREATE POLICY issues_update_staff
  ON public.issues
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'department_staff'
    AND department_id IS NOT NULL
    AND department_id = public.current_user_department_id()
  )
  WITH CHECK (
    public.current_user_role() = 'department_staff'
    AND department_id IS NOT NULL
    AND department_id = public.current_user_department_id()
  );

DROP POLICY IF EXISTS issues_update_admin ON public.issues;
CREATE POLICY issues_update_admin
  ON public.issues
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
  );

DROP POLICY IF EXISTS issues_delete_admin ON public.issues;
CREATE POLICY issues_delete_admin
  ON public.issues
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
  );

-- === D. public.issue_updates (Append-Only Audit Log) ===
DROP POLICY IF EXISTS issue_updates_select_parent_issue ON public.issue_updates;
CREATE POLICY issue_updates_select_parent_issue
  ON public.issue_updates
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.issues AS i
      WHERE i.id = issue_updates.issue_id
        AND (
          public.current_user_role() = 'admin'
          OR (
            public.current_user_role() = 'student'
            AND i.reporter_id = (SELECT auth.uid())
          )
          OR (
            public.current_user_role() = 'department_staff'
            AND i.department_id IS NOT NULL
            AND i.department_id = public.current_user_department_id()
          )
        )
    )
  );

DROP POLICY IF EXISTS issue_updates_insert_staff_or_admin ON public.issue_updates;
CREATE POLICY issue_updates_insert_staff_or_admin
  ON public.issue_updates
  FOR INSERT
  TO authenticated
  WITH CHECK (
    actor_id = (SELECT auth.uid())
    AND (
      public.current_user_role() = 'admin'
      OR (
        public.current_user_role() = 'department_staff'
        AND EXISTS (
          SELECT 1
          FROM public.issues AS i
          WHERE i.id = issue_updates.issue_id
            AND i.department_id IS NOT NULL
            AND i.department_id = public.current_user_department_id()
        )
      )
    )
  );

-- === E. public.issue_comments ===
DROP POLICY IF EXISTS issue_comments_select_parent_issue ON public.issue_comments;
CREATE POLICY issue_comments_select_parent_issue
  ON public.issue_comments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.issues AS i
      WHERE i.id = issue_comments.issue_id
        AND (
          public.current_user_role() = 'admin'
          OR (
            public.current_user_role() = 'student'
            AND i.reporter_id = (SELECT auth.uid())
          )
          OR (
            public.current_user_role() = 'department_staff'
            AND i.department_id IS NOT NULL
            AND i.department_id = public.current_user_department_id()
          )
        )
    )
  );

DROP POLICY IF EXISTS issue_comments_insert_permitted ON public.issue_comments;
CREATE POLICY issue_comments_insert_permitted
  ON public.issue_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.issues AS i
      WHERE i.id = issue_comments.issue_id
        AND (
          public.current_user_role() = 'admin'
          OR (
            public.current_user_role() = 'student'
            AND i.reporter_id = (SELECT auth.uid())
          )
          OR (
            public.current_user_role() = 'department_staff'
            AND i.department_id IS NOT NULL
            AND i.department_id = public.current_user_department_id()
          )
        )
    )
  );

DROP POLICY IF EXISTS issue_comments_update_author ON public.issue_comments;
CREATE POLICY issue_comments_update_author
  ON public.issue_comments
  FOR UPDATE
  TO authenticated
  USING (
    author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.issues AS i
      WHERE i.id = issue_comments.issue_id
        AND (
          public.current_user_role() = 'admin'
          OR (
            public.current_user_role() = 'student'
            AND i.reporter_id = (SELECT auth.uid())
          )
          OR (
            public.current_user_role() = 'department_staff'
            AND i.department_id IS NOT NULL
            AND i.department_id = public.current_user_department_id()
          )
        )
    )
  )
  WITH CHECK (
    author_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS issue_comments_delete_admin ON public.issue_comments;
CREATE POLICY issue_comments_delete_admin
  ON public.issue_comments
  FOR DELETE
  TO authenticated
  USING (
    public.current_user_role() = 'admin'
  );

-- === F. public.notifications ===
DROP POLICY IF EXISTS notifications_select_owner ON public.notifications;
CREATE POLICY notifications_select_owner
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
  );

-- Only read_at is granted for authenticated UPDATE; immutability trigger locks all other fields.
DROP POLICY IF EXISTS notifications_update_owner ON public.notifications;
CREATE POLICY notifications_update_owner
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
  );
