import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getRequiredSupabaseConfig, getSupabaseConnectionStatus } from "./config";

/**
 * Creates a Supabase client for browser components using ONLY the public
 * project URL and publishable key. Throws a safe AppError if unconfigured.
 */
export function createSupabaseBrowserClient(): SupabaseClient<Database> {
  const { url, publishableKey } = getRequiredSupabaseConfig();
  return createBrowserClient<Database>(url, publishableKey);
}

/**
 * Gracefully returns a browser Supabase client when configured, or null when
 * optional Supabase environment variables are absent in local preview mode.
 */
export function createOptionalSupabaseBrowserClient(): SupabaseClient<Database> | null {
  const status = getSupabaseConnectionStatus();
  if (!status.isConfigured) {
    return null;
  }

  return createSupabaseBrowserClient();
}
