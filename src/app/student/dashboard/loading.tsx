import { LoadingIndicator } from "@/components/ui";

export default function StudentDashboardLoading() {
  return (
    <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Loading your Student Dashboard..." />
    </div>
  );
}
