import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { AuthShell, LoginForm } from "@/features/authentication";

export const metadata: Metadata = {
  title: `Sign In — ${APP_IDENTITY.name}`,
  description: `Sign in to ${APP_IDENTITY.name} (${APP_IDENTITY.fullName}).`,
};

export default function LoginPage() {
  return (
    <AuthShell
      mode="login"
      title="Welcome back"
      subtitle="Sign in to access campus issue reporting and resolution workflows."
    >
      <LoginForm />
    </AuthShell>
  );
}
