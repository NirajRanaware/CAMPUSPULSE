import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { normalizeAuthError } from "@/lib/auth/errors";
import { ensureStudentProfile, fetchVerifiedProfile } from "@/lib/auth/profile";
import {
  RECOVERY_UPDATE_ROUTE,
  buildLoginRedirectUrl,
  getDefaultRedirectForRole,
  isAllowedRouteForRole,
  isRecoveryRoute,
  sanitizeRedirectPath,
} from "@/lib/auth/redirects";
import { getPublicEnv } from "@/lib/env";
import { getSupabaseConnectionStatus } from "@/lib/supabase";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import {
  isValidEmail,
  validateLoginForm,
  validateRegisterForm,
  validateUpdatePasswordForm,
  type LoginValidationErrors,
  type RegisterValidationErrors,
  type UpdatePasswordValidationErrors,
} from "./validation";

export interface AuthServiceDeps {
  readonly isConfigured?: () => boolean;
  readonly getClient?: () => Promise<SupabaseClient<Database>>;
  readonly getAppUrl?: () => string;
}

export interface LoginActionResult {
  readonly ok: boolean;
  readonly fieldErrors: LoginValidationErrors;
  readonly formError?: string;
  readonly redirectTo?: string;
}

export interface RegisterActionResult {
  readonly ok: boolean;
  readonly fieldErrors: RegisterValidationErrors;
  readonly formError?: string;
  readonly requiresEmailConfirmation?: boolean;
  readonly profileSyncPending?: boolean;
  readonly successMessage?: string;
  readonly redirectTo?: string;
}

export interface PasswordResetActionResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly message?: string;
}

export interface LogoutActionResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly redirectTo: string;
}

export interface UpdatePasswordActionResult {
  readonly ok: boolean;
  readonly fieldErrors: UpdatePasswordValidationErrors;
  readonly formError?: string;
  readonly sessionExpired?: boolean;
  readonly successMessage?: string;
  readonly redirectTo?: string;
}

function getConfiguredStatus(deps: AuthServiceDeps): boolean {
  return deps.isConfigured?.() ?? getSupabaseConnectionStatus().isConfigured;
}

export async function authenticateWithPassword(
  input: {
    email: string;
    password: string;
    redirectTo?: string;
  },
  deps: AuthServiceDeps = {},
): Promise<LoginActionResult> {
  const rawEmail = typeof input?.email === "string" ? input.email : "";
  const rawPassword = typeof input?.password === "string" ? input.password : "";
  const safeRedirectInput =
    typeof input?.redirectTo === "string" ? input.redirectTo : undefined;
  const normalizedEmail = rawEmail.trim().toLowerCase();
  const validation = validateLoginForm({
    email: normalizedEmail,
    password: rawPassword,
  });

  if (!validation.isValid) {
    return {
      ok: false,
      fieldErrors: validation.errors,
    };
  }

  if (!getConfiguredStatus(deps)) {
    return {
      ok: false,
      fieldErrors: {},
      formError:
        "Supabase Auth is not configured in this environment. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local.",
    };
  }

  try {
    const supabase = await (deps.getClient ?? (() => createSupabaseServerClient()))();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: rawPassword,
    });

    if (error || !data.user) {
      const normalized = normalizeAuthError(error);
      return {
        ok: false,
        fieldErrors: {},
        formError: normalized.message,
      };
    }

    const { profile, errorCode } = await fetchVerifiedProfile(
      supabase,
      data.user.id,
    );

    if (!profile) {
      return {
        ok: false,
        fieldErrors: {},
        formError: errorCode
          ? "Signed in, but reading your campus profile requires database migrations or Milestone 3.4 RLS policies."
          : "Signed in, but your campus profile record is not yet synchronized. Access cannot proceed without a verified profile.",
      };
    }

    const roleHome = getDefaultRedirectForRole(profile.role);
    const candidateRedirect = sanitizeRedirectPath(safeRedirectInput, roleHome);
    const destination = isAllowedRouteForRole(
      candidateRedirect.split("?")[0] ?? "",
      profile.role,
    )
      ? candidateRedirect
      : roleHome;

    return {
      ok: true,
      fieldErrors: {},
      redirectTo: destination,
    };
  } catch (error) {
    const normalized = normalizeAuthError(error);
    return {
      ok: false,
      fieldErrors: {},
      formError: normalized.message,
    };
  }
}

