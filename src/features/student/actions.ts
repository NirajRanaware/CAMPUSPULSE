"use server";

import { revalidatePath } from "next/cache";
import {
  submitStudentComplaint,
  type SubmitIssueActionResult,
} from "./service";
import type { ReportFormValues } from "./types";

export async function submitStudentComplaintAction(
  input: ReportFormValues,
): Promise<SubmitIssueActionResult> {
  const result = await submitStudentComplaint(input);
  if (result.ok) {
    revalidatePath("/student/report");
    revalidatePath("/student/my-reports");
    revalidatePath("/student/dashboard");
    revalidatePath("/management/issues");
    revalidatePath("/management/dashboard");
    revalidatePath("/notifications");
  }
  return result;
}
