"use client";

import { useState, type FormEvent } from "react";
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
  LoadingIndicator,
} from "@/components/ui";
import type {
  CopilotAnswerType,
  CopilotHistoryTurn,
  ManagementCopilotResult,
} from "@/lib/ai/management-copilot-schema";
import { cn } from "@/lib/utils";
import { askManagementCopilotAction } from "../actions";
import { COPILOT_MESSAGE_MAX_LENGTH } from "../constants";
import { getSamplePortalCopilotReply } from "../data/portal-sample-fixtures";
import { validateCopilotMessage } from "../validation";
import { ManagementErrorCard } from "./management-error-card";

const COPILOT_SUGGESTED_QUESTIONS = [
  "Summarize current campus complaints.",
  "Which department has the most unresolved complaints?",
  "Show critical complaints.",
  "What are the oldest unresolved complaints?",
  "Give me a priority distribution.",
] as const;

const ANSWER_TYPE_LABELS: Readonly<Record<CopilotAnswerType, string>> = {
  summary: "Summary",
  statistics: "Statistics",
  department_analysis: "Department Analysis",
  priority_analysis: "Priority Analysis",
  aging_analysis: "Aging Analysis",
  general: "General",
};

interface CopilotChatEntry {
  readonly id: string;
  readonly sender: "coordinator" | "copilot";
  readonly text: string;
  readonly timestampLabel: string;
  readonly result?: ManagementCopilotResult;
  readonly unavailableNote?: string;
}

export interface CopilotViewProps {
  actorName?: string;
  isSupabaseConfigured?: boolean;
  loadError?: string;
  isSampleMode?: boolean;
}

