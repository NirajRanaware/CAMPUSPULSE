import type { UserRole } from "@/types/common";

export const PASSWORD_MIN_LENGTH = 8;

/**
 * UI-selectable self-registration roles only.
 * Selecting a role here does not grant permissions or establish a trusted session.
 */
export type RegisterableRole = Extract<UserRole, "student" | "staff">;

export interface RoleOptionSpec {
  readonly value: RegisterableRole;
  readonly label: string;
  readonly description: string;
}

export const AUTH_ROLE_OPTIONS: readonly RoleOptionSpec[] = [
  {
    value: "student",
    label: "Student",
    description: "Report campus issues and track resolution status.",
  },
  {
    value: "staff",
    label: "Campus Staff",
    description: "Review assigned campus issues and coordinate updates.",
  },
] as const;

export interface LoginFormValues {
  email: string;
  password: string;
  rememberMe: boolean;
}

export interface LoginValidationErrors {
  email?: string;
  password?: string;
}

export interface RegisterFormValues {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  role: RegisterableRole;
  acceptTerms: boolean;
}

export interface RegisterValidationErrors {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  role?: string;
  acceptTerms?: string;
}

export interface UpdatePasswordFormValues {
  password: string;
  confirmPassword: string;
}

export interface UpdatePasswordValidationErrors {
  password?: string;
  confirmPassword?: string;
}

export interface ValidationResult<TErrors> {
  isValid: boolean;
  errors: TErrors;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  return EMAIL_PATTERN.test(trimmed);
}

export function isRegisterableRole(value: string): value is RegisterableRole {
  return value === "student" || value === "staff";
}

export function validateLoginForm(
  values: Pick<LoginFormValues, "email" | "password">,
): ValidationResult<LoginValidationErrors> {
  const errors: LoginValidationErrors = {};
  const trimmedEmail = values.email.trim();

  if (trimmedEmail.length === 0) {
    errors.email = "Email address is required.";
  } else if (!isValidEmail(trimmedEmail)) {
    errors.email = "Enter a valid email address (for example, name@institution.edu).";
  }

  if (values.password.length === 0) {
    errors.password = "Password is required.";
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

function validateNewPasswordFields(
  password: string,
  confirmPassword: string,
): UpdatePasswordValidationErrors {
  const errors: UpdatePasswordValidationErrors = {};

  if (password.length === 0) {
    errors.password = "Password is required.";
  } else if (password.length < PASSWORD_MIN_LENGTH) {
    errors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }

  if (confirmPassword.length === 0) {
    errors.confirmPassword = "Please confirm your password.";
  } else if (confirmPassword !== password) {
    errors.confirmPassword = "Passwords do not match.";
  }

  return errors;
}

export function validateUpdatePasswordForm(
  values: UpdatePasswordFormValues,
): ValidationResult<UpdatePasswordValidationErrors> {
  const errors = validateNewPasswordFields(values.password, values.confirmPassword);

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateRegisterForm(
  values: RegisterFormValues,
): ValidationResult<RegisterValidationErrors> {
  const errors: RegisterValidationErrors = {};
  const trimmedName = values.fullName.trim();
  const trimmedEmail = values.email.trim();

  if (trimmedName.length === 0) {
    errors.fullName = "Full name is required.";
  } else if (trimmedName.length < 2) {
    errors.fullName = "Full name must be at least 2 characters.";
  }

  if (trimmedEmail.length === 0) {
    errors.email = "Institution email address is required.";
  } else if (!isValidEmail(trimmedEmail)) {
    errors.email = "Enter a valid institution email address.";
  }

  Object.assign(
    errors,
    validateNewPasswordFields(values.password, values.confirmPassword),
  );

  if (!isRegisterableRole(values.role)) {
    errors.role = "Select a valid campus role.";
  }

  if (!values.acceptTerms) {
    errors.acceptTerms =
      "Please confirm that your registration details are accurate.";
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}
