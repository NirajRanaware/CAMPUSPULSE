"use client";

import { useState } from "react";
import {
  IssuePriorityBadge,
  IssueStatusBadge,
  PreviewModeBanner,
} from "@/components/shared";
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
  STUDENT_PORTAL_PREVIEW_NOTICE,
  STUDENT_REPORT_CATEGORIES,
} from "../constants";
import { SAMPLE_STUDENT_REPORTS } from "../data/sample-data";
import type { ReportFilters, StudentReportCategory } from "../types";
import { filterSampleReports } from "../validation";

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

export function MyReportsView() {
  const [filters, setFilters] = useState<ReportFilters>(INITIAL_FILTERS);
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);

  const filteredReports = filterSampleReports(SAMPLE_STUDENT_REPORTS, filters);
  const hasActiveFilters =
    filters.query.trim().length > 0 ||
    filters.status !== "all" ||
    filters.category !== "all";

  function handleClearFilters() {
    setFilters(INITIAL_FILTERS);
    setExpandedTicketId(null);
  }

  return (
    <div className="space-y-6">
      <PreviewModeBanner message={STUDENT_PORTAL_PREVIEW_NOTICE} />

      {/* Filter Bar */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle as="h2">Sample Complaint Tracker</CardTitle>
            <Badge variant="neutral">Illustrative Dataset</Badge>
          </div>
          <CardDescription>
            Search and filter sample campus reports locally. Showing {filteredReports.length} of{" "}
            {SAMPLE_STUDENT_REPORTS.length} illustrative records.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
            <div className="md:col-span-4">
              <Input
                label="Search Sample Reports"
                placeholder="Search by sample ID, title, category, or location..."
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

      {/* Empty State or Results */}
      {filteredReports.length === 0 ? (
        <EmptyState
          title="No matching sample reports"
          description="Try clearing your search terms or selecting different status and category filters to view the illustrative records."
          action={
            <Button type="button" variant="primary" size="sm" onClick={handleClearFilters}>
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
                  Illustrative campus student reports list
                </caption>
                <thead>
                  <tr className="border-b border-border bg-surface-muted/60 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                    <th scope="col" className="px-4 py-3">Ticket ID</th>
                    <th scope="col" className="px-4 py-3">Issue Title</th>
                    <th scope="col" className="px-4 py-3">Category</th>
                    <th scope="col" className="px-4 py-3">Location</th>
                    <th scope="col" className="px-4 py-3">Date</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Priority</th>
                    <th scope="col" className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-small">
                  {filteredReports.map((report) => {
                    const isExpanded = expandedTicketId === report.ticketId;
                    return (
                      <tr key={report.ticketId} className="hover:bg-surface-muted/40">
                        <td className="px-4 py-3 font-mono text-caption font-semibold text-foreground whitespace-nowrap">
                          {report.ticketId}
                        </td>
                        <td className="px-4 py-3 font-medium text-foreground">
                          {report.title}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                          {report.category}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {report.location}
                        </td>
                        <td className="px-4 py-3 text-caption text-muted-foreground whitespace-nowrap">
                          {report.submittedAt}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <IssueStatusBadge status={report.status} />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <IssuePriorityBadge priority={report.priority} />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-expanded={isExpanded}
                            onClick={() =>
                              setExpandedTicketId(isExpanded ? null : report.ticketId)
                            }
                          >
                            {isExpanded ? "Hide" : "Inspect"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Tablet & Mobile Stacked Cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
            {filteredReports.map((report) => {
              const isExpanded = expandedTicketId === report.ticketId;
              return (
                <Card key={report.ticketId} padding="sm" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-caption font-semibold text-primary">
                      {report.ticketId}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <IssueStatusBadge status={report.status} />
                      <IssuePriorityBadge priority={report.priority} />
                    </div>
                  </div>
                  <p className="text-small font-semibold text-foreground">{report.title}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted-foreground">
                    <span>{report.category}</span>
                    <span>{report.location}</span>
                    <span>{report.submittedAt}</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedTicketId(isExpanded ? null : report.ticketId)
                    }
                    className="w-full"
                  >
                    {isExpanded ? "Hide Sample Details" : "View Sample Details"}
                  </Button>
                </Card>
              );
            })}
          </div>

          {/* Frontend-Only Detail Inspection Panel */}
          {expandedTicketId ? (
            (() => {
              const selected = filteredReports.find(
                (item) => item.ticketId === expandedTicketId,
              );
              if (!selected) return null;

              return (
                <Card variant="muted" role="region" aria-label={`Sample details for ${selected.ticketId}`}>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-caption font-semibold text-primary">
                          {selected.ticketId}
                        </span>
                        <IssueStatusBadge status={selected.status} />
                        <IssuePriorityBadge priority={selected.priority} />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setExpandedTicketId(null)}
                      >
                        Close Details
                      </Button>
                    </div>
                    <CardTitle>{selected.title}</CardTitle>
                    <CardDescription>
                      {selected.category} · {selected.location} · {selected.submittedAt}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-small">
                    <p className="text-foreground">{selected.description}</p>
                    <div className="rounded-lg border border-border bg-surface p-3 text-caption text-muted-foreground">
                      <p>
                        <span className="font-semibold text-foreground">
                          Illustrative Department:
                        </span>{" "}
                        {selected.suggestedDepartment}
                      </p>
                      <p className="mt-1">{selected.latestUpdate}</p>
                    </div>
                  </CardContent>
                </Card>
              );
            })()
          ) : null}
        </div>
      )}
    </div>
  );
}
