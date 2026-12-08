"use server";

import { revalidatePath } from "next/cache";
import {
  authenticateWithPassword,
  registerStudentAccount,
  sendPasswordResetEmail,
  signOutCurrentSession,
  updateAccountPassword,
  type LoginActionResult,
  type LogoutActionResult,
  type PasswordResetActionResult,
  type RegisterActionResult,
  type UpdatePasswordActionResult,
} from "./service";

export async function loginAction(input: {
  email: string;
  password: string;
  redirectTo?: string;
}): Promise<LoginActionResult> {
  return authenticateWithPassword(input);
}

export async function registerAction(input: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
}): Promise<RegisterActionResult> {
  return registerStudentAccount(input);
}

export async function requestPasswordResetAction(
  email: string,
): Promise<PasswordResetActionResult> {
  return sendPasswordResetEmail(email);
}

export async function updatePasswordAction(input: {
  password: string;
  confirmPassword: string;
}): Promise<UpdatePasswordActionResult> {
  const result = await updateAccountPassword(input);
  if (result.ok) {
    revalidatePath("/update-password");
  }
  return result;
}

export async function logoutAction(): Promise<LogoutActionResult> {
  const result = await signOutCurrentSession();
  revalidatePath("/");
  return result;
}
