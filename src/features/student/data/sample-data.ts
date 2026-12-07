import type {
  AssistantMessage,
  AssistantReplyEntry,
  SampleActivityItem,
  SampleStudentReport,
  StudentOverviewStat,
} from "../types";

export const DEMO_STUDENT_PROFILE = {
  name: "Demo Student",
  initials: "DS",
  subtitle: "Sample Student Profile (UI Preview)",
} as const;

/**
 * Clearly labelled illustrative sample dataset for Milestone 2.3 UI previews.
 * Not real campus records.
 */
export const SAMPLE_STUDENT_REPORTS: readonly SampleStudentReport[] = [
  {
    ticketId: "SAMPLE-104",
    title: "Intermittent Wi-Fi dropouts in Central Library reading hall",
    description:
      "Wireless connectivity drops every 10–15 minutes on the second-floor quiet study zone, interrupting coursework uploads.",
    category: "Internet / Wi-Fi",
    location: "Central Library · Floor 2",
    submittedAt: "Sample Date · Day 1",
    status: "in_progress",
    priority: "high",
    suggestedDepartment: "IT Department",
    latestUpdate: "Illustrative note: Network access point check scheduled.",
  },
  {
    ticketId: "SAMPLE-103",
    title: "Flickering ceiling lights in Lecture Room B-204",
    description:
      "Two overhead fluorescent fixtures near the front projector screen flicker continuously during afternoon sessions.",
    category: "Electricity",
    location: "Academic Block B · Room 204",
    submittedAt: "Sample Date · Day 2",
    status: "under_review",
    priority: "medium",
    suggestedDepartment: "Electrical Maintenance",
    latestUpdate: "Illustrative note: Logged for electrical maintenance inspection.",
  },
  {
    ticketId: "SAMPLE-102",
    title: "Drinking water cooler low pressure near North Hostel wing",
    description:
      "The ground-floor water dispenser delivers a very weak flow and takes over a minute to fill a bottle.",
    category: "Water Supply",
    location: "North Hostel · Ground Floor",
    submittedAt: "Sample Date · Day 3",
    status: "submitted",
    priority: "medium",
    suggestedDepartment: "Facilities",
    latestUpdate: "Illustrative note: Awaiting initial triage review.",
  },
  {
    ticketId: "SAMPLE-101",
    title: "Projector HDMI port loose in Seminar Hall 1",
    description:
      "The podium HDMI cable loses display signal unless held at an angle during presentations.",
    category: "Classroom",
    location: "Main Building · Seminar Hall 1",
    submittedAt: "Sample Date · Day 4",
    status: "resolved",
    priority: "high",
    suggestedDepartment: "IT Department",
    latestUpdate: "Illustrative note: Sample connector replacement completed.",
  },
  {
    ticketId: "SAMPLE-100",
    title: "Stairwell handrail bracket loose near South Entrance",
    description:
      "Upper railing mount on the exterior staircase shifts slightly when weight is applied.",
    category: "Safety",
    location: "South Academic Wing · Stairwell",
    submittedAt: "Sample Date · Day 5",
    status: "in_progress",
    priority: "critical",
    suggestedDepartment: "Facilities",
    latestUpdate: "Illustrative note: Priority safety inspection in progress.",
  },
  {
    ticketId: "SAMPLE-099",
    title: "Duplicate sample request for Courtyard seating cleanup",
    description:
      "Sample entry illustrating a report closed as a duplicate of an existing housekeeping work item.",
    category: "Cleanliness",
    location: "Central Courtyard",
    submittedAt: "Sample Date · Day 6",
    status: "rejected",
    priority: "low",
    suggestedDepartment: "Housekeeping",
    latestUpdate: "Illustrative note: Marked duplicate of an existing sample ticket.",
  },
] as const;

export interface ReportStatusBreakdown {
  readonly total: number;
  readonly pending: number;
  readonly assigned: number;
  readonly inProgress: number;
  readonly resolved: number;
  readonly rejected: number;
}

export function getReportStatusBreakdown(
  reports: readonly SampleStudentReport[],
): ReportStatusBreakdown {
  const pending = reports.filter(
    (item) => item.status === "submitted" || item.status === "under_review",
  ).length;
  const assigned = reports.filter((item) => item.status === "assigned").length;
  const inProgress = reports.filter((item) => item.status === "in_progress").length;
  const resolved = reports.filter((item) => item.status === "resolved").length;
  const rejected = reports.filter((item) => item.status === "rejected").length;

  return {
    total: reports.length,
    pending,
    assigned,
    inProgress,
    resolved,
    rejected,
  };
}

