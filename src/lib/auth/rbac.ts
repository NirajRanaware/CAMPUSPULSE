import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  Database,
  DatabaseIssueStatus,
  DatabaseUserRole,
} from "@/types/database";
import {
  getServerAuthContext,
  type AuthSessionState,
  type VerifiedProfile,
} from "./profile";

export type AuthenticatedAuthContext = Extract<
  AuthSessionState,
  { readonly status: "authenticated" }
>;

export type AuthorizationFailureReason =
  | "unconfigured"
  | "unauthenticated"
  | "profile_unavailable"
  | "forbidden_role"
  | "missing_department"
  | "department_mismatch"
  | "issue_access_denied";

export interface IssueAccessTarget {
  readonly id: string;
  readonly reporter_id: string;
  readonly department_id: string | null;
  readonly status: DatabaseIssueStatus;
}

export type RbacResult<T> =
  | {
      readonly ok: true;
      readonly auth: AuthenticatedAuthContext;
      readonly value: T;
    }
  | {
      readonly ok: false;
      readonly reason: AuthorizationFailureReason;
      readonly error: AppError;
    };

function buildForbiddenResult<T>(
  reason: AuthorizationFailureReason,
  userMessage: string,
  internalMessage: string,
): RbacResult<T> {
  return {
    ok: false,
    reason,
    error: new AppError(userMessage, {
      code: ERROR_CODES.FORBIDDEN,
      statusCode: 403,
      internalMessage,
    }),
  };
}

/**
 * Verifies the active user via supabase.auth.getUser() and loads their
 * authoritative persisted profile from public.profiles.
 */
export async function requireAuthenticatedUser(
  clientOverride?: SupabaseClient<Database>,
): Promise<RbacResult<VerifiedProfile>> {
  const auth = await getServerAuthContext(clientOverride);

  if (auth.status === "unconfigured") {
    return {
      ok: false,
      reason: "unconfigured",
      error: new AppError("Authentication service is not configured.", {
        code: ERROR_CODES.CONFIGURATION_ERROR,
        statusCode: 500,
        internalMessage: "Attempted protected authorization check without Supabase config.",
      }),
    };
  }

  if (auth.status === "unauthenticated") {
    return {
      ok: false,
      reason: "unauthenticated",
      error: new AppError("Authentication is required to perform this action.", {
        code: ERROR_CODES.UNAUTHORIZED,
        statusCode: 401,
        internalMessage: "No verified user returned by supabase.auth.getUser().",
      }),
    };
  }

  if (auth.status === "profile_unavailable") {
    return buildForbiddenResult(
      "profile_unavailable",
      "Your verified campus profile could not be loaded.",
      "Authenticated session exists without a readable public.profiles record.",
    );
  }

  return {
    ok: true,
    auth,
    value: auth.profile,
  };
}

/**
 * Enforces that the verified user holds one of the specified persisted roles.
 * Never trusts client-supplied role parameters or localStorage.
 */
export async function requireRole(
  allowedRoles: readonly DatabaseUserRole[],
  clientOverride?: SupabaseClient<Database>,
): Promise<RbacResult<VerifiedProfile>> {
  const authResult = await requireAuthenticatedUser(clientOverride);
  if (!authResult.ok) {
    return authResult;
  }

  if (!allowedRoles.includes(authResult.value.role)) {
    return buildForbiddenResult(
      "forbidden_role",
      "You do not have permission to access this resource.",
      `Persisted role "${authResult.value.role}" is not permitted for operation.`,
    );
  }

  return authResult;
}

/**
 * Enforces management authorization with department scoping for department_staff.
 * Admins have campus-wide access; department_staff must have a persisted
 * department_id matching targetDepartmentId when provided.
 */
export async function requireDepartmentAccess(
  targetDepartmentId?: string | null,
  clientOverride?: SupabaseClient<Database>,
): Promise<RbacResult<VerifiedProfile>> {
  const roleResult = await requireRole(["department_staff", "admin"], clientOverride);
  if (!roleResult.ok) {
    return roleResult;
  }

  const profile = roleResult.value;
  if (profile.role === "admin") {
    return roleResult;
  }

  if (!profile.departmentId) {
    return buildForbiddenResult(
      "missing_department",
      "A verified campus department assignment is required for this operation.",
      "department_staff user attempted management access with null department_id.",
    );
  }

  if (targetDepartmentId !== undefined && profile.departmentId !== targetDepartmentId) {
    return buildForbiddenResult(
      "department_mismatch",
      "You are not authorized to access records outside your assigned department.",
      "department_staff user attempted cross-department access.",
    );
  }

  return roleResult;
}

/**
 * Pure predicate mirroring database RLS visibility rules on public.issues.
 * Database RLS remains the final boundary; this helper guards server actions early.
 */
export function canProfileAccessIssue(
  profile: VerifiedProfile,
  issue: Pick<IssueAccessTarget, "reporter_id" | "department_id">,
): boolean {
  if (profile.role === "admin") {
    return true;
  }

  if (profile.role === "student") {
    return issue.reporter_id === profile.id;
  }

  if (profile.role === "department_staff") {
    return (
      profile.departmentId !== null &&
      issue.department_id !== null &&
      issue.department_id === profile.departmentId
    );
  }

  return false;
}

/**
 * Verifies user session, persisted profile, and access to a specific issue row
 * using the caller-scoped Supabase client (subject to database RLS).
 */
export async function requireIssueAccess(
  issueId: string,
  clientOverride?: SupabaseClient<Database>,
): Promise<RbacResult<IssueAccessTarget>> {
  const authResult = await requireAuthenticatedUser(clientOverride);
  if (!authResult.ok) {
    return authResult;
  }

  const supabase = clientOverride ?? (await createSupabaseServerClient());
  const { data: issue, error } = await supabase
    .from("issues")
    .select("id, reporter_id, department_id, status")
    .eq("id", issueId)
    .maybeSingle();

  if (error || !issue || !canProfileAccessIssue(authResult.value, issue)) {
    return buildForbiddenResult(
      "issue_access_denied",
      "You do not have access to this campus issue.",
      "Issue record missing, filtered by RLS, or caller lacks ownership/department scope.",
    );
  }

  return {
    ok: true,
    auth: authResult.auth,
    value: issue,
  };
}
