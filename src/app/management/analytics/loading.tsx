import { LoadingIndicator } from "@/components/ui";

export default function ManagementAnalyticsLoading() {
  return (
    <div className="flex min-h-[300px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Loading Management Analytics..." />
    </div>
  );
}
