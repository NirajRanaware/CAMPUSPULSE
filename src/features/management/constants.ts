export const MANAGEMENT_PORTAL_PREVIEW_NOTICE =
  "Preview Mode — This Management Portal uses illustrative sample data only. Live issue assignment, real analytics, and Gemini AI Copilot responses will be enabled in later milestones.";

export const MANAGEMENT_PORTAL_NAV_ITEMS = [
  {
    href: "/management/dashboard",
    label: "Dashboard",
    description: "Management overview of campus issues, department assignment queues, and status totals.",
  },
  {
    href: "/management/issues",
    label: "Issues",
    description: "Inspect campus complaints and assign or view responsible campus departments.",
  },
  {
    href: "/management/departments",
    label: "Departments",
    description: "Live campus department directory, active units, and assigned ticket counts.",
  },
  {
    href: "/management/analytics",
    label: "Analytics",
    description: "Real-time database-backed complaint analytics, trends, and resolution metrics.",
  },
  {
    href: "/management/copilot",
    label: "AI Copilot",
    description: "Admin-only read-only AI Copilot answering questions from live database summaries.",
  },
] as const;

export const COPILOT_MESSAGE_MAX_LENGTH = 500;
