import {
  DEPARTMENT_NAMES,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  ISSUE_PRIORITY_META,
  ISSUE_STATUSES,
  ISSUE_STATUS_META,
} from "@/config";
import type { DepartmentName } from "@/types/common";
import type {
  CopilotMessage,
  CopilotReplyEntry,
  DepartmentSummary,
  DistributionBarItem,
  ManagementActivityItem,
  ManagementOverviewStats,
  ManagementSampleIssue,
  TrendPeriodPoint,
} from "../types";

export const DEMO_MANAGEMENT_PROFILE = {
  name: "Demo Coordinator",
  initials: "DC",
  subtitle: "Sample Management Profile (UI Preview)",
} as const;

/**
 * Clearly labelled illustrative sample dataset for Milestone 2.4 Management Portal previews.
 * Not real campus records.
 */
export const MANAGEMENT_SAMPLE_ISSUES: readonly ManagementSampleIssue[] = [
  {
    ticketId: "MGMT-SAMPLE-209",
    title: "Exterior stairwell handrail bracket loose near South Entrance",
    description:
      "Upper railing mount shifts when weight is applied. Flagged for urgent structural fastening and safety tape.",
    reporterLabel: "Sample Student A",
    category: "Facilities",
    department: "Facilities",
    location: "South Academic Wing · Stairwell",
    submittedAt: "Sample Day 1 · 08:30",
    updatedAt: "Sample Day 1 · 10:15",
    status: "in_progress",
    priority: "critical",
    affectedCount: 180,
    triageNote: "Illustrative note: Safety barricade placed while repair team installs anchor bolts.",
  },
  {
    ticketId: "MGMT-SAMPLE-208",
    title: "Intermittent Wi-Fi dropouts in Central Library Floor 2",
    description:
      "Access point drops connections every 10–15 minutes during peak study hours, affecting coursework uploads.",
    reporterLabel: "Sample Student B",
    category: "IT Infrastructure",
    department: "IT Department",
    location: "Central Library · Floor 2",
    submittedAt: "Sample Day 1 · 09:40",
    updatedAt: "Sample Day 1 · 11:20",
    status: "assigned",
    priority: "high",
    affectedCount: 65,
    triageNote: "Illustrative note: Assigned to campus network diagnostics queue.",
  },
  {
    ticketId: "MGMT-SAMPLE-207",
    title: "Main distribution panel warning light in Engineering Block C",
    description:
      "Sub-panel indicator alerts intermittent voltage fluctuation near Lab C-102.",
    reporterLabel: "Sample Staff C",
    category: "Electrical",
    department: "Electrical Maintenance",
    location: "Engineering Block C · Ground Floor",
    submittedAt: "Sample Day 2 · 09:10",
    updatedAt: "Sample Day 2 · 09:45",
    status: "under_review",
    priority: "critical",
    affectedCount: 95,
    triageNote: "Illustrative note: Awaiting electrician load-testing confirmation.",
  },
  {
    ticketId: "MGMT-SAMPLE-206",
    title: "Smart-board projector calibration drift in Lecture Hall B-204",
    description:
      "Touch calibration and HDMI audio output intermittently desync during morning lectures.",
    reporterLabel: "Sample Student D",
    category: "Classroom Equipment",
    department: "IT Department",
    location: "Academic Block B · Room 204",
    submittedAt: "Sample Day 2 · 11:05",
    updatedAt: "Sample Day 2 · 14:30",
    status: "resolved",
    priority: "high",
    affectedCount: 48,
    triageNote: "Illustrative note: Firmware updated and cable replaced in preview record.",
  },
  {
    ticketId: "MGMT-SAMPLE-205",
    title: "Low water pressure at North Hostel drinking cooler",
    description:
      "Ground-floor chilled water dispenser delivers weak flow between classes.",
    reporterLabel: "Sample Student E",
    category: "Water Supply",
    department: "Facilities",
    location: "North Hostel · Ground Floor",
    submittedAt: "Sample Day 3 · 13:15",
    updatedAt: "Sample Day 3 · 13:15",
    status: "submitted",
    priority: "medium",
    affectedCount: 40,
    triageNote: "Illustrative note: Newly logged sample ticket awaiting initial triage.",
  },
  {
    ticketId: "MGMT-SAMPLE-204",
    title: "Reading room quiet-zone desk lamp replacements needed",
    description:
      "Three study carrel lamps in the West Reading Wing do not power on.",
    reporterLabel: "Sample Student F",
    category: "Library",
    department: "Library Administration",
    location: "Central Library · West Wing",
    submittedAt: "Sample Day 3 · 15:00",
    updatedAt: "Sample Day 4 · 09:00",
    status: "resolved",
    priority: "low",
    affectedCount: 12,
    triageNote: "Illustrative note: Sample lamps replaced by library support desk.",
  },
  {
    ticketId: "MGMT-SAMPLE-203",
    title: "Restroom sanitation restock needed in Science Wing",
    description:
      "Ground-floor washroom dispensers require scheduled midday replenishment.",
    reporterLabel: "Sample Student G",
    category: "Cleanliness",
    department: "Housekeeping",
    location: "Science Wing · Floor 1",
    submittedAt: "Sample Day 4 · 10:20",
    updatedAt: "Sample Day 4 · 12:10",
    status: "in_progress",
    priority: "medium",
    affectedCount: 30,
    triageNote: "Illustrative note: Assigned to afternoon housekeeping shift.",
  },
  {
    ticketId: "MGMT-SAMPLE-202",
    title: "Campus shuttle shelter signage faded at East Gate",
    description:
      "Route timetable sign at East Gate boarding bay has weather wear.",
    reporterLabel: "Sample Student H",
    category: "Other",
    department: "General Administration",
    location: "East Gate · Shuttle Bay",
    submittedAt: "Sample Day 5 · 14:40",
    updatedAt: "Sample Day 5 · 16:00",
    status: "assigned",
    priority: "low",
    affectedCount: 25,
    triageNote: "Illustrative note: Scheduled for general campus signage batch.",
  },
  {
    ticketId: "MGMT-SAMPLE-201",
    title: "Duplicate sample ticket for Courtyard seating cleanup",
    description:
      "Closed sample entry demonstrating duplicate detection workflow.",
    reporterLabel: "Sample Student I",
    category: "Cleanliness",
    department: "Housekeeping",
    location: "Central Courtyard",
    submittedAt: "Sample Day 6 · 16:10",
    updatedAt: "Sample Day 6 · 17:05",
    status: "rejected",
    priority: "low",
    affectedCount: 10,
    triageNote: "Illustrative note: Closed as duplicate of an active housekeeping work order.",
  },
] as const;

