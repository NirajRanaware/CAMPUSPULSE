"use client";

import { useState } from "react";
import Link from "next/link";
import { IssuePriorityBadge, IssueStatusBadge } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Select,
  type SelectOption,
} from "@/components/ui";
import { ISSUE_STATUS_META } from "@/config";
import type { IssueStatus } from "@/types/common";
import {
  STUDENT_FILTERABLE_STATUSES,
  STUDENT_REPORT_CATEGORIES,
} from "../constants";
import { formatTicketDate } from "../format";
import type {
  ReportFilters,
  StudentReportCategory,
  StudentTicketSummary,
} from "../types";
import { filterTicketRecords } from "../validation";
import { TicketErrorCard } from "./ticket-error-card";

const STATUS_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: "all", label: "All Statuses" },
  ...STUDENT_FILTERABLE_STATUSES.map((status) => ({
    value: status,
    label: ISSUE_STATUS_META[status].label,
  })),
];

const CATEGORY_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: "all", label: "All Categories" },
  ...STUDENT_REPORT_CATEGORIES.map((category) => ({
    value: category,
    label: category,
  })),
];

const INITIAL_FILTERS: ReportFilters = {
  query: "",
  status: "all",
  category: "all",
};

export interface MyReportsViewProps {
  tickets?: readonly StudentTicketSummary[];
  loadError?: string;
  isSupabaseConfigured?: boolean;
  isSampleMode?: boolean;
}

