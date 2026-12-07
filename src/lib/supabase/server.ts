import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, ERROR_CODES, normalizeAppError } from "@/lib/errors";
import type { Database } from "@/types/database";
import {
  getRequiredSupabaseConfig,
  getSupabaseConnectionStatus,
  type SupabaseReadinessStatus,
} from "./config";

export interface SupabaseCookieRecord {
  readonly name: string;
  readonly value: string;
}

export interface SupabaseCookieStoreAdapter {
  getAll(): SupabaseCookieRecord[];
  set(name: string, value: string, options?: CookieOptions): void;
}

export type SupabaseConnectivityState =
  | "unconfigured"
  | "reachable"
  | "unreachable";

export interface SupabaseConnectivityReport {
  readonly state: SupabaseConnectivityState;
  readonly readiness: SupabaseReadinessStatus;
  readonly liveCheckPerformed: boolean;
  readonly isReachable: boolean;
  readonly httpStatus?: number;
  readonly message: string;
}

function assertServerContext(): void {
  if (typeof window !== "undefined") {
    throw new AppError("Server Supabase client cannot be created in browser code.", {
      code: ERROR_CODES.CLIENT_CONTEXT_ERROR,
      statusCode: 500,
      internalMessage:
        "Attempted to invoke createSupabaseServerClient or checkSupabaseConnectivity in a browser runtime.",
    });
  }
}

/**
 * Creates a per-request Supabase SSR client wired to Next.js cookies().
 * Cookie mutations inside read-only Server Component renders are safely ignored
 * until session middleware/route handlers are added in later milestones.
 */
export async function createSupabaseServerClient(
  cookieStoreAdapter?: SupabaseCookieStoreAdapter,
): Promise<SupabaseClient<Database>> {
  assertServerContext();

  const { url, publishableKey } = getRequiredSupabaseConfig();
  const cookieStore =
    cookieStoreAdapter ?? (await (await import("next/headers")).cookies());

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot mutate response headers; session refresh
          // cookies are handled by Route Handlers or Middleware in Phase 3.3+.
        }
      },
    },
  });
}

/**
 * Safe, table-free server readiness check.
 * Does not fail if configuration is missing; when credentials are provided,
 * performs a read-only Auth settings probe using only the public publishable key.
 */
export async function checkSupabaseConnectivity(
  fetchImpl: typeof fetch = fetch,
): Promise<SupabaseConnectivityReport> {
  assertServerContext();

  const readiness = getSupabaseConnectionStatus();
  if (!readiness.isConfigured) {
    return {
      state: "unconfigured",
      readiness,
      liveCheckPerformed: false,
      isReachable: false,
      message: readiness.message,
    };
  }

  const { url, publishableKey } = getRequiredSupabaseConfig();
  const endpoint = `${url.replace(/\/+$/, "")}/auth/v1/settings`;

  try {
    const response = await fetchImpl(endpoint, {
      method: "GET",
      headers: {
        apikey: publishableKey,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });

    if (response.ok) {
      return {
        state: "reachable",
        readiness,
        liveCheckPerformed: true,
        isReachable: true,
        httpStatus: response.status,
        message: "Supabase Auth health endpoint responded successfully.",
      };
    }

    return {
      state: "unreachable",
      readiness,
      liveCheckPerformed: true,
      isReachable: false,
      httpStatus: response.status,
      message: `Supabase endpoint returned HTTP ${response.status}. Verify project URL and publishable key.`,
    };
  } catch (error) {
    const normalized = normalizeAppError(
      error,
      "Unable to reach configured Supabase endpoint.",
    );

    return {
      state: "unreachable",
      readiness,
      liveCheckPerformed: true,
      isReachable: false,
      message: normalized.userMessage,
    };
  }
}
