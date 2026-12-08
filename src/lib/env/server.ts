import "server-only";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { readOptionalEnvValue, requireEnvValue, validateHttpUrlEnv } from "./helpers";

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

export interface ServerEnv {
  readonly supabaseServiceRoleKey: string | undefined;
  readonly geminiApiKey: string | undefined;
  readonly geminiModel: string | undefined;
}

export interface SupabaseAdminEnv {
  readonly supabaseUrl: string;
  readonly supabaseServiceRoleKey: string;
}

export interface GeminiServerEnv {
  readonly geminiApiKey: string;
  readonly geminiModel: string;
}

export interface ServerIntegrationStatus {
  readonly hasSupabaseServiceRoleKey: boolean;
  readonly hasGeminiApiKey: boolean;
}

function assertServerRuntime(): void {
  if (typeof window !== "undefined") {
    throw new AppError("Server configuration cannot be accessed in browser code.", {
      code: ERROR_CODES.CLIENT_CONTEXT_ERROR,
      statusCode: 500,
      internalMessage:
        "Attempted to read server-only environment configuration from a browser runtime.",
    });
  }
}

/**
 * Reads server-only secrets without exposing them to client bundles.
 * Never logs or returns secret values in error messages or status objects.
 */
export function getServerEnv(): ServerEnv {
  assertServerRuntime();

  return {
    supabaseServiceRoleKey: readOptionalEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY),
    geminiApiKey: readOptionalEnvValue(process.env.GEMINI_API_KEY),
    geminiModel: readOptionalEnvValue(process.env.GEMINI_MODEL),
  };
}

/**
 * On-demand validator for privileged server-side Supabase operations (Phase 3+).
 */
export function requireSupabaseAdminEnv(): SupabaseAdminEnv {
  assertServerRuntime();
  const supabaseUrl = validateHttpUrlEnv(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    "NEXT_PUBLIC_SUPABASE_URL",
  );
  const { supabaseServiceRoleKey } = getServerEnv();

  return {
    supabaseUrl: requireEnvValue(supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL", "Supabase Admin"),
    supabaseServiceRoleKey: requireEnvValue(
      supabaseServiceRoleKey,
      "SUPABASE_SERVICE_ROLE_KEY",
      "Supabase Admin",
    ),
  };
}

/**
 * On-demand validator for server-side Gemini API calls (Phase 5+).
 */
export function requireGeminiEnv(): GeminiServerEnv {
  const { geminiApiKey, geminiModel } = getServerEnv();

  return {
    geminiApiKey: requireEnvValue(geminiApiKey, "GEMINI_API_KEY", "Gemini API"),
    geminiModel: geminiModel ?? DEFAULT_GEMINI_MODEL,
  };
}

export function getServerIntegrationStatus(): ServerIntegrationStatus {
  const env = getServerEnv();
  return {
    hasSupabaseServiceRoleKey: Boolean(env.supabaseServiceRoleKey),
    hasGeminiApiKey: Boolean(env.geminiApiKey),
  };
}
