import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import type { Database, DatabaseUserRole } from "@/types/database";
import { normalizeAuthError } from "@/lib/auth/errors";
import {
  ensureStudentProfile,
  getInitialsFromName,
  getRoleDisplayLabel,
  getServerAuthContext,
} from "@/lib/auth/profile";
import {
  buildLoginPath,
  buildLoginRedirectUrl,
  getDefaultRedirectForRole,
  isAllowedRouteForRole,
  isProtectedRoute,
  isPublicRoute,
  sanitizeRedirectPath,
} from "@/lib/auth/redirects";
import { updateSupabaseSession } from "@/lib/supabase/proxy";
import {
  authenticateWithPassword,
  handleAuthCallback,
  registerStudentAccount,
  sendPasswordResetEmail,
  signOutCurrentSession,
  updateAccountPassword,
} from "@/features/authentication/service";
import { validateUpdatePasswordForm } from "@/features/authentication/validation";

interface MockProfileRow {
  id: string;
  full_name: string;
  role: DatabaseUserRole;
  department_id: string | null;
}

function createMockSupabaseClient(options: {
  user?: { id: string; email?: string } | null;
  authError?: { message: string; status?: number } | null;
  sessionPresent?: boolean;
  existingProfile?: MockProfileRow | null;
  selectProfileError?: { code?: string; message: string } | null;
  insertProfileError?: { code?: string; message: string } | null;
  signOutError?: { message: string } | null;
  exchangeCodeError?: { message: string; code?: string } | null;
  updateUserError?: { message: string; code?: string } | null;
  onSignUp?: (payload: Record<string, unknown>) => void;
  onProfileInsert?: (payload: Record<string, unknown>) => void;
  onResetPassword?: (email: string, opts?: Record<string, unknown>) => void;
  onUpdateUser?: (payload: Record<string, unknown>) => void;
}) {
  let storedProfile = options.existingProfile ?? null;

  const client = {
    auth: {
      async getUser() {
        return {
          data: { user: options.user ?? null },
          error: options.authError ?? null,
        };
      },
      async signInWithPassword() {
        if (options.authError) {
          return { data: { user: null, session: null }, error: options.authError };
        }
        return {
          data: {
            user: options.user ?? null,
            session: options.user ? { access_token: "mock-token" } : null,
          },
          error: null,
        };
      },
      async signUp(payload: Record<string, unknown>) {
        options.onSignUp?.(payload);
        if (options.authError) {
          return { data: { user: null, session: null }, error: options.authError };
        }
        const createdUser = options.user ?? { id: "user-student-1", email: "student@campus.edu" };
        return {
          data: {
            user: createdUser,
            session: options.sessionPresent ? { access_token: "mock-session" } : null,
          },
          error: null,
        };
      },
      async resetPasswordForEmail(email: string, opts?: Record<string, unknown>) {
        options.onResetPassword?.(email, opts);
        return { error: options.authError ?? null };
      },
      async signOut() {
        return { error: options.signOutError ?? null };
      },
      async exchangeCodeForSession(code: string) {
        if (!code || options.exchangeCodeError) {
          return {
            data: { user: null, session: null },
            error: options.exchangeCodeError ?? { message: "Invalid code" },
          };
        }
        return {
          data: {
            user: options.user ?? null,
            session: options.user ? { access_token: "recovery-session" } : null,
          },
          error: null,
        };
      },
      async updateUser(payload: Record<string, unknown>) {
        options.onUpdateUser?.(payload);
        if (options.updateUserError) {
          return {
            data: { user: null },
            error: options.updateUserError,
          };
        }
        return {
          data: { user: options.user ?? null },
          error: null,
        };
      },
    },
    from(table: string) {
      assert.equal(table, "profiles");
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  if (options.selectProfileError) {
                    return { data: null, error: options.selectProfileError };
                  }
                  return { data: storedProfile, error: null };
                },
              };
            },
          };
        },
        insert(payload: MockProfileRow) {
          options.onProfileInsert?.(payload as unknown as Record<string, unknown>);
          return {
            select() {
              return {
                async single() {
                  if (options.insertProfileError) {
                    return { data: null, error: options.insertProfileError };
                  }
                  storedProfile = {
                    id: payload.id,
                    full_name: payload.full_name,
                    role: payload.role,
                    department_id: payload.department_id ?? null,
                  };
                  return { data: storedProfile, error: null };
                },
              };
            },
          };
        },
      };
    },
  };

  return client as unknown as SupabaseClient<Database>;
}