const DEPARTMENT_DESCRIPTIONS: Readonly<Record<DepartmentName, string>> = {
  "IT Department": "Campus Wi-Fi, network switches, classroom AV, and projector infrastructure.",
  "Electrical Maintenance": "Power panels, classroom lighting, backup circuits, and electrical safety.",
  Housekeeping: "Sanitation, waste management, courtyard upkeep, and indoor cleanliness.",
  Facilities: "Structural safety, plumbing, water coolers, and building maintenance.",
  "Library Administration": "Reading halls, study carrels, lighting, and library operations.",
  "General Administration": "Signage, campus logistics, cross-department coordination, and general requests.",
};

const DEPARTMENT_TARGET_WINDOWS: Readonly<Record<DepartmentName, string>> = {
  "IT Department": "Sample Target · 12h",
  "Electrical Maintenance": "Sample Target · 8h",
  Housekeeping: "Sample Target · 6h",
  Facilities: "Sample Target · 16h",
  "Library Administration": "Sample Target · 24h",
  "General Administration": "Sample Target · 24h",
};

export function getManagementOverviewStats(
  issues: readonly ManagementSampleIssue[],
): ManagementOverviewStats {
  const submitted = issues.filter((item) => item.status === "submitted").length;
  const underReview = issues.filter((item) => item.status === "under_review").length;
  const assigned = issues.filter((item) => item.status === "assigned").length;
  const inProgress = issues.filter((item) => item.status === "in_progress").length;
  const resolved = issues.filter((item) => item.status === "resolved").length;
  const rejected = issues.filter((item) => item.status === "rejected").length;

  const open = submitted + underReview + assigned + inProgress;
  const criticalOrHigh = issues.filter(
    (item) =>
      (item.priority === "critical" || item.priority === "high") &&
      item.status !== "resolved" &&
      item.status !== "rejected",
  ).length;

  return {
    total: issues.length,
    open,
    criticalOrHigh,
    resolved,
    submitted,
    underReview,
    assigned,
    inProgress,
    rejected,
  };
}

