import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { IssuesManagementView } from "@/features/management";

export const metadata: Metadata = {
  title: `Issues Management — ${APP_IDENTITY.name}`,
  description: `Filter, inspect, and preview issue triage in ${APP_IDENTITY.name}.`,
};

export default function ManagementIssuesPage() {
  return <IssuesManagementView />;
}
