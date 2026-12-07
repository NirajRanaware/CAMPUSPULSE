# CAMPUSPULSE — Design System Guide

> **Milestone 2.1 Foundation** — Semantic design tokens, typography hierarchy, layout conventions, and reusable UI primitives for **CAMPUSPULSE**.

---

## 1. Design Philosophy

CAMPUSPULSE is designed as a modern, trustworthy SaaS operations platform rather than a generic template:
- **Clarity & Hierarchy:** Generous whitespace, restrained elevation, and consistent 4px-grid spacing keep dense issue workflows readable.
- **Purposeful Color:** Deep Indigo (`#4338CA`) anchors primary actions, Cyan/Teal (`#0E7490`) supports secondary/intelligence cues, and cool slate surfaces keep status hues unmistakable.
- **Restraint:** Avoid decorative gradients, glassmorphism overload, and distracting motion. Transitions stay subtle (`150ms`).
- **Accessibility First:** WCAG AA contrast, visible `focus-visible` rings, semantic HTML controls, and ARIA attributes are built into every primitive.

---

## 2. Color Tokens

Defined as CSS custom properties in `src/app/globals.css` (with light defaults and `@media (prefers-color-scheme: dark)` overrides) and exposed to Tailwind CSS v4 via `@theme inline`. Structured token metadata lives in `src/config/design-tokens.ts`.

| Token | Light Hex | Dark Hex | Tailwind Utility Examples | Usage |
| :--- | :--- | :--- | :--- | :--- |
| `--color-primary` | `#4338CA` | `#6366F1` | `bg-primary`, `text-primary`, `ring-primary` | Primary buttons, focus rings, key accents |
| `--color-primary-hover` | `#3730A3` | `#818CF8` | `hover:bg-primary-hover` | Primary interactive hover state |
| `--color-secondary` | `#0E7490` | `#06B6D4` | `bg-secondary`, `text-secondary` | Secondary actions, intelligence accents |
| `--color-background` | `#F8FAFC` | `#090D16` | `bg-background` | Page canvas |
| `--color-surface` | `#FFFFFF` | `#111827` | `bg-surface` | Cards, panels, inputs |
| `--color-surface-muted` | `#F1F5F9` | `#1E293B` | `bg-surface-muted` | Muted panels, disabled controls |
| `--color-foreground` | `#0F172A` | `#F8FAFC` | `text-foreground` | Primary text |
| `--color-muted-foreground` | `#475569` | `#94A3B8` | `text-muted-foreground` | Helper text, descriptions, captions |
| `--color-border` | `#E2E8F0` | `#1E293B` | `border-border` | Card and control borders |
| `--color-success` | `#15803D` | `#4ADE80` | `bg-success-soft`, `text-success-foreground` | Resolved / positive states |
| `--color-warning` | `#B45309` | `#FBBF24` | `bg-warning-soft`, `text-warning-foreground` | Pending / caution states |
| `--color-danger` | `#DC2626` | `#DC2626` | `bg-danger`, `text-danger-foreground` | Critical / error / destructive states |
| `--color-info` | `#0369A1` | `#38BDF8` | `bg-info-soft`, `text-info-foreground` | Informational badges and notices |

---

## 3. Typography

Uses Next.js built-in `Geist` (`--font-geist-sans`) and `Geist_Mono` (`--font-geist-mono`) configured in `src/app/layout.tsx`.

| Role | Utility Class | Size | Weight | Line Height |
| :--- | :--- | :--- | :--- | :--- |
| Display | `.text-display` | `clamp(2rem, 3vw, 2.75rem)` | `700` | `1.15` |
| H1 | `.text-h1` | `1.875rem` (`30px`) | `700` | `1.2` |
| H2 | `.text-h2` | `1.375rem` (`22px`) | `600` | `1.3` |
| H3 | `.text-h3` | `1.0625rem` (`17px`) | `600` | `1.4` |
| Body | `.text-body` | `0.9375rem` (`15px`) | `400` | `1.6` |
| Small | `.text-small` | `0.875rem` (`14px`) | `400` | `1.5` |
| Label | `.text-label` | `0.8125rem` (`13px`) | `500` | `1.4` |
| Caption | `.text-caption` | `0.75rem` (`12px`) | `400` | `1.4` |

---

## 4. Spacing, Radius & Shadows

- **Spacing:** 4px base grid (`1 = 4px`, `2 = 8px`, `3 = 12px`, `4 = 16px`, `6 = 24px`, `8 = 32px`, `12 = 48px`, `16 = 64px`).
- **Radius Tokens:**
  - `rounded-sm` (`--radius-sm`: `0.375rem` / `6px`)
  - `rounded-md` (`--radius-md`: `0.5rem` / `8px`)
  - `rounded-lg` (`--radius-lg`: `0.75rem` / `12px`)
  - `rounded-xl` (`--radius-xl`: `1rem` / `16px`)
  - `rounded-pill` (`--radius-pill`: `9999px`)
