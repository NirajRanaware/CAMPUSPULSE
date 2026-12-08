import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layout";
import { DesignSystemInteractiveDemo } from "@/components/shared/design-system-interactive-demo";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  LoadingIndicator,
  SectionHeading,
  Select,
  Textarea,
  type SelectOption,
} from "@/components/ui";
import {
  APP_IDENTITY,
  DESIGN_COLOR_TOKENS,
  DESIGN_LAYOUT_CONVENTIONS,
  DESIGN_RADIUS_TOKENS,
  DESIGN_SHADOW_TOKENS,
  DESIGN_SPACING_SCALE,
  DESIGN_TYPOGRAPHY_SCALE,
} from "@/config";

export const metadata: Metadata = {
  title: `Design System — ${APP_IDENTITY.name}`,
  description: `Reusable UI tokens and component showcase for ${APP_IDENTITY.name}.`,
};

const COLOR_SWATCH_CLASSES: Readonly<Record<string, string>> = {
  "--color-primary": "bg-primary",
  "--color-primary-hover": "bg-primary-hover",
  "--color-secondary": "bg-secondary",
  "--color-background": "bg-background border border-border-strong",
  "--color-surface": "bg-surface border border-border-strong",
  "--color-surface-muted": "bg-surface-muted border border-border",
  "--color-foreground": "bg-foreground",
  "--color-muted-foreground": "bg-muted-foreground",
  "--color-border": "bg-border",
  "--color-success": "bg-success",
  "--color-warning": "bg-warning",
  "--color-danger": "bg-danger",
  "--color-info": "bg-info",
};

const STATIC_SELECT_OPTIONS: readonly SelectOption[] = [
  { value: "alpha", label: "Sample Option 1" },
  { value: "beta", label: "Sample Option 2" },
];

