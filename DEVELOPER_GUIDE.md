# Developer Guide — RiskRule CRM & RiskRule Platform Integration

Welcome to `CRM_RISKRULE`. This guide explains how the internal CRM (`CRM_RISKRULE`) and the customer-facing trading journal (`RiskRule_company` / `riskrule.in`) work together, how data flows between them, and the strict boundaries every developer must preserve.

---

## 1. Two Separate Apps, Two Separate Databases

| System | Purpose | Runtime / Port | Neon DB & Schema | App DB Role |
| --- | --- | --- | --- | --- |
| **`RiskRule_company`** | Public trader SaaS (`riskrule.in`): trades, brokers, Lunar AI, billing, orgs | React + Express (`:3000`) | Core DB → `public` (`37` tables, Prisma) | Core owner/app |
| **`CRM_RISKRULE`** (this repo) | Internal company portal: **Owner**, **Manager**, **HR**, **Employee** support/sales/ops | ESM + Node HTTP (`:4317`) | `riskrule-crm` DB → `riskrule_crm` (`57` tables) | `crm_app` (non-superuser, RLS on 10 tables) |

### Core Isolation Rules
1. **Never share one `DATABASE_URL`:** `CRM_RISKRULE` `DATABASE_URL` must always point to the dedicated `riskrule-crm` Neon project (`schema=riskrule_crm`). Never run CRM migrations inside `RiskRule_company`'s database.
2. **Read-Only Core Sync (`RISKRULE_CORE_DATABASE_URL`):** `CRM_RISKRULE` reads `RiskRule_company` product data exclusively through the PostgreSQL role `crm_core_ro`, which only has `SELECT` on 9 `public` tables:
   `users`, `payments`, `org_payments`, `organizations`, `organization_members`, `broker_connections`, `notifications`, `affiliate_payouts`, `trades`.
3. **Separate Secrets & AI Quotas:** Keep session secrets, `DATABASE_URL` passwords, `GROQ_API_KEY`, and `GEMINI_API_KEY` completely independent from `RiskRule_company` so rate limits, billing, and blast radius stay isolated.
4. **Always use `sslmode=verify-full`:** Required on Neon connection strings (`DATABASE_URL` and `RISKRULE_CORE_DATABASE_URL`).

---

## 2. How Data Flows Between `RiskRule_company` and `CRM_RISKRULE`

```text
RiskRule_company (:3000)                               CRM_RISKRULE (:4317)
────────────────────────                               ────────────────────
1. Real-time events & tickets
   auth.ts / brokers.ts / billing.ts / payment.ts
   routes/support.ts (POST /api/support)
     └─ services/crmWebhook.ts
        POST CRM_BASE_URL/webhooks/riskrule   ───HMAC──▶ server.mjs -> riskrule-webhook.mjs
        POST CRM_BASE_URL/webhooks/support               └─ Upserts leads/customers/tickets

2. Periodic / manual reconciliation
   public.* tables (via crm_core_ro SELECT)   ◀──SQL───  company-sync.mjs
                                                         └─ Syncs snapshots, affiliates,
                                                            transactions, customers, leads
                                                            (USER role only; skips ADMINs)

3. Admin actions & ticket replies
   /api/admin/*                               ◀──REST──  riskrule-bridge.mjs (+ lib/comms.mjs)
                                                         └─ Plan publishing & user replies
                                                            (falls back to SMTP email if offline)
```

### Supported Webhook Events (`riskrule-webhook.mjs`)
All incoming webhooks from `RiskRule_company` must pass HMAC-SHA256 verification (`X-RiskRule-Signature: sha256=...` + `X-RiskRule-Event-Id`) using `RISKRULE_WEBHOOK_SECRET`:
- `user.signed_up` / `user.registered` — creates/updates CRM `customers` (`RR-C-XXXX`) and `leads` (skips any account whose `role !== "USER"`).
- `broker.connected` / `broker.disconnected` — updates broker connection status on customer/lead and logs timeline activity.
- `broker.sync_failed` — auto-creates a high-priority `Broker Synchronization` ticket.
- `payment.captured` / `subscription.activated` / `subscription.cancelled` / `subscription.expired` — updates lead stage/plan status and logs `company_transactions`.
- `org.created` / `org.payment_captured` — records B2B organization activity and payments.

### Internal CRM Roles vs Platform Admins
- **CRM Staff (`riskrule_crm.staff`)**: `Owner`, `Manager`, `HR`, `Employee` are internal company employees managed inside CRM (**Settings → Roles & Access** or **People**). Managers only see leads/tickets/workloads for staff sharing their exact `team` name (plus unassigned/escalated tickets).
- **`RiskRule_company` Platform Admins (`ADMIN` / `SUPER_ADMIN`)**: Authenticated on `riskrule.in`, excluded from CRM customer/lead pipelines in `company-sync.mjs` and `riskrule-webhook.mjs`.

---

## 3. Environment Contract Between Both Repos

The **only** values intentionally shared between `.env` files are the endpoints and webhook signing secret:

| Variable in `CRM_RISKRULE\.env` | Matches in `RiskRule_company` `.env` | Purpose |
| --- | --- | --- |
| `RISKRULE_WEBHOOK_SECRET` | `RISKRULE_WEBHOOK_SECRET` | Shared HMAC-SHA256 secret for `/webhooks/riskrule` and `/webhooks/support` |
| `RISKRULE_API_URL` | App backend URL (`http://localhost:3000` locally) | Admin REST bridge target for `riskrule-bridge.mjs` |
| `RISKRULE_ADMIN_EMAIL` / `RISKRULE_ADMIN_PASSWORD` | Platform admin credentials | Bridge sign-in for plan publishing & support replies |
| `RISKRULE_CORE_DATABASE_URL` | Read-only `crm_core_ro` user on `RiskRule_company` DB | Read-only SQL sync (`company-sync.mjs`) |
| *(reverse)* | `CRM_BASE_URL` (`http://127.0.0.1:4317` locally) | Target base URL used by `crmWebhook.ts` |

---

## 4. Key Files & Developer Workflow

- **Entry & routing:** [server.mjs](server.mjs), [api/index.mjs](api/index.mjs)
- **Database & migrations:** [store.mjs](store.mjs), `migrations/postgres/001`..`014` + `013_oreo_rls.sql`
- **RiskRule integration:** [company-sync.mjs](company-sync.mjs), [riskrule-webhook.mjs](riskrule-webhook.mjs), [riskrule-bridge.mjs](riskrule-bridge.mjs)
- **Domain logic:** [crm.mjs](crm.mjs), [customers.mjs](customers.mjs), [tickets.mjs](tickets.mjs), [hr.mjs](hr.mjs), [support.mjs](support.mjs), [lib/comms.mjs](lib/comms.mjs)
- **Frontend SPA:** `public/` (`views/`, `dialogs/`, `core/`, `lib/`) → compiled into `dist/public/` by `npm run build`

### Verification Before Finishing Changes
```powershell
npm run build   # Required after any edit in public/ so dist/public stays up to date
npm test        # Runs all 101 architecture, security, sync, webhook & UI tests
npm run dev     # Starts local dev server with --watch --raw-public on :4317
```
