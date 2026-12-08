# CAMPUSPULSE — Database Schema & Migrations Guide (Milestone 3.2)

## 1. Overall Database Architecture

Milestone 3.2 establishes the normalized PostgreSQL schema for **CAMPUSPULSE** in `supabase/migrations/20261207224500_initial_database_schema.sql`, paired with typed TypeScript definitions in `src/types/database/index.ts`.

The schema uses `uuid` primary keys, `timestamptz` UTC timestamps, PostgreSQL enums (`public.user_role`, `public.issue_priority`, `public.issue_status`, `public.notification_type`), intentional foreign-key deletion policies (`CASCADE`, `SET NULL`, `RESTRICT`), targeted B-tree/partial indexes, and concurrency-safe sequence-backed ticket number generation.

> [!NOTE]
> The TypeScript `Database` definitions in `src/types/database/index.ts` are currently **manually maintained** in sync with the initial migration. Schema checks in `tests/database-schema.test.ts` perform **static structural validation** and TypeScript compilation only; actual PostgreSQL execution has not yet been run because Supabase CLI and a running Docker/PostgreSQL instance are unavailable locally.

---

## 2. Core Tables & Columns

### A. `public.departments`
Stores campus departments responsible for triaging and resolving reported issues.

| Column | Type | Constraints / Default |
| :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `name` | `text` | `NOT NULL`, `UNIQUE`, non-empty (`char_length(btrim(name)) > 0`) |
| `code` | `text` | `NOT NULL`, `UNIQUE`, format `^[A-Z0-9_]{2,16}$` |
| `description` | `text` | Nullable |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### B. `public.profiles`
Stores application user metadata linked 1:1 with Supabase-managed `auth.users(id)`.

| Column | Type | Constraints / Default |
| :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY`, FK `auth.users(id) ON DELETE CASCADE` |
| `full_name` | `text` | `NOT NULL`, `char_length(btrim(full_name)) >= 2` |
| `role` | `public.user_role` | `NOT NULL DEFAULT 'student'` (`student`, `department_staff`, `admin`) |
| `department_id` | `uuid` | Nullable FK `public.departments(id) ON DELETE SET NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

Students and administrators may have `department_id = NULL`, while department staff can be linked to a specific department cleanly without overly restrictive constraints.

*Note on Domain Constants:* Existing frontend UI-preview role constants (`USER_ROLES` in `src/config/domain.ts`) use `"staff"` for Phase 2 UI forms (`tests/foundation.test.ts`), whereas PostgreSQL defines `"department_staff"`; role mapping during authentication integration is deferred to Milestone 3.3.

### C. `public.issues`
Stores reported campus complaints and triage state.

| Column | Type | Constraints / Default |
| :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `ticket_number` | `text` | `NOT NULL DEFAULT public.generate_issue_ticket_number()`, `UNIQUE`, `^CP-[0-9]{4}-[0-9]{5,}$` |
| `reporter_id` | `uuid` | `NOT NULL`, FK `public.profiles(id) ON DELETE RESTRICT` |
| `department_id` | `uuid` | Nullable FK `public.departments(id) ON DELETE SET NULL` |
| `title` | `text` | `NOT NULL`, trimmed length `5..200` |
| `description` | `text` | `NOT NULL`, trimmed length `>= 10` |
| `category` | `text` | `NOT NULL`, non-empty |
| `location` | `text` | `NOT NULL`, trimmed length `>= 2` |
| `priority` | `public.issue_priority` | `NOT NULL DEFAULT 'medium'` (`low`, `medium`, `high`, `critical`) |
| `status` | `public.issue_status` | `NOT NULL DEFAULT 'submitted'` (`submitted`, `under_review`, `assigned`, `in_progress`, `resolved`, `rejected`) |
| `affected_count` | `integer` | `NOT NULL DEFAULT 1`, `CHECK (affected_count >= 0)` |
| `duplicate_of` | `uuid` | Nullable self-FK `public.issues(id) ON DELETE SET NULL`, `CHECK (duplicate_of IS NULL OR duplicate_of <> id)` |
| `ai_analysis` | `jsonb` | Nullable, `CHECK (ai_analysis IS NULL OR jsonb_typeof(ai_analysis) = 'object')` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `resolved_at` | `timestamptz` | Nullable |

### D. `public.issue_updates`
Audit trail of status changes and system/coordinator notes on an issue.

| Column | Type | Constraints / Default |
| :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `issue_id` | `uuid` | `NOT NULL`, FK `public.issues(id) ON DELETE CASCADE` |
| `actor_id` | `uuid` | Nullable FK `public.profiles(id) ON DELETE SET NULL` (supports system entries) |
| `previous_status` | `public.issue_status` | Nullable |
| `new_status` | `public.issue_status` | Nullable |
| `description` | `text` | Nullable (`CHECK` ensures at least one status or non-empty description is present) |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### E. `public.issue_comments`
Discussion comments posted on a campus issue.

