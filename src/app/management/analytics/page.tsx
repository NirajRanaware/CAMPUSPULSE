import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoadingIndicator } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { AnalyticsView } from "@/features/management";
import { getManagementAnalyticsData } from "@/features/management/analytics-service";
import {
  SAMPLE_MANAGEMENT_PORTAL_PROFILE,
  getSamplePortalAnalyticsPayload,
} from "@/features/management/data/portal-sample-fixtures";
import { getServerAuthContext } from "@/lib/auth/profile";
import { parseAnalyticsDateRange } from "@/lib/analytics/analytics-schema";
import { buildLoginPath } from "@/lib/auth/redirects";
import { getSupabaseConnectionStatus } from "@/lib/supabase";

export const metadata: Metadata = {
  title: `Analytics Dashboard — ${APP_IDENTITY.name}`,
  description: `Real-time role-scoped complaint analytics, submission trends, and resolution metrics for ${APP_IDENTITY.name}.`,
};

function ManagementAnalyticsFallback() {
  return (
    <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Loading Management Analytics..." />
    </div>
  );
}

interface ManagementAnalyticsPageProps {
  readonly searchParams?: Promise<{ readonly range?: string | string[] }>;
}

async function ManagementAnalyticsContent({
  rawRange,
}: {
  readonly rawRange?: string;
}) {
  const { isConfigured } = getSupabaseConnectionStatus();
  const parsedRange = parseAnalyticsDateRange(rawRange);
  const sampleRange = parsedRange.ok ? parsedRange.range : "30d";

  if (!isConfigured) {
    return (
      <AnalyticsView
        actorName={SAMPLE_MANAGEMENT_PORTAL_PROFILE.name}
        initialAnalytics={getSamplePortalAnalyticsPayload(sampleRange)}
        isSupabaseConfigured={true}
        isSampleMode={true}
      />
    );
  }

  const auth = await getServerAuthContext();
  if (auth.status === "unauthenticated") {
    return (
      <AnalyticsView
        actorName={SAMPLE_MANAGEMENT_PORTAL_PROFILE.name}
        initialAnalytics={getSamplePortalAnalyticsPayload(sampleRange)}
        isSupabaseConfigured={true}
        isSampleMode={true}
      />
    );
  }

  const result = await getManagementAnalyticsData({ dateRange: rawRange });

  if (!result.ok) {
    if (result.reason === "unauthenticated") {
      redirect(buildLoginPath({ reason: "auth_required" }));
    }

    return (
      <AnalyticsView
        isSupabaseConfigured={true}
        loadError={result.message}
      />
    );
  }

  return (
    <AnalyticsView
      actorName={result.actorName}
      initialAnalytics={result.analytics}
      isSupabaseConfigured={true}
    />
  );
}

export default async function ManagementAnalyticsPage({
  searchParams,
}: ManagementAnalyticsPageProps) {
  const resolved = searchParams ? await searchParams : undefined;
  const rawRange = Array.isArray(resolved?.range)
    ? resolved?.range[0]
    : resolved?.range;

  return (
    <Suspense fallback={<ManagementAnalyticsFallback />}>
      <ManagementAnalyticsContent rawRange={rawRange} />
    </Suspense>
  );
}
