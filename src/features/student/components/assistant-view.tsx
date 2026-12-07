"use client";

import { useState, type FormEvent } from "react";
import { PreviewModeBanner } from "@/components/shared";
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
import {
  ASSISTANT_INITIAL_MESSAGES,
  ASSISTANT_PREDEFINED_REPLIES,
  getPredefinedAssistantReply,
} from "../data/sample-data";
import type { AssistantMessage } from "../types";
import { validateAssistantMessage } from "../validation";

export function StudentAssistantView() {
  const [messages, setMessages] = useState<readonly AssistantMessage[]>(
    ASSISTANT_INITIAL_MESSAGES,
  );
  const [inputValue, setInputValue] = useState("");
  const [inputError, setInputError] = useState<string | undefined>(undefined);

  function appendConversationTurn(rawQuestion: string) {
    const validation = validateAssistantMessage(rawQuestion);
    if (!validation.isValid) {
      setInputError(validation.error);
      return;
    }

    const questionText = validation.normalized;
    const replyText = getPredefinedAssistantReply(questionText);

    setMessages((prev) => {
      const turnId = prev.length;
      return [
        ...prev,
        {
          id: `student-${turnId}`,
          sender: "student",
          text: questionText,
          timestampLabel: "Student (Preview)",
        },
        {
          id: `assistant-${turnId}`,
          sender: "assistant",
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
    appendConversationTurn(inputValue);
  }

  function handleReset() {
    setMessages(ASSISTANT_INITIAL_MESSAGES);
    setInputValue("");
    setInputError(undefined);
  }

  return (
    <div className="space-y-6">
      <PreviewModeBanner message="Frontend Assistant Preview — Responses are predefined local examples only. Live Gemini AI assistance and access to real student records will be connected in later milestones." />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <CardTitle as="h2">Campus Reporting Guide Assistant</CardTitle>
              <CardDescription>
                Ask about reporting steps, complaint tracking, status meanings, or priority levels.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="warning">Predefined Preview</Badge>
              <Button type="button" variant="outline" size="sm" onClick={handleReset}>
                Reset Chat
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Suggested Question Chips */}
          <div className="space-y-2">
            <p className="text-label text-muted-foreground">Suggested Questions</p>
            <div className="flex flex-wrap gap-2">
              {ASSISTANT_PREDEFINED_REPLIES.map((entry) => (
                <Button
                  key={entry.question}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => appendConversationTurn(entry.question)}
                  className="min-h-10 h-auto whitespace-normal py-2 text-left"
                >
                  {entry.question}
                </Button>
              ))}
            </div>
          </div>

          {/* Chat Transcript */}
          <div
            role="log"
            aria-live="polite"
            aria-label="Assistant preview conversation"
            className="max-h-[420px] space-y-3 overflow-y-auto rounded-xl border border-border bg-surface-muted/40 p-4"
          >
            {messages.map((message) => {
              const isStudent = message.sender === "student";
              return (
                <div
                  key={message.id}
                  className={cn(
                    "flex flex-col gap-1",
                    isStudent ? "items-end" : "items-start",
                  )}
                >
                  <span className="text-caption text-muted-foreground">
                    {message.timestampLabel}
                  </span>
                  <div
                    className={cn(
                      "max-w-[90%] rounded-xl px-4 py-2.5 text-small leading-relaxed sm:max-w-[80%]",
                      isStudent
                        ? "bg-primary text-primary-foreground shadow-card"
                        : "border border-border bg-surface text-foreground shadow-card",
                    )}
                  >
                    {message.text}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Message Form */}
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <div className="flex-1">
              <Input
                label="Ask a Question"
                name="assistantQuestion"
                placeholder="Ask how to report or track a campus issue..."
                value={inputValue}
                error={inputError}
                onChange={(event) => {
                  setInputValue(event.target.value);
                  if (inputError) setInputError(undefined);
                }}
              />
            </div>

            <div className="sm:pt-[26px]">
              <Button type="submit" variant="primary" size="md" className="w-full sm:w-auto">
                Send
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
