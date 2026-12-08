"use client";

import Link from "next/link";
import { useState } from "react";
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
import type { DatabaseUserRole } from "@/types/database";
import { computeLiveDepartmentSummaries } from "../format";
import type {
  DepartmentWorkloadFilter,
  ManagementDepartmentOption,
  ManagementIssueRecord,
} from "../types";
import { filterDepartments } from "../validation";
import { ManagementErrorCard } from "./management-error-card";

const WORKLOAD_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: "all", label: "All Workloads" },
  { value: "active", label: "Active Open Issues" },
  { value: "clear", label: "No Open Issues" },
];

export interface DepartmentsViewProps {
  role?: Extract<DatabaseUserRole, "admin" | "department_staff">;
  staffDepartmentName?: string | null;
  allDepartments?: readonly ManagementDepartmentOption[];
  issues?: readonly ManagementIssueRecord[];
  loadError?: string;
  isSupabaseConfigured?: boolean;
  isSampleMode?: boolean;
}

export function DepartmentsView({
  role = "department_staff",
  staffDepartmentName = null,
  allDepartments = [],
  issues = [],
  loadError,
  isSupabaseConfigured = true,
  isSampleMode = false,
}: DepartmentsViewProps) {
  const [query, setQuery] = useState("");
  const [workload, setWorkload] = useState<DepartmentWorkloadFilter>("all");
  const isAdmin = role === "admin";

  const summaries = computeLiveDepartmentSummaries(allDepartments, issues);
  const filteredDepartments = filterDepartments(summaries, query, workload);
  const hasActiveFilters = query.trim().length > 0 || workload !== "all";

  function handleResetFilters() {
    setQuery("");
    setWorkload("all");
  }

  return (
    <div className="space-y-6">
      {isSampleMode ? (
        <div
          role="note"
          className="rounded-lg border border-info/30 bg-info-soft/75 px-4 py-3 text-caption text-foreground"
        >
          <span className="font-semibold">Sample Data Preview (Read-Only):</span>{" "}
          Displaying sample campus departments and workload queues without authentication.
        </div>
      ) : null}

      {!isSupabaseConfigured ? (
        <div
          role="status"
          className="rounded-lg border border-warning/35 bg-warning-soft/60 px-4 py-3 text-caption text-foreground"
        >
          <span className="font-semibold">Supabase environment not configured:</span>{" "}
          Department records and live ticket totals require{" "}
          <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
        </div>
      ) : null}

      {loadError && isSupabaseConfigured ? (
        <ManagementErrorCard
          title="Unable to load campus departments"
          message={loadError}
        />
      ) : null}

      <SectionHeading
        title={
          isAdmin
            ? "Campus Departments & Queues"
            : `${staffDepartmentName ?? "Assigned Department"} Overview`
        }
        description={
          isAdmin
            ? "Live campus departments and current assigned issue counts across your organization."
            : "Live ticket queue counts scoped strictly to your assigned department."
        }
        actions={
          <Badge variant="neutral">
            {filteredDepartments.length} of {summaries.length} Department
            {summaries.length === 1 ? "" : "s"}
          </Badge>
        }
      />

      <Card padding="sm">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
          <div className="md:col-span-6">
            <Input
              id="department-search"
              label="Search Departments"
              placeholder="Search by department name or description..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <div className="md:col-span-4">
            <Select
              id="department-workload-filter"
              label="Queue Status"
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

      {!isSupabaseConfigured ? (
        <EmptyState
          title="Department directory unavailable"
          description="Configure Supabase environment credentials to view live department records."
        />
      ) : loadError ? null : summaries.length === 0 ? (
        <EmptyState
          title="No active departments configured"
          description="No department records were returned for your account scope in public.departments."
        />
      ) : filteredDepartments.length === 0 ? (
        <EmptyState
          title="No departments match your filter"
          description="Try clearing the search query or switching the queue workload filter."
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetFilters}
            >
              Clear Filters
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredDepartments.map((dept) => (
            <Card key={dept.id} className="flex flex-col justify-between gap-4">
              <CardHeader className="space-y-2 pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <CardTitle className="text-h3">{dept.name}</CardTitle>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="neutral" className="font-mono">
                        {dept.code}
                      </Badge>
                      <Badge variant={dept.isActive ? "info" : "warning"}>
                        {dept.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  </div>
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
                <CardDescription>
                  {dept.description ?? "Campus resolution unit"}
                </CardDescription>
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
                    <p className="text-caption text-muted-foreground">
                      In Progress
                    </p>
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
                      Resolution Rate
                    </span>
                    <span className="font-semibold text-foreground">
                      {dept.resolutionRatePercent}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${dept.name} resolution rate`}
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
                  <span>
                    {dept.totalIssues === 0
                      ? "No tickets assigned yet"
                      : `${dept.totalIssues} ticket${dept.totalIssues === 1 ? "" : "s"} assigned`}
                  </span>
                  <Link
                    href={
                      isAdmin
                        ? `/management/issues?departmentId=${dept.id}`
                        : "/management/issues"
                    }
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
