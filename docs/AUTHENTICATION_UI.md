# CAMPUSPULSE — Authentication UI Documentation

> **Milestone 2.2** — Frontend-only authentication screens (`/login` and `/register`) built with the CAMPUSPULSE Design System.

---

## 1. Routes Implemented

| Route | Component Type | File | Purpose |
| :--- | :--- | :--- | :--- |
| `/login` | Server Page + Client Form | `src/app/login/page.tsx` | Sign-in screen UI with email, password visibility toggle, UI-only remember-me checkbox, non-functional forgot-password notice, and link to `/register`. |
| `/register` | Server Page + Client Form | `src/app/register/page.tsx` | Account-creation UI with full name, institution email, UI-only `student`/`staff` role selection, password + confirm password toggles, preview acknowledgement checkbox, and link to `/login`. |

Existing routes (`/` and `/design-system`) remain untouched and functional.

---

## 2. Components Created and Reused

### Reused from Design System (`src/components/ui/` & `src/components/layout/`)
- `PageContainer` (`src/components/layout/page-container.tsx`)
- `Card`, `Badge`, `Input`, `Button` (`src/components/ui/`)
  - Extended `Input` (`src/components/ui/input.tsx`) with an optional `endAdornment?: ReactNode` slot to support the password visibility button without duplicating `FieldWrapper`.

### Created for Milestone 2.2 (`src/features/authentication/`)
- `src/features/authentication/validation.ts` — Pure client-side validation helpers (`validateLoginForm`, `validateRegisterForm`, `isValidEmail`, `isRegisterableRole`, `AUTH_ROLE_OPTIONS`, `PASSWORD_MIN_LENGTH`).
- `src/features/authentication/components/auth-shell.tsx` — Server Component providing responsive split desktop / stacked tablet-mobile layout, header navigation, and CAMPUSPULSE brand context.
- `src/features/authentication/components/demo-auth-notice.tsx` — Reusable frontend-only preview banner (`role="note"` for static info, `role="status"` / `aria-live="polite"` for preview validation confirmation).
- `src/features/authentication/components/password-field.tsx` — Client Component wrapping `Input` with a keyboard-accessible show/hide toggle (`aria-label`, `aria-pressed`).
- `src/features/authentication/components/login-form.tsx` — Client Component implementing `/login` form state, validation, UI-only remember-me checkbox, and inline forgot-password notice.
- `src/features/authentication/components/register-form.tsx` — Client Component implementing `/register` form state, `student`/`staff` radio group, password confirmation, acknowledgement checkbox, and validation.
- `src/features/authentication/index.ts` — Feature barrel export.

---

## 3. Client-Side Validation Behavior

All forms use `noValidate` so accessible custom validation messages render consistently inside `FieldWrapper` (`role="alert"` + `aria-invalid` + `aria-describedby`):

- **Login (`validateLoginForm`):**
  - `email`: Required (trimmed non-empty) and must match standard `local@domain.tld` format.
  - `password`: Required (`length > 0`).
- **Registration (`validateRegisterForm`):**
  - `fullName`: Required and at least 2 trimmed characters.
  - `email`: Required and must match valid email format.
  - `role`: Must be `"student"` or `"staff"` (UI-selectable options only; `"admin"` is excluded from self-registration).
  - `password`: Required and at least `8` characters (`PASSWORD_MIN_LENGTH`).
  - `confirmPassword`: Required and must match `password`.
  - `acceptTerms`: Preview acknowledgement checkbox must be checked.

Invalid submissions are blocked, field errors clear on edit, and raw passwords are never included in error text or logs.

---

## 4. Accessibility Considerations

- **Semantic Structure:** Landmark `<header>`, `<main>`, `<nav>`, `<fieldset>`/`<legend>` for role selection, and `<form noValidate>`.
- **Label & Error Binding:** Every input connects `<label htmlFor>` and `aria-describedby` via `FieldWrapper`; validation errors render with `role="alert"`.
- **Keyboard Operability:** All links, inputs, radio options, checkboxes, forgot-password toggle, submit buttons, and show/hide password buttons are reachable via `Tab` and display `focus-visible:ring-2` rings.
- **Password Visibility Controls:** Toggle buttons expose `aria-label` (`"Show password"` / `"Hide password"`) and `aria-pressed`.

---

## 5. Explicit Frontend-Only Limitations

- **No Authentication Backend:** Neither `/login` nor `/register` communicates with Supabase, API routes, or a database.
- **No Sessions or Persistence:** Submitting a valid form displays an explicit preview-only status banner (`No Session Created` / `No Account Created`). The `"Remember me (UI only)"` checkbox is held strictly in React component state and never written to cookies or `localStorage`.
- **No Trusted Role Assignment:** Selecting `Student` or `Campus Staff` on `/register` is purely a visual UI preference.
- **Non-Functional Account Recovery:** Clicking `"Forgot password?"` reveals an inline notice stating recovery is planned for Phase 3.

---

## 6. Future Authentication Integration Boundary (Phase 3)

In Phase 3 (Milestones 3.1–3.4):
- Supabase Auth clients (`src/lib/env/public.ts` and `src/lib/env/server.ts`) will handle sign-in, sign-up, session cookies, and password recovery.
- Server-side validation and PostgreSQL Row Level Security (RLS) policies will enforce `student`, `staff`, and `admin` roles independently of client UI state.
- Protected student and management routes will be connected once authentication and authorization middleware are active.
