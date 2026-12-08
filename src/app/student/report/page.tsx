import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { ReportIssueForm } from "@/features/student";
import { getServerAuthContext } from "@/lib/auth/profile";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `Report an Issue — ${APP_IDENTITY.name}`,
  description: `Submit a campus issue in the ${APP_IDENTITY.name} Student Portal.`,
};

async function StudentReportContent() {
  const { isConfigured } = getSupabaseConnectionStatus();
  if (!isConfigured) {
    return <ReportIssueForm isSupabaseConfigured={true} isSampleMode={true} />;
  }

  const auth = await getServerAuthContext();
  const isSampleMode = auth.status !== "authenticated";

  return (
    <ReportIssueForm
      isSupabaseConfigured={true}
      isSampleMode={isSampleMode}
    />
  );
}

export default function StudentReportPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-border bg-surface p-8">
          <LoadingIndicator size="md" label="Loading report form..." />
        </div>
      }
    >
      <StudentReportContent />
    </Suspense>
  );
}
