export { AuthShell, type AuthShellProps } from "./components/auth-shell";
export { DemoAuthNotice, type DemoAuthNoticeProps } from "./components/demo-auth-notice";
export { LoginForm } from "./components/login-form";
export { PasswordField, type PasswordFieldProps } from "./components/password-field";
export { RegisterForm } from "./components/register-form";
export {
  AUTH_ROLE_OPTIONS,
  PASSWORD_MIN_LENGTH,
  isRegisterableRole,
  isValidEmail,
  validateLoginForm,
  validateRegisterForm,
  type LoginFormValues,
  type LoginValidationErrors,
  type RegisterFormValues,
  type RegisterValidationErrors,
  type RegisterableRole,
  type RoleOptionSpec,
  type ValidationResult,
} from "./validation";
