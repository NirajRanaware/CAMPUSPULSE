import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getSupabaseConnectionStatus } from "@/lib/supabase";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database, DatabaseUserRole } from "@/types/database";

export interface VerifiedProfile {
  readonly id: string;
  readonly fullName: string;
  readonly role: DatabaseUserRole;
  readonly departmentId: string | null;
}

export type AuthSessionState =
  | {
      readonly status: "unconfigured";
      readonly user: null;
      readonly profile: null;
      readonly message: string;
    }
  | {
      readonly status: "unauthenticated";
      readonly user: null;
      readonly profile: null;
    }
  | {
      readonly status: "profile_unavailable";
      readonly user: User;
      readonly profile: null;
      readonly message: string;
    }
  | {
      readonly status: "authenticated";
      readonly user: User;
      readonly profile: VerifiedProfile;
    };

export type ProfileSyncResult =
  | {
      readonly ok: true;
      readonly created: boolean;
      readonly profile: VerifiedProfile;
    }
  | {
      readonly ok: false;
      readonly reason: "database_error" | "permission_denied" | "invalid_input";
      readonly message: string;
    };

export function getInitialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "CP";
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

export function getRoleDisplayLabel(role: DatabaseUserRole): string {
  switch (role) {
    case "admin":
      return "Administrator";
    case "department_staff":
      return "Department Staff";
    case "student":
    default:
      return "Student";
  }
}

export async function fetchVerifiedProfile(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{
  profile: VerifiedProfile | null;
  errorCode?: string;
}> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, department_id")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return { profile: null, errorCode: error.code };
  }

  if (!data) {
    return { profile: null };
  }

  return {
    profile: {
      id: data.id,
      fullName: data.full_name,
      role: data.role,
      departmentId: data.department_id,
    },
  };
}

/**
 * Safely creates a student profile for an authenticated user if none exists yet.
 * Never overwrites an existing profile's role and never accepts non-student roles.
 */
export async function ensureStudentProfile(
  supabase: SupabaseClient<Database>,
  user: Pick<User, "id">,
  rawFullName: string,
): Promise<ProfileSyncResult> {
  const fullName = rawFullName.trim();
  if (fullName.length < 2) {
    return {
      ok: false,
      reason: "invalid_input",
      message: "Full name must be at least 2 characters for profile synchronization.",
    };
  }

  const existing = await fetchVerifiedProfile(supabase, user.id);
  if (existing.profile) {
    return {
      ok: true,
      created: false,
      profile: existing.profile,
    };
  }

  if (existing.errorCode) {
    return {
      ok: false,
      reason: "permission_denied",
      message:
        "Authenticated account created, but reading profile records requires database setup / Milestone 3.4 RLS policies.",
    };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("profiles")
    .insert({
      id: user.id,
      full_name: fullName,
      role: "student",
      department_id: null,
    })
    .select("id, full_name, role, department_id")
    .single();

  if (!insertError && inserted) {
    return {
      ok: true,
      created: true,
      profile: {
        id: inserted.id,
        fullName: inserted.full_name,
        role: inserted.role,
        departmentId: inserted.department_id,
      },
    };
  }

  // Handle race-condition duplicate insert safely without overwriting role.
  if (insertError?.code === "23505") {
    const retried = await fetchVerifiedProfile(supabase, user.id);
    if (retried.profile) {
      return {
        ok: true,
        created: false,
        profile: retried.profile,
      };
    }
  }

  if (insertError?.code === "42501") {
    return {
      ok: false,
      reason: "permission_denied",
      message:
        "Authenticated account created, but inserting a profile requires Milestone 3.4 RLS policies.",
    };
  }

  return {
    ok: false,
    reason: "database_error",
    message:
      "Authenticated account created, but profile synchronization could not complete against the database yet.",
  };
}

/**
 * Verifies the current authenticated user server-side via supabase.auth.getUser()
 * and resolves their authoritative profile role from public.profiles.
 */
export async function getServerAuthContext(
  clientOverride?: SupabaseClient<Database>,
): Promise<AuthSessionState> {
  if (!clientOverride) {
    const readiness = getSupabaseConnectionStatus();
    if (!readiness.isConfigured) {
      return {
        status: "unconfigured",
        user: null,
        profile: null,
        message: readiness.message,
      };
    }
  }

  const supabase = clientOverride ?? (await createSupabaseServerClient());
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      status: "unauthenticated",
      user: null,
      profile: null,
    };
  }

  const { profile } = await fetchVerifiedProfile(supabase, user.id);
  if (!profile) {
    return {
      status: "profile_unavailable",
      user,
      profile: null,
      message:
        "Your account is signed in, but your verified profile could not be loaded. Complete profile setup or apply Milestone 3.4 policies.",
    };
  }

  return {
    status: "authenticated",
    user,
    profile,
  };
}
