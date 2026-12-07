import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { StudentDashboardView } from "@/features/student";

export const metadata: Metadata = {
  title: `Student Dashboard — ${APP_IDENTITY.name}`,
  description: `Student Portal overview dashboard for ${APP_IDENTITY.name}.`,
};

export default function StudentDashboardPage() {
  return <StudentDashboardView />;
}
