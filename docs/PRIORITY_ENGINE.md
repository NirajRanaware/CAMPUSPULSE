# CAMPUSPULSE — Deterministic Priority Engine Architecture (Milestone 5.4)

**Engine Version:** `1.0.0` (`src/lib/priority/priority-engine.ts`)  
**Approach:** Deterministic rule-based weighted calculation (no Gemini/LLM calls or external APIs)  
**Status:** Statically & Unit Verified with Mocked Supabase Clients; Live Supabase Verification Pending Environment Keys

---

## 1. Purpose & Design Choice

The Milestone 5.4 Priority Engine calculates an explainable, reproducible priority score (`0–100`) and recommendation (`low`, `medium`, `high`, `critical`) for active complaints (`submitted`, `under_review`, `assigned`, `in_progress`).

- **Why Deterministic (No Gemini):** Reproducible triage weights, identical answers across reruns, zero LLM latency/rate-limit failure modes, and transparent per-factor explanations administrators can audit directly.
- **Advisory Until Confirmed:** Calculating a score never mutates `public.issues.priority` automatically.

---

## 2. Weighted Scoring Formula & Priority Bands

\[
P = \mathrm{round}(0.35 \cdot U + 0.30 \cdot I + 0.20 \cdot A + 0.15 \cdot D)
\]

| Score (`P`) | Recommended Priority (`issue_priority`) |
|---|---|
| `0–24` | `low` |
| `25–49` | `medium` |
| `50–74` | `high` |
| `75–100` | `critical` |

*Weights and category baselines represent transparent demonstration triage rules, not statistically validated or trained model parameters.*

---

## 3. Factor Breakdown

1. **Urgency (`U` — 35%):** Category baseline (`Safety: 100`, `Electricity: 70`, `Water Supply: 65`, `Infrastructure: 55`, `Laboratory: 55`, `Hostel: 50`, `Internet / Wi-Fi: 45`, `Classroom: 40`, `Cleanliness: 35`, `Other: 30`) + objective non-duplicated hazard indicators (blocked emergency/fire/gas `+25`, sparking/live wire/flooding `+20`, complete essential outage `+15`), capped at `100`. Emotional capitalization or punctuation (`"URGENT!!!"`) adds `0`.
2. **Impact (`I` — 30%):** Separate seriousness baseline (`Safety: 100`, `Electricity: 80`, `Water Supply: 75`, `Infrastructure: 70`, `Laboratory: 70`, `Hostel: 60`, `Classroom: 55`, `Internet / Wi-Fi: 50`, `Cleanliness: 45`, `Other: 40`) + distinct consequence indicators (`+20` multi-building/exam/hazardous-material disruption, `+15` equipment damage/contamination/injury risk), capped at `100`.
3. **Affected Population (`A` — 20%):** Logarithmic normalization using `affected_count` (or conservative default `1` when omitted):
   \(A = \min(100, 100 \times \log_{10}(\mathrm{affected\_count} + 1) / \log_{10}(5001))\).
   Caps extreme counts cleanly at `100` (`5000+`). Rejects negative, zero, fractional, or `NaN` counts cleanly.
4. **Duration (`D` — 15%):** Unresolved age using UTC `created_at` and injectable server `now`:
   \(D = \min(100, (\mathrm{age\_in\_days} / 30) \times 100)\).
   Future timestamps clamp conservatively to `0`. Invalid timestamps reject calculation cleanly. Resolved/rejected issues do not receive active recommendations.

---

## 4. Authorization, Explicit Apply & Manual Override

- `getIssuePriorityRecommendation`, `applyIssuePriorityRecommendation`, and `setManualIssuePriority` require verified `admin` role (`requireRole(["admin"])`) via the authenticated Supabase SSR client (`zero service_role`).
- Applying a recommendation re-fetches the complaint from PostgreSQL, recalculates the score server-side (ignoring any browser-supplied priority or score), and updates **strictly** `issues.priority`.
- Administrators retain independent manual override control (`setManualIssuePriorityAction`).
- **Known Limitation:** `public.issue_updates` tracks status transitions rather than standalone priority edits, so applying or overriding priority updates `issues.priority` directly without creating a synthetic status transition record or modifying schema.
