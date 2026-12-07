import { readOptionalEnvValue, requireEnvValue, validateHttpUrlEnv } from "./helpers";

const DEFAULT_APP_URL = "http://localhost:3000";

export interface PublicEnv {
  readonly appUrl: string;
  readonly supabaseUrl: string | undefined;
  readonly supabaseAnonKey: string | undefined;
}

export interface PublicSupabaseEnv {
  readonly supabaseUrl: string;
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
  const supabaseAnonKey = readOptionalEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  return {
    appUrl,
    supabaseUrl,
    supabaseAnonKey,
  };
}

/**
 * On-demand validator for future client-side Supabase integration (Phase 3+).
 */
export function requirePublicSupabaseEnv(): PublicSupabaseEnv {
  const env = getPublicEnv();
  return {
    supabaseUrl: requireEnvValue(env.supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL", "Supabase"),
    supabaseAnonKey: requireEnvValue(
      env.supabaseAnonKey,
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "Supabase",
    ),
  };
}

export function getPublicEnvStatus(): PublicEnvStatus {
  const env = getPublicEnv();
  return {
    hasAppUrl: Boolean(readOptionalEnvValue(process.env.NEXT_PUBLIC_APP_URL)),
    hasSupabasePublicConfig: Boolean(env.supabaseUrl && env.supabaseAnonKey),
  };
}
