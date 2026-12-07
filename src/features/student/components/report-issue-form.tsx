"use client";

import { useState, type FormEvent } from "react";
import { IssuePriorityBadge, PreviewModeBanner } from "@/components/shared";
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
  STUDENT_PORTAL_PREVIEW_NOTICE,
  STUDENT_REPORT_CATEGORIES,
} from "../constants";
import type { ReportFormValues, ReportValidationErrors } from "../types";
import { getIllustrativeAiPreview, validateReportForm } from "../validation";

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

export function ReportIssueForm() {
  const [values, setValues] = useState<ReportFormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<ReportValidationErrors>({});
  const [previewSubmitted, setPreviewSubmitted] = useState(false);

  const aiPreview = getIllustrativeAiPreview(values.category, values.affectedCount);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateReportForm(values);

    if (!result.isValid) {
      setErrors(result.errors);
      setPreviewSubmitted(false);
      return;
    }

    setErrors({});
    setPreviewSubmitted(true);
  }

  function handleReset() {
    setValues(INITIAL_VALUES);
    setErrors({});
    setPreviewSubmitted(false);
  }

  return (
    <div className="space-y-6">
      <PreviewModeBanner message={STUDENT_PORTAL_PREVIEW_NOTICE} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Main Report Form */}
        <Card className="xl:col-span-8">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle as="h2">Campus Issue Report Form</CardTitle>
              <Badge variant="neutral">Frontend Validation Only</Badge>
            </div>
            <CardDescription>
              Describe a campus problem below. Submitting runs client-side validation in preview mode without saving to a database.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <Input
                label="Issue Title"
                name="title"
                placeholder="For example, Wi-Fi unavailable in Central Library Room 201"
                hint="Summarize the problem clearly in at least 5 characters."
                value={values.title}
                error={errors.title}
                onChange={(event) => {
                  const next = event.target.value;
                  setValues((prev) => ({ ...prev, title: next }));
                  if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                  if (previewSubmitted) setPreviewSubmitted(false);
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
                  onChange={(event) => {
                    const next = event.target.value;
                    setValues((prev) => ({ ...prev, category: next }));
                    if (errors.category) {
                      setErrors((prev) => ({ ...prev, category: undefined }));
                    }
                    if (previewSubmitted) setPreviewSubmitted(false);
                  }}
                  required
                />

                <Input
                  label="Campus Location / Building"
                  name="location"
                  placeholder="For example, Academic Block B · Floor 2"
                  value={values.location}
                  error={errors.location}
                  onChange={(event) => {
                    const next = event.target.value;
                    setValues((prev) => ({ ...prev, location: next }));
                    if (errors.location) {
                      setErrors((prev) => ({ ...prev, location: undefined }));
                    }
                    if (previewSubmitted) setPreviewSubmitted(false);
                  }}
                  required
                />
              </div>

              <Input
                label="Estimated Affected People (Optional)"
                name="affectedCount"
                type="number"
                min={1}
                max={5000}
                step={1}
                placeholder="For example, 30"
                hint="Optional whole number helping illustrate impact severity."
                value={values.affectedCount}
                error={errors.affectedCount}
                onChange={(event) => {
                  const next = event.target.value;
                  setValues((prev) => ({ ...prev, affectedCount: next }));
                  if (errors.affectedCount) {
                    setErrors((prev) => ({ ...prev, affectedCount: undefined }));
                  }
                  if (previewSubmitted) setPreviewSubmitted(false);
                }}
              />

              <Textarea
                label="Issue Description"
                name="description"
                rows={4}
                placeholder="Explain what happened, exact room or landmark details, and how long it has been occurring..."
                hint="Minimum 15 characters."
                value={values.description}
                error={errors.description}
                onChange={(event) => {
                  const next = event.target.value;
                  setValues((prev) => ({ ...prev, description: next }));
                  if (errors.description) {
                    setErrors((prev) => ({ ...prev, description: undefined }));
                  }
                  if (previewSubmitted) setPreviewSubmitted(false);
                }}
                required
              />

              <div className="rounded-lg border border-dashed border-border-strong bg-surface-muted/50 px-4 py-3 text-caption text-muted-foreground">
                <span className="font-semibold text-foreground">
                  Attachments (Non-Functional Preview):
                </span>{" "}
                Photo and document uploads are disabled in Milestone 2.3 and will be connected when cloud file storage is added.
              </div>

              {previewSubmitted ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-lg border border-secondary/35 bg-secondary-soft px-4 py-3.5 text-small text-foreground"
                >
                  <p className="font-semibold">
                    Validation Passed — Preview Only (No Complaint Submitted)
                  </p>
                  <p className="mt-1 text-caption text-muted-foreground">
                    Your report inputs passed client-side validation. No real ticket ID was created, no database record was saved, and no campus department was notified. Real submission will be enabled in Phase 4.
                  </p>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button type="submit" variant="primary" size="lg">
                  Validate &amp; Preview Submission
                </Button>
                <Button type="button" variant="outline" size="lg" onClick={handleReset}>
                  Reset Form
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
                Static rule-based example showing what automated triage will look like once Gemini AI is integrated in Phase 5.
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