describe("Milestone 3.3 — Route & Open-Redirect Safety", () => {
  it("classifies public and protected routes strictly without prefix confusion", () => {
    assert.equal(isPublicRoute("/"), true);
    assert.equal(isPublicRoute("/login"), true);
    assert.equal(isPublicRoute("/register"), true);
    assert.equal(isPublicRoute("/design-system"), true);
    assert.equal(isPublicRoute("/auth/callback"), true);

    assert.equal(isProtectedRoute("/"), false);
    assert.equal(isProtectedRoute("/login"), false);
    assert.equal(isProtectedRoute("/student"), true);
    assert.equal(isProtectedRoute("/student/dashboard"), true);
    assert.equal(isProtectedRoute("/management"), true);
    assert.equal(isProtectedRoute("/management/issues"), true);
    assert.equal(isProtectedRoute("/student-preview"), false);
  });

  it("blocks open-redirect payloads and auth-route redirect loops", () => {
    assert.equal(sanitizeRedirectPath(undefined, "/student/dashboard"), "/student/dashboard");
    assert.equal(sanitizeRedirectPath("https://evil.com/phish", "/student/dashboard"), "/student/dashboard");
    assert.equal(sanitizeRedirectPath("//evil.com", "/student/dashboard"), "/student/dashboard");
    assert.equal(sanitizeRedirectPath("///evil.com", "/student/dashboard"), "/student/dashboard");
    assert.equal(sanitizeRedirectPath("/\\evil.com", "/student/dashboard"), "/student/dashboard");
    assert.equal(sanitizeRedirectPath("javascript:alert(1)", "/student/dashboard"), "/student/dashboard");
    assert.equal(sanitizeRedirectPath("/login", "/student/dashboard"), "/student/dashboard");
    assert.equal(sanitizeRedirectPath("/register?next=1", "/student/dashboard"), "/student/dashboard");
    assert.equal(sanitizeRedirectPath("/auth/callback", "/student/dashboard"), "/student/dashboard");
    assert.equal(sanitizeRedirectPath("/student/my-reports?status=open"), "/student/my-reports?status=open");
  });

  it("maps verified roles to default dashboards and enforces portal separation", () => {
    assert.equal(getDefaultRedirectForRole("student"), "/student/dashboard");
    assert.equal(getDefaultRedirectForRole("department_staff"), "/management/dashboard");
    assert.equal(getDefaultRedirectForRole("admin"), "/management/dashboard");

    assert.equal(isAllowedRouteForRole("/student/report", "student"), true);
    assert.equal(isAllowedRouteForRole("/management/dashboard", "student"), false);
    assert.equal(isAllowedRouteForRole("/management/issues", "department_staff"), true);
    assert.equal(isAllowedRouteForRole("/student/dashboard", "department_staff"), false);
    assert.equal(isAllowedRouteForRole("/management/analytics", "admin"), true);
  });

  it("constructs safe login redirect URLs for both relative string and base URL forms", () => {
    const relative = buildLoginPath({
      reason: "auth_required",
      redirectTo: "/student/report",
    });
    assert.equal(relative, "/login?reason=auth_required&redirectTo=%2Fstudent%2Freport");

    const absolute = buildLoginRedirectUrl("http://localhost:3000/management/issues", {
      reason: "auth_required",
      redirectTo: "https://evil.com",
    });
    assert.equal(absolute.pathname, "/login");
    assert.equal(absolute.searchParams.get("reason"), "auth_required");
    assert.equal(absolute.searchParams.get("redirectTo"), null);
  });
});

