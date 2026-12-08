"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button } from "@/components/ui";
import { updatePasswordAction } from "../actions";
import {
  PASSWORD_MIN_LENGTH,
  validateUpdatePasswordForm,
  type UpdatePasswordFormValues,
  type UpdatePasswordValidationErrors,
} from "../validation";
import { DemoAuthNotice } from "./demo-auth-notice";
import { PasswordField } from "./password-field";

export interface UpdatePasswordFormProps {
  accountEmail?: string;
}

export function UpdatePasswordForm({ accountEmail }: UpdatePasswordFormProps) {
  const router = useRouter();
  const [values, setValues] = useState<UpdatePasswordFormValues>({
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState<UpdatePasswordValidationErrors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [successResult, setSuccessResult] = useState<{
    message: string;
    redirectTo: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || successResult) {
      return;
    }

    setFormError(undefined);
    setSessionExpired(false);

    const validation = validateUpdatePasswordForm(values);
    if (!validation.isValid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const response = await updatePasswordAction({
        password: values.password,
        confirmPassword: values.confirmPassword,
      });

      if (!response.ok) {
        setErrors(response.fieldErrors);
        setFormError(response.formError);
        setSessionExpired(Boolean(response.sessionExpired));
        return;
      }

      setValues({ password: "", confirmPassword: "" });
      setSuccessResult({
        message:
          response.successMessage ??
          "Your password has been updated cleanly.",
        redirectTo: response.redirectTo ?? "/login",
      });
    } catch {
      setFormError(
        "Unable to update password right now. Check your connection and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-border bg-surface-muted/60 px-3.5 py-2.5 text-caption text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-foreground">
            Verified Session Required
          </span>
          <Badge variant="info">Password Recovery</Badge>
        </div>
        <p className="mt-1">
          {accountEmail
            ? `Updating password for ${accountEmail}. Choose a new password you do not use elsewhere.`
            : "Set a new password for your verified CAMPUSPULSE account."}
        </p>
      </div>

      {formError ? (
        <div className="space-y-2.5">
          <DemoAuthNotice
            variant="error"
            title={
              sessionExpired
                ? "Recovery session expired"
                : "Password update failed"
            }
            description={formError}
          />
          {sessionExpired ? (
            <Link
              href="/login"
              className="inline-flex min-h-9 items-center rounded text-small font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Return to sign in to request a new link
            </Link>
          ) : null}
        </div>
      ) : null}

      {successResult ? (
        <div className="space-y-4">
          <DemoAuthNotice
            variant="preview"
            title="Password updated"
            description={successResult.message}
          />
          <Button
            type="button"
            variant="primary"
            size="lg"
            className="w-full"
            onClick={() => {
              router.replace(successResult.redirectTo);
              router.refresh();
            }}
          >
            {successResult.redirectTo === "/login"
              ? "Return to sign in"
              : "Continue to your portal"}
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <PasswordField
            label="New Password"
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
            label="Confirm New Password"
            name="confirmPassword"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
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

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={isSubmitting}
            disabled={isSubmitting}
            className="w-full"
          >
            {isSubmitting ? "Updating password..." : "Update password"}
          </Button>

          <p className="text-center text-small text-muted-foreground">
            Remembered your current password?{" "}
            <Link
              href="/login"
              className="rounded font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </div>
  );
}
