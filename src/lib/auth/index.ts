/**
 * Public and shared authentication utilities (no server-only dependencies).
 * Server-side user/profile helpers must be imported from "@/lib/auth/profile".
 */
export {
  normalizeAuthError,
  type NormalizedAuthError,
  type NormalizedAuthErrorCode,
} from "./errors";
export {
  PORTAL_ROUTE_PREFIXES,
  PROTECTED_ROUTE_PREFIXES,
  PUBLIC_AUTH_ROUTES,
  RECOVERY_UPDATE_ROUTE,
  buildLoginPath,
  buildLoginRedirectUrl,
  getDefaultRedirectForRole,
  isAllowedRouteForRole,
  isPortalRoute,
  isProtectedRoute,
  isPublicRoute,
  isRecoveryRoute,
  sanitizeRedirectPath,
} from "./redirects";
