import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { TicketDetailView, TicketErrorCard } from "@/features/student";
import { getSamplePortalStudentTicketDetail } from "@/features/student/data/portal-sample-fixtures";
import { getStudentTicketDetail } from "@/features/student/service";
import { getServerAuthContext } from "@/lib/auth/profile";
import { buildLoginPath } from "@/lib/auth/redirects";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `Ticket Details — ${APP_IDENTITY.name}`,
  description: `Inspect complaint details, status progression, and chronological updates in ${APP_IDENTITY.name}.`,
};

function TicketDetailLoadingFallback() {
  return (
    <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Loading ticket details..." />
    </div>
  );
}

async function TicketDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { isConfigured } = getSupabaseConnectionStatus();

  if (!isConfigured) {
    const sample = getSamplePortalStudentTicketDetail(id);
    if (!sample) {
      notFound();
    }
    return (
      <TicketDetailView
        ticket={sample.ticket}
        updates={sample.updates}
        isSampleMode={true}
      />
    );
  }

  const auth = await getServerAuthContext();
  if (auth.status === "unauthenticated") {
    const sample = getSamplePortalStudentTicketDetail(id);
    if (!sample) {
      notFound();
    }
    return (
      <TicketDetailView
        ticket={sample.ticket}
        updates={sample.updates}
        isSampleMode={true}
      />
    );
  }

  const result = await getStudentTicketDetail(id);

  if (!result.ok) {
    if (result.reason === "not_found") {
      notFound();
    }

    if (result.reason === "unauthenticated") {
      redirect(buildLoginPath({ reason: "auth_required" }));
    }

    return (
      <div className="space-y-4">
        <Link
          href="/student/my-reports"
          className="inline-flex h-9 items-center gap-2 rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span aria-hidden="true">&larr;</span>
          <span>Back to My Reports</span>
        </Link>
        <TicketErrorCard
          title="Unable to load ticket details"
          message={result.errorMessage}
        />
      </div>
    );
  }

  return (
    <TicketDetailView
      ticket={result.ticket}
      updates={result.updates}
      updatesWarning={result.updatesWarning}
    />
  );
}

export default function StudentTicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<TicketDetailLoadingFallback />}>
      <TicketDetailContent params={params} />
    </Suspense>
  );
}
