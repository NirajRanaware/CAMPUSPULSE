import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { CopilotView } from "@/features/management";
import { verifyManagementCopilotAccess } from "@/features/management/copilot-service";
import { SAMPLE_MANAGEMENT_PORTAL_PROFILE } from "@/features/management/data/portal-sample-fixtures";
import { getServerAuthContext } from "@/lib/auth/profile";
import { buildLoginPath } from "@/lib/auth/redirects";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `Management AI Copilot — ${APP_IDENTITY.name}`,
  description: `Administrator-only read-only campus complaint intelligence Copilot for ${APP_IDENTITY.name}.`,
};

function ManagementCopilotLoadingFallback() {
  return (
    <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Verifying Copilot access..." />
    </div>
  );
}

async function ManagementCopilotContent() {
  const { isConfigured } = getSupabaseConnectionStatus();

  if (!isConfigured) {
    return (
      <CopilotView
        actorName={SAMPLE_MANAGEMENT_PORTAL_PROFILE.name}
        isSupabaseConfigured={true}
        isSampleMode={true}
      />
    );
  }

  const auth = await getServerAuthContext();
  if (auth.status === "unauthenticated") {
    return (
      <CopilotView
        actorName={SAMPLE_MANAGEMENT_PORTAL_PROFILE.name}
        isSupabaseConfigured={true}
        isSampleMode={true}
      />
    );
  }

  const access = await verifyManagementCopilotAccess();

  if (!access.ok) {
    if (access.reason === "unauthenticated") {
      redirect(buildLoginPath({ reason: "auth_required" }));
    }

    return (
      <CopilotView
        isSupabaseConfigured={true}
        loadError={access.message}
      />
    );
  }

  return (
    <CopilotView
      actorName={access.actorName}
      isSupabaseConfigured={true}
    />
  );
}

export default function ManagementCopilotPage() {
  return (
    <Suspense fallback={<ManagementCopilotLoadingFallback />}>
      <ManagementCopilotContent />
    </Suspense>
  );
}