export async function registerStudentAccount(
  input: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    acceptTerms: boolean;
    // Intentionally ignored if sent by any client payload: public registration is always student.
    role?: string;
  },
  deps: AuthServiceDeps = {},
): Promise<RegisterActionResult> {
  const normalizedName =
    typeof input?.fullName === "string" ? input.fullName.trim() : "";
  const normalizedEmail =
    typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  const rawPassword = typeof input?.password === "string" ? input.password : "";
  const rawConfirmPassword =
    typeof input?.confirmPassword === "string" ? input.confirmPassword : "";
  const acceptTerms = input?.acceptTerms === true;

  const validation = validateRegisterForm({
    fullName: normalizedName,
    email: normalizedEmail,
    password: rawPassword,
    confirmPassword: rawConfirmPassword,
    // Always enforce student role regardless of client-supplied input.
    role: "student",
    acceptTerms,
  });

  if (!validation.isValid) {
    return {
      ok: false,
      fieldErrors: validation.errors,
    };
  }

  if (!getConfiguredStatus(deps)) {
    return {
      ok: false,
      fieldErrors: {},
      formError:
        "Supabase Auth is not configured in this environment. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local.",
    };
  }

  try {
    const appUrl = (deps.getAppUrl ?? (() => getPublicEnv().appUrl))();
    const supabase = await (deps.getClient ?? (() => createSupabaseServerClient()))();

    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: rawPassword,
      options: {
        data: {
          full_name: normalizedName,
        },
        emailRedirectTo: `${appUrl.replace(/\/+$/, "")}/auth/callback`,
      },
    });

    if (error || !data.user) {
      const normalized = normalizeAuthError(error);
      return {
        ok: false,
        fieldErrors: {},
        formError: normalized.message,
      };
    }

    // Email confirmation enabled in Supabase: user created without an active session yet.
    if (!data.session) {
      return {
        ok: true,
        fieldErrors: {},
        requiresEmailConfirmation: true,
        successMessage:
          "Registration submitted. Please check your inbox and confirm your email address before signing in.",
      };
    }

    // Active session granted immediately: synchronize student profile safely.
    const syncResult = await ensureStudentProfile(
      supabase,
      data.user,
      normalizedName,
    );

    if (!syncResult.ok) {
      return {
        ok: true,
        fieldErrors: {},
        requiresEmailConfirmation: false,
        profileSyncPending: true,
        successMessage: syncResult.message,
      };
    }

    return {
      ok: true,
      fieldErrors: {},
      requiresEmailConfirmation: false,
      profileSyncPending: false,
      successMessage: "Student account created. Redirecting to your portal...",
      redirectTo: getDefaultRedirectForRole(syncResult.profile.role),
    };
  } catch (error) {
    const normalized = normalizeAuthError(error);
    return {
      ok: false,
      fieldErrors: {},
      formError: normalized.message,
    };
  }
}

export async function sendPasswordResetEmail(
  rawEmail: string,
  deps: AuthServiceDeps = {},
): Promise<PasswordResetActionResult> {
  const normalizedEmail =
    typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  if (!isValidEmail(normalizedEmail)) {
    return {
      ok: false,
      error: "Enter a valid institution email address to request a reset link.",
    };
  }

  if (!getConfiguredStatus(deps)) {
    return {
      ok: false,
      error:
        "Supabase Auth is not configured in this environment. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local.",
    };
  }

  try {
    const appUrl = (deps.getAppUrl ?? (() => getPublicEnv().appUrl))();
    const supabase = await (deps.getClient ?? (() => createSupabaseServerClient()))();
    const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo: `${appUrl.replace(/\/+$/, "")}/auth/callback?next=${RECOVERY_UPDATE_ROUTE}`,
    });

    if (error) {
      const normalized = normalizeAuthError(error);
      return {
        ok: false,
        error: normalized.message,
      };
    }

    return {
      ok: true,
      message:
        "If an account exists for that email address, a password recovery link has been sent.",
    };
  } catch (error) {
    const normalized = normalizeAuthError(error);
    return {
      ok: false,
      error: normalized.message,
    };
  }
}

export async function signOutCurrentSession(
  deps: AuthServiceDeps = {},
): Promise<LogoutActionResult> {
  if (!getConfiguredStatus(deps)) {
    return {
      ok: true,
      redirectTo: "/login",
    };
  }

  try {
    const supabase = await (deps.getClient ?? (() => createSupabaseServerClient()))();
    const { error } = await supabase.auth.signOut();
    if (error) {
      const normalized = normalizeAuthError(error);
      return {
        ok: false,
        error: normalized.message,
        redirectTo: "/login",
      };
    }

    return {
      ok: true,
      redirectTo: "/login",
    };
  } catch (error) {
    const normalized = normalizeAuthError(error);
    return {
      ok: false,
      error: normalized.message,
      redirectTo: "/login",
    };
  }
}

