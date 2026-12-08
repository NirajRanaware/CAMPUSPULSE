import { ERROR_CODES, isAppError } from "@/lib/errors";

export type NormalizedAuthErrorCode =
  | "unconfigured"
  | "invalid_credentials"
  | "email_not_confirmed"
  | "email_already_registered"
  | "weak_password"
  | "same_password"
  | "session_expired"
  | "rate_limited"
  | "network_error"
  | "unknown";

export interface NormalizedAuthError {
  readonly code: NormalizedAuthErrorCode;
  readonly message: string;
}

/**
 * Maps Supabase Auth or configuration failures to safe user-facing messages.
 * Never exposes passwords, tokens, raw stack traces, or internal URLs.
 */
export function normalizeAuthError(error: unknown): NormalizedAuthError {
  if (isAppError(error)) {
    if (error.code === ERROR_CODES.CONFIGURATION_ERROR) {
      return {
        code: "unconfigured",
        message:
          "Supabase Auth is not configured in this environment. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local.",
      };
    }

    return {
      code: "unknown",
      message: error.userMessage,
    };
  }

  const rawMessage =
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as { message: unknown }).message === "string"
      ? (error as { message: string }).message.toLowerCase()
      : "";

  const rawCode =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code: unknown }).code === "string"
      ? (error as { code: string }).code.toLowerCase()
      : "";

  if (
    rawCode === "invalid_credentials" ||
    rawMessage.includes("invalid login credentials")
  ) {
    return {
      code: "invalid_credentials",
      message: "Invalid email or password.",
    };
  }

  if (
    rawCode === "email_not_confirmed" ||
    rawMessage.includes("email not confirmed")
  ) {
    return {
      code: "email_not_confirmed",
      message:
        "Please confirm your email address using the link sent to your inbox before signing in.",
    };
  }

  if (
    rawCode === "user_already_exists" ||
    rawMessage.includes("already registered") ||
    rawMessage.includes("already been registered")
  ) {
    return {
      code: "email_already_registered",
      message:
        "An account with this email is already registered. Try signing in or using password recovery.",
    };
  }

  if (
    rawCode === "same_password" ||
    rawMessage.includes("different from the old password") ||
    rawMessage.includes("should be different from")
  ) {
    return {
      code: "same_password",
      message:
        "Choose a new password that is different from your current password.",
    };
  }

  if (
    rawCode === "session_not_found" ||
    rawMessage.includes("auth session missing") ||
    rawMessage.includes("session from session_id claim in jwt does not exist") ||
    rawMessage.includes("invalid or expired")
  ) {
    return {
      code: "session_expired",
      message:
        "Your recovery session is missing or has expired. Request a new password reset link from the sign-in page.",
    };
  }

  if (
    rawCode === "weak_password" ||
    rawMessage.includes("password should be at least")
  ) {
    return {
      code: "weak_password",
      message: "Password does not meet minimum security requirements.",
    };
  }

  if (
    rawCode === "over_email_send_rate_limit" ||
    rawCode === "over_request_rate_limit" ||
    rawMessage.includes("rate limit") ||
    rawMessage.includes("too many requests")
  ) {
    return {
      code: "rate_limited",
      message:
        "Too many authentication attempts. Please wait a moment and try again.",
    };
  }

  if (
    rawMessage.includes("fetch failed") ||
    rawMessage.includes("network") ||
    rawMessage.includes("timed out") ||
    rawMessage.includes("econnrefused")
  ) {
    return {
      code: "network_error",
      message:
        "Unable to connect to the authentication service. Check your connection and try again.",
    };
  }

  return {
    code: "unknown",
    message: "Authentication could not be completed. Please try again.",
  };
}
