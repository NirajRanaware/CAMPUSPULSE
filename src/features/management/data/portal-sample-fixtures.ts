import { computeManagementAnalytics } from "@/lib/analytics/analytics-engine";
import type {
  AnalyticsDateRange,
  AnalyticsDepartmentInput,
  AnalyticsIssueInput,
  ManagementAnalyticsPayload,
} from "@/lib/analytics/analytics-schema";
import {
  calculatePriorityRecommendation,
  type PriorityRecommendation,
} from "@/lib/priority/priority-engine";
import type {
  ManagementDepartmentOption,
  ManagementIssueRecord,
  ManagementIssueUpdateItem,
} from "../types";

export const SAMPLE_MANAGEMENT_PORTAL_NOW_ISO = "2026-12-08T12:00:00.000Z" as const;

export const SAMPLE_MANAGEMENT_PORTAL_PROFILE = {
  name: "Demo Coordinator",
  initials: "DC",
  subtitle: "Read-Only Sample Data",
} as const;

export const SAMPLE_PORTAL_DEPARTMENTS: readonly ManagementDepartmentOption[] = [
  {
    id: "00000000-0000-4000-9000-000000000001",
    name: "IT & Network Services",
    code: "IT_NET",
    description: "Campus Wi-Fi, classroom AV equipment, and academic labs.",
    isActive: true,
  },
  {
    id: "00000000-0000-4000-9000-000000000002",
    name: "Campus Safety & Electrical",
    code: "SAFETY",
    description: "Emergency lighting, electrical panels, and rapid safety response.",
    isActive: true,
  },
  {
    id: "00000000-0000-4000-9000-000000000003",
    name: "Facilities & Utilities",
    code: "FAC_UTIL",
    description: "Building utilities, water coolers, plumbing, and grounds.",
    isActive: true,
  },
  {
    id: "00000000-0000-4000-9000-000000000004",
    name: "Hostel & Residential Life",
    code: "HOSTEL",
    description: "Student hostel blocks, common rooms, and dining utilities.",
    isActive: true,
  },
];

