-- ============================================================================
-- CAMPUSPULSE — Milestone 5.1 Write-Once Initial AI Classification Helper
-- ============================================================================
-- Purpose:
--   Provides a single narrowly scoped RPC allowing a server-only privileged
--   service_role caller to attach validated initial Gemini AI classification
--   metadata to issues.ai_analysis immediately after an authenticated student
--   complaint INSERT succeeds.
--
-- Security Model:
--   - Preserves Milestone 3.4 student restrictions completely: students retain
--     ZERO direct INSERT or UPDATE privileges on public.issues.ai_analysis,
--     and issues_insert_student continues requiring ai_analysis IS NULL.
--   - Uses SECURITY INVOKER with fixed search_path = pg_catalog, public so no
--     function privilege escalation occurs.
--   - Revokes all execution from PUBLIC, anon, and authenticated; grants
--     EXECUTE strictly to service_role.
--   - Write-once guard updates strictly public.issues.ai_analysis only when
--     id, reporter_id, status = 'submitted', ai_analysis IS NULL, and valid
--     JSON object preconditions all match. Never modifies content, priority,
--     status, department_id, or other workflow fields.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.record_initial_issue_ai_analysis(
  p_issue_id uuid,
  p_expected_reporter_id uuid,
  p_ai_analysis jsonb
)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_updated_id uuid;
BEGIN
  IF p_issue_id IS NULL
     OR p_expected_reporter_id IS NULL
     OR p_ai_analysis IS NULL
     OR pg_catalog.jsonb_typeof(p_ai_analysis) <> 'object' THEN
    RETURN 'invalid_input';
  END IF;

  UPDATE public.issues
  SET ai_analysis = p_ai_analysis
  WHERE id = p_issue_id
    AND reporter_id = p_expected_reporter_id
    AND status = 'submitted'
    AND ai_analysis IS NULL
  RETURNING id INTO v_updated_id;

  IF v_updated_id IS NULL THEN
    RETURN 'not_eligible';
  END IF;

  RETURN 'recorded';
END;
$$;

REVOKE ALL ON FUNCTION public.record_initial_issue_ai_analysis(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.record_initial_issue_ai_analysis(uuid, uuid, jsonb)
  TO service_role;
