"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Input } from "@/components/ui";
import { loginAction, requestPasswordResetAction } from "../actions";
import {
  validateLoginForm,
  type LoginFormValues,
  type LoginValidationErrors,
} from "../validation";
import { DemoAuthNotice } from "./demo-auth-notice";
import { PasswordField } from "./password-field";

export interface LoginFormProps {
  redirectTo?: string;
  reason?: string;
  isSupabaseConfigured?: boolean;
}

function getReasonNotice(reason?: string): {
  title: string;
  description: string;
  variant: "info" | "error";
} | null {
  switch (reason) {
    case "auth_required":
      return {
        variant: "info",
        title: "Sign in required",
        description:
          "Please sign in with your CAMPUSPULSE account to access protected portal pages.",
      };
    case "profile_unavailable":
      return {
        variant: "error",
        title: "Campus profile verification pending",
        description:
          "Your session could not be matched to a verified campus profile yet. Profile creation or Milestone 3.4 database policies may still be pending.",
      };
    case "auth_callback_error":
      return {
        variant: "error",
        title: "Verification link expired or invalid",
        description:
          "Your email verification or password recovery link could not be validated. Please sign in or request a new link.",
      };
    default:
      return null;
  }
}

export function LoginForm({
  redirectTo,
  reason,
  isSupabaseConfigured = false,
}: LoginFormProps) {
  const router = useRouter();
  const rememberId = useId();
  const [values, setValues] = useState<LoginFormValues>({
    email: "",
    password: "",
    rememberMe: false,
  });
  const [errors, setErrors] = useState<LoginValidationErrors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showRecoveryPanel, setShowRecoveryPanel] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [isRequestingReset, setIsRequestingReset] = useState(false);
  const [recoveryFeedback, setRecoveryFeedback] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);

  const reasonNotice = getReasonNotice(reason);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setFormError(undefined);
    const result = validateLoginForm({
      email: values.email,
      password: values.password,
    });

    if (!result.isValid) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const response = await loginAction({
        email: values.email,
        password: values.password,
        redirectTo,
      });

      if (!response.ok) {
        setErrors(response.fieldErrors);
        setFormError(response.formError);
        return;
      }

      if (response.redirectTo) {
        router.replace(response.redirectTo);
        router.refresh();
      }
    } catch {
      setFormError(
        "Unable to sign in right now. Check your connection and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handlePasswordReset() {
    if (isRequestingReset) {
      return;
    }

    setRecoveryFeedback(null);
    setIsRequestingReset(true);

    try {
      const targetEmail =
        recoveryEmail.trim().length > 0 ? recoveryEmail : values.email;
      const result = await requestPasswordResetAction(targetEmail);

      if (!result.ok) {
        setRecoveryFeedback({
          type: "error",
          text:
            result.error ?? "Unable to send password recovery email right now.",
        });
        return;
      }

      setRecoveryFeedback({
        type: "info",
        text:
          result.message ??
          "If an account exists for that email, a reset link has been sent.",
      });
    } catch {
      setRecoveryFeedback({
        type: "error",
        text: "Unable to send password recovery email right now.",
      });
    } finally {
      setIsRequestingReset(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {reasonNotice ? (
        <DemoAuthNotice
          variant={reasonNotice.variant}
          title={reasonNotice.title}
          description={reasonNotice.description}
        />
      ) : !isSupabaseConfigured ? (
        <DemoAuthNotice
          title="Supabase Environment Not Configured"
          description="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local to enable live authentication."
        />
      ) : null}

      {formError ? (
        <DemoAuthNotice
          variant="error"
          title="Sign in failed"
          description={formError}
        />
      ) : null}

      <Input
        label="Email Address"
        type="email"
        name="email"
        autoComplete="email"
        placeholder="name@institution.edu"
        value={values.email}
        error={errors.email}
        disabled={isSubmitting}
        onChange={(event) => {
          const nextEmail = event.target.value;
          setValues((prev) => ({ ...prev, email: nextEmail }));
          if (errors.email) {
            setErrors((prev) => ({ ...prev, email: undefined }));
          }
          if (formError) {
            setFormError(undefined);
          }
        }}
        required
      />

      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        placeholder="Enter your password"
        value={values.password}
        error={errors.password}
        disabled={isSubmitting}
        onChange={(event) => {
          const nextPassword = event.target.value;
          setValues((prev) => ({ ...prev, password: nextPassword }));
          if (errors.password) {
            setErrors((prev) => ({ ...prev, password: undefined }));
          }
          if (formError) {
            setFormError(undefined);
          }
        }}
        required
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label
          htmlFor={rememberId}
          className="inline-flex cursor-pointer items-center gap-2 text-small text-foreground select-none"
        >
          <input
            id={rememberId}
            type="checkbox"
            checked={values.rememberMe}
            disabled={isSubmitting}
            onChange={(event) =>
              setValues((prev) => ({ ...prev, rememberMe: event.target.checked }))
            }
            className="h-4 w-4 rounded border border-border-strong accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          />
          <span>Keep me signed in</span>
        </label>

        <button
          type="button"
          onClick={() => {
            setShowRecoveryPanel((prev) => !prev);
            if (!recoveryEmail && values.email) {
              setRecoveryEmail(values.email);
            }
          }}
          aria-expanded={showRecoveryPanel}
          className="min-h-9 rounded px-1 text-small font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
        >
          Forgot password?
        </button>
      </div>

      {showRecoveryPanel ? (
        <div className="space-y-3 rounded-lg border border-border bg-surface-muted/60 p-3.5">
          <p className="text-label font-semibold text-foreground">
            Reset your password
          </p>
          <Input
            label="Recovery Email"
            type="email"
            placeholder="name@institution.edu"
            value={recoveryEmail}
            error={
              recoveryFeedback?.type === "error"
                ? recoveryFeedback.text
                : undefined
            }
            disabled={isRequestingReset}
            onChange={(event) => {
              setRecoveryEmail(event.target.value);
              if (recoveryFeedback?.type === "error") {
                setRecoveryFeedback(null);
              }
            }}
          />
          {recoveryFeedback && recoveryFeedback.type === "info" ? (
            <DemoAuthNotice
              variant="preview"
              title="Recovery email requested"
              description={recoveryFeedback.text}
            />
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={isRequestingReset}
            disabled={isRequestingReset}
            onClick={handlePasswordReset}
          >
            Send recovery link
          </Button>
        </div>
      ) : null}

      <Button
        type="submit"
        variant="primary"
        size="lg"
        loading={isSubmitting}
        disabled={isSubmitting}
        className="w-full"
      >
        {isSubmitting ? "Signing in..." : "Sign in"}
      </Button>

      <p className="text-center text-small text-muted-foreground">
        Don&apos;t have an account?{" "}
        <Link
          href="/register"
          className="rounded font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Create a student account
        </Link>
      </p>
    </form>
  );
}
