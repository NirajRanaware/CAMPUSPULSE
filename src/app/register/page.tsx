import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { AuthShell, RegisterForm } from "@/features/authentication";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `Create Account — ${APP_IDENTITY.name}`,
  description: `Create a ${APP_IDENTITY.name} student account for campus issue reporting.`,
};

export default function RegisterPage() {
  const { isConfigured } = getSupabaseConnectionStatus();

  return (
    <AuthShell
      mode="register"
      title="Create your account"
      subtitle="Register as a campus student to submit issues and track updates."
    >
      <RegisterForm isSupabaseConfigured={isConfigured} />
    </AuthShell>
  );
}
