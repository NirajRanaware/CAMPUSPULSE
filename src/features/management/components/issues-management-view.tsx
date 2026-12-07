"use client";

import { useState } from "react";
import { IssuePriorityBadge, IssueStatusBadge } from "@/components/shared/issue-badges";
import { PreviewModeBanner } from "@/components/shared/preview-mode-banner";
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
import {
  DEPARTMENT_NAMES,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  ISSUE_PRIORITY_META,
  ISSUE_STATUSES,
  ISSUE_STATUS_META,
} from "@/config";
import type {
  DepartmentName,
  IssueCategory,
  IssuePriority,
  IssueStatus,
} from "@/types/common";
import { MANAGEMENT_PORTAL_PREVIEW_NOTICE } from "../constants";
import { MANAGEMENT_SAMPLE_ISSUES } from "../data/sample-data";
import type { ManagementIssueFilters } from "../types";
import { filterManagementIssues } from "../validation";

const STATUS_OPTIONS: readonly SelectOption[] = [
  { value: "all", label: "All Statuses" },
  ...ISSUE_STATUSES.map((status) => ({
    value: status,
    label: ISSUE_STATUS_META[status].label,
  })),
];

const PRIORITY_OPTIONS: readonly SelectOption[] = [
  { value: "all", label: "All Priorities" },
  ...ISSUE_PRIORITIES.map((priority) => ({
    value: priority,
    label: ISSUE_PRIORITY_META[priority].label,
  })),
];

const CATEGORY_OPTIONS: readonly SelectOption[] = [
  { value: "all", label: "All Categories" },
  ...ISSUE_CATEGORIES.map((category) => ({
    value: category,
    label: category,
  })),
];

const DEPARTMENT_OPTIONS: readonly SelectOption[] = [
  { value: "all", label: "All Departments" },
  ...DEPARTMENT_NAMES.map((dept) => ({
    value: dept,
    label: dept,
  })),
];

const PREVIEW_STATUS_OPTIONS: readonly SelectOption[] = ISSUE_STATUSES.map(
  (status) => ({
    value: status,
    label: ISSUE_STATUS_META[status].label,
  }),
);

const PREVIEW_DEPARTMENT_OPTIONS: readonly SelectOption[] = DEPARTMENT_NAMES.map(
  (dept) => ({
    value: dept,
    label: dept,
  }),
);

const INITIAL_FILTERS: ManagementIssueFilters = {
  query: "",
  status: "all",
  priority: "all",
  category: "all",
  department: "all",
};

