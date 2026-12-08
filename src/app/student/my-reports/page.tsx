import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { MyReportsView } from "@/features/student";
import { SAMPLE_PORTAL_STUDENT_TICKETS } from "@/features/student/data/portal-sample-fixtures";
import { getStudentTickets } from "@/features/student/service";
import { getServerAuthContext } from "@/lib/auth/profile";
import { buildLoginPath } from "@/lib/auth/redirects";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `My Reports — ${APP_IDENTITY.name}`,
  description: `Search, filter, and track your submitted campus complaints in the ${APP_IDENTITY.name} Student Portal.`,
};

function MyReportsLoadingFallback() {
  return (
    <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Loading your campus tickets..." />
    </div>
  );
}

async function MyReportsContent() {
  const { isConfigured } = getSupabaseConnectionStatus();

  if (!isConfigured) {
    return (
      <MyReportsView
        tickets={SAMPLE_PORTAL_STUDENT_TICKETS}
        isSupabaseConfigured={true}
        isSampleMode={true}
      />
    );
  }

  const auth = await getServerAuthContext();
  if (auth.status === "unauthenticated") {
    return (
      <MyReportsView
        tickets={SAMPLE_PORTAL_STUDENT_TICKETS}
        isSupabaseConfigured={true}
        isSampleMode={true}
      />
    );
  }

  const result = await getStudentTickets();

  if (!result.ok) {
    if (result.reason === "unauthenticated") {
      redirect(buildLoginPath({ reason: "auth_required" }));
    }

    return (
      <MyReportsView
        tickets={[]}
        loadError={result.errorMessage}
        isSupabaseConfigured={true}
      />
    );
  }

  return <MyReportsView tickets={result.tickets} isSupabaseConfigured={true} />;
}

export default function StudentMyReportsPage() {
  return (
    <Suspense fallback={<MyReportsLoadingFallback />}>
      <MyReportsContent />
    </Suspense>
  );
}
