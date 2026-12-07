"use client";

import Link from "next/link";
import { useState } from "react";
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
  SectionHeading,
  Select,
  type SelectOption,
} from "@/components/ui";
import { MANAGEMENT_PORTAL_PREVIEW_NOTICE } from "../constants";
import {
  MANAGEMENT_SAMPLE_ISSUES,
  getDepartmentSummaries,
} from "../data/sample-data";
import type { DepartmentWorkloadFilter } from "../types";
import { filterDepartments } from "../validation";

const WORKLOAD_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: "all", label: "All Workloads" },
  { value: "active", label: "Active Open Issues" },
  { value: "clear", label: "No Open Issues" },
];

export function DepartmentsView() {
  const [query, setQuery] = useState("");
  const [workload, setWorkload] = useState<DepartmentWorkloadFilter>("all");

  const allDepartments = getDepartmentSummaries(MANAGEMENT_SAMPLE_ISSUES);
  const filteredDepartments = filterDepartments(allDepartments, query, workload);
  const hasActiveFilters = query.trim().length > 0 || workload !== "all";

  function handleResetFilters() {
    setQuery("");
    setWorkload("all");
  }

  return (
    <div className="space-y-6">
      <PreviewModeBanner message={MANAGEMENT_PORTAL_PREVIEW_NOTICE} />

      <SectionHeading
        title="Department Operations Overview"
        description="Illustrative sample queues, open workloads, and resolution indicators across the 6 campus departments."
        actions={
          <Badge variant="neutral">
            {filteredDepartments.length} of {allDepartments.length} Departments
          </Badge>
        }
      />

      <Card padding="sm">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
          <div className="md:col-span-6">
            <Input
              id="department-search"
              label="Search Departments"
              placeholder="Search by department name or responsibility..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <div className="md:col-span-4">
            <Select
              id="department-workload-filter"
              label="Sample Queue Status"
              options={WORKLOAD_FILTER_OPTIONS}
              value={workload}
              onChange={(event) =>
                setWorkload(event.target.value as DepartmentWorkloadFilter)
              }
            />
          </div>

          <div className="md:col-span-2">
            <Button
              type="button"
              variant="outline"
              size="md"
              className="w-full"
              disabled={!hasActiveFilters}
              onClick={handleResetFilters}
            >
              Clear Filters
            </Button>
          </div>
        </div>
      </Card>

      {filteredDepartments.length === 0 ? (
        <EmptyState
          title="No sample departments match your filter"
          description="Try clearing the search query or switching the sample queue filter to inspect all 6 campus departments."
          action={
            <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
              Clear Filters
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredDepartments.map((dept) => (
            <Card key={dept.name} className="flex flex-col justify-between gap-4">
              <CardHeader className="space-y-2 pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <CardTitle className="text-h3">{dept.name}</CardTitle>
                  {dept.openCount > 0 ? (
                    <Badge variant="warning" dot>
                      {dept.openCount} Open
                    </Badge>
                  ) : (
                    <Badge variant="success" dot>
                      0 Open
                    </Badge>
                  )}
                </div>
                <CardDescription>{dept.description}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-md border border-border bg-surface-muted px-2.5 py-2">
                    <p className="text-caption text-muted-foreground">Total</p>
                    <p className="mt-0.5 text-body font-semibold text-foreground">
                      {dept.totalIssues}
                    </p>
                  </div>
                  <div className="rounded-md border border-border bg-surface-muted px-2.5 py-2">
                    <p className="text-caption text-muted-foreground">Open</p>
                    <p className="mt-0.5 text-body font-semibold text-foreground">
                      {dept.openCount}
                    </p>
                  </div>
                  <div className="rounded-md border border-border bg-surface-muted px-2.5 py-2">
                    <p className="text-caption text-muted-foreground">In Progress</p>
                    <p className="mt-0.5 text-body font-semibold text-foreground">
                      {dept.inProgressCount}
                    </p>
                  </div>
                  <div className="rounded-md border border-border bg-surface-muted px-2.5 py-2">
                    <p className="text-caption text-muted-foreground">Resolved</p>
                    <p className="mt-0.5 text-body font-semibold text-foreground">
                      {dept.resolvedCount}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-caption">
                    <span className="font-medium text-muted-foreground">
                      Sample Closure Rate
                    </span>
                    <span className="font-semibold text-foreground">
                      {dept.resolutionRatePercent}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${dept.name} sample closure rate`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={dept.resolutionRatePercent}
                    className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${dept.resolutionRatePercent}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-caption text-muted-foreground">
                  <span>{dept.targetWindowLabel}</span>
                  <Link
                    href="/management/issues"
                    className="font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    View Issues
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
