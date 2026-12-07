import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { ManagementDashboardView } from "@/features/management";

export const metadata: Metadata = {
  title: `Management Dashboard — ${APP_IDENTITY.name}`,
  description: `Management Portal executive overview dashboard for ${APP_IDENTITY.name}.`,
};

export default function ManagementDashboardPage() {
  return <ManagementDashboardView />;
}
