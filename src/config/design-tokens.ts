export interface ColorTokenSpec {
  readonly name: string;
  readonly cssVar: string;
  readonly lightHex: string;
  readonly darkHex: string;
  readonly usage: string;
}

export interface TypographyTokenSpec {
  readonly role: string;
  readonly className: string;
  readonly size: string;
  readonly weight: string;
  readonly lineHeight: string;
}

export interface ScaleTokenSpec {
  readonly name: string;
  readonly token: string;
  readonly value: string;
}

export const DESIGN_COLOR_TOKENS: readonly ColorTokenSpec[] = [
  {
    name: "Primary",
    cssVar: "--color-primary",
    lightHex: "#4338CA",
    darkHex: "#6366F1",
    usage: "Primary actions, active navigation, key focus accents",
  },
  {
    name: "Primary Hover",
    cssVar: "--color-primary-hover",
    lightHex: "#3730A3",
    darkHex: "#818CF8",
    usage: "Hover state for primary interactive elements",
  },
  {
    name: "Secondary",
    cssVar: "--color-secondary",
    lightHex: "#0E7490",
    darkHex: "#06B6D4",
    usage: "Supporting accents, intelligence indicators, secondary actions",
  },
  {
    name: "Background",
    cssVar: "--color-background",
    lightHex: "#F8FAFC",
    darkHex: "#090D16",
    usage: "Application page canvas",
  },
  {
    name: "Surface",
    cssVar: "--color-surface",
    lightHex: "#FFFFFF",
    darkHex: "#111827",
    usage: "Cards, panels, form controls, primary containers",
  },
  {
    name: "Surface Muted",
    cssVar: "--color-surface-muted",
    lightHex: "#F1F5F9",
    darkHex: "#1E293B",
    usage: "Subtle containers, secondary panels, hover surfaces",
  },
  {
    name: "Foreground",
    cssVar: "--color-foreground",
    lightHex: "#0F172A",
    darkHex: "#F8FAFC",
    usage: "Primary headings and body copy",
  },
  {
    name: "Muted Foreground",
    cssVar: "--color-muted-foreground",
    lightHex: "#475569",
    darkHex: "#94A3B8",
    usage: "Descriptions, captions, helper text",
  },
  {
    name: "Border",
    cssVar: "--color-border",
    lightHex: "#E2E8F0",
    darkHex: "#1E293B",
    usage: "Subtle dividers, card borders, input outlines",
  },
  {
    name: "Success",
    cssVar: "--color-success",
    lightHex: "#15803D",
    darkHex: "#4ADE80",
    usage: "Positive status badges and confirmation states",
  },
  {
    name: "Warning",
    cssVar: "--color-warning",
    lightHex: "#B45309",
    darkHex: "#FBBF24",
    usage: "Pending attention and cautionary states",
  },
  {
    name: "Danger",
    cssVar: "--color-danger",
    lightHex: "#DC2626",
    darkHex: "#F87171",
    usage: "Critical alerts, destructive actions, validation errors",
  },
  {
    name: "Info",
    cssVar: "--color-info",
    lightHex: "#0369A1",
    darkHex: "#38BDF8",
    usage: "Informational badges and neutral status notices",
  },
] as const;

export const DESIGN_TYPOGRAPHY_SCALE: readonly TypographyTokenSpec[] = [
  {
    role: "Display",
    className: "text-display",
    size: "clamp(2rem, 3vw, 2.75rem)",
    weight: "700",
    lineHeight: "1.15",
  },
  { role: "H1", className: "text-h1", size: "1.875rem (30px)", weight: "700", lineHeight: "1.2" },
  { role: "H2", className: "text-h2", size: "1.375rem (22px)", weight: "600", lineHeight: "1.3" },
  { role: "H3", className: "text-h3", size: "1.0625rem (17px)", weight: "600", lineHeight: "1.4" },
  { role: "Body", className: "text-body", size: "0.9375rem (15px)", weight: "400", lineHeight: "1.6" },
  { role: "Small", className: "text-small", size: "0.875rem (14px)", weight: "400", lineHeight: "1.5" },
  { role: "Caption", className: "text-caption", size: "0.75rem (12px)", weight: "400", lineHeight: "1.4" },
  { role: "Label", className: "text-label", size: "0.8125rem (13px)", weight: "500", lineHeight: "1.4" },
] as const;

export const DESIGN_SPACING_SCALE: readonly ScaleTokenSpec[] = [
  { name: "Space 1", token: "1 (0.25rem)", value: "4px" },
  { name: "Space 2", token: "2 (0.5rem)", value: "8px" },
  { name: "Space 3", token: "3 (0.75rem)", value: "12px" },
  { name: "Space 4", token: "4 (1rem)", value: "16px" },
  { name: "Space 6", token: "6 (1.5rem)", value: "24px" },
  { name: "Space 8", token: "8 (2rem)", value: "32px" },
  { name: "Space 12", token: "12 (3rem)", value: "48px" },
  { name: "Space 16", token: "16 (4rem)", value: "64px" },
] as const;

export const DESIGN_RADIUS_TOKENS: readonly ScaleTokenSpec[] = [
  { name: "Small", token: "--radius-sm", value: "0.375rem (6px)" },
  { name: "Medium", token: "--radius-md", value: "0.5rem (8px)" },
  { name: "Large", token: "--radius-lg", value: "0.75rem (12px)" },
  { name: "Extra Large", token: "--radius-xl", value: "1rem (16px)" },
  { name: "Pill / Full", token: "--radius-pill", value: "9999px" },
] as const;

export const DESIGN_SHADOW_TOKENS: readonly ScaleTokenSpec[] = [
  { name: "Card", token: "--shadow-card", value: "Subtle resting card elevation" },
  { name: "Dropdown", token: "--shadow-dropdown", value: "Menus, popovers, select lists" },
  { name: "Floating", token: "--shadow-floating", value: "Sticky bars and interactive focus surfaces" },
  { name: "Modal", token: "--shadow-modal", value: "Dialogs and elevated overlays" },
] as const;

export const DESIGN_LAYOUT_CONVENTIONS = {
  maxContentWidth: "80rem (1280px / max-w-7xl)",
  pagePadding: "px-4 sm:px-6 lg:px-8",
  sectionSpacing: "space-y-8 sm:space-y-10",
  cardPadding: "p-5 sm:p-6",
  gridGap: "gap-4 sm:gap-6",
  breakpoints: "sm: 640px · md: 768px · lg: 1024px · xl: 1280px",
} as const;
