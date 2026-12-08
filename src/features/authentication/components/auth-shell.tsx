import type { ReactNode } from "react";
import Link from "next/link";
import { PageContainer } from "@/components/layout";
import { Badge, Card } from "@/components/ui";
import { APP_IDENTITY } from "@/config";

export interface AuthShellProps {
  mode: "login" | "register" | "recovery";
  title: string;
  subtitle: string;
  children: ReactNode;
}

const CAPABILITY_HIGHLIGHTS = [
  {
    title: "Structured Issue Reporting",
    detail: "Submit campus issues with clear categories and real-time ticket visibility.",
  },
  {
    title: "Intelligent Routing",
    detail: "Planned AI-assisted classification, prioritization, and department recommendations.",
  },
  {
    title: "Transparent Resolution",
    detail: "Keep students and campus management aligned from submission to resolution.",
  },
] as const;

export function AuthShell({ mode, title, subtitle, children }: AuthShellProps) {
  const switchHref = mode === "login" ? "/register" : "/login";
  const switchLabel =
    mode === "login" ? "Create account" : mode === "recovery" ? "Back to sign in" : "Sign in";
  const switchPrompt =
    mode === "login"
      ? "New to CAMPUSPULSE?"
      : mode === "recovery"
        ? "Remembered your password?"
        : "Already have an account?";

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <a
        href="#auth-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-small focus:font-semibold focus:text-primary-foreground focus:shadow-floating focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background"
      >
        Skip to main content
      </a>

      {/* Top Navigation Bar */}
      <header className="border-b border-border bg-surface/90 backdrop-blur-sm">
        <PageContainer className="flex h-16 items-center justify-between gap-2 sm:gap-4">
          <Link
            href="/"
            className="inline-flex min-w-0 items-center gap-2 rounded-md px-1 py-1 text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:gap-2.5"
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-card"
              aria-hidden="true"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 12h4l3-7 4 14 3-7h4" />
              </svg>
            </span>
            <span className="truncate text-small font-bold tracking-tight sm:text-h3">
              {APP_IDENTITY.name}
            </span>
          </Link>

          <nav aria-label="Authentication navigation" className="flex shrink-0 items-center gap-3">
            <span className="hidden text-small text-muted-foreground sm:inline">
              {switchPrompt}
            </span>
            <Link
              href={switchHref}
              className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-md border border-border-strong bg-surface px-2.5 text-caption font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:px-3.5 sm:text-small"
            >
              {switchLabel}
            </Link>
          </nav>
        </PageContainer>
      </header>

      {/* Main Responsive Auth Grid */}
      <main
        id="auth-main-content"
        tabIndex={-1}
        className="flex flex-1 items-center py-8 focus:outline-none sm:py-12"
      >
        <PageContainer>
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
            {/* Brand & Platform Context Panel */}
            <section
              aria-label="Platform overview"
              className="space-y-6 lg:col-span-6"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="info" dot>
                    Supabase Auth
                  </Badge>
                  <Badge variant="neutral">{APP_IDENTITY.hackathonTheme}</Badge>
                </div>

                <h1 className="text-display text-foreground">{APP_IDENTITY.name}</h1>
                <p className="text-h3 font-medium text-secondary">
                  {APP_IDENTITY.fullName}
                </p>
                <p className="max-w-xl text-body italic text-muted-foreground">
                  &ldquo;{APP_IDENTITY.tagline}&rdquo;
                </p>
              </div>

              <div className="hidden space-y-3 lg:block">
                {CAPABILITY_HIGHLIGHTS.map((item) => (
                  <div
                    key={item.title}
                    className="rounded-xl border border-border bg-surface p-4 shadow-card"
                  >
                    <h2 className="text-label font-semibold text-foreground">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-small text-muted-foreground">{item.detail}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Auth Form Card */}
            <section className="w-full lg:col-span-6">
              <Card className="mx-auto w-full max-w-md" padding="lg">
                <div className="space-y-1.5">
                  <h2 className="text-h1 text-foreground">{title}</h2>
                  <p className="text-small text-muted-foreground">{subtitle}</p>
                </div>

                <div className="mt-6">{children}</div>
              </Card>
            </section>
          </div>
        </PageContainer>
      </main>
    </div>
  );
}