| Column | Type | Constraints / Default |
| :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `issue_id` | `uuid` | `NOT NULL`, FK `public.issues(id) ON DELETE CASCADE` |
| `author_id` | `uuid` | `NOT NULL`, FK `public.profiles(id) ON DELETE RESTRICT` |
| `body` | `text` | `NOT NULL`, non-empty (`char_length(btrim(body)) > 0`) |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### F. `public.notifications`
User notification feed supporting both issue-linked updates and general announcements (`issue_id IS NULL`).

| Column | Type | Constraints / Default |
| :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `user_id` | `uuid` | `NOT NULL`, FK `public.profiles(id) ON DELETE CASCADE` |
| `issue_id` | `uuid` | Nullable FK `public.issues(id) ON DELETE SET NULL` |
| `title` | `text` | `NOT NULL`, non-empty |
| `message` | `text` | `NOT NULL`, non-empty |
| `type` | `public.notification_type` | `NOT NULL DEFAULT 'status_changed'` (`issue_submitted`, `status_changed`, `issue_assigned`, `comment_added`, `issue_resolved`, `system_announcement`) |
| `read_at` | `timestamptz` | Nullable (null = unread) |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

---

## 3. Foreign-Key Deletion Policy Summary

| Relationship | Policy | Rationale |
| :--- | :--- | :--- |
| `profiles.id -> auth.users.id` | `CASCADE` | Profile does not outlive its auth account. |
| `profiles.department_id -> departments.id` | `SET NULL` | Removing/changing a department preserves user accounts. |
| `issues.reporter_id -> profiles.id` | `RESTRICT` | Preserves campus complaint audit records if profile deletion is attempted. |
| `issues.department_id -> departments.id` | `SET NULL` | Allows unassigned tickets and safe department reorganization. |
| `issues.duplicate_of -> issues.id` | `SET NULL` | Retains ticket if duplicate target is unlinked/removed. |
| `issue_updates.issue_id -> issues.id` | `CASCADE` | Issue audit history belongs to the parent issue. |
| `issue_updates.actor_id -> profiles.id` | `SET NULL` | Preserves timeline entries if a staff/admin user is removed. |
| `issue_comments.issue_id -> issues.id` | `CASCADE` | Comments belong strictly to the parent issue. |
| `issue_comments.author_id -> profiles.id` | `RESTRICT` | Preserves comment authorship accountability. |
| `notifications.user_id -> profiles.id` | `CASCADE` | Notifications belong strictly to the recipient profile. |
| `notifications.issue_id -> issues.id` | `SET NULL` | Preserves notifications and supports announcements without an issue. |

### Account Deletion Interaction & Future Deactivation Strategy

By design, `profiles.id` references `auth.users(id)` with `ON DELETE CASCADE`, whereas `issues.reporter_id` and `issue_comments.author_id` reference `public.profiles(id)` with `ON DELETE RESTRICT`.

- **Intentional Behavior:** If an `auth.users` row belongs to a user who has never filed an issue or comment, deleting the Auth user cascades cleanly to `public.profiles`. However, once a user has authored an issue or comment, PostgreSQL blocks hard deletion via `RESTRICT` to preserve institutional campus complaint history and comment accountability.
- **Recommended Future Strategy (Phase 3.3+ / Admin Workflows):** Rather than weakening `RESTRICT` into `CASCADE` or `SET NULL`, deactivated accounts should block authentication at the Supabase Auth layer (e.g., ban/disable user login or soft-deactivate via an explicit future status mechanism) and, where privacy erasure is required, anonymize PII fields (such as `full_name` and email) while preserving the `profiles` UUID row so historical `issues` and `issue_comments` remain audit-complete.

---

## 4. Index Strategy

- **Departments:** `idx_departments_is_active` partial index (`WHERE is_active = true`) alongside unique B-tree indexes on `name` and `code`.
- **Profiles:** `idx_profiles_role` (`role`) and partial `idx_profiles_department_id` (`WHERE department_id IS NOT NULL`).
- **Issues:**
  - `idx_issues_reporter_created_at` `(reporter_id, created_at DESC)` — Student complaint history.
  - `idx_issues_department_status` `(department_id, status, created_at DESC)` — Department workload queues.
  - `idx_issues_status_priority_created_at` `(status, priority, created_at DESC)` — Management triage & filtering.
  - `idx_issues_category` `(category)` — Category filtering & aggregations.
  - `idx_issues_created_at_desc` `(created_at DESC)` — Global recent activity feed.
  - `idx_issues_duplicate_of` partial index (`WHERE duplicate_of IS NOT NULL`) — Duplicate cluster queries.
- **Issue Updates:** `idx_issue_updates_issue_created_at` `(issue_id, created_at DESC)` and partial `idx_issue_updates_actor_id` (`WHERE actor_id IS NOT NULL`).
- **Issue Comments:** `idx_issue_comments_issue_created_at` `(issue_id, created_at ASC)` and `idx_issue_comments_author_id` `(author_id)`.
- **Notifications:** `idx_notifications_user_created_at` `(user_id, created_at DESC)`, partial unread index `idx_notifications_user_unread` (`WHERE read_at IS NULL`), and partial `idx_notifications_issue_id` (`WHERE issue_id IS NOT NULL`).