/**
 * Updates the password for a server-verified authenticated session
 * (including PKCE password-recovery sessions). Never trusts client user IDs.
 */
export async function updateAccountPassword(
  input: {
    password: string;
    confirmPassword: string;
  },
  deps: AuthServiceDeps = {},
): Promise<UpdatePasswordActionResult> {
  const rawPassword = typeof input?.password === "string" ? input.password : "";
  const rawConfirmPassword =
    typeof input?.confirmPassword === "string" ? input.confirmPassword : "";
  const validation = validateUpdatePasswordForm({
    password: rawPassword,
    confirmPassword: rawConfirmPassword,
  });

  if (!validation.isValid) {
    return {
      ok: false,
      fieldErrors: validation.errors,
    };
  }

  if (!getConfiguredStatus(deps)) {
    return {
      ok: false,
      fieldErrors: {},
      formError:
        "Supabase Auth is not configured in this environment. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local.",
    };
  }

  try {
    const supabase = await (deps.getClient ?? (() => createSupabaseServerClient()))();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        ok: false,
        fieldErrors: {},
        sessionExpired: true,
        formError:
          "Your password recovery session is missing or has expired. Request a new password reset link from the sign-in page.",
      };
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: rawPassword,
    });

    if (updateError) {
      const normalized = normalizeAuthError(updateError);
      return {
        ok: false,
        fieldErrors: {},
        sessionExpired: normalized.code === "session_expired",
        formError: normalized.message,
      };
    }

    const { profile } = await fetchVerifiedProfile(supabase, user.id);
    const safeDestination = profile
      ? getDefaultRedirectForRole(profile.role)
      : "/login";

    return {
      ok: true,
      fieldErrors: {},
      successMessage:
        profile
          ? "Your password has been updated. You can now continue to your CAMPUSPULSE portal."
          : "Your password has been updated. Sign in or continue once your campus profile setup is complete.",
      redirectTo: safeDestination,
    };
  } catch (error) {
    const normalized = normalizeAuthError(error);
    return {
      ok: false,
      fieldErrors: {},
      sessionExpired: normalized.code === "session_expired",
      formError: normalized.message,
    };
  }
}

/**
 * Handles Supabase Auth email confirmation and password-recovery PKCE code exchanges.
 */
export async function handleAuthCallback(
  request: NextRequest,
  deps: AuthServiceDeps = {},
): Promise<NextResponse> {
  if (!getConfiguredStatus(deps)) {
    return NextResponse.redirect(
      buildLoginRedirectUrl(request.url, { reason: "auth_required" }),
    );
  }

  const code = request.nextUrl.searchParams.get("code");
  const nextCandidate = request.nextUrl.searchParams.get("next");

  if (!code) {
    return NextResponse.redirect(
      buildLoginRedirectUrl(request.url, { reason: "auth_callback_error" }),
    );
  }

  try {
    const supabase = await (deps.getClient ?? (() => createSupabaseServerClient()))();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error || !data.user) {
      return NextResponse.redirect(
        buildLoginRedirectUrl(request.url, { reason: "auth_callback_error" }),
      );
    }

    // Recovery callback path: keep user on /update-password rather than sending
    // them straight to their portal dashboard before resetting their password.
    const sanitizedNext = sanitizeRedirectPath(nextCandidate, "");
    if (isRecoveryRoute(sanitizedNext.split("?")[0] ?? "")) {
      return NextResponse.redirect(
        new URL(sanitizedNext, request.url),
      );
    }

    let { profile } = await fetchVerifiedProfile(supabase, data.user.id);

    if (!profile) {
      const metadataName =
        typeof data.user.user_metadata?.full_name === "string"
          ? data.user.user_metadata.full_name
          : "";
      if (metadataName.trim().length >= 2) {
        const syncResult = await ensureStudentProfile(
          supabase,
          data.user,
          metadataName,
        );
        if (syncResult.ok) {
          profile = syncResult.profile;
        }
      }
    }

    if (!profile) {
      return NextResponse.redirect(
        buildLoginRedirectUrl(request.url, { reason: "profile_unavailable" }),
      );
    }

    const roleHome = getDefaultRedirectForRole(profile.role);
    const safeNext = sanitizeRedirectPath(nextCandidate, roleHome);
    const destination = isAllowedRouteForRole(safeNext.split("?")[0] ?? "", profile.role)
      ? safeNext
      : roleHome;

    return NextResponse.redirect(new URL(destination, request.url));
  } catch {
    return NextResponse.redirect(
      buildLoginRedirectUrl(request.url, { reason: "auth_callback_error" }),
    );
  }
}