export const SAMPLE_PORTAL_ISSUES: readonly ManagementIssueRecord[] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    ticketNumber: "CP-SAMPLE-00101",
    title: "Sparking breaker panel near Physics Lab Block B",
    description:
      "Sample complaint: Electrical sparking and intermittent blackout reported near the ground-floor distribution panel outside Physics Lab Block B.",
    category: "Safety",
    location: "Science Block B · Ground Corridor",
    priority: "critical",
    status: "in_progress",
    affectedCount: 180,
    departmentId: "00000000-0000-4000-9000-000000000002",
    departmentName: "Campus Safety & Electrical",
    departmentCode: "SAFETY",
    createdAt: "2026-12-06T09:15:00.000Z",
    updatedAt: "2026-12-07T14:20:00.000Z",
    resolvedAt: null,
    aiClassification: {
      type: "complaint_classification",
      suggested_category: "Safety",
      confidence: 0.96,
      explanation:
        "Sample AI result: Immediate electrical hazard indicator inside active lab corridor.",
      model: "sample-demo-fixture",
      status: "completed",
      classified_at: "2026-12-06T09:15:04.000Z",
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    ticketNumber: "CP-SAMPLE-00102",
    title: "Library 3rd floor Wi-Fi access points dropping every 10 minutes",
    description:
      "Sample complaint: Wireless connections drop repeatedly in Central Library North Wing under peak student density.",
    category: "Internet / Wi-Fi",
    location: "Central Library · Floor 3 North",
    priority: "high",
    status: "assigned",
    affectedCount: 120,
    departmentId: "00000000-0000-4000-9000-000000000001",
    departmentName: "IT & Network Services",
    departmentCode: "IT_NET",
    createdAt: "2026-12-04T11:30:00.000Z",
    updatedAt: "2026-12-05T10:00:00.000Z",
    resolvedAt: null,
    aiClassification: {
      type: "complaint_classification",
      suggested_category: "Internet / Wi-Fi",
      confidence: 0.93,
      explanation: "Sample AI result: Wireless AP saturation in Central Library reading hall.",
      model: "sample-demo-fixture",
      status: "completed",
      classified_at: "2026-12-04T11:30:05.000Z",
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000103",
    ticketNumber: "CP-SAMPLE-00103",
    title: "No cold drinking water in Hostel 4 ground lobby",
    description:
      "Sample complaint: Water dispenser near Hostel 4 entrance has had zero water flow since Monday evening.",
    category: "Water Supply",
    location: "Hostel Block 4 · Ground Lobby",
    priority: "high",
    status: "under_review",
    affectedCount: 95,
    departmentId: null,
    departmentName: null,
    departmentCode: null,
    createdAt: "2026-11-29T08:00:00.000Z",
    updatedAt: "2026-12-01T12:00:00.000Z",
    resolvedAt: null,
    aiClassification: {
      type: "complaint_classification",
      suggested_category: "Water Supply",
      confidence: 0.91,
      explanation: "Sample AI result: Residential hostel water dispenser outage.",
      model: "sample-demo-fixture",
      status: "completed",
      classified_at: "2026-11-29T08:00:04.000Z",
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000104",
    ticketNumber: "CP-SAMPLE-00104",
    title: "Lecture Hall 204 overhead projector lamp failure",
    description:
      "Sample complaint: Ceiling projector displays lamp overheat warning and turns off mid-lecture.",
    category: "Classroom",
    location: "Academic Block A · Room 204",
    priority: "medium",
    status: "resolved",
    affectedCount: 65,
    departmentId: "00000000-0000-4000-9000-000000000001",
    departmentName: "IT & Network Services",
    departmentCode: "IT_NET",
    createdAt: "2026-11-20T07:45:00.000Z",
    updatedAt: "2026-11-21T16:15:00.000Z",
    resolvedAt: "2026-11-21T16:15:00.000Z",
    aiClassification: {
      type: "complaint_classification",
      suggested_category: "Classroom",
      confidence: 0.89,
      explanation: "Sample AI result: Lecture Hall 204 AV projection hardware issue.",
      model: "sample-demo-fixture",
      status: "completed",
      classified_at: "2026-11-20T07:45:03.000Z",
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000105",
    ticketNumber: "CP-SAMPLE-00105",
    title: "East exit stairwell motion lights stay off after dusk",
    description:
      "Sample complaint: Two stairwell LED fixtures remain unlit during evening sports sessions.",
    category: "Electricity",
    location: "Sports Complex · East Exit",
    priority: "medium",
    status: "resolved",
    affectedCount: 40,
    departmentId: "00000000-0000-4000-9000-000000000003",
    departmentName: "Facilities & Utilities",
    departmentCode: "FAC_UTIL",
    createdAt: "2026-11-14T16:20:00.000Z",
    updatedAt: "2026-11-16T11:30:00.000Z",
    resolvedAt: "2026-11-16T11:30:00.000Z",
    aiClassification: {
      type: "complaint_classification",
      suggested_category: "Electricity",
      confidence: 0.87,
      explanation: "Sample AI result: Stairwell motion lighting fault.",
      model: "sample-demo-fixture",
      status: "completed",
      classified_at: "2026-11-14T16:20:05.000Z",
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000106",
    ticketNumber: "CP-SAMPLE-00106",
    title: "Additional bicycle stand needed near Arts Courtyard",
    description:
      "Sample complaint: Morning bicycle parking overflows onto the pedestrian path north of Arts Courtyard.",
    category: "Infrastructure",
    location: "Arts Courtyard · North Path",
    priority: "low",
    status: "submitted",
    affectedCount: 25,
    departmentId: null,
    departmentName: null,
    departmentCode: null,
    createdAt: "2026-12-07T10:05:00.000Z",
    updatedAt: "2026-12-07T10:05:00.000Z",
    resolvedAt: null,
    aiClassification: {
      type: "complaint_classification",
      suggested_category: "Infrastructure",
      confidence: 0.82,
      explanation: "Sample AI result: Campus exterior bicycle rack capacity improvement.",
      model: "sample-demo-fixture",
      status: "completed",
      classified_at: "2026-12-07T10:05:04.000Z",
    },
  },
];

export const SAMPLE_PORTAL_UPDATES_BY_ISSUE_ID: Readonly<
  Record<string, readonly ManagementIssueUpdateItem[]>
> = {
  "00000000-0000-4000-8000-000000000101": [
    {
      id: "00000000-0000-4000-8200-000000000101",
      issueId: "00000000-0000-4000-8000-000000000101",
      previousStatus: "submitted",
      newStatus: "assigned",
      description: "Sample update: Escalated directly to Campus Safety & Electrical.",
      createdAt: "2026-12-06T09:40:00.000Z",
      actorLabel: "Demo Coordinator",
    },
    {
      id: "00000000-0000-4000-8200-000000000102",
      issueId: "00000000-0000-4000-8000-000000000101",
      previousStatus: "assigned",
      newStatus: "in_progress",
      description: "Sample update: Repair team replacing breaker panel relay.",
      createdAt: "2026-12-07T14:20:00.000Z",
      actorLabel: "Safety Officer (Sample)",
    },
  ],
  "00000000-0000-4000-8000-000000000102": [
    {
      id: "00000000-0000-4000-8200-000000000103",
      issueId: "00000000-0000-4000-8000-000000000102",
      previousStatus: "submitted",
      newStatus: "assigned",
      description: "Sample update: Assigned to IT & Network Services.",
      createdAt: "2026-12-05T10:00:00.000Z",
      actorLabel: "Demo Coordinator",
    },
  ],
};

export function getSamplePortalAnalyticsPayload(
  range: AnalyticsDateRange = "30d",
): ManagementAnalyticsPayload {
  const issues: readonly AnalyticsIssueInput[] = SAMPLE_PORTAL_ISSUES.map((issue) => ({
    ticketNumber: issue.ticketNumber,
    category: issue.category,
    priority: issue.priority,
    status: issue.status,
    departmentId: issue.departmentId,
    createdAt: issue.createdAt,
    resolvedAt: issue.resolvedAt,
  }));

  const departments: readonly AnalyticsDepartmentInput[] =
    SAMPLE_PORTAL_DEPARTMENTS.map((dept) => ({
      id: dept.id,
      name: dept.name,
      code: dept.code,
      isActive: dept.isActive,
    }));

  return computeManagementAnalytics(issues, departments, {
    range,
    role: "admin",
    staffDepartmentId: null,
    nowIso: SAMPLE_MANAGEMENT_PORTAL_NOW_ISO,
    isCompleteDataset: true,
    dbMaxLimit: 5000,
  });
}

export function getSamplePortalPriorityRecommendation(issue: {
  id: string;
  title: string;
  description: string;
  category: string;
  status: string;
  affectedCount: number;
  createdAt: string;
}): PriorityRecommendation | null {
  const res = calculatePriorityRecommendation(
    {
      issueId: issue.id,
      title: issue.title,
      description: issue.description,
      category: issue.category,
      status: issue.status,
      affectedCount: issue.affectedCount,
      createdAt: issue.createdAt,
    },
    { now: () => SAMPLE_MANAGEMENT_PORTAL_NOW_ISO },
  );
  return res.ok ? res.recommendation : null;
}

export function getSamplePortalCopilotReply(question: string): string {
  const analytics = getSamplePortalAnalyticsPayload("30d");
  const lower = question.toLowerCase();

  if (lower.includes("department") || lower.includes("workload")) {
    return `Sample Data Answer (Read-Only): Across the 4 seeded demo departments, IT & Network Services has 2 assigned sample complaints (1 open, 1 resolved), Campus Safety & Electrical has 1 critical open complaint, Facilities & Utilities has 1 resolved complaint, and 2 sample items remain unassigned awaiting triage.`;
  }
  if (lower.includes("critical") || lower.includes("priority")) {
    return `Sample Data Answer (Read-Only): 1 critical sample issue (CP-SAMPLE-00101 · Safety electrical panel) is currently In Progress, alongside 2 high-priority, 2 medium-priority, and 1 low-priority sample complaints.`;
  }
  if (lower.includes("oldest") || lower.includes("aging")) {
    return `Sample Data Answer (Read-Only): The oldest unresolved sample ticket in the 30-day demo dataset is CP-SAMPLE-00103 (No cold drinking water in Hostel 4 ground lobby, under review since Nov 29). ${analytics.agingMetrics.over7Days} unresolved sample issue is older than 7 days.`;
  }

  return `Sample Data Answer (Read-Only): The seeded campus preview contains ${analytics.summary.totalComplaints} sample complaints (${analytics.summary.unresolvedComplaints} unresolved, ${analytics.summary.resolvedComplaints} resolved, ${analytics.summary.unassignedComplaints} unassigned). This overview uses isolated demo fixtures with zero live database or Gemini queries.`;
}
