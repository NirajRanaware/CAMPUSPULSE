import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { StudentDashboardView } from "@/features/student";
import {
  SAMPLE_PORTAL_STUDENT_TICKETS,
  SAMPLE_STUDENT_PORTAL_PROFILE,
} from "@/features/student/data/portal-sample-fixtures";
import { getStudentTickets } from "@/features/student/service";
import { getServerAuthContext } from "@/lib/auth/profile";
import { buildLoginPath } from "@/lib/auth/redirects";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `Student Dashboard — ${APP_IDENTITY.name}`,
  description: `Student Portal overview dashboard and ticket status summary for ${APP_IDENTITY.name}.`,
};

function StudentDashboardLoadingFallback() {
  return (
    <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Loading your Student Dashboard..." />
    </div>
  );
}

async function StudentDashboardContent() {
  const { isConfigured } = getSupabaseConnectionStatus();

  if (!isConfigured) {
    return (
      <StudentDashboardView
        studentName={SAMPLE_STUDENT_PORTAL_PROFILE.name}
        tickets={SAMPLE_PORTAL_STUDENT_TICKETS}
        isSupabaseConfigured={true}
        isSampleMode={true}
      />
    );
  }

  const auth = await getServerAuthContext();

  if (auth.status === "unauthenticated") {
    return (
      <StudentDashboardView
        studentName={SAMPLE_STUDENT_PORTAL_PROFILE.name}
        tickets={SAMPLE_PORTAL_STUDENT_TICKETS}
        isSupabaseConfigured={true}
        isSampleMode={true}
      />
    );
  }

  const ticketsResult = await getStudentTickets();

  const studentName =
    auth.status === "authenticated" ? auth.profile.fullName : undefined;

  if (!ticketsResult.ok) {
    if (ticketsResult.reason === "unauthenticated") {
      redirect(buildLoginPath({ reason: "auth_required" }));
    }

    return (
      <StudentDashboardView
        studentName={studentName}
        tickets={[]}
        loadError={ticketsResult.errorMessage}
        isSupabaseConfigured={true}
      />
    );
  }

  return (
    <StudentDashboardView
      studentName={studentName}
      tickets={ticketsResult.tickets}
      isSupabaseConfigured={true}
    />
  );
}

export default function StudentDashboardPage() {
  return (
    <Suspense fallback={<StudentDashboardLoadingFallback />}>
      <StudentDashboardContent />
    </Suspense>
  );
}
