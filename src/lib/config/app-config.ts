import {
  APP_IDENTITY,
  DEPARTMENT_NAMES,
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  ISSUE_PRIORITY_META,
  ISSUE_STATUSES,
  ISSUE_STATUS_META,
  USER_ROLES,
  USER_ROLE_LABELS,
  type PriorityMetadata,
  type StatusMetadata,
} from "@/config";
import { getPublicEnv } from "@/lib/env";
import type {
  DepartmentName,
  IssueCategory,
  IssuePriority,
  IssueStatus,
  UserRole,
} from "@/types/common";

export interface AppRuntimeConfig {
  readonly app: typeof APP_IDENTITY;
  readonly appUrl: string;
}

export function getAppRuntimeConfig(): AppRuntimeConfig {
  const publicEnv = getPublicEnv();
  return {
    app: APP_IDENTITY,
    appUrl: publicEnv.appUrl,
  };
}

export function isValidUserRole(value: string): value is UserRole {
  return (USER_ROLES as readonly string[]).includes(value);
}

export function isValidIssueStatus(value: string): value is IssueStatus {
  return (ISSUE_STATUSES as readonly string[]).includes(value);
}

export function isValidIssuePriority(value: string): value is IssuePriority {
  return (ISSUE_PRIORITIES as readonly string[]).includes(value);
}

export function isValidIssueCategory(value: string): value is IssueCategory {
  return (ISSUE_CATEGORIES as readonly string[]).includes(value);
}

export function isValidDepartmentName(value: string): value is DepartmentName {
  return (DEPARTMENT_NAMES as readonly string[]).includes(value);
}

export function getUserRoleLabel(role: UserRole): string {
  return USER_ROLE_LABELS[role];
}

export function getIssueStatusMeta(status: IssueStatus): StatusMetadata {
  return ISSUE_STATUS_META[status];
}

export function getIssuePriorityMeta(priority: IssuePriority): PriorityMetadata {
  return ISSUE_PRIORITY_META[priority];
}