export default function DesignSystemPage() {
  return (
    <div className="min-h-screen bg-background py-10 sm:py-14">
      <PageContainer className="space-y-12">
        {/* Header */}
        <header className="rounded-xl border border-border bg-surface p-4 shadow-card sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="info" dot>
                  Milestone 2.1
                </Badge>
                <Badge variant="neutral">Component &amp; Token Showcase</Badge>
              </div>
              <h1 className="break-words text-2xl font-bold tracking-tight text-foreground sm:text-display">
                {APP_IDENTITY.name} Design System
              </h1>
              <p className="max-w-2xl text-body text-muted-foreground">
                Semantic design tokens, typography hierarchy, and reusable UI primitives
                establishing the visual foundation for CAMPUSPULSE.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Link
                href="/"
                className="inline-flex h-10 items-center justify-center rounded-md border border-border-strong bg-surface px-4 text-small font-medium text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Back to Entry Page
              </Link>
            </div>
          </div>
        </header>

        <main id="design-system-main" tabIndex={-1} className="space-y-12 focus:outline-none">
        {/* Color Palette */}
        <section className="space-y-5" aria-labelledby="section-colors">
          <SectionHeading
            id="section-colors"
            eyebrow="Tokens"
            title="Color Palette"
            description="Semantic light and dark theme tokens built on Deep Indigo, Cyan/Teal, cool slate neutrals, and accessible status hues."
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {DESIGN_COLOR_TOKENS.map((token) => (
              <Card key={token.cssVar} padding="sm" className="flex flex-col gap-3">
                <div
                  className={`h-14 w-full rounded-lg ${COLOR_SWATCH_CLASSES[token.cssVar] ?? "bg-surface-muted"}`}
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-label font-semibold text-foreground">
                      {token.name}
                    </span>
                    <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-caption text-muted-foreground">
                      {token.lightHex}
                    </code>
                  </div>
                  <p className="font-mono text-caption text-muted-foreground">{token.cssVar}</p>
                  <p className="text-caption text-muted-foreground">{token.usage}</p>
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* Typography */}
        <section className="space-y-5" aria-labelledby="section-typography">
          <SectionHeading
            id="section-typography"
            eyebrow="Hierarchy"
            title="Typography Scale"
            description="Built on Geist Sans and Geist Mono with restrained tracking and clear visual hierarchy."
          />

          <Card>
            <div className="divide-y divide-border">
              {DESIGN_TYPOGRAPHY_SCALE.map((item) => (
                <div
                  key={item.role}
                  className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between"
                >
                  <div className="min-w-0">
                    <p className={`${item.className} text-foreground truncate`}>
                      {item.role} — Intelligent Campus Resolution
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Badge variant="neutral">{item.className}</Badge>
                    <span className="font-mono text-caption text-muted-foreground">
                      {item.size} · w{item.weight} · lh {item.lineHeight}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </section>

        {/* Spacing, Radius, Shadows & Layout */}
        <section className="space-y-5" aria-labelledby="section-foundations">
          <SectionHeading
            id="section-foundations"
            eyebrow="Structure"
            title="Spacing, Radius, Shadows & Layout"
            description="Consistent 4px spatial rhythm, subtle elevation levels, and responsive page conventions."
          />

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Spacing &amp; Layout Conventions</CardTitle>
                <CardDescription>
                  Breakpoints: {DESIGN_LAYOUT_CONVENTIONS.breakpoints}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {DESIGN_SPACING_SCALE.map((item) => (
                    <div
                      key={item.name}
                      className="rounded-lg border border-border bg-surface-muted/60 p-3"
                    >
                      <p className="text-caption font-semibold text-foreground">{item.name}</p>
                      <p className="font-mono text-caption text-muted-foreground">{item.value}</p>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg border border-border bg-surface-muted/40 p-3 text-caption text-muted-foreground">
                  Max Width: <span className="font-mono text-foreground">{DESIGN_LAYOUT_CONVENTIONS.maxContentWidth}</span> ·
                  Gutters: <span className="font-mono text-foreground">{DESIGN_LAYOUT_CONVENTIONS.pagePadding}</span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Radius &amp; Elevation Shadows</CardTitle>
                <CardDescription>
                  Clean rounded geometry with restrained surface shadows.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-3">
                  {DESIGN_RADIUS_TOKENS.map((item) => (
                    <div
                      key={item.name}
                      className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-surface-muted/50 px-3 py-2"
                    >
                      <span className="text-caption font-semibold text-foreground">{item.name}</span>
                      <span className="font-mono text-caption text-muted-foreground">{item.value}</span>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {DESIGN_SHADOW_TOKENS.map((item) => (
                    <div
                      key={item.name}
                      className="rounded-lg border border-border bg-surface p-3 shadow-card"
                    >
                      <p className="text-caption font-semibold text-foreground">{item.name}</p>
                      <p className="font-mono text-caption text-muted-foreground">{item.token}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* Buttons */}
        <section className="space-y-5" aria-labelledby="section-buttons">
          <SectionHeading
            id="section-buttons"
            eyebrow="Actions"
            title="Buttons"
            description="Primary, secondary, outline, ghost, and destructive variants across sizes and interactive states."
          />

          <Card>
            <CardContent className="mt-0 space-y-6">
              <div className="space-y-2.5">
                <p className="text-label text-muted-foreground">Variants</p>
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="primary">Primary Action</Button>
                  <Button variant="secondary">Secondary Action</Button>
                  <Button variant="outline">Outline Action</Button>
                  <Button variant="ghost">Ghost Action</Button>
                  <Button variant="destructive">Destructive Action</Button>
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-label text-muted-foreground">Sizes &amp; States</p>
                <div className="flex flex-wrap items-center gap-3">
                  <Button size="sm">Small</Button>
                  <Button size="md">Medium</Button>
                  <Button size="lg">Large</Button>
                  <Button disabled>Disabled</Button>
                  <Button loading>Loading</Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Badges & Avatars */}
        <section className="space-y-5" aria-labelledby="section-indicators">
          <SectionHeading
            id="section-indicators"
            eyebrow="Indicators"
            title="Badges & Avatars"
            description="Semantic status indicators and initial-based identity fallbacks."
          />

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Badge Variants</CardTitle>
                <CardDescription>
                  Accessible soft-surface status pills with optional status dots.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-2.5">
                <Badge variant="success" dot>
                  Success State
                </Badge>
                <Badge variant="warning" dot>
                  Warning State
                </Badge>
                <Badge variant="danger" dot>
                  Critical State
                </Badge>
                <Badge variant="info" dot>
                  Info State
                </Badge>
                <Badge variant="neutral">Neutral State</Badge>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Avatar Sizes</CardTitle>
                <CardDescription>
                  Initial-based avatars across xs, sm, md, lg, and xl scales.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-4">
                <Avatar initials="XS" size="xs" tone="primary" />
                <Avatar initials="SM" size="sm" tone="secondary" />
                <Avatar initials="MD" size="md" tone="primary" />
                <Avatar initials="LG" size="lg" tone="neutral" />
                <Avatar initials="XL" size="xl" tone="secondary" />
              </CardContent>
            </Card>
          </div>
        </section>

        {/* Cards */}
        <section className="space-y-5" aria-labelledby="section-cards">
          <SectionHeading
            id="section-cards"
            eyebrow="Containers"
            title="Cards"
            description="Default, interactive, and muted container surfaces with structured headers and footers."
          />

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <Card variant="default">
              <CardHeader>
                <CardTitle>Default Card</CardTitle>
                <CardDescription>Standard resting surface for primary content blocks.</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-small text-muted-foreground">
                  Uses <code className="font-mono text-caption text-foreground">--color-surface</code> and subtle card shadow.
                </p>
              </CardContent>
              <CardFooter>
                <Badge variant="neutral">Default</Badge>
                <Button variant="ghost" size="sm">
                  Sample Action
                </Button>
              </CardFooter>
            </Card>

            <Card variant="interactive">
              <CardHeader>
                <CardTitle>Interactive Card</CardTitle>
                <CardDescription>Hover-elevated surface for clickable containers.</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-small text-muted-foreground">
                  Transitions smoothly to floating shadow and primary border accent on hover.
                </p>
              </CardContent>
              <CardFooter>
                <Badge variant="info">Interactive</Badge>
                <Button variant="outline" size="sm">
                  Inspect
                </Button>
              </CardFooter>
            </Card>

            <Card variant="muted">
              <CardHeader>
                <CardTitle>Muted Card</CardTitle>
                <CardDescription>Subtle secondary container for supporting panels.</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-small text-muted-foreground">
                  Uses <code className="font-mono text-caption text-foreground">--color-surface-muted</code> without elevation.
                </p>
              </CardContent>
              <CardFooter>
                <Badge variant="neutral">Muted</Badge>
              </CardFooter>
            </Card>
          </div>
        </section>

        {/* Form Controls (Static States + Live Demo) */}
        <section className="space-y-5" aria-labelledby="section-forms">
          <SectionHeading
            id="section-forms"
            eyebrow="Forms"
            title="Inputs, Textareas & Selects"
            description="Accessible label association, hint/error feedback, and disabled states."
          />

          <Card>
            <CardHeader>
              <CardTitle>Static Field State Matrix</CardTitle>
              <CardDescription>
                Consistent border, ring, disabled, and error styling across form primitives.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <Input
                label="Default Input"
                placeholder="Sample placeholder text"
                hint="Helper text appears below the field."
              />
              <Input
                label="Error Input"
                defaultValue="Invalid sample value"
                error="Sample error message with alert semantics."
                required
              />
              <Input
                label="Disabled Input"
                defaultValue="Read-only disabled value"
                disabled
              />
              <Textarea
                label="Default Textarea"
                placeholder="Sample multiline input..."
                rows={3}
              />
              <Textarea
                label="Error Textarea"
                defaultValue="Incomplete text"
                error="Sample validation notice for multiline field."
                rows={3}
              />
              <div className="space-y-4">
                <Select
                  label="Default Select"
                  placeholder="Choose a sample option"
                  options={STATIC_SELECT_OPTIONS}
                />
                <Select
                  label="Disabled Select"
                  defaultValue="alpha"
                  options={STATIC_SELECT_OPTIONS}
                  disabled
                />
              </div>
            </CardContent>
          </Card>

          <DesignSystemInteractiveDemo />
        </section>

        {/* Feedback States: Loading & Empty State */}
        <section className="space-y-5" aria-labelledby="section-feedback">
          <SectionHeading
            id="section-feedback"
            eyebrow="Feedback"
            title="Loading Indicators & Empty States"
            description="Polite live-region spinners and structured empty-state placeholders."
            actions={<Badge variant="neutral">Sample States</Badge>}
          />

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Loading Indicators</CardTitle>
                <CardDescription>Small, medium, and large accessible status indicators.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-6 py-4">
                <LoadingIndicator size="sm" label="Small loading" inline />
                <LoadingIndicator size="md" label="Medium loading" inline />
                <LoadingIndicator size="lg" label="Large loading" inline />
              </CardContent>
            </Card>

            <EmptyState
              title="Sample Empty Container"
              description="Displays a clear visual anchor, concise explanation, and optional primary action when no items are present."
              action={<Button variant="primary" size="sm">Sample Action</Button>}
            />
          </div>
        </section>
        </main>
      </PageContainer>
    </div>
  );
}
