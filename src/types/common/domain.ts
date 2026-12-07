import {
  DEPARTMENT_NAMES,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  USER_ROLES,
} from "@/config/domain";

export type UserRole = (typeof USER_ROLES)[number];
export type IssueStatus = (typeof ISSUE_STATUSES)[number];
export type IssuePriority = (typeof ISSUE_PRIORITIES)[number];
export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];
export type DepartmentName = (typeof DEPARTMENT_NAMES)[number];