describe("Milestone 3.3 — Error Normalization & Profile Sync", () => {
  it("normalizes Supabase errors safely without exposing internal payloads", () => {
    const badCreds = normalizeAuthError({ message: "Invalid login credentials", status: 400 });
    assert.equal(badCreds.code, "invalid_credentials");
    assert.match(badCreds.message, /Invalid email or password/i);

    const rateLimit = normalizeAuthError({ message: "Rate limit exceeded", status: 429 });
    assert.equal(rateLimit.code, "rate_limited");

    const unknown = normalizeAuthError(new Error("raw secret=xyz token=123"));
    assert.equal(unknown.message.includes("secret=xyz"), false);
    assert.equal(unknown.message.includes("token=123"), false);
  });

  it("creates student profile safely, preserves elevated roles, and handles RLS denial", async () => {
    let insertedRole: string | undefined;
    const mockNewUserClient = createMockSupabaseClient({
      existingProfile: null,
      onProfileInsert: (payload) => {
        insertedRole = String(payload.role);
      },
    });

    const created = await ensureStudentProfile(
      mockNewUserClient,
      { id: "stu-1" },
      "  Aarav Sharma  ",
    );
    assert.equal(created.ok, true);
    if (created.ok) {
      assert.equal(created.created, true);
      assert.equal(created.profile.role, "student");
      assert.equal(created.profile.fullName, "Aarav Sharma");
    }
    assert.equal(insertedRole, "student");

    const mockStaffClient = createMockSupabaseClient({
      existingProfile: {
        id: "staff-1",
        full_name: "Priya Nair",
        role: "department_staff",
        department_id: "dept-it",
      },
    });
    const preserved = await ensureStudentProfile(
      mockStaffClient,
      { id: "staff-1" },
      "Attempt Override Name",
    );
    assert.equal(preserved.ok, true);
    if (preserved.ok) {
      assert.equal(preserved.created, false);
      assert.equal(preserved.profile.role, "department_staff");
      assert.equal(preserved.profile.fullName, "Priya Nair");
    }

    const rlsDeniedClient = createMockSupabaseClient({
      existingProfile: null,
      insertProfileError: { code: "42501", message: "new row violates row-level security policy" },
    });
    const rlsResult = await ensureStudentProfile(rlsDeniedClient, { id: "stu-2" }, "Student Two");
    assert.equal(rlsResult.ok, false);
    if (!rlsResult.ok) {
      assert.equal(rlsResult.reason, "permission_denied");
    }
  });

  it("resolves server auth context states cleanly", async () => {
    const unauthClient = createMockSupabaseClient({ user: null });
    const unauthState = await getServerAuthContext(unauthClient);
    assert.equal(unauthState.status, "unauthenticated");

    const noProfileClient = createMockSupabaseClient({
      user: { id: "user-1", email: "user@campus.edu" },
      existingProfile: null,
    });
    const missingProfileState = await getServerAuthContext(noProfileClient);
    assert.equal(missingProfileState.status, "profile_unavailable");

    const validClient = createMockSupabaseClient({
      user: { id: "admin-1", email: "admin@campus.edu" },
      existingProfile: {
        id: "admin-1",
        full_name: "Meera Kulkarni",
        role: "admin",
        department_id: null,
      },
    });
    const validState = await getServerAuthContext(validClient);
    assert.equal(validState.status, "authenticated");
    if (validState.status === "authenticated") {
      assert.equal(validState.profile.role, "admin");
    }

    assert.equal(getInitialsFromName("Meera Kulkarni"), "MK");
    assert.equal(getRoleDisplayLabel("department_staff"), "Department Staff");
  });
});