- **Shadows:**
  - `shadow-card` (`--shadow-card`): Subtle resting border + soft shadow for cards.
  - `shadow-dropdown` (`--shadow-dropdown`): Dropdown menus and select popovers.
  - `shadow-floating` (`--shadow-floating`): Interactive hover elevation and sticky headers.
  - `shadow-modal` (`--shadow-modal`): Elevated modal dialogs.

---

## 5. Component Inventory

All UI primitives live in `src/components/ui/` and are re-exported from `@/components/ui`. Layout containers live in `src/components/layout/`.

| Component | File | Variants / Options |
| :--- | :--- | :--- |
| `Button` | `src/components/ui/button.tsx` | `primary`, `secondary`, `outline`, `ghost`, `destructive`; sizes `sm/md/lg`; `loading`, `disabled`, `leftIcon`, `rightIcon` |
| `Card` (+ subcomponents) | `src/components/ui/card.tsx` | `default`, `interactive`, `muted`; padding `none/sm/md/lg`; `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` |
| `Badge` | `src/components/ui/badge.tsx` | `success`, `warning`, `danger`, `info`, `neutral`; sizes `sm/md`; `dot` |
| `Input` | `src/components/ui/input.tsx` | `label`, `hint`, `error`, `required`, `disabled`, standard input props |
| `Textarea` | `src/components/ui/textarea.tsx` | `label`, `hint`, `error`, `required`, `disabled`, `rows` |
| `Select` | `src/components/ui/select.tsx` | `options`, `placeholder`, `label`, `hint`, `error`, `required`, `disabled` |
| `Avatar` | `src/components/ui/avatar.tsx` | Initials fallback (`name` or `initials`), sizes `xs/sm/md/lg/xl`, tones `primary/secondary/neutral` |
| `SectionHeading` | `src/components/ui/section-heading.tsx` | `title`, `description`, `eyebrow`, `actions`, heading level `as="h1" | "h2" | "h3"` |
| `LoadingIndicator` | `src/components/ui/loading-indicator.tsx` | Sizes `sm/md/lg`, `label`, `inline` |
| `EmptyState` | `src/components/ui/empty-state.tsx` | `title`, `description`, `icon`, `action` |
| `PageContainer` | `src/components/layout/page-container.tsx` | Widths `md/lg/xl` (`max-w-4xl`, `max-w-6xl`, `max-w-7xl`) with responsive horizontal gutters |

Internal shared helper: `src/components/ui/field-wrapper.tsx` consolidates accessible label, hint, error, and ARIA wiring for `Input`, `Textarea`, and `Select`.

---

## 6. Component Usage Conventions

- Import primitives from `@/components/ui` and layout wrappers from `@/components/layout`.
- Keep Server Components as the default; pass event handlers (`onClick`, `onChange`) from Client Components only when browser interaction is required.
- Use `cn` from `@/lib/utils` for conditional class composition.
- Do not hardcode ad-hoc hex colors in feature components—always use semantic Tailwind tokens (`bg-surface`, `text-foreground`, `border-border`, `bg-primary`, etc.).

---

## 7. Responsive Conventions

- Mobile-first breakpoints: `sm` (`640px`), `md` (`768px`), `lg` (`1024px`), `xl` (`1280px`).
- Page layout uses `<PageContainer>` (`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8`) to prevent horizontal overflow on narrow viewports.
- Grids stack to `1` column on mobile and expand via `sm:grid-cols-2`, `md:grid-cols-3`, `lg:grid-cols-4` with `gap-4 sm:gap-6`.

---

## 8. Accessibility Considerations

- **Keyboard Focus:** All interactive primitives use `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background` (switching to `ring-danger` on error states).
- **Form Semantics:** `FieldWrapper` uses `useId()` to generate deterministic SSR/client `id` attributes linking `<label htmlFor>` and `aria-describedby` to hint/error messages (`role="alert"` on errors, `aria-invalid` on invalid fields).
- **Live Feedback:** `Button` sets `aria-busy="true"` while loading; `LoadingIndicator` uses `role="status"` and `aria-live="polite"`.
- **Contrast:** Light and dark palette pairs maintain WCAG AA+ contrast for body text, badges, and solid buttons.

---

## 9. Extending the Design System

1. Add new semantic CSS variables to `:root` (light), `@media (prefers-color-scheme: dark)` (dark), and `@theme inline` in `src/app/globals.css`.
2. Register metadata for any new tokens in `src/config/design-tokens.ts` if they should appear in `/design-system`.
3. Add new primitives in `src/components/ui/<component>.tsx`, reuse `FieldWrapper` for any new form control, and export from `src/components/ui/index.ts`.
4. Add state examples to `/design-system` and verify `npm run lint`, `npx --no-install tsc --noEmit`, `npm run build`, and responsive browser rendering.
