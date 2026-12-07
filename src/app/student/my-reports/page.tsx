import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { MyReportsView } from "@/features/student";

export const metadata: Metadata = {
  title: `My Reports — ${APP_IDENTITY.name}`,
  description: `Search and filter sample campus reports in the ${APP_IDENTITY.name} Student Portal.`,
};

export default function StudentMyReportsPage() {
  return <MyReportsView />;
}
