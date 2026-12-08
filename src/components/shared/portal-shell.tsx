"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Avatar, Badge } from "@/components/ui";
import { APP_IDENTITY } from "@/config";
import { logoutAction } from "@/features/authentication/actions";
import { cn } from "@/lib/utils";

export interface PortalNavItem {
  readonly href: string;
  readonly label: string;
  readonly description: string;
  readonly icon: ReactNode;
}

export interface PortalProfile {
  readonly name: string;
  readonly initials: string;
  readonly subtitle: string;
}

export interface PortalShellProps {
  portalName: string;
  mobilePortalTag: string;
  portalTone?: "primary" | "secondary";
  sidebarLabel: string;
  desktopNavLabel: string;
  mobileNavLabel: string;
  toggleOpenLabel: string;
  toggleCloseLabel: string;
  navItems: readonly PortalNavItem[];
  profile: PortalProfile;
  enableLogout?: boolean;
  sessionBadgeLabel?: string;
  children: ReactNode;
}

export function PortalShell({
  portalName,
  mobilePortalTag,
  portalTone = "primary",
  sidebarLabel,
  desktopNavLabel,
  mobileNavLabel,
  toggleOpenLabel,
  toggleCloseLabel,
  navItems,
  profile,
  enableLogout = false,
  sessionBadgeLabel,
  children,
}: PortalShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const mobileNavId = useId();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  async function handleSignOut() {
    setIsSigningOut(true);
    setSignOutError(null);
    try {
      const result = await logoutAction();
      if (!result.ok) {
        setSignOutError(result.error ?? "Unable to sign out cleanly. Please try again.");
        setIsSigningOut(false);
        return;
      }
      setMobileMenuOpen(false);
      router.replace("/login");
      router.refresh();
    } catch {
      setSignOutError("Unable to sign out cleanly. Please try again.");
      setIsSigningOut(false);
    }
  }

  const activeNavItem =
    navItems.find((item) => pathname === item.href) ?? navItems[0];

  useEffect(() => {
    if (!mobileMenuOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <a
        href="#portal-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-small focus:font-semibold focus:text-primary-foreground focus:shadow-floating focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label={sidebarLabel}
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
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 12h4l3-7 4 14 3-7h4" />
              </svg>
            </span>
            <div className="min-w-0">
              <span className="block text-small font-bold tracking-tight">
                {APP_IDENTITY.name}
              </span>
              <span
                className={cn(
                  "block text-caption",
                  portalTone === "secondary"
                    ? "font-medium text-secondary"
                    : "text-muted-foreground",
                )}
              >
                {portalName}
              </span>
            </div>
          </Link>
        </div>

        <nav aria-label={desktopNavLabel} className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2.5 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  isActive
                    ? "border-primary/20 bg-primary-soft font-semibold text-primary"
                    : "border-transparent text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-border p-4">
          <div className="flex items-center gap-3">
            <Avatar initials={profile.initials} size="md" tone={portalTone} />
            <div className="min-w-0">
              <p className="truncate text-small font-semibold text-foreground">
                {profile.name}
              </p>
              <p className="truncate text-caption text-muted-foreground">
                {profile.subtitle}
              </p>
            </div>
          </div>

          {enableLogout ? (
            <div className="space-y-2">
              {signOutError ? (
                <p
                  role="alert"
                  className="rounded-md border border-danger/30 bg-danger-soft px-2.5 py-1.5 text-caption text-danger"
                >
                  {signOutError}
                </p>
              ) : null}
              <button
                type="button"
                onClick={handleSignOut}
                disabled={isSigningOut}
                className="flex h-9 w-full cursor-pointer items-center justify-center rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSigningOut ? "Signing out..." : "Sign out"}
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="flex h-9 w-full items-center justify-center rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Sign In Screen (UI Preview)
            </Link>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Portal Header */}
        <header className="sticky top-0 z-20 border-b border-border bg-surface/95 backdrop-blur-sm">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              {/* Tablet & Mobile Menu Button */}
              <button
                ref={menuButtonRef}
                type="button"
                aria-expanded={mobileMenuOpen}
                aria-controls={mobileNavId}
                aria-label={mobileMenuOpen ? toggleCloseLabel : toggleOpenLabel}
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border-strong bg-surface text-foreground hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:hidden"
              >
                {mobileMenuOpen ? (
                  <svg
                    className="h-5 w-5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M18 6L6 18" />
                    <path d="M6 6l12 12" />
                  </svg>
                ) : (
                  <svg
                    className="h-5 w-5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 12h18" />
                    <path d="M3 6h18" />
                    <path d="M3 18h18" />
                  </svg>
                )}
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "text-caption font-semibold uppercase tracking-wider lg:hidden",
                      portalTone === "secondary" ? "text-secondary" : "text-primary",
                    )}
                  >
                    {mobilePortalTag}
                  </span>
                </div>
                <h1 className="truncate text-h3 font-bold text-foreground sm:text-h2">
                  {activeNavItem?.label ?? portalName}
                </h1>
                {activeNavItem?.description ? (
                  <p className="hidden truncate text-caption text-muted-foreground md:block">
                    {activeNavItem.description}
                  </p>
                ) : null}
              </div>
            </div>

            {/* Right Header Meta */}
            <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
              <div
                aria-label="Notifications preview indicator (inactive)"
                className="hidden items-center gap-1.5 rounded-pill border border-border bg-surface-muted px-2.5 py-1 text-caption text-muted-foreground sm:inline-flex"
              >
                <svg
                  className="h-3.5 w-3.5 text-secondary"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 01-3.46 0" />
                </svg>
                <span>Alerts: Preview</span>
              </div>

              <Badge variant={enableLogout ? "success" : "info"} className="hidden sm:inline-flex">
                {sessionBadgeLabel ?? (enableLogout ? "Authenticated" : "UI Preview")}
              </Badge>

              <div className="flex items-center gap-2">
                <Avatar initials={profile.initials} size="sm" tone={portalTone} />
                <span className="hidden text-small font-medium text-foreground md:inline">
                  {profile.name}
                </span>
              </div>
            </div>
          </div>

          {/* Collapsible Tablet & Mobile Navigation Drawer */}
          {mobileMenuOpen ? (
            <nav
              id={mobileNavId}
              aria-label={mobileNavLabel}
              className="border-t border-border bg-surface px-4 py-3 sm:px-6 lg:hidden"
            >
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {navItems.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        "flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2.5 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                        isActive
                          ? "border-primary/20 bg-primary-soft font-semibold text-primary"
                          : "border-border bg-surface text-foreground hover:bg-surface-muted",
                      )}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <span className="text-caption text-muted-foreground">
                  {profile.name} · {profile.subtitle}
                </span>
                {enableLogout ? (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={isSigningOut}
                    className="inline-flex min-h-9 cursor-pointer items-center rounded-md border border-border-strong bg-surface px-3 text-caption font-medium text-foreground hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSigningOut ? "Signing out..." : "Sign out"}
                  </button>
                ) : (
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-9 items-center rounded px-1 text-caption font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    Sign In Screen (UI Preview)
                  </Link>
                )}
              </div>
              {enableLogout && signOutError ? (
                <p
                  role="alert"
                  className="mt-2 rounded-md border border-danger/30 bg-danger-soft px-2.5 py-1.5 text-caption text-danger"
                >
                  {signOutError}
                </p>
              ) : null}
            </nav>
          ) : null}
        </header>

        {/* Page Content */}
        <main
          id="portal-main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-6 outline-none sm:px-6 sm:py-8 lg:px-8"
        >
          <div className="mx-auto w-full max-w-6xl space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