export function getOverviewStatsFromReports(
  reports: readonly SampleStudentReport[],
): readonly StudentOverviewStat[] {
  const breakdown = getReportStatusBreakdown(reports);

  return [
    {
      id: "total",
      label: "Total Sample Reports",
      value: breakdown.total,
      caption:
        breakdown.rejected > 0
          ? `Includes ${breakdown.rejected} rejected sample item`
          : "Illustrative records in preview",
    },
    {
      id: "pending",
      label: "Pending Review",
      value: breakdown.pending,
      caption: "Submitted or under review",
    },
    {
      id: "in_progress",
      label: "In Progress",
      value: breakdown.inProgress,
      caption: "Active sample resolution",
    },
    {
      id: "resolved",
      label: "Resolved",
      value: breakdown.resolved,
      caption: "Completed sample items",
    },
  ];
}

export const SAMPLE_ACTIVITY_FEED: readonly SampleActivityItem[] = [
  {
    id: "act-1",
    ticketId: "SAMPLE-100",
    summary: "Priority sample status updated to In Progress for stairwell safety inspection.",
    timestamp: "Sample Update · Recent",
    status: "in_progress",
  },
  {
    id: "act-2",
    ticketId: "SAMPLE-104",
    summary: "Illustrative routing suggested IT Department for Central Library Wi-Fi issue.",
    timestamp: "Sample Update · Earlier",
    status: "in_progress",
  },
  {
    id: "act-3",
    ticketId: "SAMPLE-103",
    summary: "Lecture Room B-204 lighting issue moved to Under Review in preview.",
    timestamp: "Sample Update · Earlier",
    status: "under_review",
  },
  {
    id: "act-4",
    ticketId: "SAMPLE-101",
    summary: "Seminar Hall 1 projector connector marked Resolved in sample dataset.",
    timestamp: "Sample Update · Archived",
    status: "resolved",
  },
] as const;

export const REPORTING_GUIDANCE_TIPS: readonly string[] = [
  "Use a specific title naming both the problem and room or building.",
  "Include exact floor, wing, or landmark details so maintenance teams locate it quickly.",
  "Estimate how many students are impacted to help management prioritize urgent issues.",
  "Check My Reports first to avoid submitting duplicate tickets for known campus issues.",
] as const;

export const ASSISTANT_INITIAL_MESSAGES: readonly AssistantMessage[] = [
  {
    id: "assistant-welcome",
    sender: "assistant",
    text: "Welcome to the CAMPUSPULSE Assistant UI Preview. I use predefined local responses to help explain how reporting, statuses, and routing work. Live Gemini AI assistance will be connected in Phase 5.",
    timestampLabel: "UI Preview",
  },
] as const;

export const ASSISTANT_PREDEFINED_REPLIES: readonly AssistantReplyEntry[] = [
  {
    question: "How do I report a campus issue?",
    keywords: ["report", "submit", "file", "create", "issue"],
    answer:
      "Open 'Report an Issue' from the navigation sidebar, enter a clear title, select the closest category, specify the building or room location, and describe the problem. In this Milestone 2.3 preview, submission validates your form locally without saving to a database.",
  },
  {
    question: "How can I track my complaint?",
    keywords: ["track", "progress", "status", "my reports", "find"],
    answer:
      "Visit 'My Reports' to search by ticket ID, title, or location and filter by status or category. Once Phase 3 and Phase 4 backend integration are complete, live status updates from campus departments will appear there.",
  },
  {
    question: "Which department handles Wi-Fi problems?",
    keywords: ["wifi", "wi-fi", "internet", "network", "department", "it"],
    answer:
      "Campus Wi-Fi, network dropouts, and classroom AV/projector connectivity issues are typically routed to the IT Department. In Phase 5, AI-assisted department recommendations will suggest routing automatically.",
  },
  {
    question: "What do complaint statuses mean?",
    keywords: ["statuses", "mean", "submitted", "under review", "resolved", "rejected"],
    answer:
      "Submitted means a report is awaiting triage; Under Review means management is checking details; In Progress means a department is actively working on it; Resolved means the issue is fixed; and Rejected indicates a duplicate or out-of-scope item.",
  },
  {
    question: "How is issue priority determined?",
    keywords: ["priority", "urgent", "critical", "high", "low", "medium"],
    answer:
      "Priority levels (Low, Medium, High, Critical) reflect safety risk, urgency, and how many people on campus are affected. In Phase 5, the Priority Engine will assist management with automated priority recommendations.",
  },
] as const;

export function getPredefinedAssistantReply(questionText: string): string {
  const normalized = questionText.trim().toLowerCase();

  const exactMatch = ASSISTANT_PREDEFINED_REPLIES.find(
    (entry) => entry.question.toLowerCase() === normalized,
  );
  if (exactMatch) {
    return exactMatch.answer;
  }

  const keywordMatch = ASSISTANT_PREDEFINED_REPLIES.find((entry) =>
    entry.keywords.some((keyword) => normalized.includes(keyword)),
  );
  if (keywordMatch) {
    return keywordMatch.answer;
  }

  return "Frontend Preview Response: Real AI question answering (Gemini API) is not connected yet and will be implemented in Phase 5. Try one of the suggested questions above for predefined guidance on reporting, tracking, statuses, priority, or IT routing.";
}
