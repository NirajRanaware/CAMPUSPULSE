import { readOptionalEnvValue, requireEnvValue, validateHttpUrlEnv } from "./helpers";

const DEFAULT_APP_URL = "http://localhost:3000";

export interface PublicEnv {
  readonly appUrl: string;
  readonly supabaseUrl: string | undefined;
  readonly supabasePublishableKey: string | undefined;
  /** Legacy alias kept in sync for backward compatibility. */
  readonly supabaseAnonKey: string | undefined;
}

export interface PublicSupabaseEnv {
  readonly supabaseUrl: string;
  readonly supabasePublishableKey: string;
  /** Legacy alias kept in sync for backward compatibility. */
  readonly supabaseAnonKey: string;
}

export interface PublicEnvStatus {
  readonly hasAppUrl: boolean;
  readonly hasSupabasePublicConfig: boolean;
}

/**
 * Reads only NEXT_PUBLIC_* environment variables using static dot notation
 * so Next.js can safely inline public values when bundled.
 * Optional external integration keys remain undefined until configured.
 */
export function getPublicEnv(): PublicEnv {
  const appUrl =
    validateHttpUrlEnv(process.env.NEXT_PUBLIC_APP_URL, "NEXT_PUBLIC_APP_URL") ??
    DEFAULT_APP_URL;

  const supabaseUrl = validateHttpUrlEnv(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    "NEXT_PUBLIC_SUPABASE_URL",
  );

  // Static dot notation ensures Next.js can inline public keys into client bundles.
  const supabasePublishableKey =
    readOptionalEnvValue(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ??
    readOptionalEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  return {
    appUrl,
    supabaseUrl,
    supabasePublishableKey,
    supabaseAnonKey: supabasePublishableKey,
  };
}

/**
 * On-demand validator for Supabase URL + publishable key integration (Phase 3+).
 */
export function requirePublicSupabaseEnv(): PublicSupabaseEnv {
  const env = getPublicEnv();
  const supabaseUrl = requireEnvValue(
    env.supabaseUrl,
    "NEXT_PUBLIC_SUPABASE_URL",
    "Supabase",
  );
  const supabasePublishableKey = requireEnvValue(
    env.supabasePublishableKey,
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "Supabase",
  );

  return {
    supabaseUrl,
    supabasePublishableKey,
    supabaseAnonKey: supabasePublishableKey,
  };
}

export function getPublicEnvStatus(): PublicEnvStatus {
  const env = getPublicEnv();
  return {
    hasAppUrl: Boolean(readOptionalEnvValue(process.env.NEXT_PUBLIC_APP_URL)),
    hasSupabasePublicConfig: Boolean(env.supabaseUrl && env.supabasePublishableKey),
  };
}