describe("Milestone 3.3 — Authentication Service Workflows", () => {
  it("handles unconfigured login cleanly and validates inputs", async () => {
    const badForm = await authenticateWithPassword(
      { email: "not-an-email", password: "" },
      { isConfigured: () => true },
    );
    assert.equal(badForm.ok, false);
    assert.ok(badForm.fieldErrors.email);
    assert.ok(badForm.fieldErrors.password);

    const unconfigured = await authenticateWithPassword(
      { email: "student@campus.edu", password: "Password123" },
      { isConfigured: () => false },
    );
    assert.equal(unconfigured.ok, false);
    assert.match(unconfigured.formError ?? "", /not configured/i);
  });

  it("authenticates users and enforces verified role redirects", async () => {
    const studentClient = createMockSupabaseClient({
      user: { id: "stu-1", email: "student@campus.edu" },
      existingProfile: {
        id: "stu-1",
        full_name: "Rohan Verma",
        role: "student",
        department_id: null,
      },
    });

    const studentRedirect = await authenticateWithPassword(
      {
        email: "student@campus.edu",
        password: "Password123",
        redirectTo: "/student/report",
      },
      { isConfigured: () => true, getClient: async () => studentClient },
    );
    assert.equal(studentRedirect.ok, true);
    assert.equal(studentRedirect.redirectTo, "/student/report");

    // Student cannot hijack redirectTo into management portal or external origin
    const blockedCrossRole = await authenticateWithPassword(
      {
        email: "student@campus.edu",
        password: "Password123",
        redirectTo: "/management/issues",
      },
      { isConfigured: () => true, getClient: async () => studentClient },
    );
    assert.equal(blockedCrossRole.ok, true);
    assert.equal(blockedCrossRole.redirectTo, "/student/dashboard");

    const blockedExternal = await authenticateWithPassword(
      {
        email: "student@campus.edu",
        password: "Password123",
        redirectTo: "https://attacker.example",
      },
      { isConfigured: () => true, getClient: async () => studentClient },
    );
    assert.equal(blockedExternal.ok, true);
    assert.equal(blockedExternal.redirectTo, "/student/dashboard");
  });

  it("registers students with locked student role even if elevated role is supplied", async () => {
    let capturedSignUpMeta: Record<string, unknown> | undefined;
    let capturedProfileInsert: Record<string, unknown> | undefined;

    const client = createMockSupabaseClient({
      user: { id: "new-stu", email: "new@campus.edu" },
      sessionPresent: true,
      existingProfile: null,
      onSignUp: (payload) => {
        capturedSignUpMeta = (payload.options as Record<string, unknown>)?.data as Record<string, unknown>;
      },
      onProfileInsert: (payload) => {
        capturedProfileInsert = payload;
      },
    });

    const result = await registerStudentAccount(
      {
        fullName: "Neha Patil",
        email: "new@campus.edu",
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
        acceptTerms: true,
        role: "admin",
      },
      {
        isConfigured: () => true,
        getClient: async () => client,
        getAppUrl: () => "http://localhost:3000",
      },
    );

    assert.equal(result.ok, true);
    assert.equal(result.redirectTo, "/student/dashboard");
    assert.equal(capturedSignUpMeta?.role, undefined);
    assert.equal(capturedProfileInsert?.role, "student");
  });

  it("handles email confirmation required during registration and password reset", async () => {
    const pendingClient = createMockSupabaseClient({
      user: { id: "confirm-stu", email: "confirm@campus.edu" },
      sessionPresent: false,
    });

    const registerRes = await registerStudentAccount(
      {
        fullName: "Kabir Rao",
        email: "confirm@campus.edu",
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
        acceptTerms: true,
      },
      {
        isConfigured: () => true,
        getClient: async () => pendingClient,
        getAppUrl: () => "http://localhost:3000",
      },
    );

    assert.equal(registerRes.ok, true);
    assert.equal(registerRes.requiresEmailConfirmation, true);

    let resetRedirect: string | undefined;
    const resetClient = createMockSupabaseClient({
      onResetPassword: (_email, opts) => {
        resetRedirect = String(opts?.redirectTo);
      },
    });
    const resetRes = await sendPasswordResetEmail("kabir@campus.edu", {
      isConfigured: () => true,
      getClient: async () => resetClient,
      getAppUrl: () => "http://localhost:3000",
    });
    assert.equal(resetRes.ok, true);
    assert.equal(
      resetRedirect,
      "http://localhost:3000/auth/callback?next=/update-password",
    );
  });

  it("validates password updates cleanly and blocks unauthenticated updates", async () => {
    const emptyValidation = validateUpdatePasswordForm({
      password: "",
      confirmPassword: "",
    });
    assert.equal(emptyValidation.isValid, false);
    assert.ok(emptyValidation.errors.password);
    assert.ok(emptyValidation.errors.confirmPassword);

    const mismatchValidation = validateUpdatePasswordForm({
      password: "StrongPassword1!",
      confirmPassword: "DifferentPassword1!",
    });
    assert.equal(mismatchValidation.isValid, false);
    assert.equal(mismatchValidation.errors.confirmPassword, "Passwords do not match.");
    assert.equal(JSON.stringify(mismatchValidation).includes("StrongPassword1!"), false);

    const shortValidation = validateUpdatePasswordForm({
      password: "short",
      confirmPassword: "short",
    });
    assert.equal(shortValidation.isValid, false);
    assert.match(shortValidation.errors.password ?? "", /at least 8 characters/i);

    const unauthClient = createMockSupabaseClient({ user: null });
    const unauthUpdate = await updateAccountPassword(
      { password: "NewStrongPassword1!", confirmPassword: "NewStrongPassword1!" },
      { isConfigured: () => true, getClient: async () => unauthClient },
    );
    assert.equal(unauthUpdate.ok, false);
    assert.equal(unauthUpdate.sessionExpired, true);
    assert.match(unauthUpdate.formError ?? "", /expired|missing/i);

    const expiredSessionClient = createMockSupabaseClient({
      user: { id: "stu-1", email: "student@campus.edu" },
      updateUserError: {
        code: "session_not_found",
        message: "Auth session missing!",
      },
    });
    const expiredUpdate = await updateAccountPassword(
      { password: "NewStrongPassword1!", confirmPassword: "NewStrongPassword1!" },
      { isConfigured: () => true, getClient: async () => expiredSessionClient },
    );
    assert.equal(expiredUpdate.ok, false);
    assert.equal(expiredUpdate.sessionExpired, true);
  });

  it("completes password updates safely and normalizes Supabase update failures", async () => {
    let updatedPayload: Record<string, unknown> | undefined;
    const studentRecoveryClient = createMockSupabaseClient({
      user: { id: "stu-1", email: "student@campus.edu" },
      existingProfile: {
        id: "stu-1",
        full_name: "Rohan Verma",
        role: "student",
        department_id: null,
      },
      onUpdateUser: (payload) => {
        updatedPayload = payload;
      },
    });

    const success = await updateAccountPassword(
      { password: "NewStrongPassword1!", confirmPassword: "NewStrongPassword1!" },
      { isConfigured: () => true, getClient: async () => studentRecoveryClient },
    );
    assert.equal(success.ok, true);
    assert.equal(updatedPayload?.password, "NewStrongPassword1!");
    assert.equal(success.redirectTo, "/student/dashboard");

    const noProfileRecoveryClient = createMockSupabaseClient({
      user: { id: "user-no-profile", email: "pending@campus.edu" },
      existingProfile: null,
    });
    const safeFallback = await updateAccountPassword(
      { password: "NewStrongPassword1!", confirmPassword: "NewStrongPassword1!" },
      { isConfigured: () => true, getClient: async () => noProfileRecoveryClient },
    );
    assert.equal(safeFallback.ok, true);
    assert.equal(safeFallback.redirectTo, "/login");

    const samePasswordClient = createMockSupabaseClient({
      user: { id: "stu-1", email: "student@campus.edu" },
      updateUserError: {
        code: "same_password",
        message: "New password should be different from the old password.",
      },
    });
    const samePassResult = await updateAccountPassword(
      { password: "OldPassword123!", confirmPassword: "OldPassword123!" },
      { isConfigured: () => true, getClient: async () => samePasswordClient },
    );
    assert.equal(samePassResult.ok, false);
    assert.match(samePassResult.formError ?? "", /different from your current password/i);
    assert.equal(JSON.stringify(samePassResult).includes("OldPassword123!"), false);
  });

  it("handles PKCE auth callbacks cleanly for recovery vs login without open redirects", async () => {
    const unconfiguredRes = await handleAuthCallback(
      new NextRequest("http://localhost:3000/auth/callback?code=pkce-1&next=/update-password"),
      { isConfigured: () => false },
    );
    assert.equal(unconfiguredRes.status, 307);
    assert.equal(
      unconfiguredRes.headers.get("location"),
      "http://localhost:3000/login?reason=auth_required",
    );

    const adminClient = createMockSupabaseClient({
      user: { id: "admin-1", email: "admin@campus.edu" },
      existingProfile: {
        id: "admin-1",
        full_name: "Admin User",
        role: "admin",
        department_id: null,
      },
    });

    // Recovery flow must land on /update-password instead of skipping to /management/dashboard
    const recoveryRes = await handleAuthCallback(
      new NextRequest("http://localhost:3000/auth/callback?code=pkce-recovery&next=/update-password"),
      { isConfigured: () => true, getClient: async () => adminClient },
    );
    assert.equal(recoveryRes.status, 307);
    assert.equal(
      recoveryRes.headers.get("location"),
      "http://localhost:3000/update-password",
    );

    // Open redirect attempts must be rejected cleanly
    const openRedirectRes = await handleAuthCallback(
      new NextRequest("http://localhost:3000/auth/callback?code=pkce-login&next=//evil.example/phish"),
      { isConfigured: () => true, getClient: async () => adminClient },
    );
    assert.equal(openRedirectRes.status, 307);
    assert.equal(
      openRedirectRes.headers.get("location"),
      "http://localhost:3000/management/dashboard",
    );

    // Expired/reused recovery code fails closed
    const expiredCodeClient = createMockSupabaseClient({
      exchangeCodeError: { message: "Auth code expired" },
    });
    const expiredRes = await handleAuthCallback(
      new NextRequest("http://localhost:3000/auth/callback?code=expired&next=/update-password"),
      { isConfigured: () => true, getClient: async () => expiredCodeClient },
    );
    assert.equal(expiredRes.status, 307);
    assert.equal(
      expiredRes.headers.get("location"),
      "http://localhost:3000/login?reason=auth_callback_error",
    );
  });

  it("signs out cleanly both when configured and unconfigured", async () => {
    const unconfigured = await signOutCurrentSession({ isConfigured: () => false });
    assert.equal(unconfigured.ok, true);
    assert.equal(unconfigured.redirectTo, "/login");

    const failClient = createMockSupabaseClient({
      signOutError: { message: "network timeout" },
    });
    const failedSignOut = await signOutCurrentSession({
      isConfigured: () => true,
      getClient: async () => failClient,
    });
    assert.equal(failedSignOut.ok, false);
    assert.ok(failedSignOut.error);
  });
});

