"use client";

import { useState } from "react";
import {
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

const SAMPLE_OPTIONS: readonly SelectOption[] = [
  { value: "option-a", label: "Sample Option A" },
  { value: "option-b", label: "Sample Option B" },
  { value: "option-c", label: "Sample Option C (Disabled)", disabled: true },
];

export function DesignSystemInteractiveDemo() {
  const [sampleText, setSampleText] = useState("");
  const [sampleNotes, setSampleNotes] = useState("");
  const [sampleSelect, setSampleSelect] = useState("");
  const [showValidation, setShowValidation] = useState(false);
  const [isLoadingDemo, setIsLoadingDemo] = useState(false);

  const textError =
    showValidation && sampleText.trim().length < 3
      ? "Sample validation: enter at least 3 characters."
      : undefined;

  const selectError =
    showValidation && !sampleSelect
      ? "Sample validation: select an option."
      : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Interactive Component States</CardTitle>
        <CardDescription>
          Live client-side preview for focus, validation, loading, and controlled input states.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Input
            label="Sample Text Field"
            placeholder="Type sample text here..."
            hint="Demonstrates default, focus, and validation states."
            value={sampleText}
            error={textError}
            onChange={(event) => setSampleText(event.target.value)}
            required
          />

          <Select
            label="Sample Select Field"
            placeholder="Choose a sample option"
            options={SAMPLE_OPTIONS}
            hint="Demonstrates accessible native select states."
            value={sampleSelect}
            error={selectError}
            onChange={(event) => setSampleSelect(event.target.value)}
            required
          />
        </div>

        <Textarea
          label="Sample Multiline Field"
          placeholder="Enter sample multiline text..."
          hint="Supports vertical resizing and consistent border tokens."
          value={sampleNotes}
          onChange={(event) => setSampleNotes(event.target.value)}
          rows={3}
        />

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button
            variant="primary"
            loading={isLoadingDemo}
            onClick={() => setIsLoadingDemo((prev) => !prev)}
          >
            {isLoadingDemo ? "Loading State Active" : "Toggle Loading State"}
          </Button>

          <Button
            variant="secondary"
            onClick={() => setShowValidation((prev) => !prev)}
          >
            {showValidation ? "Clear Validation" : "Trigger Sample Validation"}
          </Button>

          <Button
            variant="outline"
            onClick={() => {
              setSampleText("");
              setSampleNotes("");
              setSampleSelect("");
              setShowValidation(false);
              setIsLoadingDemo(false);
            }}
          >
            Reset Sample States
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