---

## 5. Ticket Number & Timestamp Strategy

- **Ticket Numbers (`CP-YYYY-00001`):** Backed by PostgreSQL sequence `public.issue_ticket_number_seq` and function `public.generate_issue_ticket_number()` used as `DEFAULT` on `issues.ticket_number`. `nextval()` ensures atomic, concurrency-safe generation across parallel transactions and avoids 5-digit truncation once values reach `>= 100000`.
- **Timestamps (`timestamptz`):** PostgreSQL `timestamptz` stores timezone-aware UTC instants internally, and `now()` returns the current transaction `timestamptz` directly (avoiding the session-timezone reinterpretation bug of `timezone('utc', now())`, which returns `timestamp without time zone`). All `created_at` and `updated_at` defaults use `now()`, and `public.set_updated_at()` assigns `NEW.updated_at := now()` on `BEFORE UPDATE` triggers for `departments`, `profiles`, `issues`, and `issue_comments` (strictly timestamp maintenance; no business-workflow triggers). Inside `generate_issue_ticket_number()`, `timezone('utc', now())` is intentionally retained solely to format the UTC calendar year (`YYYY`) in the ticket prefix.

---

## 6. Migration & Type-Generation Commands

### Local Supabase Setup (Future Execution when Docker & CLI are ready)
```bash
npx supabase init      # If local config.toml is not initialized yet
npx supabase start
npx supabase db reset  # Applies supabase/migrations/* cleanly against local Postgres
```

### Remote Deployment (Future — NOT executed in Milestone 3.2)
```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

### Generate Live TypeScript Types After Migration
```bash
npx supabase gen types typescript --project-id <your-project-id> > src/types/database/index.ts
```

---

## 7. Security Migration & Deferred Milestones

- **Milestone 3.3 (Complete locally):** Supabase Auth login/registration/recovery flows, Next.js 16 Proxy (`src/proxy.ts`), and `auth.users` -> `profiles` sync.
- **Milestone 3.4 (Complete locally with REV-01/REV-02 security corrections):** PostgreSQL Row Level Security, column-level `INSERT`/`UPDATE` grants, sequence privileges, immutability triggers, and `SECURITY DEFINER`/`SECURITY INVOKER` helper functions defined in `supabase/migrations/20261208084500_rbac_and_rls_policies.sql` (documented in [docs/RBAC_AND_RLS.md](./RBAC_AND_RLS.md); live PostgreSQL/Supabase execution pending).
- **Phase 4 (Core Backend):**
  - **4.1 (Complete locally):** `/student/report` complaint submission (`submitStudentComplaintAction` -> `public.issues`) obeying `issues_insert_student` RLS & DB-generated `ticket_number`.
  - **4.2 (Complete locally):** Database-backed student ticket tracking across `/student/dashboard`, `/student/my-reports`, and `/student/my-reports/[id]` (`getStudentTickets`, `getStudentTicketDetail` -> `public.issues`, `public.departments`, `public.issue_updates` scoped to the authenticated student via `issues_select_scoped` & `issue_updates_select_parent_issue`).
  - **4.3 (Complete locally):** Admin-only department assignment & reassignment (`assignIssueDepartmentAction` -> updating strictly `public.issues.department_id` under `issues_update_admin` RLS, `guard_issue_immutability`, and column-level `UPDATE` grants) plus staff department-scoped queues on `/management/issues`, `/management/departments`, and `/management/dashboard`. Status/priority transitions remain unchanged pending Milestone 4.4; `issue_updates` tracks status transitions/notes rather than dedicated department-reassignment history columns (`updated_at` refreshes automatically via `set_issues_updated_at`).
  - **4.4 (Complete locally):** Complaint status & resolution workflow (`updateIssueStatusAction` -> `public.issues` status + `resolved_at` update + append-only `public.issue_updates` persistence obeying `issues_update_staff`, `issues_update_admin`, `issue_updates_insert_staff_or_admin`, and `guard_issue_immutability`), surfaced on `/management/issues` and read-only `/student/my-reports/[id]`.
- **Phase 5 (AI Intelligence Engine):**
  - **5.1 (Complete locally):** Complaint classification stored in `public.issues.ai_analysis` via new migration `supabase/migrations/20261208103000_ai_analysis_write_once_helper.sql` defining write-once `SECURITY INVOKER` RPC `public.record_initial_issue_ai_analysis(uuid, uuid, jsonb)` (`REVOKE ALL` from `PUBLIC, anon, authenticated`; `GRANT EXECUTE` solely to `service_role`), preserving `issues_insert_student` (`ai_analysis IS NULL`) and `guard_issue_immutability` unchanged.
  - **5.2–5.5 (Pending):** Department recommendation, duplicate detection, priority engine, and management copilot (`duplicate_of`, future `ai_analysis` enrichments).
- **Phase 6:** Management analytics aggregations and real-time notification delivery.
