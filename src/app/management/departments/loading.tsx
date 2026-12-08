import { LoadingIndicator } from "@/components/ui";

export default function ManagementDepartmentsLoading() {
  return (
    <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-border bg-surface p-8">
      <LoadingIndicator size="md" label="Loading campus departments..." />
    </div>
  );
}