export function MyReportsView({
  tickets = [],
  loadError,
  isSupabaseConfigured = true,
  isSampleMode = false,
}: MyReportsViewProps) {
  const [filters, setFilters] = useState<ReportFilters>(INITIAL_FILTERS);

  const filteredReports = filterTicketRecords(tickets, filters);
  const hasActiveFilters =
    filters.query.trim().length > 0 ||
    filters.status !== "all" ||
    filters.category !== "all";

  function handleClearFilters() {
    setFilters(INITIAL_FILTERS);
  }

  return (
    <div className="space-y-6">
      {isSampleMode ? (
        <div
          role="note"
          className="rounded-xl border border-info/30 bg-info-soft/75 px-4 py-3 text-caption text-foreground"
        >
          <span className="font-semibold">Sample Data Preview (Read-Only):</span>{" "}
          Filtering and inspecting sample campus complaints without authentication.
        </div>
      ) : null}

      {!isSupabaseConfigured ? (
        <div
          role="note"
          className="rounded-xl border border-warning/35 bg-warning-soft/75 px-4 py-3 text-small text-foreground"
        >
          <p className="font-semibold">Supabase Environment Not Configured</p>
          <p className="mt-0.5 text-caption text-muted-foreground">
            Set <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> in{" "}
            <code className="font-mono">.env.local</code> to load submitted tickets from PostgreSQL.
          </p>
        </div>
      ) : null}

      {loadError ? (
        <TicketErrorCard message={loadError} />
      ) : (
        <>
          {/* Filter Bar */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle as="h2">My Submitted Complaints</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={isSupabaseConfigured ? "info" : "warning"}>
                    {isSupabaseConfigured ? "Supabase PostgreSQL" : "Database Unconfigured"}
                  </Badge>
                  <Link
                    href="/student/report"
                    className="inline-flex h-8 items-center justify-center rounded-md bg-primary px-3 text-caption font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    New Complaint
                  </Link>
                </div>
              </div>
              <CardDescription>
                Showing {filteredReports.length} of {tickets.length} submitted{" "}
                {tickets.length === 1 ? "complaint" : "complaints"}.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
                <div className="md:col-span-4">
                  <Input
                    label="Search Complaints"
                    placeholder="Search by ticket number, title, category, or location..."
                    value={filters.query}
                    onChange={(event) =>
                      setFilters((prev) => ({ ...prev, query: event.target.value }))
                    }
                  />
                </div>

                <div className="md:col-span-3">
                  <Select
                    label="Status"
                    options={STATUS_FILTER_OPTIONS}
                    value={filters.status}
                    onChange={(event) =>
                      setFilters((prev) => ({
                        ...prev,
                        status: event.target.value as "all" | IssueStatus,
                      }))
                    }
                  />
                </div>

                <div className="md:col-span-3">
                  <Select
                    label="Category"
                    options={CATEGORY_FILTER_OPTIONS}
                    value={filters.category}
                    onChange={(event) =>
                      setFilters((prev) => ({
                        ...prev,
                        category: event.target.value as "all" | StudentReportCategory,
                      }))
                    }
                  />
                </div>

                <div className="md:col-span-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleClearFilters}
                    disabled={!hasActiveFilters}
                    className="w-full"
                  >
                    Clear
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Empty States or Ticket List */}
          {tickets.length === 0 ? (
            <EmptyState
              title="No complaints submitted yet"
              description="Once you submit a campus issue, it will appear here with its generated ticket number, status, and timeline."
              action={
                <Link
                  href="/student/report"
                  className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-small font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Report an Issue
                </Link>
              }
            />
          ) : filteredReports.length === 0 ? (
            <EmptyState
              title="No matching complaints"
              description="Try clearing your search terms or adjusting the status and category filters."
              action={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleClearFilters}
                >
                  Clear Filters
                </Button>
              }
            />
          ) : (
            <div className="space-y-4">
              {/* Desktop Table */}
              <Card padding="none" className="hidden lg:block overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <caption className="sr-only">
                      Submitted campus student complaints list
                    </caption>
                    <thead>
                      <tr className="border-b border-border bg-surface-muted/60 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                        <th scope="col" className="px-4 py-3">Ticket Number</th>
                        <th scope="col" className="px-4 py-3">Complaint Title</th>
                        <th scope="col" className="px-4 py-3">Category</th>
                        <th scope="col" className="px-4 py-3">Location</th>
                        <th scope="col" className="px-4 py-3">Submitted</th>
                        <th scope="col" className="px-4 py-3">Updated</th>
                        <th scope="col" className="px-4 py-3">Status</th>
                        <th scope="col" className="px-4 py-3">Priority</th>
                        <th scope="col" className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border text-small">
                      {filteredReports.map((ticket) => (
                        <tr key={ticket.id} className="hover:bg-surface-muted/40">
                          <td className="px-4 py-3 font-mono text-caption font-semibold text-foreground whitespace-nowrap">
                            {ticket.ticketNumber}
                          </td>
                          <td className="px-4 py-3 font-medium text-foreground">
                            {ticket.title}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                            {ticket.category}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {ticket.location}
                          </td>
                          <td className="px-4 py-3 text-caption text-muted-foreground whitespace-nowrap">
                            {formatTicketDate(ticket.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-caption text-muted-foreground whitespace-nowrap">
                            {formatTicketDate(ticket.updatedAt)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <IssueStatusBadge status={ticket.status} />
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <IssuePriorityBadge priority={ticket.priority} />
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <Link
                              href={`/student/my-reports/${ticket.id}`}
                              className="inline-flex h-8 items-center justify-center rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              View Ticket
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Tablet & Mobile Stacked Cards */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
                {filteredReports.map((ticket) => (
                  <Card key={ticket.id} padding="sm" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-caption font-semibold text-primary">
                        {ticket.ticketNumber}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <IssueStatusBadge status={ticket.status} />
                        <IssuePriorityBadge priority={ticket.priority} />
                      </div>
                    </div>
                    <p className="text-small font-semibold text-foreground">{ticket.title}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted-foreground">
                      <span>{ticket.category}</span>
                      <span>{ticket.location}</span>
                      <span>Submitted {formatTicketDate(ticket.createdAt)}</span>
                      <span>Updated {formatTicketDate(ticket.updatedAt)}</span>
                    </div>
                    <Link
                      href={`/student/my-reports/${ticket.id}`}
                      className="inline-flex h-9 w-full items-center justify-center rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      View Ticket Details
                    </Link>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
