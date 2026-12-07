"use client";

import { useState, type FormEvent } from "react";
import { PreviewModeBanner } from "@/components/shared/preview-mode-banner";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import { COPILOT_MESSAGE_MAX_LENGTH } from "../constants";
import {
  COPILOT_INITIAL_MESSAGES,
  COPILOT_SUGGESTED_PROMPTS,
  getPredefinedCopilotReply,
} from "../data/sample-data";
import type { CopilotMessage } from "../types";
import { validateCopilotMessage } from "../validation";

export function CopilotView() {
  const [messages, setMessages] = useState<readonly CopilotMessage[]>(
    COPILOT_INITIAL_MESSAGES,
  );
  const [inputValue, setInputValue] = useState("");
  const [inputError, setInputError] = useState<string | undefined>(undefined);

  function appendCopilotTurn(rawQuestion: string) {
    const validation = validateCopilotMessage(rawQuestion);
    if (!validation.isValid) {
      setInputError(validation.error);
      return;
    }

    const questionText = validation.normalized;
    const replyText = getPredefinedCopilotReply(questionText);

    setMessages((prev) => {
      const turnId = prev.length;
      return [
        ...prev,
        {
          id: `coordinator-${turnId}`,
          sender: "coordinator",
          text: questionText,
          timestampLabel: "Coordinator (Preview)",
        },
        {
          id: `copilot-${turnId}`,
          sender: "copilot",
          text: replyText,
          timestampLabel: "Predefined Preview",
        },
      ];
    });

    setInputError(undefined);
    setInputValue("");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    appendCopilotTurn(inputValue);
  }

  function handleReset() {
    setMessages(COPILOT_INITIAL_MESSAGES);
    setInputValue("");
    setInputError(undefined);
  }

  return (
    <div className="space-y-6">
      <PreviewModeBanner message="Frontend AI Copilot Preview — Responses below are predefined local summaries based on the sample dataset. No live Gemini AI model or database queries are active in Milestone 2.4." />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle as="h2">CAMPUSPULSE Management AI Copilot</CardTitle>
                <Badge variant="warning">UI Preview · Not Live AI</Badge>
              </div>
              <CardDescription>
                Preview management Q&amp;A for priority queues, department bottlenecks, categories, and duplicate detection.
              </CardDescription>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={handleReset}>
              Reset Chat
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Suggested Management Prompts */}
          <div className="space-y-2">
            <p className="text-label text-muted-foreground">Suggested Management Prompts</p>
            <div className="flex flex-wrap gap-2">
              {COPILOT_SUGGESTED_PROMPTS.map((item) => (
                <button
                  key={item.question}
                  type="button"
                  onClick={() => appendCopilotTurn(item.question)}
                  className="min-h-10 rounded-lg border border-border-strong bg-surface-muted px-3.5 py-2 text-left text-caption font-medium text-foreground transition-colors hover:border-primary hover:bg-primary-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
                >
                  {item.question}
                </button>
              ))}
            </div>
          </div>

          {/* Conversation Transcript */}
          <div
            role="log"
            aria-live="polite"
            aria-label="Management AI Copilot preview transcript"
            className="max-h-[420px] space-y-3 overflow-y-auto rounded-lg border border-border bg-surface-muted/50 p-4"
          >
            {messages.map((message) => {
              const isCoordinator = message.sender === "coordinator";
              return (
                <div
                  key={message.id}
                  className={cn(
                    "flex flex-col gap-1",
                    isCoordinator ? "items-end" : "items-start",
                  )}
                >
                  <span className="text-caption text-muted-foreground">
                    {isCoordinator ? "Campus Coordinator" : "AI Copilot (Predefined Preview)"} ·{" "}
                    {message.timestampLabel}
                  </span>
                  <div
                    className={cn(
                      "max-w-[90%] rounded-lg px-3.5 py-2.5 text-small sm:max-w-[80%]",
                      isCoordinator
                        ? "bg-primary text-primary-foreground"
                        : "border border-border bg-surface text-foreground shadow-card",
                    )}
                  >
                    {message.text}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Message Input Form */}
          <form onSubmit={handleSubmit} noValidate className="space-y-2">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1">
                <Input
                  id="copilot-question"
                  label="Ask Management Copilot (Preview Only)"
                  placeholder="Ask about urgent issues, department workloads, categories, or duplicate detection..."
                  value={inputValue}
                  error={inputError}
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
                className="sm:mt-6 sm:shrink-0"
              >
                Send
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-muted-foreground">
              <span>Predefined preview responses match keywords locally in your browser.</span>
              <span>
                {inputValue.trim().length}/{COPILOT_MESSAGE_MAX_LENGTH}
              </span>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
