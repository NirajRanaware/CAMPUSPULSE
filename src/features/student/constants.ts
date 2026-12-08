export const STUDENT_PORTAL_PREVIEW_NOTICE =
  "Preview Mode — This portal currently uses illustrative sample data. Real accounts, complaint submission, and live tracking will be enabled in later milestones.";

export const STUDENT_REPORT_CATEGORIES = [
  "Infrastructure",
  "Electricity",
  "Water Supply",
  "Cleanliness",
  "Internet / Wi-Fi",
  "Classroom",
  "Laboratory",
  "Hostel",
  "Safety",
  "Other",
] as const;

export const STUDENT_PORTAL_NAV_ITEMS = [
  {
    href: "/student/dashboard",
    label: "Dashboard",
    description: "Overview of your submitted reports and campus resolution progress.",
  },
  {
    href: "/student/report",
    label: "Report an Issue",
    description: "Submit a campus complaint and receive a database-generated ticket number.",
  },
  {
    href: "/student/my-reports",
    label: "My Reports",
    description: "Track your submitted campus complaints, statuses, and update history.",
  },
  {
    href: "/student/assistant",
    label: "AI Assistant",
    description: "Frontend preview assistant for campus reporting guidance.",
  },
] as const;

export const STUDENT_FILTERABLE_STATUSES = [
  "submitted",
  "under_review",
  "assigned",
  "in_progress",
  "resolved",
  "rejected",
] as const;
