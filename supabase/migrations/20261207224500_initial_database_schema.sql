-- ============================================================================
-- CAMPUSPULSE — Milestone 3.2 Initial Database Schema & Migrations
-- ============================================================================
-- Purpose:
--   Creates the initial normalized PostgreSQL schema for CAMPUSPULSE:
--     1. departments
--     2. profiles (referencing auth.users)
--     3. issues (with concurrency-safe sequence-backed ticket_number generation)
--     4. issue_updates
--     5. issue_comments
--     6. notifications
--
-- Scope Boundaries (Milestone 3.2):
--   - Does NOT configure Row Level Security (RLS) policies (Milestone 3.4).
--   - Does NOT create auth.users signup triggers or session logic (Milestone 3.3).
--   - Does NOT create business-workflow triggers or sample seed records.
--   - Limits trigger usage strictly to updated_at timestamp maintenance.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Domain Enum Types
-- ----------------------------------------------------------------------------

CREATE TYPE public.user_role AS ENUM (
  'student',
  'department_staff',
  'admin'
);

CREATE TYPE public.issue_priority AS ENUM (
  'low',
  'medium',
  'high',
  'critical'
);

CREATE TYPE public.issue_status AS ENUM (
  'submitted',
  'under_review',
  'assigned',
  'in_progress',
  'resolved',
  'rejected'
);

CREATE TYPE public.notification_type AS ENUM (
  'issue_submitted',
  'status_changed',
  'issue_assigned',
  'comment_added',
  'issue_resolved',
  'system_announcement'
);

-- ----------------------------------------------------------------------------
-- 2. Ticket Number Sequence & Timestamp Maintenance Helpers
-- ----------------------------------------------------------------------------

-- Monotonic sequence guarantees collision-free, concurrency-safe ticket IDs.
CREATE SEQUENCE public.issue_ticket_number_seq
  AS bigint
  START WITH 1
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

-- Generates human-readable ticket identifiers in the format CP-YYYY-00001.
-- Expands seamlessly beyond 5 digits without truncation once >= 100000.
CREATE OR REPLACE FUNCTION public.generate_issue_ticket_number()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = public
AS $$
DECLARE
  seq_value bigint;
  formatted_seq text;
  current_year text;
BEGIN
  seq_value := nextval('public.issue_ticket_number_seq');
  current_year := to_char(timezone('utc', now()), 'YYYY');

  IF length(seq_value::text) < 5 THEN
    formatted_seq := lpad(seq_value::text, 5, '0');
  ELSE
    formatted_seq := seq_value::text;
  END IF;

  RETURN 'CP-' || current_year || '-' || formatted_seq;
END;
$$;

-- Trigger helper limited strictly to maintaining UTC updated_at timestamps.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Core Tables
-- ----------------------------------------------------------------------------

-- A. departments
CREATE TABLE public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT departments_name_unique UNIQUE (name),
  CONSTRAINT departments_code_unique UNIQUE (code),
  CONSTRAINT departments_name_not_empty CHECK (char_length(btrim(name)) > 0),
  CONSTRAINT departments_code_format CHECK (code ~ '^[A-Z0-9_]{2,16}$')
);

CREATE INDEX idx_departments_is_active
  ON public.departments (is_active)
  WHERE is_active = true;

-- B. profiles
-- Stores application-specific user attributes linked 1:1 with auth.users.
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  full_name text NOT NULL,
  role public.user_role NOT NULL DEFAULT 'student',
  department_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_id_fkey
    FOREIGN KEY (id) REFERENCES auth.users (id) ON DELETE CASCADE,
  CONSTRAINT profiles_department_id_fkey
    FOREIGN KEY (department_id) REFERENCES public.departments (id) ON DELETE SET NULL,
  CONSTRAINT profiles_full_name_not_empty
    CHECK (char_length(btrim(full_name)) >= 2)
);

CREATE INDEX idx_profiles_role
  ON public.profiles (role);

CREATE INDEX idx_profiles_department_id
  ON public.profiles (department_id)
  WHERE department_id IS NOT NULL;

