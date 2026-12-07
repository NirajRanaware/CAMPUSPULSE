import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { AnalyticsView } from "@/features/management";

export const metadata: Metadata = {
  title: `Analytics — ${APP_IDENTITY.name}`,
  description: `Illustrative campus issue trends and distributions for ${APP_IDENTITY.name}.`,
};

export default function ManagementAnalyticsPage() {
  return <AnalyticsView />;
}
