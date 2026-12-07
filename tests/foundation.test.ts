import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  APP_IDENTITY,
  DEPARTMENT_NAMES,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  USER_ROLES,
} from "@/config";
import {
  getAppRuntimeConfig,
  getIssuePriorityMeta,
  getIssueStatusMeta,
  getUserRoleLabel,
  isValidDepartmentName,
  isValidIssueCategory,
  isValidIssuePriority,
  isValidIssueStatus,
  isValidUserRole,
} from "@/lib/config";
import * as publicEnvBarrel from "@/lib/env";
import {
  getPublicEnv,
  getPublicEnvStatus,
  isPlaceholderValue,
  requirePublicSupabaseEnv,
  validateHttpUrlEnv,
} from "@/lib/env";
import {
  getServerEnv,
  getServerIntegrationStatus,
  requireGeminiEnv,
  requireSupabaseAdminEnv,
} from "@/lib/env/server";
import {
  AppError,
  ERROR_CODES,
  isAppError,
  normalizeAppError,
  toPublicError,
} from "@/lib/errors";
import {
  buildPaginationMeta,
  createErrorResponse,
  createSuccessResponse,
  normalizePagination,
} from "@/lib/utils";
import type {
  ApiResponse,
  DepartmentName,
  IssueCategory,
  IssuePriority,
  IssueStatus,
  PaginationParams,
  UserRole,
} from "@/types/common";

describe("Centralized configuration and shared types", () => {
  it("exposes exact application identity and domain constants", () => {
    assert.equal(APP_IDENTITY.name, "CAMPUSPULSE");
    assert.equal(
      APP_IDENTITY.fullName,
      "AI-Powered Campus Intelligence & Resolution Platform",
    );
    assert.equal(
      APP_IDENTITY.tagline,
      "Every campus problem deserves an intelligent solution.",
    );

    const role: UserRole = USER_ROLES[0];
    const status: IssueStatus = ISSUE_STATUSES[0];
    const priority: IssuePriority = ISSUE_PRIORITIES[0];
    const category: IssueCategory = ISSUE_CATEGORIES[0];
    const department: DepartmentName = DEPARTMENT_NAMES[0];

    assert.equal(role, "student");
    assert.equal(status, "submitted");
    assert.equal(priority, "low");
    assert.equal(category, "IT Infrastructure");
    assert.equal(department, "IT Department");

    assert.deepEqual(USER_ROLES, ["student", "staff", "admin"]);
    assert.deepEqual(ISSUE_STATUSES, [
      "submitted",
      "under_review",
      "assigned",
      "in_progress",
      "resolved",
      "rejected",
    ]);
    assert.deepEqual(ISSUE_PRIORITIES, ["low", "medium", "high", "critical"]);
    assert.equal(ISSUE_CATEGORIES.length, 8);
    assert.equal(DEPARTMENT_NAMES.length, 6);
  });

  it("provides typed runtime config and domain validators", () => {
    const runtimeConfig = getAppRuntimeConfig();
    assert.equal(runtimeConfig.app.name, "CAMPUSPULSE");
    assert.ok(runtimeConfig.appUrl.startsWith("http"));

    assert.equal(isValidUserRole("admin"), true);
    assert.equal(isValidUserRole("guest"), false);
    assert.equal(isValidIssueStatus("in_progress"), true);
    assert.equal(isValidIssueStatus("archived"), false);
    assert.equal(isValidIssuePriority("critical"), true);
    assert.equal(isValidIssueCategory("Electrical"), true);
    assert.equal(isValidDepartmentName("Housekeeping"), true);

    assert.equal(getUserRoleLabel("staff"), "Campus Staff");
    assert.equal(getIssueStatusMeta("resolved").label, "Resolved");
    assert.equal(getIssuePriorityMeta("critical").weight, 4);
  });
});

