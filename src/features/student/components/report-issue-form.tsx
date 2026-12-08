"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IssuePriorityBadge, IssueStatusBadge } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Textarea,
  type SelectOption,
} from "@/components/ui";
import {
  submitStudentComplaintAction,
} from "../actions";
import { STUDENT_REPORT_CATEGORIES } from "../constants";
import type {
  ComplaintAiSubmissionSummary,
  SubmittedIssueReceipt,
} from "../service";
import type { ReportFormValues, ReportValidationErrors } from "../types";
import {
  MAX_AFFECTED_COUNT,
  REPORT_DESCRIPTION_MAX_LENGTH,
  REPORT_DESCRIPTION_MIN_LENGTH,
  REPORT_LOCATION_MAX_LENGTH,
  REPORT_TITLE_MAX_LENGTH,
  REPORT_TITLE_MIN_LENGTH,
  getIllustrativeAiPreview,
  validateReportForm,
} from "../validation";

const CATEGORY_OPTIONS: readonly SelectOption[] = STUDENT_REPORT_CATEGORIES.map(
  (category) => ({
    value: category,
    label: category,
  }),
);

const INITIAL_VALUES: ReportFormValues = {
  title: "",
  description: "",
  category: "",
  location: "",
  affectedCount: "",
};

export interface ReportIssueFormProps {
  isSupabaseConfigured?: boolean;
  isSampleMode?: boolean;
}

