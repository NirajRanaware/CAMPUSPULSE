"use client";

import { useRouter } from "next/navigation";
import { Button, Card, CardContent } from "@/components/ui";

export interface ManagementErrorCardProps {
  title?: string;
  message: string;
}

export function ManagementErrorCard({
  title = "Unable to load management queue",
  message,
}: ManagementErrorCardProps) {
  const router = useRouter();

  return (
    <Card role="alert" className="border-danger/35 bg-danger-soft/60">
      <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-small font-semibold text-danger-foreground">{title}</p>
          <p className="text-caption text-muted-foreground">{message}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => router.refresh()}
          className="shrink-0"
        >
          Try Again
        </Button>
      </CardContent>
    </Card>
  );
}
