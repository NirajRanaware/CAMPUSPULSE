import {
  getPublicEnv,
  requirePublicSupabaseEnv,
} from "@/lib/env";
import { ERROR_CODES, isAppError, type ErrorCode } from "@/lib/errors";

export const SUPABASE_PUBLIC_ENV_VARS = {
  url: "NEXT_PUBLIC_SUPABASE_URL",
  publishableKey: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  legacyAnonKey: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
} as const;

export interface SupabaseConnectionConfig {
  readonly url: string;
  readonly publishableKey: string;
}

export interface SupabaseReadinessStatus {
  readonly isConfigured: boolean;
  readonly hasUrl: boolean;
  readonly hasPublishableKey: boolean;
  readonly missingVariables: readonly string[];
  readonly errorCode?: ErrorCode;
  readonly message: string;
}

/**
 * Safely inspects public Supabase configuration without crashing when optional
 * variables are absent during frontend-only development or preview mode.
 * Never returns or logs raw environment values.
 */
export function getSupabaseConnectionStatus(): SupabaseReadinessStatus {
  try {
    const env = getPublicEnv();
    const hasUrl = Boolean(env.supabaseUrl);
    const hasPublishableKey = Boolean(env.supabasePublishableKey);
    const missingVariables: string[] = [];

    if (!hasUrl) {
      missingVariables.push(SUPABASE_PUBLIC_ENV_VARS.url);
    }

    if (!hasPublishableKey) {
      missingVariables.push(SUPABASE_PUBLIC_ENV_VARS.publishableKey);
    }

    const isConfigured = hasUrl && hasPublishableKey;

    return {
      isConfigured,
      hasUrl,
      hasPublishableKey,
      missingVariables,
      message: isConfigured
        ? "Supabase public configuration variables are present."
        : `Supabase configuration is incomplete. Missing ${missingVariables.join(", ")}.`,
    };
  } catch (error) {
    const appError = isAppError(error) ? error : null;
    return {
      isConfigured: false,
      hasUrl: false,
      hasPublishableKey: false,
      missingVariables: [SUPABASE_PUBLIC_ENV_VARS.url],
      errorCode: appError?.code ?? ERROR_CODES.CONFIGURATION_ERROR,
      message:
        appError?.userMessage ??
        "Supabase environment configuration is invalid.",
    };
  }
}

/**
 * Strictly validates public Supabase environment configuration on demand.
 * Throws AppError (CONFIGURATION_ERROR) without leaking secrets.
 */
export function getRequiredSupabaseConfig(): SupabaseConnectionConfig {
  const { supabaseUrl, supabasePublishableKey } = requirePublicSupabaseEnv();
  return {
    url: supabaseUrl,
    publishableKey: supabasePublishableKey,
  };
}