export function getDepartmentSummaries(
  issues: readonly ManagementSampleIssue[],
): readonly DepartmentSummary[] {
  return DEPARTMENT_NAMES.map((name) => {
    const deptIssues = issues.filter((item) => item.department === name);
    const totalIssues = deptIssues.length;
    const inProgressCount = deptIssues.filter(
      (item) => item.status === "in_progress",
    ).length;
    const openCount = deptIssues.filter(
      (item) =>
        item.status === "submitted" ||
        item.status === "under_review" ||
        item.status === "assigned" ||
        item.status === "in_progress",
    ).length;
    const resolvedCount = deptIssues.filter(
      (item) => item.status === "resolved",
    ).length;
    const closedCount = deptIssues.filter(
      (item) => item.status === "resolved" || item.status === "rejected",
    ).length;
    const resolutionRatePercent =
      totalIssues === 0 ? 0 : Math.round((closedCount / totalIssues) * 100);

    return {
      name,
      description: DEPARTMENT_DESCRIPTIONS[name],
      totalIssues,
      openCount,
      inProgressCount,
      resolvedCount,
      resolutionRatePercent,
      targetWindowLabel: DEPARTMENT_TARGET_WINDOWS[name],
    };
  });
}

function buildDistribution(
  keys: readonly string[],
  labelFor: (key: string) => string,
  countFor: (key: string) => number,
  total: number,
): readonly DistributionBarItem[] {
  return keys.map((key) => {
    const count = countFor(key);
    return {
      key,
      label: labelFor(key),
      count,
      percentage: total === 0 ? 0 : Math.round((count / total) * 100),
    };
  });
}

export function getStatusDistribution(
  issues: readonly ManagementSampleIssue[],
): readonly DistributionBarItem[] {
  return buildDistribution(
    ISSUE_STATUSES,
    (key) => ISSUE_STATUS_META[key as (typeof ISSUE_STATUSES)[number]].label,
    (key) => issues.filter((item) => item.status === key).length,
    issues.length,
  );
}

export function getPriorityDistribution(
  issues: readonly ManagementSampleIssue[],
): readonly DistributionBarItem[] {
  return buildDistribution(
    ISSUE_PRIORITIES,
    (key) => ISSUE_PRIORITY_META[key as (typeof ISSUE_PRIORITIES)[number]].label,
    (key) => issues.filter((item) => item.priority === key).length,
    issues.length,
  );
}

export function getCategoryDistribution(
  issues: readonly ManagementSampleIssue[],
): readonly DistributionBarItem[] {
  return buildDistribution(
    ISSUE_CATEGORIES,
    (key) => key,
    (key) => issues.filter((item) => item.category === key).length,
    issues.length,
  );
}

export const SAMPLE_ISSUE_TREND_SERIES: readonly TrendPeriodPoint[] = [
  { period: "Sample P1", reported: 4, resolved: 2 },
  { period: "Sample P2", reported: 6, resolved: 4 },
  { period: "Sample P3", reported: 5, resolved: 5 },
  { period: "Sample P4", reported: 8, resolved: 6 },
  { period: "Sample P5", reported: 7, resolved: 6 },
  { period: "Sample P6", reported: 9, resolved: 7 },
] as const;

