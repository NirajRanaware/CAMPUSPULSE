export { AuthShell, type AuthShellProps } from "./components/auth-shell";
export { DemoAuthNotice, type DemoAuthNoticeProps } from "./components/demo-auth-notice";
export { LoginForm, type LoginFormProps } from "./components/login-form";
export { PasswordField, type PasswordFieldProps } from "./components/password-field";
export { RegisterForm, type RegisterFormProps } from "./components/register-form";
export {
  UpdatePasswordForm,
  type UpdatePasswordFormProps,
} from "./components/update-password-form";
export {
  AUTH_ROLE_OPTIONS,
  PASSWORD_MIN_LENGTH,
  isRegisterableRole,
  isValidEmail,
  validateLoginForm,
  validateRegisterForm,
  validateUpdatePasswordForm,
  type LoginFormValues,
  type LoginValidationErrors,
  type RegisterFormValues,
  type RegisterValidationErrors,
  type RegisterableRole,
  type RoleOptionSpec,
  type UpdatePasswordFormValues,
  type UpdatePasswordValidationErrors,
  type ValidationResult,
} from "./validation";
