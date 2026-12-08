# Architecture — RiskRule CRM (`riskrulecrm`)

A single Node.js process serves a zero-bundler ES-module browser application and JSON/SSE API over one relational database (SQLite by default, PostgreSQL optionally in the `riskrule_crm` schema). There are no build steps and only one runtime dependency (`pg` for PostgreSQL).

```
Browser (ES modules)                         Server (Node 22+/24)                     Storage
────────────────────                         ────────────────────                     ───────
app.js  ── fetch + SSE ────────────────────► server.mjs  routing, auth, 2FA, SSE, uploads, rate-limit
 views/    HTML string builders                 ├─ lib/http.mjs        headers, gzip, ETag, static files (.woff2)
 dialogs/  modal forms → command()              ├─ lib/rate-limit.mjs  DB-backed + in-memory rate limits
 core/     boot, state, api, dialog, dom        ├─ lib/totp.mjs        zero-dep RFC 6238 TOTP & recovery codes
 lib/      pure helpers                         ├─ lib/uploads.mjs     safe file upload storage + magic-byte checks
                                                ├─ lib/comms.mjs       Email (Resend) & WhatsApp dispatch adapter
                                                ├─ lib/events.mjs      SSE event broker (single-instance)
                                                ├─ lib/logger.mjs      structured JSON logs (zero PII)
                                                ├─ crm.mjs             traders, deals, plans, staff, 2FA, DPDP
                                                ├─ operations.mjs      billing & desks, tasks, monthly targets
                                                ├─ support.mjs         facade → tickets.mjs, messaging.mjs, assistant.mjs
                                                ├─ hr.mjs              HR directory, onboarding, attendance, leave, docs, kudos
                                                ├─ owner.mjs           executive BI, affiliates, settings, webhook health
                                                ├─ riskrule-webhook.mjs real-time riskrule.in SaaS event processor
                                                ├─ portal.mjs / sync.mjs / whatsapp.mjs   portal & WhatsApp connectors
                                                ├─ validation.mjs      input parsing, optimistic locking, dates (IST)
                                                └─ store.mjs ───────────────────────► SQLite or PostgreSQL (riskrule_crm)
                                                                                       migrations/001..009.sql
```

## Request & Real-Time Flow

1. `server.mjs` enforces host allow-listing, attaches hardened security headers (`CSP`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `COOP/CORP`, `HSTS` over HTTPS) and `X-Request-Id`, and dispatches requests.
2. `GET /api/state` authenticates the session cookie, answers `304` when the revision ETag matches, otherwise runs `state()` inside a `READ ONLY` transaction and returns the role-scoped workspace snapshot (with `activities` bounded to `LIMIT 1000`).
3. `GET /api/leads`, `GET /api/tickets`, and `GET /api/audit` provide server-side paginated, searchable slices for large workspaces.
4. `GET /api/events` streams Server-Sent Events (`state:changed`) on single-instance deployments so open panels refresh automatically without losing scroll position; multi-instance / Vercel deployments gracefully fall back to ETag polling.
5. `POST /api/action` verifies `Origin` / `Sec-Fetch-Site`, authenticates, and executes `act()` inside one serialized write transaction with RBAC checks, optimistic `version` locking (`409` on stale writes), and atomic `audit` logging.
6. `POST /api/attachments` and `GET /api/attachments/:id` handle 5 MB max uploads with extension, MIME, and magic-byte validation plus server-side RBAC on download.

## Server Modules

| Module | Responsibility |
| --- | --- |
| `server.mjs` | HTTP routing, sessions, TOTP login challenge, forgot/reset password endpoints, persistent rate limits, SSE stream, attachments, paginated endpoints, webhooks, graceful shutdown. |
| `crm.mjs` | Core `state()` / `act()` orchestration, trader leads, duplicate merge, DPDP PII export & erasure, subscription approvals, plan capacity (`unlimited`/`limited`), staff accounts, TOTP setup/disable, active session management, CSV imports. |
| `operations.mjs` | Managed prop desks, recurring subscriptions, Razorpay/UTR receipts & reversals, Kanban & ticket-linked tasks (with HR team-wide visibility), monthly targets. |
| `support.mjs` | Support workspace facade composing `tickets.mjs`, `messaging.mjs`, and `assistant.mjs`, plus employee requests, attendance clock-in/out, and notifications. |
| `tickets.mjs` | Support ticket lifecycle (`#001`+), strict RBAC (`canEditTicket`), SLA & FRT/CSAT analytics, inbound/outbound replies, escalations, and attachments. |
| `messaging.mjs` | Cross-role internal DMs (Employee/HR/Owner/Manager), group channels, unread tracking, availability status, and announcements. |
| `assistant.mjs` | Ask RiskRule grounded assistant (Knowledge Base + live ticket retrieval, optional Gemini API synthesis) and KB Admin CRUD. |
| `hr.mjs` | HR directory & extended profiles, onboarding checklists, attendance logs & HR corrections, leave balance auto-deduction, employee documents, recognitions, HR workload & analytics. |
| `owner.mjs` | Unified Executive & Support BI, affiliate partner & payout management, workspace settings, webhook delivery health, and Owner audit views. |
| `riskrule-webhook.mjs` | Processes HMAC-verified `POST /webhooks/riskrule` events (`user.registered`, `subscription.activated`, `subscription.cancelled`, `payment.captured`, `broker.sync_failed`) with `webhook_events` idempotency. |
| `validation.mjs` | `str`, `date`, `email`, `price`, `phoneKey`, `checkVersion`, `today` (IST default), and `fail(message, status)`. |
| `store.mjs` | `openStore(location)` returning `{ tx, ping, backup, close }` for SQLite or PostgreSQL (`CRM_DB_SCHEMA`, default `riskrule_crm`) with numbered migrations. |
| `lib/*` | `http.mjs`, `rate-limit.mjs`, `totp.mjs`, `uploads.mjs`, `comms.mjs`, `events.mjs`, `logger.mjs`, `backup.mjs`, `demo.mjs`. |

