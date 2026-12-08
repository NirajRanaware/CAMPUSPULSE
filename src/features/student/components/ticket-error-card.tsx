"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button, Card, CardContent } from "@/components/ui";

export interface TicketErrorCardProps {
  title?: string;
  message: string;
}

export function TicketErrorCard({
  title = "Unable to load campus tickets",
  message,
}: TicketErrorCardProps) {
  const router = useRouter();

  return (
    <Card role="alert" className="border-danger/35 bg-danger-soft/60">
      <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-small font-semibold text-danger-foreground">{title}</p>
          <p className="text-caption text-muted-foreground">{message}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => router.refresh()}
          >
            Try Again
          </Button>
          <Link
            href="/student/report"
            className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-3 text-caption font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Report an Issue
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
