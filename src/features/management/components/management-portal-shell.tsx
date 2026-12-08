"use client";

import type { ReactNode } from "react";
import {
  PortalShell,
  type PortalNavItem,
  type PortalProfile,
} from "@/components/shared/portal-shell";
import { APP_IDENTITY } from "@/config";
import type { NotificationItem } from "@/features/notifications";
import { MANAGEMENT_PORTAL_NAV_ITEMS } from "../constants";
import { DEMO_MANAGEMENT_PROFILE } from "../data/sample-data";

export interface ManagementPortalShellProps {
  profile?: PortalProfile;
  enableLogout?: boolean;
  notificationUnreadCount?: number;
  initialNotifications?: readonly NotificationItem[];
  children: ReactNode;
}

function ManagementNavIcon({ href }: { href: string }) {
  switch (href) {
    case "/management/dashboard":
      return (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="9" rx="1" />
          <rect x="14" y="3" width="7" height="5" rx="1" />
          <rect x="14" y="12" width="7" height="9" rx="1" />
          <rect x="3" y="16" width="7" height="5" rx="1" />
        </svg>
      );
    case "/management/issues":
      return (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1" />
          <path d="M9 12h6" />
          <path d="M9 16h4" />
        </svg>
      );
    case "/management/departments":
      return (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 21h18" />
          <path d="M5 21V7l8-4v18" />
          <path d="M19 21V11l-6-4" />
        </svg>
      );
    case "/management/analytics":
      return (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 3v18h18" />
          <path d="M7 14l4-4 4 3 5-6" />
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

const MANAGEMENT_NAV_ITEMS: readonly PortalNavItem[] = MANAGEMENT_PORTAL_NAV_ITEMS.map(
  (item) => ({
    ...item,
    icon: <ManagementNavIcon href={item.href} />,
  }),
);

export function ManagementPortalShell({
  profile = DEMO_MANAGEMENT_PROFILE,
  enableLogout = false,
  notificationUnreadCount = 0,
  initialNotifications = [],
  children,
}: ManagementPortalShellProps) {
  return (
    <PortalShell
      portalName="Management Portal"
      mobilePortalTag={`${APP_IDENTITY.name} · Management`}
      portalTone="secondary"
      sidebarLabel="Management Portal Sidebar"
      desktopNavLabel="Management navigation"
      mobileNavLabel="Mobile management navigation"
      toggleOpenLabel="Open management navigation"
      toggleCloseLabel="Close management navigation"
      navItems={MANAGEMENT_NAV_ITEMS}
      profile={profile}
      enableLogout={enableLogout}
      notificationUnreadCount={notificationUnreadCount}
      initialNotifications={initialNotifications}
    >
      {children}
    </PortalShell>
  );
}
