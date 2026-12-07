"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button, Input } from "@/components/ui";
import {
  validateLoginForm,
  type LoginFormValues,
  type LoginValidationErrors,
} from "../validation";
import { DemoAuthNotice } from "./demo-auth-notice";
import { PasswordField } from "./password-field";

export function LoginForm() {
  const rememberId = useId();
  const [values, setValues] = useState<LoginFormValues>({
    email: "",
    password: "",
    rememberMe: false,
  });
  const [errors, setErrors] = useState<LoginValidationErrors>({});
  const [previewSubmitted, setPreviewSubmitted] = useState(false);
  const [showRecoveryNotice, setShowRecoveryNotice] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateLoginForm({
      email: values.email,
      password: values.password,
    });

    if (!result.isValid) {
      setErrors(result.errors);
      setPreviewSubmitted(false);
      return;
    }

    setErrors({});
    setPreviewSubmitted(true);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <DemoAuthNotice
        title="Frontend UI Preview Only"
        description="Authentication and user sessions are not connected yet. Form checks run locally and will connect to Supabase Auth in Phase 3."
      />

      <Input
        label="Email Address"
        type="email"
        name="email"
        autoComplete="email"
        placeholder="name@institution.edu"
        value={values.email}
        error={errors.email}
        onChange={(event) => {
          const nextEmail = event.target.value;
          setValues((prev) => ({ ...prev, email: nextEmail }));
          if (errors.email) {
            setErrors((prev) => ({ ...prev, email: undefined }));
          }
          if (previewSubmitted) {
            setPreviewSubmitted(false);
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
        onChange={(event) => {
          const nextPassword = event.target.value;
          setValues((prev) => ({ ...prev, password: nextPassword }));
          if (errors.password) {
            setErrors((prev) => ({ ...prev, password: undefined }));
          }
          if (previewSubmitted) {
            setPreviewSubmitted(false);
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
            onChange={(event) =>
              setValues((prev) => ({ ...prev, rememberMe: event.target.checked }))
            }
            className="h-4 w-4 rounded border border-border-strong accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          />
          <span>Remember me (UI only)</span>
        </label>

        <button
          type="button"
          onClick={() => setShowRecoveryNotice((prev) => !prev)}
          aria-expanded={showRecoveryNotice}
          className="rounded text-small font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer"
        >
          Forgot password?
        </button>
      </div>

      {showRecoveryNotice ? (
        <DemoAuthNotice
          variant="info"
          title="Account Recovery Not Connected Yet"
          description="Password reset flows are planned for Phase 3 alongside Supabase Auth integration."
        />
      ) : null}

      {previewSubmitted ? (
        <DemoAuthNotice
          variant="preview"
          title="Client-Side Validation Passed (No Session Created)"
          description="This Milestone 2.2 screen does not authenticate users or start a session. Live sign-in will be enabled in Phase 3."
        />
      ) : null}

      <Button type="submit" variant="primary" size="lg" className="w-full">
        Sign in
      </Button>

      <p className="text-center text-small text-muted-foreground">
        Don&apos;t have an account?{" "}
        <Link
          href="/register"
          className="rounded font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Create an account
        </Link>
      </p>
    </form>
  );
}
