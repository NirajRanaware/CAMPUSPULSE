import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { CopilotView } from "@/features/management";

export const metadata: Metadata = {
  title: `Management AI Copilot — ${APP_IDENTITY.name}`,
  description: `Frontend preview of the ${APP_IDENTITY.name} Management AI Copilot.`,
};

export default function ManagementCopilotPage() {
  return <CopilotView />;
}