export function ReportIssueForm({
  isSupabaseConfigured = false,
  isSampleMode = false,
}: ReportIssueFormProps) {
  const router = useRouter();
  const [values, setValues] = useState<ReportFormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<ReportValidationErrors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    issue: SubmittedIssueReceipt;
    message: string;
    aiClassification?: ComplaintAiSubmissionSummary;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const aiPreview = getIllustrativeAiPreview(values.category, values.affectedCount);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setFormError(undefined);
    setSubmittedReceipt(null);

    const result = validateReportForm(values);
    if (!result.isValid) {
      setErrors(result.errors);
      return;
    }

    if (isSampleMode) {
      setErrors({});
      setFormError(
        "Read-only demo preview: Database submissions are disabled for unauthenticated visitors so real campus records remain protected.",
      );
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const response = await submitStudentComplaintAction({
        title: values.title,
        description: values.description,
        category: values.category,
        location: values.location,
        affectedCount: values.affectedCount,
      });

      if (!response.ok || !response.issue) {
        setErrors(response.fieldErrors);
        setFormError(
          response.formError ??
            "Unable to submit your complaint right now. Please try again.",
        );
        return;
      }

      setSubmittedReceipt({
        issue: response.issue,
        message:
          response.successMessage ??
          "Your campus complaint has been submitted and saved.",
        aiClassification: response.aiClassification,
      });
      setValues(INITIAL_VALUES);
      router.refresh();
    } catch {
      setFormError(
        "Unable to reach the server right now. Your entered complaint details were preserved so you can try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleReset() {
    if (isSubmitting) {
      return;
    }
    setValues(INITIAL_VALUES);
    setErrors({});
    setFormError(undefined);
    setSubmittedReceipt(null);
  }

  return (
    <div className="space-y-6">
      {isSampleMode ? (
        <div
          role="note"
          className="rounded-xl border border-info/30 bg-info-soft/75 px-4 py-3 text-caption text-foreground"
        >
          <span className="font-semibold">Read-Only Preview:</span>{" "}
          You can inspect form validation and the preview assistant below; saving real complaints to PostgreSQL requires an authenticated campus account.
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
            <code className="font-mono">.env.local</code> to persist complaints in PostgreSQL.
          </p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Main Report Form */}
        <Card className="xl:col-span-8">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle as="h2">Campus Issue Report Form</CardTitle>
              <Badge variant={isSampleMode ? "warning" : isSupabaseConfigured ? "info" : "warning"}>
                {isSampleMode
                  ? "Read-Only Preview"
                  : isSupabaseConfigured
                    ? "Supabase PostgreSQL"
                    : "Database Unconfigured"}
              </Badge>
            </div>
            <CardDescription>
              Submit a campus problem below. Verified reports are saved directly in PostgreSQL and assigned a unique tracking ticket number.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {formError ? (
                <div
                  role="alert"
                  aria-live="assertive"
                  className="rounded-lg border border-danger/35 bg-danger-soft/80 px-4 py-3 text-small text-danger-foreground"
                >
                  <p className="font-semibold">Submission could not complete</p>
                  <p className="mt-0.5 text-caption">{formError}</p>
                </div>
              ) : null}

              {submittedReceipt ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="space-y-3 rounded-lg border border-success/35 bg-success-soft/70 px-4 py-4 text-small text-foreground"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">Complaint Submitted Successfully</p>
                    <Badge variant="success" className="font-mono">
                      {submittedReceipt.issue.ticketNumber}
                    </Badge>
                  </div>
                  <p className="text-caption text-muted-foreground">
                    {submittedReceipt.message}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-caption">
                    <span className="text-muted-foreground">Initial Status:</span>
                    <IssueStatusBadge status={submittedReceipt.issue.status} />
                    <span className="ml-2 text-muted-foreground">Initial Priority:</span>
                    <IssuePriorityBadge priority={submittedReceipt.issue.priority} />
                  </div>
                  {submittedReceipt.aiClassification ? (
                    <div className="rounded-md border border-border bg-surface/85 px-3 py-2.5 text-caption space-y-1">
                      {submittedReceipt.aiClassification.availability ===
                      "persisted" ? (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">
                              AI Category Suggestion:{" "}
                              {
                                submittedReceipt.aiClassification.classification
                                  .suggested_category
                              }
                            </span>
                            <Badge
                              variant={
                                submittedReceipt.aiClassification.classification
                                  .status === "needs_review"
                                  ? "warning"
                                  : "info"
                              }
                            >
                              {submittedReceipt.aiClassification.classification
                                .status === "needs_review"
                                ? "Classification Needs Review"
                                : `${Math.round(
                                    submittedReceipt.aiClassification
                                      .classification.confidence * 100,
                                  )}% heuristic score`}
                            </Badge>
                          </div>
                          <p className="text-muted-foreground">
                            {
                              submittedReceipt.aiClassification.classification
                                .explanation
                            }
                          </p>
                        </>
                      ) : (
                        <p className="text-muted-foreground">
                          AI classification unavailable — your submitted category remains recorded.
                        </p>
                      )}
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Link
                      href={`/student/my-reports/${submittedReceipt.issue.id}`}
                      className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-3 text-caption font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      View Ticket Details
                    </Link>
                    <Link
                      href="/student/my-reports"
                      className="inline-flex h-9 items-center justify-center rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      View All My Reports
                    </Link>
                  </div>
                </div>
              ) : null}

              <Input
                label="Issue Title"
                name="title"
                maxLength={REPORT_TITLE_MAX_LENGTH}
                placeholder="For example, Wi-Fi unavailable in Central Library Room 201"
                hint={`Summarize the problem clearly (${REPORT_TITLE_MIN_LENGTH}–${REPORT_TITLE_MAX_LENGTH} characters).`}
                value={values.title}
                error={errors.title}
                disabled={isSubmitting}
                onChange={(event) => {
                  const next = event.target.value;
                  setValues((prev) => ({ ...prev, title: next }));
                  if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                  if (formError) setFormError(undefined);
                }}
                required
              />

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Select
                  label="Category"
                  name="category"
                  placeholder="Select an issue category"
                  options={CATEGORY_OPTIONS}
                  value={values.category}
                  error={errors.category}
                  disabled={isSubmitting}
                  onChange={(event) => {
                    const next = event.target.value;
                    setValues((prev) => ({ ...prev, category: next }));
                    if (errors.category) {
                      setErrors((prev) => ({ ...prev, category: undefined }));
                    }
                    if (formError) setFormError(undefined);
                  }}
                  required
                />

                <Input
                  label="Campus Location / Building"
                  name="location"
                  maxLength={REPORT_LOCATION_MAX_LENGTH}
                  placeholder="For example, Academic Block B · Floor 2"
                  value={values.location}
                  error={errors.location}
                  disabled={isSubmitting}
                  onChange={(event) => {
                    const next = event.target.value;
                    setValues((prev) => ({ ...prev, location: next }));
                    if (errors.location) {
                      setErrors((prev) => ({ ...prev, location: undefined }));
                    }
                    if (formError) setFormError(undefined);
                  }}
                  required
                />
              </div>

              <Input
                label="Estimated Affected People (Optional)"
                name="affectedCount"
                type="number"
                min={1}
                max={MAX_AFFECTED_COUNT}
                step={1}
                placeholder="For example, 30"
                hint={`Optional whole number (1–${MAX_AFFECTED_COUNT}); defaults to 1 if omitted.`}
                value={values.affectedCount}
                error={errors.affectedCount}
                disabled={isSubmitting}
                onChange={(event) => {
                  const next = event.target.value;
                  setValues((prev) => ({ ...prev, affectedCount: next }));
                  if (errors.affectedCount) {
                    setErrors((prev) => ({ ...prev, affectedCount: undefined }));
                  }
                  if (formError) setFormError(undefined);
                }}
              />

              <Textarea
                label="Issue Description"
                name="description"
                rows={4}
                maxLength={REPORT_DESCRIPTION_MAX_LENGTH}
                placeholder="Explain what happened, exact room or landmark details, and how long it has been occurring..."
                hint={`Provide clear details (${REPORT_DESCRIPTION_MIN_LENGTH}–${REPORT_DESCRIPTION_MAX_LENGTH} characters).`}
                value={values.description}
                error={errors.description}
                disabled={isSubmitting}
                onChange={(event) => {
                  const next = event.target.value;
                  setValues((prev) => ({ ...prev, description: next }));
                  if (errors.description) {
                    setErrors((prev) => ({ ...prev, description: undefined }));
                  }
                  if (formError) setFormError(undefined);
                }}
                required
              />

              <div className="rounded-lg border border-dashed border-border-strong bg-surface-muted/50 px-4 py-3 text-caption text-muted-foreground">
                <span className="font-semibold text-foreground">
                  Attachments (Future Cloud Storage):
                </span>{" "}
                Photo and document uploads will be added in a later milestone. Submitting now saves all structured complaint details directly to your ticket record.
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={isSubmitting}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Submitting report..." : "Submit Issue Report"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={isSubmitting}
                  onClick={handleReset}
                >
                  {submittedReceipt ? "Clear Confirmation & Reset" : "Reset Form"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Secondary Illustrative AI Preview */}
        <aside className="xl:col-span-4 space-y-4">
          <Card variant="muted">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle as="h2">AI Analysis Preview</CardTitle>
                <Badge variant="warning">Illustrative Only</Badge>
              </div>
              <CardDescription>
                Static rule-based preview while you type; real server-side Gemini AI classification runs automatically upon submission. Initial saved priority and status remain server-enforced defaults.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
                <div>
                  <p className="text-caption text-muted-foreground">Suggested Category</p>
                  <p className="mt-0.5 text-small font-semibold text-foreground">
                    {values.category ? aiPreview.suggestedCategory : "Select a category to preview"}
                  </p>
                </div>

                <div>
                  <p className="text-caption text-muted-foreground">
                    Example Department Routing
                  </p>
                  <p className="mt-0.5 text-small font-semibold text-foreground">
                    {values.category ? aiPreview.suggestedDepartment : "Awaiting sample category"}
                  </p>
                </div>

                <div>
                  <p className="text-caption text-muted-foreground">
                    Example Priority Indicator
                  </p>
                  <div className="mt-1">
                    {values.category ? (
                      <IssuePriorityBadge priority={aiPreview.suggestedPriority} />
                    ) : (
                      <Badge variant="neutral">Pending selection</Badge>
                    )}
                  </div>
                </div>
              </div>

              <p className="text-caption leading-relaxed text-muted-foreground">
                {aiPreview.rationale}
              </p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