-- C. issues
CREATE TABLE public.issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text NOT NULL DEFAULT public.generate_issue_ticket_number(),
  reporter_id uuid NOT NULL,
  department_id uuid,
  title text NOT NULL,
  description text NOT NULL,
  category text NOT NULL,
  location text NOT NULL,
  priority public.issue_priority NOT NULL DEFAULT 'medium',
  status public.issue_status NOT NULL DEFAULT 'submitted',
  affected_count integer NOT NULL DEFAULT 1,
  duplicate_of uuid,
  ai_analysis jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT issues_ticket_number_unique UNIQUE (ticket_number),
  CONSTRAINT issues_ticket_number_format
    CHECK (ticket_number ~ '^CP-[0-9]{4}-[0-9]{5,}$'),
  CONSTRAINT issues_reporter_id_fkey
    FOREIGN KEY (reporter_id) REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT issues_department_id_fkey
    FOREIGN KEY (department_id) REFERENCES public.departments (id) ON DELETE SET NULL,
  CONSTRAINT issues_duplicate_of_fkey
    FOREIGN KEY (duplicate_of) REFERENCES public.issues (id) ON DELETE SET NULL,
  CONSTRAINT issues_title_length
    CHECK (char_length(btrim(title)) BETWEEN 5 AND 200),
  CONSTRAINT issues_description_length
    CHECK (char_length(btrim(description)) >= 10),
  CONSTRAINT issues_category_not_empty
    CHECK (char_length(btrim(category)) > 0),
  CONSTRAINT issues_location_not_empty
    CHECK (char_length(btrim(location)) >= 2),
  CONSTRAINT issues_affected_count_non_negative
    CHECK (affected_count >= 0),
  CONSTRAINT issues_not_duplicate_of_self
    CHECK (duplicate_of IS NULL OR duplicate_of <> id),
  CONSTRAINT issues_ai_analysis_is_object
    CHECK (ai_analysis IS NULL OR jsonb_typeof(ai_analysis) = 'object')
);

-- Reporter issue history ordered by most recent first.
CREATE INDEX idx_issues_reporter_created_at
  ON public.issues (reporter_id, created_at DESC);

-- Department queue queries filtered by workflow status.
CREATE INDEX idx_issues_department_status
  ON public.issues (department_id, status, created_at DESC);

-- Management filtering and triage queue ordering.
CREATE INDEX idx_issues_status_priority_created_at
  ON public.issues (status, priority, created_at DESC);

-- Category filtering and future analytics breakdowns.
CREATE INDEX idx_issues_category
  ON public.issues (category);

-- Global recent issues ordering.
CREATE INDEX idx_issues_created_at_desc
  ON public.issues (created_at DESC);

-- Duplicate-cluster lookups without indexing non-duplicate rows.
CREATE INDEX idx_issues_duplicate_of
  ON public.issues (duplicate_of)
  WHERE duplicate_of IS NOT NULL;

-- D. issue_updates
-- Stores explicit status changes and system/staff activity entries for an issue.
CREATE TABLE public.issue_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL,
  actor_id uuid,
  previous_status public.issue_status,
  new_status public.issue_status,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT issue_updates_issue_id_fkey
    FOREIGN KEY (issue_id) REFERENCES public.issues (id) ON DELETE CASCADE,
  CONSTRAINT issue_updates_actor_id_fkey
    FOREIGN KEY (actor_id) REFERENCES public.profiles (id) ON DELETE SET NULL,
  CONSTRAINT issue_updates_has_change
    CHECK (
      previous_status IS NOT NULL
      OR new_status IS NOT NULL
      OR (description IS NOT NULL AND char_length(btrim(description)) > 0)
    )
);

CREATE INDEX idx_issue_updates_issue_created_at
  ON public.issue_updates (issue_id, created_at DESC);

CREATE INDEX idx_issue_updates_actor_id
  ON public.issue_updates (actor_id)
  WHERE actor_id IS NOT NULL;

-- E. issue_comments
CREATE TABLE public.issue_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL,
  author_id uuid NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT issue_comments_issue_id_fkey
    FOREIGN KEY (issue_id) REFERENCES public.issues (id) ON DELETE CASCADE,
  CONSTRAINT issue_comments_author_id_fkey
    FOREIGN KEY (author_id) REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT issue_comments_body_not_empty
    CHECK (char_length(btrim(body)) > 0)
);

CREATE INDEX idx_issue_comments_issue_created_at
  ON public.issue_comments (issue_id, created_at ASC);

CREATE INDEX idx_issue_comments_author_id
  ON public.issue_comments (author_id);

-- F. notifications
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  issue_id uuid,
  title text NOT NULL,
  message text NOT NULL,
  type public.notification_type NOT NULL DEFAULT 'status_changed',
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notifications_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles (id) ON DELETE CASCADE,
  CONSTRAINT notifications_issue_id_fkey
    FOREIGN KEY (issue_id) REFERENCES public.issues (id) ON DELETE SET NULL,
  CONSTRAINT notifications_title_not_empty
    CHECK (char_length(btrim(title)) > 0),
  CONSTRAINT notifications_message_not_empty
    CHECK (char_length(btrim(message)) > 0)
);

CREATE INDEX idx_notifications_user_created_at
  ON public.notifications (user_id, created_at DESC);

CREATE INDEX idx_notifications_user_unread
  ON public.notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE INDEX idx_notifications_issue_id
  ON public.notifications (issue_id)
  WHERE issue_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. Updated Timestamp Triggers (Timestamp Maintenance Only)
-- ----------------------------------------------------------------------------

CREATE TRIGGER set_departments_updated_at
  BEFORE UPDATE ON public.departments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_issues_updated_at
  BEFORE UPDATE ON public.issues
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_issue_comments_updated_at
  BEFORE UPDATE ON public.issue_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
