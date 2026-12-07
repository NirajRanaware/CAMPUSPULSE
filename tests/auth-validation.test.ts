import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  AUTH_ROLE_OPTIONS,
  PASSWORD_MIN_LENGTH,
  isRegisterableRole,
  isValidEmail,
  validateLoginForm,
  validateRegisterForm,
  type RegisterableRole,
} from "@/features/authentication/validation";

describe("Authentication validation utilities", () => {
  it("validates email formats strictly", () => {
    assert.equal(isValidEmail("student@institution.edu"), true);
    assert.equal(isValidEmail("  staff.member@campus.org  "), true);
    assert.equal(isValidEmail(""), false);
    assert.equal(isValidEmail("invalid-email"), false);
    assert.equal(isValidEmail("user@domain"), false);
    assert.equal(isValidEmail("user name@domain.edu"), false);
  });

  it("exposes only student and staff roles for self-registration UI", () => {
    assert.deepEqual(
      AUTH_ROLE_OPTIONS.map((option) => option.value),
      ["student", "staff"],
    );
    assert.equal(isRegisterableRole("student"), true);
    assert.equal(isRegisterableRole("staff"), true);
    assert.equal(isRegisterableRole("admin"), false);
  });

  it("validates login form inputs and never exposes passwords in errors", () => {
    const empty = validateLoginForm({ email: "   ", password: "" });
    assert.equal(empty.isValid, false);
    assert.equal(empty.errors.email, "Email address is required.");
    assert.equal(empty.errors.password, "Password is required.");

    const badEmail = validateLoginForm({
      email: "not-an-email",
      password: "SampleSecretValue123!",
    });
    assert.equal(badEmail.isValid, false);
    assert.ok(badEmail.errors.email);
    assert.equal(badEmail.errors.password, undefined);
    assert.equal(JSON.stringify(badEmail).includes("SampleSecretValue123!"), false);

    const valid = validateLoginForm({
      email: "student@institution.edu",
      password: "SamplePassword123",
    });
    assert.equal(valid.isValid, true);
    assert.deepEqual(valid.errors, {});
  });

  it("validates registration form inputs thoroughly without echoing passwords", () => {
    const invalidAll = validateRegisterForm({
      fullName: "",
      email: "bad-email",
      password: "short",
      confirmPassword: "mismatch-password",
      role: "admin" as RegisterableRole,
      acceptTerms: false,
    });

    assert.equal(invalidAll.isValid, false);
    assert.equal(invalidAll.errors.fullName, "Full name is required.");
    assert.equal(invalidAll.errors.email, "Enter a valid institution email address.");
    assert.equal(
      invalidAll.errors.password,
      `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`,
    );
    assert.equal(invalidAll.errors.confirmPassword, "Passwords do not match.");
    assert.equal(invalidAll.errors.role, "Select a valid campus role.");
    assert.ok(invalidAll.errors.acceptTerms);
    assert.equal(JSON.stringify(invalidAll).includes("short"), false);
    assert.equal(JSON.stringify(invalidAll).includes("mismatch-password"), false);

    const shortName = validateRegisterForm({
      fullName: "A",
      email: "user@institution.edu",
      password: "ValidPassword123",
      confirmPassword: "ValidPassword123",
      role: "student",
      acceptTerms: true,
    });
    assert.equal(shortName.isValid, false);
    assert.equal(
      shortName.errors.fullName,
      "Full name must be at least 2 characters.",
    );

    const valid = validateRegisterForm({
      fullName: "Sample Student",
      email: "student@institution.edu",
      password: "ValidPassword123",
      confirmPassword: "ValidPassword123",
      role: "staff",
      acceptTerms: true,
    });
    assert.equal(valid.isValid, true);
    assert.deepEqual(valid.errors, {});
  });
});
