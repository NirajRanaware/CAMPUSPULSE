import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { AuthShell, RegisterForm } from "@/features/authentication";

export const metadata: Metadata = {
  title: `Create Account — ${APP_IDENTITY.name}`,
  description: `Create a ${APP_IDENTITY.name} account to report or manage campus issues.`,
};

export default function RegisterPage() {
  return (
    <AuthShell
      mode="register"
      title="Create your account"
      subtitle="Set up your CAMPUSPULSE profile preview for campus issue reporting."
    >
      <RegisterForm />
    </AuthShell>
  );
}
