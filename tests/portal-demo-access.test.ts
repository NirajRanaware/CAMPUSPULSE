import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { updateSupabaseSession } from "@/lib/supabase/proxy";
import {
  SAMPLE_PORTAL_STUDENT_TICKETS,
  getSamplePortalStudentTicketDetail,
} from "@/features/student/data/portal-sample-fixtures";
import {
  SAMPLE_PORTAL_DEPARTMENTS,
  SAMPLE_PORTAL_ISSUES,
  getSamplePortalAnalyticsPayload,
  getSamplePortalCopilotReply,
  getSamplePortalPriorityRecommendation,
} from "@/features/management/data/portal-sample-fixtures";

describe("Direct Portal Demo Access — Navigation, Isolation & Safety", () => {
  it("restores direct landing portal navigation without separate /demo routes or login barriers", () => {
    const landing = readFileSync(path.join(process.cwd(), "src/app/page.tsx"), "utf8");
    const portalShell = readFileSync(
      path.join(process.cwd(), "src/components/shared/portal-shell.tsx"),
      "utf8",
    );

    assert.match(landing, /href="\/student\/dashboard"/);
    assert.match(landing, /href="\/management\/dashboard"/);
    assert.doesNotMatch(landing, /href="\/login"/);
    assert.doesNotMatch(landing, /href="\/register"/);
    assert.doesNotMatch(landing, /href="\/demo/);
    assert.doesNotMatch(portalShell, /Sign In Screen \(UI Preview\)/);
    assert.equal(existsSync(path.join(process.cwd(), "src/app/demo/page.tsx")), false);
  });

  it("allows unauthenticated proxy access to /student/* and /management/* while keeping notifications & auth recovery gated", async () => {
    const studentRes = await updateSupabaseSession(
      new NextRequest("http://localhost:3000/student/dashboard"),
      { isConfigured: () => false },
    );
    const mgmtRes = await updateSupabaseSession(
      new NextRequest("http://localhost:3000/management/dashboard"),
      { isConfigured: () => false },
    );
    const notifRes = await updateSupabaseSession(
      new NextRequest("http://localhost:3000/notifications"),
      { isConfigured: () => false },
    );

    assert.equal(studentRes.status, 200);
    assert.equal(mgmtRes.status, 200);
    assert.equal(notifRes.status, 307);
    assert.equal(
      notifRes.headers.get("location"),
      "http://localhost:3000/login?reason=auth_required&redirectTo=%2Fnotifications",
    );
  });

  it("keeps sample portal fixtures strictly isolated from Supabase, Gemini SDK, secrets, and write Server Actions", () => {
    const fixturePaths = [
      "src/features/student/data/portal-sample-fixtures.ts",
      "src/features/management/data/portal-sample-fixtures.ts",
    ];

    for (const rel of fixturePaths) {
      const content = readFileSync(path.join(process.cwd(), rel), "utf8");
      assert.doesNotMatch(content, /@\/lib\/supabase/);
      assert.doesNotMatch(content, /@google\/genai/);
      assert.doesNotMatch(content, /SUPABASE_SERVICE_ROLE_KEY|GEMINI_API_KEY/);
      assert.doesNotMatch(content, /"use server"/);
    }

    assert.equal(SAMPLE_PORTAL_STUDENT_TICKETS.length, 6);
    assert.equal(SAMPLE_PORTAL_ISSUES.length, 6);
    assert.equal(SAMPLE_PORTAL_DEPARTMENTS.length, 4);

    const detail = getSamplePortalStudentTicketDetail(SAMPLE_PORTAL_STUDENT_TICKETS[0]!.id);
    assert.ok(detail);
    assert.equal(detail.ticket.ticketNumber, "CP-SAMPLE-00101");

    const analytics = getSamplePortalAnalyticsPayload("30d");
    assert.equal(analytics.summary.totalComplaints, 6);
    assert.equal(analytics.summary.resolvedComplaints, 2);

    const priorityRec = getSamplePortalPriorityRecommendation(SAMPLE_PORTAL_ISSUES[0]!);
    assert.ok(priorityRec);
    assert.equal(priorityRec.recommendedPriority, "critical");

    assert.match(getSamplePortalCopilotReply("Show critical"), /Sample Data Answer \(Read-Only\)/);
  });
});