export const MANAGEMENT_ACTIVITY_FEED: readonly ManagementActivityItem[] = [
  {
    id: "mgmt-act-1",
    ticketId: "MGMT-SAMPLE-209",
    summary: "Critical safety alert acknowledged by Facilities preview queue.",
    timestamp: "Sample Update · 15m ago",
    status: "in_progress",
  },
  {
    id: "mgmt-act-2",
    ticketId: "MGMT-SAMPLE-208",
    summary: "Central Library Floor 2 Wi-Fi ticket routed to IT Department in preview.",
    timestamp: "Sample Update · 1h ago",
    status: "assigned",
  },
  {
    id: "mgmt-act-3",
    ticketId: "MGMT-SAMPLE-207",
    summary: "Engineering Block C electrical fluctuation flagged Under Review.",
    timestamp: "Sample Update · 2h ago",
    status: "under_review",
  },
  {
    id: "mgmt-act-4",
    ticketId: "MGMT-SAMPLE-206",
    summary: "Lecture Hall B-204 projector calibration marked Resolved in sample log.",
    timestamp: "Sample Update · Earlier",
    status: "resolved",
  },
] as const;

export const COPILOT_INITIAL_MESSAGES: readonly CopilotMessage[] = [
  {
    id: "copilot-welcome",
    sender: "copilot",
    text: "Welcome to the CAMPUSPULSE Management AI Copilot UI Preview. Responses below use predefined local summaries based on the illustrative dataset—no real Gemini AI model or live database is connected yet.",
    timestampLabel: "UI Preview",
  },
] as const;

export const COPILOT_SUGGESTED_PROMPTS: readonly CopilotReplyEntry[] = [
  {
    question: "Which open sample issues have critical or high priority?",
    keywords: ["critical", "high", "urgent", "priority", "open"],
    answer:
      "In the illustrative dataset, 3 open sample issues carry Critical or High priority: MGMT-SAMPLE-209 (Critical · South Entrance stairwell handrail), MGMT-SAMPLE-207 (Critical · Engineering Block C electrical panel), and MGMT-SAMPLE-208 (High · Central Library Floor 2 Wi-Fi).",
  },
  {
    question: "Which campus departments currently have open sample workloads?",
    keywords: ["department", "workload", "bottleneck", "queue", "team"],
    answer:
      "Illustrative open workloads are distributed across Facilities (2 open), IT Department (1 open), Electrical Maintenance (1 open), Housekeeping (1 open), and General Administration (1 open). Library Administration shows 0 open sample items.",
  },
  {
    question: "What categories appear most frequently in the sample data?",
    keywords: ["category", "categories", "frequent", "common", "pattern"],
    answer:
      "In the 9-item illustrative set, Cleanliness appears twice (with 1 active and 1 duplicate rejected), while Facilities, IT Infrastructure, Electrical, Classroom Equipment, Water Supply, Library, and Other each appear once.",
  },
  {
    question: "How does duplicate detection fit into the planned workflow?",
    keywords: ["duplicate", "repeat", "multiple", "similar", "rejected"],
    answer:
      "Sample record MGMT-SAMPLE-201 illustrates a duplicate Courtyard cleanup report closed as Rejected. In Phase 5, the Gemini AI Intelligence Engine will surface likely duplicate complaints automatically before triage.",
  },
  {
    question: "When will live Gemini AI Copilot insights become active?",
    keywords: ["gemini", "live", "when", "phase", "ai", "connect"],
    answer:
      "Live Gemini API integration is scheduled for Phase 5 (Milestone 5.5 — Management AI Copilot) after Supabase database schemas and core complaint APIs are connected in Phases 3 and 4.",
  },
] as const;

export function getPredefinedCopilotReply(questionText: string): string {
  const normalized = questionText.trim().toLowerCase();

  const exactMatch = COPILOT_SUGGESTED_PROMPTS.find(
    (entry) => entry.question.toLowerCase() === normalized,
  );
  if (exactMatch) {
    return exactMatch.answer;
  }

  const keywordMatch = COPILOT_SUGGESTED_PROMPTS.find((entry) =>
    entry.keywords.some((keyword) => normalized.includes(keyword)),
  );
  if (keywordMatch) {
    return keywordMatch.answer;
  }

  return "Frontend Copilot Preview (Not Real AI): Live Gemini API analysis is not connected in Milestone 2.4. Try one of the suggested management prompts above for predefined summaries of priority queues, department workloads, categories, or duplicate handling.";
}
