import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { AuthShell, LoginForm } from "@/features/authentication";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `Sign In — ${APP_IDENTITY.name}`,
  description: `Sign in to ${APP_IDENTITY.name} (${APP_IDENTITY.fullName}).`,
};

async function LoginFormWithParams({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string; reason?: string }>;
}) {
  const params = await searchParams;
  const { isConfigured } = getSupabaseConnectionStatus();

  return (
    <LoginForm
      redirectTo={params.redirectTo}
      reason={params.reason}
      isSupabaseConfigured={isConfigured}
    />
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string; reason?: string }>;
}) {
  return (
    <AuthShell
      mode="login"
      title="Welcome back"
      subtitle="Sign in to access campus issue reporting and resolution workflows."
    >
      <Suspense
        fallback={
          <div className="flex min-h-[380px] items-center justify-center">
            <LoadingIndicator label="Loading sign-in form..." />
          </div>
        }
      >
        <LoginFormWithParams searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}
