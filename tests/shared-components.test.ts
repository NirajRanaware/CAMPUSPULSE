import assert from "node:assert/strict";
import test from "node:test";
import { ISSUE_PRIORITIES, ISSUE_STATUSES } from "@/config/domain";
import {
  ISSUE_PRIORITY_BADGE_VARIANTS,
  ISSUE_STATUS_BADGE_VARIANTS,
} from "@/components/shared/badge-variants";
import { MANAGEMENT_PORTAL_NAV_ITEMS } from "@/features/management/constants";
import { STUDENT_PORTAL_NAV_ITEMS } from "@/features/student/constants";

const VALID_BADGE_VARIANTS = new Set([
  "success",
  "warning",
  "danger",
  "info",
  "neutral",
]);

test("Shared status badge variant map covers all domain statuses cleanly", () => {
  assert.deepEqual(Object.keys(ISSUE_STATUS_BADGE_VARIANTS), [...ISSUE_STATUSES]);

  for (const status of ISSUE_STATUSES) {
    assert.equal(
      VALID_BADGE_VARIANTS.has(ISSUE_STATUS_BADGE_VARIANTS[status]),
      true,
    );
  }
});

test("Shared priority badge variant map covers all domain priorities cleanly", () => {
  assert.deepEqual(
    Object.keys(ISSUE_PRIORITY_BADGE_VARIANTS),
    [...ISSUE_PRIORITIES],
  );

  for (const priority of ISSUE_PRIORITIES) {
    assert.equal(
      VALID_BADGE_VARIANTS.has(ISSUE_PRIORITY_BADGE_VARIANTS[priority]),
      true,
    );
  }
});

test("Student and Management navigation definitions provide valid unique portal nav items", () => {
  const allItems = [...STUDENT_PORTAL_NAV_ITEMS, ...MANAGEMENT_PORTAL_NAV_ITEMS];
  const uniqueHrefs = new Set(allItems.map((item) => item.href));

  assert.equal(STUDENT_PORTAL_NAV_ITEMS.length, 4);
  assert.equal(MANAGEMENT_PORTAL_NAV_ITEMS.length, 5);
  assert.equal(uniqueHrefs.size, 9);

  for (const item of allItems) {
    assert.ok(item.href.startsWith("/"));
    assert.ok(item.label.trim().length > 0);
    assert.ok(item.description.trim().length > 0);
  }
});