## Database & Migrations (`001`–`009`)

`migrations/NNN_name.sql` files execute once in filename order and are tracked in `schema_migrations`:
- `001_initial.sql`: core CRM tables (`staff`, `sessions`, `plots`, `leads`, `activities`, `reservations`, `assignments`, `audit`, `properties`, `leases`, `payments`, `tasks`, `targets`, `whatsapp_messages`, `sales`, `receipt_reversals`).
- `002_performance_indexes.sql` & `003_activity_time_index.sql`: read/sort indexes.
- `004_plan_capacity.sql`: `plots.plan_type` (`unlimited` | `limited`), `seat_limit`, `seats_used`.
- `005_employee_support_workspace.sql`: `support_tickets`, `ticket_messages`, `conversations`, `conversation_members`, `team_messages`, `announcements`, `kb_articles`, `assistant_messages`, `notification_reads`, `staff.availability`, `leads.customer_code`, `tasks.priority/ticket_id/lead_id`.
- `006_cleanup_and_employee_ops.sql`: `webhook_events`, `webhook_deliveries`, `attachments`, `employee_requests`, `attendance_logs`, `support_tickets.last_edited_by/csat_score/csat_comment`, `ticket_messages.delivery_status/delivery_ref`, `staff` profile & notification preference columns.
- `007_hr_operations.sql`: `leave_balances`, `onboarding_items`, `employee_documents`, `recognitions`.
- `008_owner_saas_and_affiliates.sql`: structured `leads` SaaS fields (broker, segment, trial/plan dates, archive), `sales`/`payments` Razorpay columns, `affiliates`, `affiliate_payouts`, `workspace_settings`.
- `009_security_scale_compliance.sql`: `auth_rate_limits`, `password_resets`, `staff` TOTP & recovery code columns, `sessions` device/IP metadata, and scale indexes.

Migration rules:
- Never edit a released migration; add the next numbered file.
- Keep statements idempotent and within the SQL subset shared by SQLite and PostgreSQL.
- Never issue write SQL inside `GET /api/state` (`READ ONLY` transaction on PostgreSQL).

## Roles & Panels

| Role | Primary Workspace | Scope & Capabilities |
| --- | --- | --- |
| **Owner** | Unified Executive, Support, SaaS & HR Oversight | Full visibility (including private leads, Audit Log, System Settings, KB Admin, Affiliates, DPDP Export/Erasure, Grants). |
| **Manager** | Support Tickets, Escalations, Traders, Billing & Desks | Team-scoped traders, tickets, escalations, tasks, targets, affiliates, and deal approvals (with `approve` grant). |
| **HR** | Dedicated HR Operations Panel | Employee directory, onboarding, attendance, leave balances & requests, team-wide task workload, documents, recognitions, announcements, HR reports. |
| **Employee** | Dedicated Customer Support Panel | Assigned & unassigned support tickets, customer directory, Ask RiskRule & KB, Team & Messages, Requests, My Tasks, Attendance Clock-In/Out, Performance v2. |

## Browser Architecture & Automated Guards

```
lib/      pure helpers: constants, formatting, icons, HTML builders (imports: lib)
core/     boot (theme + early fetch), state, api, dialog, DOM       (imports: lib, core)
views/    HTML string builders per panel/page                       (imports: lib, core, views)
dialogs/  modal form workflows                                      (imports: lib, core, views, dialogs)
app.js    composition root: routing, chrome, SSE, events            (imports: everything)
```

`test/architecture.test.mjs` strictly enforces browser layer boundaries, zero import cycles, clean Node syntax across every `.mjs`/`.js` file, `<link rel="modulepreload">` completeness in `public/index.html`, and `skeletonShell()` parity.

## Security Controls

- **Passwords:** per-user random salt + scrypt (12–256 chars), constant-time verification, decoy hash for unknown emails, single-use hashed password reset tokens (`POST /api/forgot-password` / `POST /api/reset-password`) with anti-enumeration, and CLI Owner recovery (`scripts/reset-owner-password.mjs`).
- **2FA & Sessions:** optional RFC 6238 TOTP (`lib/totp.mjs`) with 6 hashed single-use recovery codes; 256-bit SHA-256 session tokens (`HttpOnly`, `SameSite=Strict`, `Secure` under HTTPS, 12-hour lifetime), device/IP tracking, and per-session revocation.
- **Rate Limiting:** DB-backed `auth_rate_limits` throttling survives process restarts and serverless cold starts.
- **Mutation & File Safety:** JSON-only `POST`, host allow-list, `Origin` / `Sec-Fetch-Site` checks, magic-byte validated uploads with RBAC downloads, parameterized SQL only, formula-neutralized CSV exports, and DPDP PII export/erasure.
