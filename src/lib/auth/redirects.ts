import type { DatabaseUserRole } from "@/types/database";

export const PUBLIC_AUTH_ROUTES = [
  "/",
  "/login",
  "/register",
  "/design-system",
  "/auth/callback",
] as const;

export const PORTAL_ROUTE_PREFIXES = ["/student", "/management"] as const;
export const RECOVERY_UPDATE_ROUTE = "/update-password" as const;
export const NOTIFICATIONS_ROUTE = "/notifications" as const;
export const PROTECTED_ROUTE_PREFIXES = [
  ...PORTAL_ROUTE_PREFIXES,
  RECOVERY_UPDATE_ROUTE,
  NOTIFICATIONS_ROUTE,
] as const;

export function isPublicRoute(pathname: string): boolean {
  return (PUBLIC_AUTH_ROUTES as readonly string[]).includes(pathname);
}

export function isPortalRoute(pathname: string): boolean {
  return PORTAL_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function isRecoveryRoute(pathname: string): boolean {
  return (
    pathname === RECOVERY_UPDATE_ROUTE ||
    pathname.startsWith(`${RECOVERY_UPDATE_ROUTE}/`)
  );
}

export function isProtectedRoute(pathname: string): boolean {
  return PROTECTED_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function getDefaultRedirectForRole(role: DatabaseUserRole): string {
  switch (role) {
    case "department_staff":
    case "admin":
      return "/management/dashboard";
    case "student":
    default:
      return "/student/dashboard";
  }
}

export function isAllowedRouteForRole(
  pathname: string,
  role: DatabaseUserRole,
): boolean {
  if (pathname === "/student" || pathname.startsWith("/student/")) {
    return role === "student";
  }

  if (pathname === "/management" || pathname.startsWith("/management/")) {
    return role === "department_staff" || role === "admin";
  }

  return true;
}

/**
 * Validates that a redirect target is a strictly relative internal path.
 * Blocks protocol-relative ("//evil.com"), absolute URLs, backslashes, and auth loops.
 */
export function sanitizeRedirectPath(
  candidate: string | null | undefined,
  fallback = "/student/dashboard",
): string {
  if (!candidate) {
    return fallback;
  }

  const trimmed = candidate.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\") ||
    /[\r\n\t]/.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") {
      return fallback;
    }

    const normalizedPath = parsed.pathname;
    if (
      normalizedPath === "/login" ||
      normalizedPath === "/register" ||
      normalizedPath.startsWith("/auth/")
    ) {
      return fallback;
    }

    return `${normalizedPath}${parsed.search}`;
  } catch {
    return fallback;
  }
}

export function buildLoginPath(
  options: {
    redirectTo?: string;
    reason?: string;
  } = {},
): string {
  const params = new URLSearchParams();

  if (options.reason) {
    params.set("reason", options.reason);
  }

  if (options.redirectTo) {
    const safeTarget = sanitizeRedirectPath(options.redirectTo, "");
    const targetPath = safeTarget.split("?")[0] ?? "";
    if (
      safeTarget.length > 0 &&
      isProtectedRoute(targetPath) &&
      !isRecoveryRoute(targetPath)
    ) {
      params.set("redirectTo", safeTarget);
    }
  }

  const query = params.toString();
  return query ? `/login?${query}` : "/login";
}

export function buildLoginRedirectUrl(
  requestUrl: string | URL,
  options: {
    redirectTo?: string;
    reason?: string;
  } = {},
): URL {
  return new URL(buildLoginPath(options), requestUrl);
}
