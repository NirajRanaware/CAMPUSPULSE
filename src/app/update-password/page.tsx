import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { AuthShell, UpdatePasswordForm } from "@/features/authentication";
import { buildLoginPath } from "@/lib/auth/redirects";
import { getSupabaseConnectionStatus } from "@/lib/supabase";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: `Update Password — ${APP_IDENTITY.name}`,
  description: `Set a new password for your ${APP_IDENTITY.name} account.`,
};

async function UpdatePasswordSessionGate() {
  const readiness = getSupabaseConnectionStatus();
  if (!readiness.isConfigured) {
    redirect(buildLoginPath({ reason: "auth_required" }));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect(buildLoginPath({ reason: "auth_required" }));
  }

  return <UpdatePasswordForm accountEmail={user.email ?? undefined} />;
}

export default function UpdatePasswordPage() {
  return (
    <AuthShell
      mode="recovery"
      title="Set a new password"
      subtitle="Complete your password recovery by choosing a strong new password."
    >
      <Suspense
        fallback={<LoadingIndicator label="Verifying recovery session..." />}
      >
        <UpdatePasswordSessionGate />
      </Suspense>
    </AuthShell>
  );
}
