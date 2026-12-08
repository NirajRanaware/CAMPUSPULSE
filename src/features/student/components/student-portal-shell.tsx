"use client";

import type { ReactNode } from "react";
import {
  PortalShell,
  type PortalNavItem,
  type PortalProfile,
} from "@/components/shared/portal-shell";
import { APP_IDENTITY } from "@/config";
import type { NotificationItem } from "@/features/notifications";
import { STUDENT_PORTAL_NAV_ITEMS } from "../constants";
import { DEMO_STUDENT_PROFILE } from "../data/sample-data";

export interface StudentPortalShellProps {
  profile?: PortalProfile;
  enableLogout?: boolean;
  notificationUnreadCount?: number;
  initialNotifications?: readonly NotificationItem[];
  children: ReactNode;
}

function StudentNavIcon({ href }: { href: string }) {
  switch (href) {
    case "/student/dashboard":
      return (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="9" rx="1" />
          <rect x="14" y="3" width="7" height="5" rx="1" />
          <rect x="14" y="12" width="7" height="9" rx="1" />
          <rect x="3" y="16" width="7" height="5" rx="1" />
        </svg>
      );
    case "/student/report":
      return (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v8" />
          <path d="M8 12h8" />
        </svg>
      );
    case "/student/my-reports":
      return (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1" />
          <path d="M9 12h6" />
          <path d="M9 16h4" />
        </svg>
      );
    default:
      return (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
        </svg>
      );
  }
}

const STUDENT_NAV_ITEMS: readonly PortalNavItem[] = STUDENT_PORTAL_NAV_ITEMS.map(
  (item) => ({
    ...item,
    icon: <StudentNavIcon href={item.href} />,
  }),
);

export function StudentPortalShell({
  profile = DEMO_STUDENT_PROFILE,
  enableLogout = false,
  notificationUnreadCount = 0,
  initialNotifications = [],
  children,
}: StudentPortalShellProps) {
  return (
    <PortalShell
      portalName="Student Portal"
      mobilePortalTag={`${APP_IDENTITY.name} · Student Portal`}
      portalTone="primary"
      sidebarLabel="Student Portal Sidebar"
      desktopNavLabel="Student navigation"
      mobileNavLabel="Mobile student navigation"
      toggleOpenLabel="Open student navigation"
      toggleCloseLabel="Close student navigation"
      navItems={STUDENT_NAV_ITEMS}
      profile={profile}
      enableLogout={enableLogout}
      notificationUnreadCount={notificationUnreadCount}
      initialNotifications={initialNotifications}
    >
      {children}
    </PortalShell>
  );
}