describe("Milestone 3.3 — Proxy Session & Route Enforcement", () => {
  it("allows unauthenticated portal sample preview routes while redirecting non-portal protected routes", async () => {
    const publicReq = new NextRequest("http://localhost:3000/login");
    const publicRes = await updateSupabaseSession(publicReq, {
      isConfigured: () => false,
    });
    assert.equal(publicRes.status, 200);

    // Unauthenticated portal visits are allowed in proxy so Server Components can render read-only sample previews.
    const portalSampleReq = new NextRequest("http://localhost:3000/student/dashboard");
    const portalSampleRes = await updateSupabaseSession(portalSampleReq, {
      isConfigured: () => false,
    });
    assert.equal(portalSampleRes.status, 200);

    // Private non-portal protected routes (/notifications, /update-password) continue redirecting when unauthenticated.
    const protectedReq = new NextRequest("http://localhost:3000/notifications");
    const protectedRes = await updateSupabaseSession(protectedReq, {
      isConfigured: () => false,
    });
    assert.equal(protectedRes.status, 307);
    const location = protectedRes.headers.get("location");
    assert.equal(
      location,
      "http://localhost:3000/login?reason=auth_required&redirectTo=%2Fnotifications",
    );
  });

  it("enforces authenticated role access and profile verification in proxy", async () => {
    const studentClient = createMockSupabaseClient({
      user: { id: "stu-1" },
      existingProfile: {
        id: "stu-1",
        full_name: "Student One",
        role: "student",
        department_id: null,
      },
    });

    const allowedRes = await updateSupabaseSession(
      new NextRequest("http://localhost:3000/student/dashboard"),
      { isConfigured: () => true, createClient: () => studentClient },
    );
    assert.equal(allowedRes.status, 200);

    const mismatchRes = await updateSupabaseSession(
      new NextRequest("http://localhost:3000/management/issues"),
      { isConfigured: () => true, createClient: () => studentClient },
    );
    assert.equal(mismatchRes.status, 307);
    assert.equal(
      mismatchRes.headers.get("location"),
      "http://localhost:3000/student/dashboard",
    );

    const missingProfileClient = createMockSupabaseClient({
      user: { id: "orphan-1" },
      existingProfile: null,
    });
    const missingProfileRes = await updateSupabaseSession(
      new NextRequest("http://localhost:3000/student/dashboard"),
      { isConfigured: () => true, createClient: () => missingProfileClient },
    );
    assert.equal(missingProfileRes.status, 307);
    assert.equal(
      missingProfileRes.headers.get("location"),
      "http://localhost:3000/login?reason=profile_unavailable",
    );

    // Unauthenticated /update-password fails closed
    assert.equal(isProtectedRoute("/update-password"), true);
    const unauthRecoveryRes = await updateSupabaseSession(
      new NextRequest("http://localhost:3000/update-password"),
      { isConfigured: () => true, createClient: () => createMockSupabaseClient({ user: null }) },
    );
    assert.equal(unauthRecoveryRes.status, 307);
    assert.equal(
      unauthRecoveryRes.headers.get("location"),
      "http://localhost:3000/login?reason=auth_required",
    );

    // Verified session can access /update-password cleanly
    const authedRecoveryRes = await updateSupabaseSession(
      new NextRequest("http://localhost:3000/update-password"),
      { isConfigured: () => true, createClient: () => missingProfileClient },
    );
    assert.equal(authedRecoveryRes.status, 200);
  });
});