export function IssuesManagementView() {
  const [filters, setFilters] = useState<ManagementIssueFilters>(INITIAL_FILTERS);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(
    MANAGEMENT_SAMPLE_ISSUES[0]?.ticketId ?? null,
  );
  const [previewOverrides, setPreviewOverrides] = useState<
    Record<string, { status?: IssueStatus; department?: DepartmentName }>
  >({});

  const effectiveIssues = MANAGEMENT_SAMPLE_ISSUES.map((issue) => {
    const override = previewOverrides[issue.ticketId];
    return override
      ? {
          ...issue,
          status: override.status ?? issue.status,
          department: override.department ?? issue.department,
        }
      : issue;
  });

  const filteredIssues = filterManagementIssues(effectiveIssues, filters);
  const hasActiveFilters =
    filters.query.trim().length > 0 ||
    filters.status !== "all" ||
    filters.priority !== "all" ||
    filters.category !== "all" ||
    filters.department !== "all";

  const selectedIssue =
    filteredIssues.find((item) => item.ticketId === selectedTicketId) ?? null;

  function handleClearFilters() {
    setFilters(INITIAL_FILTERS);
  }

  return (
    <div className="space-y-6">
      <PreviewModeBanner message={MANAGEMENT_PORTAL_PREVIEW_NOTICE} />

      {/* Filter Bar */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle as="h2">Sample Issues Queue</CardTitle>
            <Badge variant="neutral">Illustrative Dataset</Badge>
          </div>
          <CardDescription>
            Showing {filteredIssues.length} of {effectiveIssues.length} illustrative campus issues.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
            <div className="sm:col-span-2 lg:col-span-6">
              <Input
                label="Search Issues"
                placeholder="Search by ticket ID, title, location, or reporter..."
                value={filters.query}
                onChange={(event) =>
                  setFilters((prev) => ({ ...prev, query: event.target.value }))
                }
              />
            </div>

            <div className="lg:col-span-3">
              <Select
                label="Status"
                options={STATUS_OPTIONS}
                value={filters.status}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    status: event.target.value as "all" | IssueStatus,
                  }))
                }
              />
            </div>

            <div className="lg:col-span-3">
              <Select
                label="Priority"
                options={PRIORITY_OPTIONS}
                value={filters.priority}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    priority: event.target.value as "all" | IssuePriority,
                  }))
                }
              />
            </div>

            <div className="lg:col-span-6">
              <Select
                label="Category"
                options={CATEGORY_OPTIONS}
                value={filters.category}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    category: event.target.value as "all" | IssueCategory,
                  }))
                }
              />
            </div>

            <div className="lg:col-span-6">
              <Select
                label="Department"
                options={DEPARTMENT_OPTIONS}
                value={filters.department}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    department: event.target.value as "all" | DepartmentName,
                  }))
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-caption text-muted-foreground">
              {Object.keys(previewOverrides).length > 0
                ? "Local preview overrides active (not saved to any database)."
                : "Select any issue to inspect details and local demonstration controls."}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {Object.keys(previewOverrides).length > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setPreviewOverrides({})}
                >
                  Reset Preview Changes
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClearFilters}
                disabled={!hasActiveFilters}
              >
                Clear Filters
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Results + Detail View */}
      {filteredIssues.length === 0 ? (
        <EmptyState
          title="No matching sample issues"
          description="Try clearing search keywords or adjusting status, priority, category, or department filters."
          action={
            <Button type="button" variant="primary" size="sm" onClick={handleClearFilters}>
              Clear Filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {/* Desktop Table */}
          <Card padding="none" className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <caption className="sr-only">
                  Sample campus issues queue and triage controls
                </caption>
                <thead>
                  <tr className="border-b border-border bg-surface-muted/60 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                    <th scope="col" className="px-4 py-3">Ticket</th>
                    <th scope="col" className="px-4 py-3">Title &amp; Location</th>
                    <th scope="col" className="px-4 py-3">Category</th>
                    <th scope="col" className="px-4 py-3">Department</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Priority</th>
                    <th scope="col" className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-small">
                  {filteredIssues.map((issue) => {
                    const isSelected = selectedIssue?.ticketId === issue.ticketId;
                    return (
                      <tr
                        key={issue.ticketId}
                        className={
                          isSelected ? "bg-primary-soft/45" : "hover:bg-surface-muted/40"
                        }
                      >
                        <td className="px-4 py-3 font-mono text-caption font-semibold text-foreground whitespace-nowrap">
                          {issue.ticketId}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground">{issue.title}</p>
                          <p className="text-caption text-muted-foreground">
                            {issue.location} · {issue.reporterLabel}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                          {issue.category}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                          {issue.department}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <IssueStatusBadge status={issue.status} />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <IssuePriorityBadge priority={issue.priority} />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            variant={isSelected ? "secondary" : "ghost"}
                            size="sm"
                            aria-expanded={isSelected}
                            onClick={() =>
                              setSelectedTicketId(isSelected ? null : issue.ticketId)
                            }
                          >
                            {isSelected ? "Selected" : "Inspect"}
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
            {filteredIssues.map((issue) => {
              const isSelected = selectedIssue?.ticketId === issue.ticketId;
              return (
                <Card key={issue.ticketId} padding="sm" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-caption font-semibold text-primary">
                      {issue.ticketId}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <IssueStatusBadge status={issue.status} />
                      <IssuePriorityBadge priority={issue.priority} />
                    </div>
                  </div>
                  <p className="text-small font-semibold text-foreground">{issue.title}</p>
                  <div className="space-y-0.5 text-caption text-muted-foreground">
                    <p>
                      {issue.category} · {issue.department}
                    </p>
                    <p>
                      {issue.location} · {issue.reporterLabel}
                    </p>
                    <p>{issue.submittedAt}</p>
                  </div>
                  <Button
                    type="button"
                    variant={isSelected ? "secondary" : "outline"}
                    size="sm"
                    aria-expanded={isSelected}
                    onClick={() =>
                      setSelectedTicketId(isSelected ? null : issue.ticketId)
                    }
                    className="w-full"
                  >
                    {isSelected ? "Hide Issue Details" : "Inspect Issue Details"}
                  </Button>
                </Card>
              );
            })}
          </div>

          {/* Issue Detail Panel */}
          {selectedIssue ? (
            <Card
              variant="muted"
              role="region"
              aria-label={`Issue details for ${selectedIssue.ticketId}`}
            >
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-caption font-semibold text-primary">
                      {selectedIssue.ticketId}
                    </span>
                    <IssueStatusBadge status={selectedIssue.status} />
                    <IssuePriorityBadge priority={selectedIssue.priority} />
                    <Badge variant="neutral">Sample Record</Badge>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedTicketId(null)}
                  >
                    Close Details
                  </Button>
                </div>
                <CardTitle>{selectedIssue.title}</CardTitle>
                <CardDescription>
                  Reporter: {selectedIssue.reporterLabel} · Location: {selectedIssue.location}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <p className="text-small text-foreground">{selectedIssue.description}</p>

                <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface p-4 text-caption sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <p className="text-muted-foreground">Category</p>
                    <p className="mt-0.5 font-semibold text-foreground">
                      {selectedIssue.category}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Department</p>
                    <p className="mt-0.5 font-semibold text-foreground">
                      {selectedIssue.department}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Submitted</p>
                    <p className="mt-0.5 font-semibold text-foreground">
                      {selectedIssue.submittedAt}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Last Updated</p>
                    <p className="mt-0.5 font-semibold text-foreground">
                      {selectedIssue.updatedAt}
                    </p>
                  </div>
                </div>

                <p className="text-caption text-muted-foreground">
                  {selectedIssue.triageNote}
                </p>

                {/* Clearly Labelled Local Demo Triage Controls */}
                <div className="rounded-lg border border-dashed border-border-strong bg-surface p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-label font-semibold text-foreground">
                      Local Demonstration Controls (Preview Only)
                    </p>
                    <Badge variant="warning">Not Saved to Database</Badge>
                  </div>
                  <p className="text-caption text-muted-foreground">
                    Changes below update local UI state only for layout preview. Real department assignment and status workflows will be connected in Phase 4.
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Select
                      label="Preview Status"
                      options={PREVIEW_STATUS_OPTIONS}
                      value={selectedIssue.status}
                      onChange={(event) => {
                        const nextStatus = event.target.value as IssueStatus;
                        setPreviewOverrides((prev) => ({
                          ...prev,
                          [selectedIssue.ticketId]: {
                            ...prev[selectedIssue.ticketId],
                            status: nextStatus,
                          },
                        }));
                      }}
                    />

                    <Select
                      label="Preview Department"
                      options={PREVIEW_DEPARTMENT_OPTIONS}
                      value={selectedIssue.department}
                      onChange={(event) => {
                        const nextDept = event.target.value as DepartmentName;
                        setPreviewOverrides((prev) => ({
                          ...prev,
                          [selectedIssue.ticketId]: {
                            ...prev[selectedIssue.ticketId],
                            department: nextDept,
                          },
                        }));
                      }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}
