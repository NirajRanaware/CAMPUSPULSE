import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import {
  buildLoginRedirectUrl,
  getDefaultRedirectForRole,
  isAllowedRouteForRole,
  isPortalRoute,
  isProtectedRoute,
  isRecoveryRoute,
} from "@/lib/auth/redirects";
import { getRequiredSupabaseConfig, getSupabaseConnectionStatus } from "@/lib/supabase";
import type { Database, DatabaseUserRole } from "@/types/database";

export interface ProxySessionDeps {
  isConfigured?: () => boolean;
  createClient?: (request: NextRequest, getResponse: () => NextResponse, setResponse: (next: NextResponse) => void) => SupabaseClient<Database>;
}

function createDefaultProxyClient(
  request: NextRequest,
  getResponse: () => NextResponse,
  setResponse: (next: NextResponse) => void,
): SupabaseClient<Database> {
  const { url, publishableKey } = getRequiredSupabaseConfig();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }

        const updatedResponse = NextResponse.next({
          request,
        });

        for (const { name, value, options } of cookiesToSet) {
          updatedResponse.cookies.set(name, value, options);
        }

        // Preserve any non-cookie response state if needed.
        void getResponse();
        setResponse(updatedResponse);
      },
    },
  });
}

function redirectWithCookies(target: URL, sourceResponse: NextResponse): NextResponse {
  const redirectResponse = NextResponse.redirect(target);
  for (const cookie of sourceResponse.cookies.getAll()) {
    redirectResponse.cookies.set(cookie);
  }
  return redirectResponse;
}

/**
 * Refreshes Supabase Auth session cookies via getUser() and protects
 * /student/* and /management/* routes without blocking public pages.
 */
export async function updateSupabaseSession(
  request: NextRequest,
  deps: ProxySessionDeps = {},
): Promise<NextResponse> {
  let response = NextResponse.next({
    request,
  });

  const pathname = request.nextUrl.pathname;
  const routeIsProtected = isProtectedRoute(pathname);
  const configured =
    deps.isConfigured?.() ?? getSupabaseConnectionStatus().isConfigured;

  if (!configured) {
    if (routeIsProtected && !isPortalRoute(pathname)) {
      const target = buildLoginRedirectUrl(request.url, {
        reason: "auth_required",
        redirectTo: `${pathname}${request.nextUrl.search}`,
      });
      return NextResponse.redirect(target);
    }

    return response;
  }

  const supabase = (deps.createClient ?? createDefaultProxyClient)(
    request,
    () => response,
    (next) => {
      response = next;
    },
  );

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (!routeIsProtected) {
    return response;
  }

  if (authError || !user) {
    // Allow unauthenticated demo visitors to open /student/* and /management/*
    // cleanly; Server Components enforce read-only sample data and never read DB.
    if (isPortalRoute(pathname)) {
      return response;
    }

    const target = buildLoginRedirectUrl(request.url, {
      reason: "auth_required",
      redirectTo: `${pathname}${request.nextUrl.search}`,
    });
    return redirectWithCookies(target, response);
  }

  if (isRecoveryRoute(pathname)) {
    return response;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    const target = buildLoginRedirectUrl(request.url, {
      reason: "profile_unavailable",
    });
    return redirectWithCookies(target, response);
  }

  const verifiedRole = profile.role as DatabaseUserRole;
  if (!isAllowedRouteForRole(pathname, verifiedRole)) {
    const roleHome = new URL(getDefaultRedirectForRole(verifiedRole), request.url);
    return redirectWithCookies(roleHome, response);
  }

  return response;
}