describe("Environment validation and secret isolation", () => {
  it("does not re-export server-only env functions from public barrel", () => {
    assert.equal("getServerEnv" in publicEnvBarrel, false);
    assert.equal("requireGeminiEnv" in publicEnvBarrel, false);
    assert.equal("requireSupabaseAdminEnv" in publicEnvBarrel, false);
  });

  it("allows optional external credentials to be unset without failing", () => {
    const prevUrl = process.env.NEXT_PUBLIC_APP_URL;
    const prevSupaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevSupaKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevGemini = process.env.GEMINI_API_KEY;

    try {
      delete process.env.NEXT_PUBLIC_APP_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      delete process.env.GEMINI_API_KEY;

      const pub = getPublicEnv();
      assert.equal(pub.appUrl, "http://localhost:3000");
      assert.equal(pub.supabaseUrl, undefined);
      assert.equal(pub.supabaseAnonKey, undefined);

      const srv = getServerEnv();
      assert.equal(srv.supabaseServiceRoleKey, undefined);
      assert.equal(srv.geminiApiKey, undefined);

      assert.deepEqual(getPublicEnvStatus(), {
        hasAppUrl: false,
        hasSupabasePublicConfig: false,
      });
      assert.deepEqual(getServerIntegrationStatus(), {
        hasSupabaseServiceRoleKey: false,
        hasGeminiApiKey: false,
      });
    } finally {
      if (prevUrl !== undefined) process.env.NEXT_PUBLIC_APP_URL = prevUrl;
      if (prevSupaUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevSupaUrl;
      if (prevSupaKey !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevSupaKey;
      if (prevService !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    }
  });

  it("rejects placeholder values and invalid URLs without leaking values", () => {
    assert.equal(isPlaceholderValue("your_gemini_api_key"), true);
    assert.equal(isPlaceholderValue("<insert-key>"), true);
    assert.equal(isPlaceholderValue("https://example.supabase.co"), false);

    assert.throws(
      () => validateHttpUrlEnv("ftp://invalid-secret-host", "NEXT_PUBLIC_APP_URL"),
      (err: unknown) => {
        assert.equal(isAppError(err), true);
        if (isAppError(err)) {
          assert.equal(err.code, ERROR_CODES.CONFIGURATION_ERROR);
          assert.equal(err.userMessage.includes("ftp://invalid-secret-host"), false);
        }
        return true;
      },
    );
  });

  it("validates integration env on demand and blocks browser runtime access", () => {
    const prevSupaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevSupaAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevGemini = process.env.GEMINI_API_KEY;
    const globalObj = globalThis as { window?: unknown };
    const prevWindow = globalObj.window;

    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "your_supabase_project_url";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "your_supabase_anon_key";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "your_supabase_service_role_key";
      process.env.GEMINI_API_KEY = "your_gemini_api_key";

      assert.throws(() => requirePublicSupabaseEnv(), AppError);
      assert.throws(() => requireSupabaseAdminEnv(), AppError);
      assert.throws(() => requireGeminiEnv(), AppError);

      process.env.GEMINI_API_KEY = "dummy-test-gemini-value";
      assert.equal(requireGeminiEnv().geminiApiKey, "dummy-test-gemini-value");
      assert.equal(getServerIntegrationStatus().hasGeminiApiKey, true);

      globalObj.window = {};
      assert.throws(
        () => getServerEnv(),
        (err: unknown) => isAppError(err) && err.code === ERROR_CODES.CLIENT_CONTEXT_ERROR,
      );
    } finally {
      if (prevWindow === undefined) {
        delete globalObj.window;
      } else {
        globalObj.window = prevWindow;
      }
      if (prevSupaUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevSupaUrl;

      if (prevSupaAnon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevSupaAnon;

      if (prevService === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;

      if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevGemini;
    }
  });
});

describe("Error handling and shared utilities", () => {
  it("separates safe public error payloads from internal diagnostics", () => {
    const err = new AppError("Unable to process your request.", {
      code: ERROR_CODES.VALIDATION_ERROR,
      internalMessage: "DB constraint campus_tickets_pkey violated",
      details: { field: "title" },
    });

    const pub = err.toPublicPayload();
    assert.deepEqual(pub, {
      code: ERROR_CODES.VALIDATION_ERROR,
      message: "Unable to process your request.",
      statusCode: 400,
    });
    assert.equal("stack" in pub, false);
    assert.equal("internalMessage" in pub, false);
    assert.equal("details" in pub, false);

    const logRecord = err.toLogRecord();
    assert.equal(logRecord.internalMessage, "DB constraint campus_tickets_pkey violated");
  });

  it("normalizes unexpected errors safely without swallowing cause", () => {
    const raw = new Error("Sensitive connection string postgres://user:pass@host");
    const normalized = normalizeAppError(raw);
    const pub = toPublicError(raw);

    assert.equal(normalized.cause, raw);
    assert.equal(pub.code, ERROR_CODES.INTERNAL_ERROR);
    assert.equal(pub.message.includes("postgres://"), false);
  });

  it("normalizes pagination and builds standardized API responses", () => {
    const params: PaginationParams = { page: -3, limit: 500 };
    const normalized = normalizePagination(params);
    assert.deepEqual(normalized, { page: 1, limit: 100, offset: 0 });

    const meta = buildPaginationMeta(250, { page: 2, limit: 100, offset: 100 });
    assert.deepEqual(meta, {
      page: 2,
      limit: 100,
      total: 250,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });

    const ok: ApiResponse<{ ok: boolean }> = createSuccessResponse({ ok: true });
    assert.deepEqual(ok, { success: true, data: { ok: true } });

    const fail: ApiResponse<never> = createErrorResponse(new Error("boom"));
    assert.equal(fail.success, false);
    if (!fail.success) {
      assert.equal(fail.error.code, ERROR_CODES.INTERNAL_ERROR);
      assert.equal(fail.error.message.includes("boom"), false);
    }
  });
});
