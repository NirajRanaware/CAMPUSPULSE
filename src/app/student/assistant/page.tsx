import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { StudentAssistantView } from "@/features/student";

export const metadata: Metadata = {
  title: `AI Assistant — ${APP_IDENTITY.name}`,
  description: `Frontend preview assistant for ${APP_IDENTITY.name} Student Portal.`,
};

export default function StudentAssistantPage() {
  return <StudentAssistantView />;
}
