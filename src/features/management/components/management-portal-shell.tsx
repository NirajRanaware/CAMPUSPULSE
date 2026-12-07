"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar, Badge } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { cn } from "@/lib/utils";
import { MANAGEMENT_PORTAL_NAV_ITEMS } from "../constants";
import { DEMO_MANAGEMENT_PROFILE } from "../data/sample-data";

export interface ManagementPortalShellProps {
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

export function ManagementPortalShell({ children }: ManagementPortalShellProps) {
  const pathname = usePathname();
  const mobileNavId = useId();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeNavItem =
    MANAGEMENT_PORTAL_NAV_ITEMS.find((item) => pathname === item.href) ??
    MANAGEMENT_PORTAL_NAV_ITEMS[0];

  useEffect(() => {
    if (!mobileMenuOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Management Portal Sidebar"
        className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-border lg:bg-surface"
      >
        <div className="flex h-16 items-center gap-2.5 border-b border-border px-5">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-md text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-card"
              aria-hidden="true"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 12h4l3-7 4 14 3-7h4" />
              </svg>
            </span>
            <div className="min-w-0">
              <span className="block text-small font-bold tracking-tight">
                {APP_IDENTITY.name}
              </span>
              <span className="block text-caption text-secondary font-medium">
                Management Portal
              </span>
            </div>
          </Link>
        </div>

        <nav aria-label="Management navigation" className="flex-1 space-y-1 p-3">
          {MANAGEMENT_PORTAL_NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  isActive
                    ? "border-primary/20 bg-primary-soft font-semibold text-primary"
                    : "border-transparent text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                <ManagementNavIcon href={item.href} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-4 space-y-3">
          <div className="flex items-center gap-3">
            <Avatar initials={DEMO_MANAGEMENT_PROFILE.initials} size="md" tone="secondary" />
            <div className="min-w-0">
              <p className="truncate text-small font-semibold text-foreground">
                {DEMO_MANAGEMENT_PROFILE.name}
              </p>
              <p className="truncate text-caption text-muted-foreground">
                {DEMO_MANAGEMENT_PROFILE.subtitle}
              </p>
            </div>
          </div>

          <Link
            href="/login"
            className="flex h-9 w-full items-center justify-center rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Sign In Screen (UI Preview)
          </Link>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-20 border-b border-border bg-surface/95 backdrop-blur-sm">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              {/* Tablet & Mobile Menu Button */}
              <button
                type="button"
                aria-expanded={mobileMenuOpen}
                aria-controls={mobileNavId}
                aria-label={mobileMenuOpen ? "Close management navigation" : "Open management navigation"}
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border-strong bg-surface text-foreground hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:hidden cursor-pointer"
              >
                {mobileMenuOpen ? (
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 6L6 18" />
                    <path d="M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 12h18" />
                    <path d="M3 6h18" />
                    <path d="M3 18h18" />
                  </svg>
                )}
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-caption font-semibold uppercase tracking-wider text-secondary lg:hidden">
                    {APP_IDENTITY.name} · Management
                  </span>
                </div>
                <h1 className="truncate text-h3 font-bold text-foreground sm:text-h2">
                  {activeNavItem.label}
                </h1>
                <p className="hidden truncate text-caption text-muted-foreground md:block">
                  {activeNavItem.description}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
              <div
                aria-label="Notifications preview indicator (inactive)"
                className="hidden items-center gap-1.5 rounded-pill border border-border bg-surface-muted px-2.5 py-1 text-caption text-muted-foreground sm:inline-flex"
              >
                <svg className="h-3.5 w-3.5 text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 01-3.46 0" />
                </svg>
                <span>Alerts: Preview</span>
              </div>

              <Badge variant="info" className="hidden sm:inline-flex">
                UI Preview
              </Badge>

              <div className="flex items-center gap-2">
                <Avatar initials={DEMO_MANAGEMENT_PROFILE.initials} size="sm" tone="secondary" />
                <span className="hidden text-small font-medium text-foreground md:inline">
                  {DEMO_MANAGEMENT_PROFILE.name}
                </span>
              </div>
            </div>
          </div>

          {/* Collapsible Tablet & Mobile Navigation Drawer */}
          {mobileMenuOpen ? (
            <nav
              id={mobileNavId}
              aria-label="Mobile management navigation"
              className="border-t border-border bg-surface px-4 py-3 sm:px-6 lg:hidden"
            >
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {MANAGEMENT_PORTAL_NAV_ITEMS.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        isActive
                          ? "border-primary/20 bg-primary-soft font-semibold text-primary"
                          : "border-border bg-surface text-foreground hover:bg-surface-muted",
                      )}
                    >
                      <ManagementNavIcon href={item.href} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <span className="text-caption text-muted-foreground">
                  {DEMO_MANAGEMENT_PROFILE.name} · {DEMO_MANAGEMENT_PROFILE.subtitle}
                </span>
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-caption font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                >
                  Sign In Screen (UI Preview)
                </Link>
              </div>
            </nav>
          ) : null}
        </header>

        {/* Page Content */}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="mx-auto w-full max-w-6xl space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