export function CopilotView({
  actorName = "Campus Administrator",
  isSupabaseConfigured = true,
  loadError,
  isSampleMode = false,
}: CopilotViewProps) {
  const [messages, setMessages] = useState<readonly CopilotChatEntry[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [inputError, setInputError] = useState<string | undefined>(undefined);
  const [requestError, setRequestError] = useState<string | undefined>(
    undefined,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isInteractive = isSupabaseConfigured && !loadError;

  async function submitQuestion(rawQuestion: string) {
    if (!isInteractive || isSubmitting) {
      return;
    }

    const validation = validateCopilotMessage(rawQuestion);
    if (!validation.isValid) {
      setInputError(validation.error);
      return;
    }

    const questionText = validation.normalized;
    setInputError(undefined);
    setRequestError(undefined);

    if (isSampleMode) {
      const sampleText = getSamplePortalCopilotReply(questionText);
      setMessages((prev) => {
        const turnIndex = prev.length;
        return [
          ...prev,
          {
            id: `coordinator-${turnIndex}`,
            sender: "coordinator",
            text: questionText,
            timestampLabel: actorName,
          },
          {
            id: `copilot-${turnIndex}`,
            sender: "copilot",
            text: sampleText,
            timestampLabel: "DEMO SAMPLE RESULT · Offline Summary",
          },
        ];
      });
      setInputValue("");
      return;
    }

    setIsSubmitting(true);

    const recentHistory: CopilotHistoryTurn[] = messages
      .slice(-4)
      .map((entry) => ({
        role: entry.sender,
        text: entry.text.slice(0, 300),
      }));

    try {
      const result = await askManagementCopilotAction({
        question: questionText,
        recentHistory,
      });

      if (!result.ok) {
        setRequestError(result.message);
        return;
      }

      const replyResult =
        result.outcome.status === "completed"
          ? result.outcome.response
          : result.outcome.deterministicFallback;

      const unavailableNotice =
        result.outcome.status === "unavailable"
          ? result.outcome.message
          : undefined;

      setMessages((prev) => {
        const turnIndex = prev.length;
        const assistantEntry: CopilotChatEntry = {
          id: `copilot-${turnIndex}`,
          sender: "copilot",
          text:
            replyResult?.answer ??
            "Copilot could not generate an answer for this question right now.",
          timestampLabel: replyResult?.isDeterministicFallback
            ? "Deterministic Fallback"
            : `Gemini AI · ${replyResult?.model ?? "gemini"}`,
          result: replyResult,
          unavailableNote: unavailableNotice,
        };

        return [
          ...prev,
          {
            id: `coordinator-${turnIndex}`,
            sender: "coordinator",
            text: questionText,
            timestampLabel: actorName,
          },
          assistantEntry,
        ];
      });

      setInputValue("");
    } catch {
      setRequestError(
        "The Copilot request could not be completed. Please try again shortly.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitQuestion(inputValue);
  }

  function handleReset() {
    if (isSubmitting) {
      return;
    }
    setMessages([]);
    setInputValue("");
    setInputError(undefined);
    setRequestError(undefined);
  }

  return (
    <div className="space-y-6">
      {loadError ? (
        <ManagementErrorCard
          title="Management Copilot Restricted"
          message={loadError}
        />
      ) : null}

      {!isSupabaseConfigured ? (
        <EmptyState
          title="Live Management Copilot unavailable"
          description="Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY so administrators can query live campus complaint statistics."
        />
      ) : null}

      {isInteractive ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle as="h2">CAMPUSPULSE Management Copilot</CardTitle>
                  <Badge variant={isSampleMode ? "warning" : "info"}>
                    {isSampleMode ? "Sample Data (Read-Only)" : "Read-Only · Admin Only"}
                  </Badge>
                </div>
                <CardDescription>
                  Your AI-powered assistant for campus complaint intelligence. Queries bounded non-identifying complaint metadata without modifying tickets or sending complaint titles or student identities to Gemini.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmitting || messages.length === 0}
                onClick={handleReset}
              >
                Reset Session
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            {/* Suggested Questions */}
            <div className="space-y-2">
              <p className="text-label text-muted-foreground">
                Suggested Questions
              </p>
              <div className="flex flex-wrap gap-2">
                {COPILOT_SUGGESTED_QUESTIONS.map((question) => (
                  <button
                    key={question}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void submitQuestion(question)}
                    className="min-h-10 rounded-lg border border-border-strong bg-surface-muted px-3.5 py-2 text-left text-caption font-medium text-foreground transition-colors hover:border-primary hover:bg-primary-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>

            {requestError ? (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-lg border border-danger/35 bg-danger-soft/75 px-4 py-3 text-caption text-danger-foreground"
              >
                <p className="font-semibold">Copilot request failed</p>
                <p className="mt-0.5">{requestError}</p>
              </div>
            ) : null}

            {/* Conversation Transcript */}
            <div
              role="log"
              aria-live="polite"
              aria-label="Management AI Copilot conversation"
              className="max-h-[460px] space-y-3 overflow-y-auto rounded-lg border border-border bg-surface-muted/50 p-4"
            >
              {messages.length === 0 ? (
                <div className="py-8 text-center text-caption text-muted-foreground space-y-1">
                  <p className="font-medium text-foreground">
                    Ask a natural-language question about campus complaints
                  </p>
                  <p>
                    Copilot analyzes bounded aggregate status, priority, department, category, and aging records in real time.
                  </p>
                </div>
              ) : (
                messages.map((message) => {
                  const isCoordinator = message.sender === "coordinator";
                  return (
                    <div
                      key={message.id}
                      className={cn(
                        "flex flex-col gap-1.5",
                        isCoordinator ? "items-end" : "items-start",
                      )}
                    >
                      <span className="text-caption text-muted-foreground">
                        {isCoordinator
                          ? message.timestampLabel
                          : `Management Copilot · ${message.timestampLabel}`}
                      </span>
                      <div
                        className={cn(
                          "max-w-[92%] rounded-lg px-4 py-3 text-small sm:max-w-[85%] space-y-3",
                          isCoordinator
                            ? "bg-primary text-primary-foreground"
                            : "border border-border bg-surface text-foreground shadow-card",
                        )}
                      >
                        {!isCoordinator && message.result ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="info">
                              {ANSWER_TYPE_LABELS[message.result.answerType]}
                            </Badge>
                            {message.result.isDeterministicFallback ? (
                              <Badge variant="warning">
                                Deterministic Database Fallback
                              </Badge>
                            ) : null}
                            {message.result.isBoundedDataset ? (
                              <Badge variant="neutral">Bounded Snapshot</Badge>
                            ) : null}
                          </div>
                        ) : null}

                        {!isCoordinator && message.unavailableNote ? (
                          <p className="rounded bg-warning-soft/50 px-2.5 py-1.5 text-caption text-foreground">
                            {message.unavailableNote}
                          </p>
                        ) : null}

                        <p className="whitespace-pre-line">{message.text}</p>

                        {!isCoordinator &&
                        message.result &&
                        message.result.keyInsights.length > 0 ? (
                          <div className="space-y-1 border-t border-border/60 pt-2">
                            <p className="text-caption font-semibold text-foreground">
                              Key Insights
                            </p>
                            <ul className="list-disc pl-4 space-y-1 text-caption text-muted-foreground">
                              {message.result.keyInsights.map((insight, idx) => (
                                <li key={idx}>{insight}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}

                        {!isCoordinator &&
                        message.result &&
                        message.result.limitations.length > 0 ? (
                          <div className="space-y-1 border-t border-border/60 pt-2">
                            <p className="text-caption font-semibold text-muted-foreground">
                              Data Limitations
                            </p>
                            <ul className="list-disc pl-4 space-y-1 text-caption text-muted-foreground">
                              {message.result.limitations.map((limit, idx) => (
                                <li key={idx}>{limit}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}

              {isSubmitting ? (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-caption text-muted-foreground">
                  <LoadingIndicator size="sm" inline />
                  <span>Querying campus complaint snapshot and generating explanation...</span>
                </div>
              ) : null}
            </div>

            {/* Question Input Form */}
            <form onSubmit={handleSubmit} noValidate className="space-y-2">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <Input
                    id="copilot-question"
                    label="Ask Management Copilot"
                    placeholder="Ask about unresolved tickets, department workloads, critical issues, or aging complaints..."
                    value={inputValue}
                    error={inputError}
                    disabled={isSubmitting}
                    maxLength={COPILOT_MESSAGE_MAX_LENGTH}
                    onChange={(event) => {
                      setInputValue(event.target.value);
                      if (inputError) {
                        setInputError(undefined);
                      }
                    }}
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={isSubmitting}
                  className="sm:mt-6 sm:shrink-0"
                >
                  {isSubmitting ? "Sending..." : "Send"}
                </Button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-muted-foreground">
                <span>
                  Read-only database queries · Maximum {COPILOT_MESSAGE_MAX_LENGTH} characters · Session history only
                </span>
                <span>
                  {inputValue.trim().length}/{COPILOT_MESSAGE_MAX_LENGTH}
                </span>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
