import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { AppError, ERROR_CODES, isAppError } from "@/lib/errors";
import * as supabasePublicBarrel from "@/lib/supabase";
import {
  SUPABASE_PUBLIC_ENV_VARS,
  createOptionalSupabaseBrowserClient,
  createSupabaseBrowserClient,
  getRequiredSupabaseConfig,
  getSupabaseConnectionStatus,
} from "@/lib/supabase";
import {
  checkSupabaseConnectivity,
  createSupabaseServerClient,
  type SupabaseCookieStoreAdapter,
} from "@/lib/supabase/server";

function withSupabaseEnv(
  overrides: {
    url?: string;
    publishableKey?: string;
    anonKey?: string;
    serviceRoleKey?: string;
  },
  fn: () => Promise<void> | void,
): Promise<void> | void {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevPub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const restore = () => {
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;

    if (prevPub === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevPub;

    if (prevAnon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;

    if (prevService === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
  };

  if (overrides.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = overrides.url;

  if (overrides.publishableKey === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = overrides.publishableKey;
  }

  if (overrides.anonKey === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = overrides.anonKey;
  }

  if (overrides.serviceRoleKey === undefined) {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  } else {
    process.env.SUPABASE_SERVICE_ROLE_KEY = overrides.serviceRoleKey;
  }

  try {
    const result = fn();
    if (result instanceof Promise) {
      return result.finally(restore);
    }
    restore();
    return;
  } catch (error) {
    restore();
    throw error;
  }
}

describe("Supabase connection architecture & secret isolation", () => {
  it("does not expose server-side clients or connectivity checks in public barrel", () => {
    assert.equal("createSupabaseServerClient" in supabasePublicBarrel, false);
    assert.equal("checkSupabaseConnectivity" in supabasePublicBarrel, false);
  });

  it("never references server-only secrets inside browser-accessible supabase modules", () => {
    const root = process.cwd();
    const browserFiles = [
      path.join(root, "src/lib/supabase/config.ts"),
      path.join(root, "src/lib/supabase/client.ts"),
      path.join(root, "src/lib/supabase/index.ts"),
    ];

    for (const filePath of browserFiles) {
      const source = readFileSync(filePath, "utf8");
      assert.equal(source.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
      assert.equal(source.includes("@/lib/env/server"), false);
      assert.equal(source.includes("next/headers"), false);
    }

    const serverSource = readFileSync(
      path.join(root, "src/lib/supabase/server.ts"),
      "utf8",
    );
    assert.equal(serverSource.includes('import "server-only";'), true);
    assert.equal(serverSource.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  });

  it("handles missing or placeholder credentials gracefully without crashing preview mode", async () => {
    await withSupabaseEnv({}, async () => {
      const readiness = getSupabaseConnectionStatus();
      assert.equal(readiness.isConfigured, false);
      assert.equal(readiness.hasUrl, false);
      assert.equal(readiness.hasPublishableKey, false);
      assert.deepEqual(readiness.missingVariables, [
        SUPABASE_PUBLIC_ENV_VARS.url,
        SUPABASE_PUBLIC_ENV_VARS.publishableKey,
      ]);

      assert.equal(createOptionalSupabaseBrowserClient(), null);
      assert.throws(() => createSupabaseBrowserClient(), AppError);

      const connectivity = await checkSupabaseConnectivity();
      assert.equal(connectivity.state, "unconfigured");
      assert.equal(connectivity.liveCheckPerformed, false);
      assert.equal(connectivity.isReachable, false);
    });

    await withSupabaseEnv(
      {
        url: "your_supabase_project_url",
        publishableKey: "your_supabase_publishable_key",
      },
      () => {
        const readiness = getSupabaseConnectionStatus();
        assert.equal(readiness.isConfigured, false);
        assert.throws(() => getRequiredSupabaseConfig(), AppError);
      },
    );
  });

  it("reports invalid URL format via safe AppError without leaking raw URL", () => {
    withSupabaseEnv(
      {
        url: "ftp://private-host.invalid/secret",
        publishableKey: "sb_publishable_mock_key",
      },
      () => {
        const readiness = getSupabaseConnectionStatus();
        assert.equal(readiness.isConfigured, false);
        assert.equal(readiness.errorCode, ERROR_CODES.CONFIGURATION_ERROR);
        assert.equal(readiness.message.includes("private-host.invalid"), false);
      },
    );
  });

  it("prefers NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and supports legacy anon fallback", () => {
    withSupabaseEnv(
      {
        url: "https://example-project.supabase.co",
        publishableKey: "sb_publishable_primary",
        anonKey: "legacy_anon_key",
      },
      () => {
        const config = getRequiredSupabaseConfig();
        assert.equal(config.url, "https://example-project.supabase.co");
        assert.equal(config.publishableKey, "sb_publishable_primary");
      },
    );

    withSupabaseEnv(
      {
        url: "https://example-project.supabase.co",
        anonKey: "legacy_anon_only",
      },
      () => {
        const config = getRequiredSupabaseConfig();
        assert.equal(config.publishableKey, "legacy_anon_only");
      },
    );
  });

  it("initializes browser and server SSR clients cleanly with mock credentials", async () => {
    await withSupabaseEnv(
      {
        url: "https://example-project.supabase.co",
        publishableKey: "sb_publishable_mock_test_key",
      },
      async () => {
        const browserClient = createSupabaseBrowserClient();
        assert.ok(browserClient);
        assert.ok(createOptionalSupabaseBrowserClient());

        const mockCookies: SupabaseCookieStoreAdapter = {
          getAll() {
            return [{ name: "sb-test-token", value: "mock" }];
          },
          set() {
            throw new Error("Read-only Server Component cookie store");
          },
        };

        const serverClient = await createSupabaseServerClient(mockCookies);
        assert.ok(serverClient);
        assert.equal(typeof serverClient.auth.getSession, "function");
      },
    );
  });

  it("blocks createSupabaseServerClient in browser runtime contexts", async () => {
    const globalObj = globalThis as { window?: unknown };
    const prevWindow = globalObj.window;

    try {
      globalObj.window = {};
      await assert.rejects(
        () => createSupabaseServerClient(),
        (err: unknown) =>
          isAppError(err) && err.code === ERROR_CODES.CLIENT_CONTEXT_ERROR,
      );
    } finally {
      if (prevWindow === undefined) delete globalObj.window;
      else globalObj.window = prevWindow;
    }
  });

  it("handles mocked reachable, HTTP-error, and network-error responses in checkSupabaseConnectivity", async () => {
    await withSupabaseEnv(
      {
        url: "https://example-project.supabase.co/",
        publishableKey: "sb_publishable_mock_probe_key",
        serviceRoleKey: "secret_service_role_must_not_be_sent",
      },
      async () => {
        let seenUrl = "";
        let seenApikey = "";

        const okFetch = (async (input: string | URL | Request, init?: RequestInit) => {
          seenUrl = String(input);
          const headers = new Headers(init?.headers);
          seenApikey = headers.get("apikey") ?? "";
          return new Response(JSON.stringify({ external: {} }), { status: 200 });
        }) as typeof fetch;

        const reachable = await checkSupabaseConnectivity(okFetch);
        assert.equal(reachable.state, "reachable");
        assert.equal(reachable.liveCheckPerformed, true);
        assert.equal(reachable.isReachable, true);
        assert.equal(reachable.httpStatus, 200);
        assert.equal(seenUrl, "https://example-project.supabase.co/auth/v1/settings");
        assert.equal(seenApikey, "sb_publishable_mock_probe_key");

        const badStatusFetch = (async () =>
          new Response("Unauthorized", { status: 401 })) as typeof fetch;
        const unauthorized = await checkSupabaseConnectivity(badStatusFetch);
        assert.equal(unauthorized.state, "unreachable");
        assert.equal(unauthorized.isReachable, false);
        assert.equal(unauthorized.httpStatus, 401);

        const throwingFetch = (async () => {
          throw new Error("ECONNREFUSED https://example-project.supabase.co secret");
        }) as typeof fetch;
        const failed = await checkSupabaseConnectivity(throwingFetch);
        assert.equal(failed.state, "unreachable");
        assert.equal(failed.isReachable, false);
        assert.equal(failed.message.includes("secret"), false);
      },
    );
  });
});
