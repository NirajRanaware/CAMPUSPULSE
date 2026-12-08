import type {
  StudentTicketDetail,
  StudentTicketSummary,
  StudentTicketUpdateItem,
} from "../types";

export const SAMPLE_STUDENT_PORTAL_PROFILE = {
  name: "Demo Student",
  initials: "DS",
  subtitle: "Read-Only Sample Data",
} as const;

interface SampleTicketBundle {
  readonly ticket: StudentTicketDetail;
  readonly updates: readonly StudentTicketUpdateItem[];
}

const SAMPLE_TICKET_BUNDLES: readonly SampleTicketBundle[] = [
  {
    ticket: {
      id: "00000000-0000-4000-8000-000000000101",
      ticketNumber: "CP-SAMPLE-00101",
      title: "Sparking breaker panel near Physics Lab Block B",
      description:
        "Sample report: Intermittent electrical sparking and flicker noticed at the ground-floor distribution box outside Physics Lab Block B.",
      category: "Safety",
      location: "Science Block B · Ground Corridor",
      priority: "critical",
      status: "in_progress",
      affectedCount: 180,
      createdAt: "2026-12-06T09:15:00.000Z",
      updatedAt: "2026-12-07T14:20:00.000Z",
      resolvedAt: null,
      departmentName: "Campus Safety & Electrical",
      departmentCode: "SAFETY",
      departmentAssigned: true,
      aiClassification: {
        type: "complaint_classification",
        suggested_category: "Safety",
        confidence: 0.96,
        explanation:
          "Sample AI result: Immediate electrical sparking and blackout risk in active lab corridor.",
        model: "sample-demo-fixture",
        status: "completed",
        classified_at: "2026-12-06T09:15:04.000Z",
      },
    },
    updates: [
      {
        id: "00000000-0000-4000-8100-000000000101",
        previousStatus: "submitted",
        newStatus: "assigned",
        description: "Sample update: Routed urgently to Campus Safety & Electrical rapid-response team.",
        createdAt: "2026-12-06T09:40:00.000Z",
      },
      {
        id: "00000000-0000-4000-8100-000000000102",
        previousStatus: "assigned",
        newStatus: "in_progress",
        description: "Sample update: Isolation barrier placed; technician replacing damaged relay.",
        createdAt: "2026-12-07T14:20:00.000Z",
      },
    ],
  },
  {
    ticket: {
      id: "00000000-0000-4000-8000-000000000102",
      ticketNumber: "CP-SAMPLE-00102",
      title: "Library 3rd floor Wi-Fi access points dropping every 10 minutes",
      description:
        "Sample report: Wireless connections drop repeatedly in the Central Library North Wing whenever seating fills above 40 laptops.",
      category: "Internet / Wi-Fi",
      location: "Central Library · Floor 3 North",
      priority: "high",
      status: "assigned",
      affectedCount: 120,
      createdAt: "2026-12-04T11:30:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
      resolvedAt: null,
      departmentName: "IT & Network Services",
      departmentCode: "IT_NET",
      departmentAssigned: true,
      aiClassification: {
        type: "complaint_classification",
        suggested_category: "Internet / Wi-Fi",
        confidence: 0.93,
        explanation:
          "Sample AI result: Wireless AP saturation in Central Library study zone.",
        model: "sample-demo-fixture",
        status: "completed",
        classified_at: "2026-12-04T11:30:05.000Z",
      },
    },
    updates: [
      {
        id: "00000000-0000-4000-8100-000000000103",
        previousStatus: "submitted",
        newStatus: "assigned",
        description: "Sample update: Assigned to IT & Network Services for access point channel tuning.",
        createdAt: "2026-12-05T10:00:00.000Z",
      },
    ],
  },
  {
    ticket: {
      id: "00000000-0000-4000-8000-000000000103",
      ticketNumber: "CP-SAMPLE-00103",
      title: "No cold drinking water in Hostel 4 ground lobby",
      description:
        "Sample report: Main chilled water dispenser near Hostel 4 entrance has had zero water pressure since Monday evening.",
      category: "Water Supply",
      location: "Hostel Block 4 · Ground Lobby",
      priority: "high",
      status: "under_review",
      affectedCount: 95,
      createdAt: "2026-11-29T08:00:00.000Z",
      updatedAt: "2026-12-01T12:00:00.000Z",
      resolvedAt: null,
      departmentName: null,
      departmentCode: null,
      departmentAssigned: false,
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
    updates: [
      {
        id: "00000000-0000-4000-8100-000000000104",
        previousStatus: "submitted",
        newStatus: "under_review",
        description: "Sample update: Queued for operations triage and plumbing assignment.",
        createdAt: "2026-12-01T12:00:00.000Z",
      },
    ],
  },
  {
    ticket: {
      id: "00000000-0000-4000-8000-000000000104",
      ticketNumber: "CP-SAMPLE-00104",
      title: "Lecture Hall 204 overhead projector lamp failure",
      description:
        "Sample report: Ceiling projector shows lamp overheat warning and shuts down after 20 seconds.",
      category: "Classroom",
      location: "Academic Block A · Room 204",
      priority: "medium",
      status: "resolved",
      affectedCount: 65,
      createdAt: "2026-11-20T07:45:00.000Z",
      updatedAt: "2026-11-21T16:15:00.000Z",
      resolvedAt: "2026-11-21T16:15:00.000Z",
      departmentName: "IT & Network Services",
      departmentCode: "IT_NET",
      departmentAssigned: true,
      aiClassification: {
        type: "complaint_classification",
        suggested_category: "Classroom",
        confidence: 0.89,
        explanation: "Sample AI result: Classroom AV projector maintenance issue.",
        model: "sample-demo-fixture",
        status: "completed",
        classified_at: "2026-11-20T07:45:03.000Z",
      },
    },
    updates: [
      {
        id: "00000000-0000-4000-8100-000000000105",
        previousStatus: "assigned",
        newStatus: "resolved",
        description: "Sample resolution: Replaced projector lamp module and tested HDMI output.",
        createdAt: "2026-11-21T16:15:00.000Z",
      },
    ],
  },
  {
    ticket: {
      id: "00000000-0000-4000-8000-000000000105",
      ticketNumber: "CP-SAMPLE-00105",
      title: "East exit stairwell motion lights stay off after dusk",
      description:
        "Sample report: Two overhead LED fixtures on the Sports Complex east stairs remain off during evening practice hours.",
      category: "Electricity",
      location: "Sports Complex · East Exit",
      priority: "medium",
      status: "resolved",
      affectedCount: 40,
      createdAt: "2026-11-14T16:20:00.000Z",
      updatedAt: "2026-11-16T11:30:00.000Z",
      resolvedAt: "2026-11-16T11:30:00.000Z",
      departmentName: "Facilities & Utilities",
      departmentCode: "FAC_UTIL",
      departmentAssigned: true,
      aiClassification: {
        type: "complaint_classification",
        suggested_category: "Electricity",
        confidence: 0.87,
        explanation: "Sample AI result: Stairwell sensor lighting fault.",
        model: "sample-demo-fixture",
        status: "completed",
        classified_at: "2026-11-14T16:20:05.000Z",
      },
    },
    updates: [
      {
        id: "00000000-0000-4000-8100-000000000106",
        previousStatus: "in_progress",
        newStatus: "resolved",
        description: "Sample resolution: Installed replacement occupancy sensor and verified dusk operation.",
        createdAt: "2026-11-16T11:30:00.000Z",
      },
    ],
  },
  {
    ticket: {
      id: "00000000-0000-4000-8000-000000000106",
      ticketNumber: "CP-SAMPLE-00106",
      title: "Additional bicycle stand needed near Arts Courtyard",
      description:
        "Sample report: Morning bicycle parking overflows near the Arts Courtyard north walkway.",
      category: "Infrastructure",
      location: "Arts Courtyard · North Path",
      priority: "low",
      status: "submitted",
      affectedCount: 25,
      createdAt: "2026-12-07T10:05:00.000Z",
      updatedAt: "2026-12-07T10:05:00.000Z",
      resolvedAt: null,
      departmentName: null,
      departmentCode: null,
      departmentAssigned: false,
      aiClassification: {
        type: "complaint_classification",
        suggested_category: "Infrastructure",
        confidence: 0.82,
        explanation: "Sample AI result: Campus exterior bicycle rack capacity request.",
        model: "sample-demo-fixture",
        status: "completed",
        classified_at: "2026-12-07T10:05:04.000Z",
      },
    },
    updates: [],
  },
];

export const SAMPLE_PORTAL_STUDENT_TICKETS: readonly StudentTicketSummary[] =
  SAMPLE_TICKET_BUNDLES.map((bundle) => ({
    id: bundle.ticket.id,
    ticketNumber: bundle.ticket.ticketNumber,
    title: bundle.ticket.title,
    category: bundle.ticket.category,
    location: bundle.ticket.location,
    priority: bundle.ticket.priority,
    status: bundle.ticket.status,
    affectedCount: bundle.ticket.affectedCount,
    createdAt: bundle.ticket.createdAt,
    updatedAt: bundle.ticket.updatedAt,
  }));

export function getSamplePortalStudentTicketDetail(
  id: string,
): {
  readonly ticket: StudentTicketDetail;
  readonly updates: readonly StudentTicketUpdateItem[];
} | null {
  const found = SAMPLE_TICKET_BUNDLES.find((bundle) => bundle.ticket.id === id);
  return found ? { ticket: found.ticket, updates: found.updates } : null;
}