describe("Milestone 3.3 — Static Security Boundary Checks", () => {
  it("keeps server-only markers on server auth modules and excludes service role key from client & proxy", () => {
    const rootDir = process.cwd();
    const serverOnlyFiles = [
      "src/lib/auth/profile.ts",
      "src/lib/supabase/proxy.ts",
      "src/features/authentication/service.ts",
    ];
    for (const relPath of serverOnlyFiles) {
      const content = readFileSync(path.join(rootDir, relPath), "utf8");
      assert.equal(
        content.includes('import "server-only";'),
        true,
        `${relPath} must guard imports with import "server-only"`,
      );
    }

    const clientSafeFiles = [
      "src/lib/auth/index.ts",
      "src/features/authentication/components/login-form.tsx",
      "src/features/authentication/components/register-form.tsx",
      "src/features/authentication/components/update-password-form.tsx",
      "src/app/auth/callback/route.ts",
      "src/components/shared/portal-shell.tsx",
      "src/proxy.ts",
      "src/lib/supabase/proxy.ts",
    ];
    for (const relPath of clientSafeFiles) {
      const content = readFileSync(path.join(rootDir, relPath), "utf8");
      assert.equal(content.includes("SUPABASE_SERVICE_ROLE_KEY"), false, relPath);
      assert.equal(content.includes("service_role"), false, relPath);
    }
  });
});
