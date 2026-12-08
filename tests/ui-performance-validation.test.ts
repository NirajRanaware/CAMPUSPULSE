import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

function readSrc(relativePath: string): string {
  return readFileSync(path.join(process.cwd(), relativePath), "utf8");
}

describe("Milestone 7.3 — Accessibility, Landmarks & Motion Preferences", () => {
  it("enforces prefers-reduced-motion fallback in global CSS and responsive small-mobile framing on landing page", () => {
    const globalsCss = readSrc("src/app/globals.css");
    const homePage = readSrc("src/app/page.tsx");

    assert.match(globalsCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    assert.match(homePage, /px-4 py-12 font-sans sm:px-6 sm:py-20/);
    assert.match(homePage, /text-3xl font-bold/);
  });

  it("provides semantic main landmarks, tabIndex=-1 focus targets, and skip links on design-system, auth, and portal shells", () => {
    const designSystem = readSrc("src/app/design-system/page.tsx");
    const authShell = readSrc("src/features/authentication/components/auth-shell.tsx");
    const portalShell = readSrc("src/components/shared/portal-shell.tsx");
    const demoNotice = readSrc("src/features/authentication/components/demo-auth-notice.tsx");
    const loginForm = readSrc("src/features/authentication/components/login-form.tsx");

    assert.match(designSystem, /<main id="design-system-main" tabIndex=\{-1\}/);
    assert.match(authShell, /href="#auth-main-content"/);
    assert.match(authShell, /id="auth-main-content"\s+tabIndex=\{-1\}/);
    assert.match(authShell, /truncate text-small font-bold tracking-tight sm:text-h3/);
    assert.match(portalShell, /href="#portal-main-content"/);
    assert.match(portalShell, /id="portal-main-content"/);
    assert.match(demoNotice, /\[overflow-wrap:anywhere\]/);
    assert.match(loginForm, /recoveryFeedback\?\.type === "error"\s*\?\s*recoveryFeedback\.text/);
  });

  it("uses valid ARIA attributes, keyboard focus rings, and Escape focus restoration in NotificationCenter", () => {
    const notificationCenter = readSrc(
      "src/features/notifications/components/notification-center.tsx",
    );

    assert.match(notificationCenter, /triggerButtonRef/);
    assert.match(notificationCenter, /triggerButtonRef\.current\?\.focus\(\)/);
    assert.match(notificationCenter, /role="status"\s+aria-label="Notifications preview indicator"/);
    assert.doesNotMatch(
      notificationCenter,
      /<span[^>]*aria-label="Unread notification"/,
    );
    assert.match(notificationCenter, /<span className="sr-only">Unread notification<\/span>/);
  });

  it("ensures comfortable touch target dimensions on password toggle and heading hierarchy in EmptyState", () => {
    const passwordField = readSrc(
      "src/features/authentication/components/password-field.tsx",
    );
    const input = readSrc("src/components/ui/input.tsx");
    const emptyState = readSrc("src/components/ui/empty-state.tsx");
    const ticketNotFound = readSrc("src/app/student/my-reports/[id]/not-found.tsx");

    assert.match(passwordField, /h-9 w-9/);
    assert.match(passwordField, /aria-pressed=\{visible\}/);
    assert.match(input, /right-1 flex items-center/);
    assert.match(emptyState, /as\?: "h2" \| "h3" \| "h4"/);
    assert.match(ticketNotFound, /<EmptyState[\s\S]*?as="h2"/);
  });

  it("reserves Suspense fallback height on login page to prevent dynamic streaming layout shift (CLS)", () => {
    const loginPage = readSrc("src/app/login/page.tsx");
    assert.match(loginPage, /min-h-\[380px\]/);
  });
});

describe("Milestone 7.3 — Responsive Containers & Interactive Feedback States", () => {
  it("wraps all portal data tables in horizontal overflow containers", () => {
    const tableViews = [
      "src/features/student/components/student-dashboard-view.tsx",
      "src/features/student/components/my-reports-view.tsx",
      "src/features/management/components/management-dashboard-view.tsx",
      "src/features/management/components/issues-management-view.tsx",
    ];

    for (const viewPath of tableViews) {
      const content = readSrc(viewPath);
      assert.match(content, /<div className="[^"]*overflow-x-auto[^"]*">\s*<table/);
    }
  });

  it("preserves explicit aria-busy, disabled handling, and aria-describedby bindings in UI primitives", () => {
    const button = readSrc("src/components/ui/button.tsx");
    const fieldWrapper = readSrc("src/components/ui/field-wrapper.tsx");
    const loadingIndicator = readSrc("src/components/ui/loading-indicator.tsx");

    assert.match(button, /aria-busy=\{loading \|\| undefined\}/);
    assert.match(fieldWrapper, /role="alert"/);
    assert.match(fieldWrapper, /"aria-describedby": describedBy/);
    assert.match(loadingIndicator, /role="status"\s+aria-live="polite"/);
  });
});
