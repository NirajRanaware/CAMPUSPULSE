"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button, Input } from "@/components/ui";
import { registerAction } from "../actions";
import {
  PASSWORD_MIN_LENGTH,
  validateRegisterForm,
  type RegisterFormValues,
  type RegisterValidationErrors,
} from "../validation";
import { DemoAuthNotice } from "./demo-auth-notice";
import { PasswordField } from "./password-field";

export interface RegisterFormProps {
  isSupabaseConfigured?: boolean;
}

export function RegisterForm({
  isSupabaseConfigured = false,
}: RegisterFormProps) {
  const router = useRouter();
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
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [statusNotice, setStatusNotice] = useState<{
    title: string;
    description: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setFormError(undefined);
    setStatusNotice(null);

    const result = validateRegisterForm({
      ...values,
      // Enforce public registration role strictly as student.
      role: "student",
    });

    if (!result.isValid) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const response = await registerAction({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
        confirmPassword: values.confirmPassword,
        acceptTerms: values.acceptTerms,
      });

      if (!response.ok) {
        setErrors(response.fieldErrors);
        setFormError(response.formError);
        return;
      }

      if (response.redirectTo) {
        setStatusNotice({
          title: "Account created",
          description:
            response.successMessage ?? "Redirecting to your Student Portal...",
        });
        router.replace(response.redirectTo);
        router.refresh();
        return;
      }

      setStatusNotice({
        title: response.requiresEmailConfirmation
          ? "Check your email to confirm registration"
          : "Account created (profile sync pending)",
        description:
          response.successMessage ??
          "Registration submitted cleanly. Please verify your email or complete database profile synchronization.",
      });
    } catch {
      setFormError(
        "Unable to complete registration right now. Check your connection and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {!isSupabaseConfigured ? (
        <DemoAuthNotice
          title="Supabase Environment Not Configured"
          description="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local to enable live student registration."
        />
      ) : null}

      {formError ? (
        <DemoAuthNotice
          variant="error"
          title="Registration could not complete"
          description={formError}
        />
      ) : null}

      {statusNotice ? (
        <DemoAuthNotice
          variant="preview"
          title={statusNotice.title}
          description={statusNotice.description}
        />
      ) : null}

      <div className="rounded-lg border border-border bg-surface-muted/60 px-3.5 py-2.5 text-caption text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-foreground">
            Account Type: Student Registration
          </span>
          <Badge variant="info">Student Role</Badge>
        </div>
        <p className="mt-1">
          Public registration creates a Student account only. Department Staff and
          Administrator accounts are provisioned separately.
        </p>
      </div>

      <Input
        label="Full Name"
        type="text"
        name="fullName"
        autoComplete="name"
        placeholder="Enter your full name"
        value={values.fullName}
        error={errors.fullName}
        disabled={isSubmitting}
        onChange={(event) => {
          const nextName = event.target.value;
          setValues((prev) => ({ ...prev, fullName: nextName }));
          if (errors.fullName) {
            setErrors((prev) => ({ ...prev, fullName: undefined }));
          }
          if (formError) setFormError(undefined);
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
        disabled={isSubmitting}
        onChange={(event) => {
          const nextEmail = event.target.value;
          setValues((prev) => ({ ...prev, email: nextEmail }));
          if (errors.email) {
            setErrors((prev) => ({ ...prev, email: undefined }));
          }
          if (formError) setFormError(undefined);
        }}
        required
      />

      <PasswordField
        label="Password"
        name="password"
        autoComplete="new-password"
        placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
        hint={`Must be at least ${PASSWORD_MIN_LENGTH} characters.`}
        value={values.password}
        error={errors.password}
        disabled={isSubmitting}
        onChange={(event) => {
          const nextPassword = event.target.value;
          setValues((prev) => ({ ...prev, password: nextPassword }));
          if (errors.password) {
            setErrors((prev) => ({ ...prev, password: undefined }));
          }
          if (formError) setFormError(undefined);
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
        disabled={isSubmitting}
        onChange={(event) => {
          const nextConfirm = event.target.value;
          setValues((prev) => ({ ...prev, confirmPassword: nextConfirm }));
          if (errors.confirmPassword) {
            setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
          }
          if (formError) setFormError(undefined);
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
            disabled={isSubmitting}
            aria-invalid={errors.acceptTerms ? true : undefined}
            aria-describedby={errors.acceptTerms ? termsErrorId : undefined}
            onChange={(event) => {
              const checked = event.target.checked;
              setValues((prev) => ({ ...prev, acceptTerms: checked }));
              if (errors.acceptTerms) {
                setErrors((prev) => ({ ...prev, acceptTerms: undefined }));
              }
              if (formError) setFormError(undefined);
            }}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border border-border-strong accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          />
          <span className="text-caption leading-relaxed text-muted-foreground">
            I confirm that my institutional name and email details are accurate for student account registration.
          </span>
        </label>

        {errors.acceptTerms ? (
          <p id={termsErrorId} role="alert" className="text-caption font-medium text-danger">
            {errors.acceptTerms}
          </p>
        ) : null}
      </div>

      <Button
        type="submit"
        variant="primary"
        size="lg"
        loading={isSubmitting}
        disabled={isSubmitting}
        className="w-full"
      >
        {isSubmitting ? "Creating student account..." : "Create student account"}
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
