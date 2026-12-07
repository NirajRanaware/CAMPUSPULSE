"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button, Input } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  AUTH_ROLE_OPTIONS,
  PASSWORD_MIN_LENGTH,
  validateRegisterForm,
  type RegisterFormValues,
  type RegisterValidationErrors,
} from "../validation";
import { DemoAuthNotice } from "./demo-auth-notice";
import { PasswordField } from "./password-field";

export function RegisterForm() {
  const termsId = useId();
  const termsErrorId = useId();

  const [values, setValues] = useState<RegisterFormValues>({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
    role: "student",
    acceptTerms: false,
  });
  const [errors, setErrors] = useState<RegisterValidationErrors>({});
  const [previewSubmitted, setPreviewSubmitted] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateRegisterForm(values);

    if (!result.isValid) {
      setErrors(result.errors);
      setPreviewSubmitted(false);
      return;
    }

    setErrors({});
    setPreviewSubmitted(true);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <DemoAuthNotice
        title="Registration Preview Only"
        description="Real account creation is not connected yet. Submitting checks validation locally without storing credentials or creating a user."
      />

      <Input
        label="Full Name"
        type="text"
        name="fullName"
        autoComplete="name"
        placeholder="Enter your full name"
        value={values.fullName}
        error={errors.fullName}
        onChange={(event) => {
          const nextName = event.target.value;
          setValues((prev) => ({ ...prev, fullName: nextName }));
          if (errors.fullName) {
            setErrors((prev) => ({ ...prev, fullName: undefined }));
          }
          if (previewSubmitted) {
            setPreviewSubmitted(false);
          }
        }}
        required
      />

      <Input
        label="Institution Email"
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

      <fieldset className="space-y-2">
        <legend className="text-label text-foreground">
          Campus Role (UI Selection Only)
        </legend>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {AUTH_ROLE_OPTIONS.map((option) => {
            const isSelected = values.role === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  "flex cursor-pointer flex-col gap-1 rounded-lg border p-3 transition-colors focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 focus-within:ring-offset-background",
                  isSelected
                    ? "border-primary bg-primary-soft/60"
                    : "border-border bg-surface hover:border-border-strong",
                )}
              >
                <span className="flex items-center gap-2 text-small font-medium text-foreground">
                  <input
                    type="radio"
                    name="role"
                    value={option.value}
                    checked={isSelected}
                    onChange={() => {
                      setValues((prev) => ({ ...prev, role: option.value }));
                      if (errors.role) {
                        setErrors((prev) => ({ ...prev, role: undefined }));
                      }
                      if (previewSubmitted) {
                        setPreviewSubmitted(false);
                      }
                    }}
                    className="h-4 w-4 accent-primary"
                  />
                  {option.label}
                </span>
                <span className="text-caption text-muted-foreground">
                  {option.description}
                </span>
              </label>
            );
          })}
        </div>
        <p className="text-caption text-muted-foreground">
          Visual selection only; trusted roles and permissions are enforced on the server in Phase 3.
        </p>
        {errors.role ? (
          <p role="alert" className="text-caption font-medium text-danger">
            {errors.role}
          </p>
        ) : null}
      </fieldset>

      <PasswordField
        label="Password"
        name="password"
        autoComplete="new-password"
        placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
        hint={`Must be at least ${PASSWORD_MIN_LENGTH} characters.`}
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

      <PasswordField
        label="Confirm Password"
        name="confirmPassword"
        autoComplete="new-password"
        placeholder="Re-enter your password"
        value={values.confirmPassword}
        error={errors.confirmPassword}
        onChange={(event) => {
          const nextConfirm = event.target.value;
          setValues((prev) => ({ ...prev, confirmPassword: nextConfirm }));
          if (errors.confirmPassword) {
            setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
          }
          if (previewSubmitted) {
            setPreviewSubmitted(false);
          }
        }}
        required
      />

      <div className="space-y-1.5">
        <label
          htmlFor={termsId}
          className="flex cursor-pointer items-start gap-2.5 text-small text-foreground select-none"
        >
          <input
            id={termsId}
            type="checkbox"
            checked={values.acceptTerms}
            aria-invalid={errors.acceptTerms ? true : undefined}
            aria-describedby={errors.acceptTerms ? termsErrorId : undefined}
            onChange={(event) => {
              const checked = event.target.checked;
              setValues((prev) => ({ ...prev, acceptTerms: checked }));
              if (errors.acceptTerms) {
                setErrors((prev) => ({ ...prev, acceptTerms: undefined }));
              }
              if (previewSubmitted) {
                setPreviewSubmitted(false);
              }
            }}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border border-border-strong accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          />
          <span className="text-caption leading-relaxed text-muted-foreground">
            I acknowledge that this form is a Milestone 2.2 frontend UI preview and does not create an active campus account.
          </span>
        </label>

        {errors.acceptTerms ? (
          <p id={termsErrorId} role="alert" className="text-caption font-medium text-danger">
            {errors.acceptTerms}
          </p>
        ) : null}
      </div>

      {previewSubmitted ? (
        <DemoAuthNotice
          variant="preview"
          title="Validation Passed (No Account Created)"
          description="Your inputs passed client-side checks in UI preview mode. Account provisioning and Supabase Auth will be connected in Phase 3."
        />
      ) : null}

      <Button type="submit" variant="primary" size="lg" className="w-full">
        Create account
      </Button>

      <p className="text-center text-small text-muted-foreground">
        Already have an account?{" "}
        <Link
          href="/login"
          className="rounded font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}
