/**
 * Public and browser-safe Supabase helpers only.
 * Server-side SSR clients and connectivity probes must be imported explicitly
 * from "@/lib/supabase/server".
 */
export {
  getRequiredSupabaseConfig,
  getSupabaseConnectionStatus,
  SUPABASE_PUBLIC_ENV_VARS,
  type SupabaseConnectionConfig,
  type SupabaseReadinessStatus,
} from "./config";
export {
  createOptionalSupabaseBrowserClient,
  createSupabaseBrowserClient,
} from "./client";
