import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { ReportIssueForm } from "@/features/student";

export const metadata: Metadata = {
  title: `Report an Issue — ${APP_IDENTITY.name}`,
  description: `Submit a campus issue preview in the ${APP_IDENTITY.name} Student Portal.`,
};

export default function StudentReportPage() {
  return <ReportIssueForm />;
}
