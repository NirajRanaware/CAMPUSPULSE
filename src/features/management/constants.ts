export const MANAGEMENT_PORTAL_PREVIEW_NOTICE =
  "Preview Mode — This Management Portal uses illustrative sample data only. Live issue assignment, real analytics, and Gemini AI Copilot responses will be enabled in later milestones.";

export const MANAGEMENT_PORTAL_NAV_ITEMS = [
  {
    href: "/management/dashboard",
    label: "Dashboard",
    description: "Executive overview of sample campus issues, statuses, and department activity.",
  },
  {
    href: "/management/issues",
    label: "Issues",
    description: "Search, filter, and inspect illustrative reported campus issues.",
  },
  {
    href: "/management/departments",
    label: "Departments",
    description: "Sample department workloads, counts, and resolution indicators.",
  },
  {
    href: "/management/analytics",
    label: "Analytics",
    description: "Illustrative campus issue trends and multi-dimensional distributions.",
  },
  {
    href: "/management/copilot",
    label: "AI Copilot",
    description: "Frontend preview copilot with predefined management guidance.",
  },
] as const;

export const COPILOT_MESSAGE_MAX_LENGTH = 500;
