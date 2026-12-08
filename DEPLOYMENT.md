# RiskRule CRM — Production Deployment & Operations Guide

This guide covers deploying **RiskRule CRM (`riskrulecrm`)** safely to production on Node.js 24+ (VM/container with PostgreSQL or SQLite, or serverless via Vercel + PostgreSQL).

---

## 1. Prerequisites

- **Runtime:** Node.js `>= 24.15` (LTS) — zero frontend build step required.
- **Database:**
  - **Recommended for Production / Multi-Instance:** PostgreSQL 16+ with TLS (`sslmode=verify-full`) and a dedicated private schema (`CRM_DB_SCHEMA=riskrule_crm`). Never expose the `riskrule_crm` schema through Supabase PostgREST or any public Data API.
  - **Single-Server Persistent Deployment:** SQLite (`CRM_DATABASE_FILE=/var/lib/riskrule-crm/crm.sqlite`) with automated daily `npm run backup` snapshots.
- **Reverse Proxy / TLS:** Nginx, Caddy, Cloudflare, or Vercel edge proxy terminating HTTPS and forwarding `Host` and `X-Forwarded-For`.

---

## 2. Environment Configuration

Copy `.env.example` to `.env` (or configure secrets in your hosting platform). Never commit `.env`.

### Required in Production
```env
HOST=0.0.0.0
PORT=4317
CRM_PUBLIC_ORIGIN=https://crm.riskrule.in
CRM_TRUST_PROXY=1
DATABASE_URL=postgres://crm_user:STRONG_PASSWORD@db.internal:5432/riskrule?sslmode=verify-full
CRM_DB_SCHEMA=riskrule_crm
CRM_TIMEZONE=Asia/Kolkata
CRM_LOG_LEVEL=info
```

### Multi-Instance / Serverless Flag
Set `CRM_MULTI_INSTANCE=1` (automatically implied when `VERCEL=1`) when running more than one Node process. This switches ETag caching to snapshot hashing and gracefully falls back from in-memory SSE (`GET /api/events`) to ETag polling while keeping DB-backed rate limits (`auth_rate_limits`) shared across all instances.

### Optional Integrations & Security Settings
| Variable | Purpose | Fallback when unset |
| --- | --- | --- |
| `CRM_UPLOAD_DIR` | Persistent directory for ticket/chat attachments (`5 MB` max/file) | `data/uploads` |
| `CRM_TOTP_ISSUER` | Authenticator app issuer label for 2FA | `RiskRule CRM` |
| `RISKRULE_WEBHOOK_SECRET` | HMAC-SHA256 secret for `POST /webhooks/support` & `POST /webhooks/riskrule` | Webhooks reject unsigned calls |
| `RESEND_API_KEY` + `CRM_EMAIL_FROM` | Outbound support ticket emails via Resend | Honest `logged_local` delivery status |
| `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_PHONE_NUMBER_ID` | Meta WhatsApp Business inbound webhook (`/webhooks/whatsapp`) | Disabled |
| `WHATSAPP_ACCESS_TOKEN` | Outbound support replies via WhatsApp Cloud API | Honest `logged_local` delivery status |
| `GEMINI_API_KEY` + `GEMINI_MODEL` | Live LLM synthesis in Ask RiskRule | Deterministic local Knowledge Base retrieval |
| `PORTAL_ENABLED` + `PORTAL_*` | `www.riskrule.in` portal enquiry import & plan sync | Disabled |

---

## 3. Database Migrations & First Boot

Migrations `migrations/001_initial.sql` through `migrations/009_security_scale_compliance.sql` run automatically and idempotently on server startup and are recorded in `schema_migrations`.

1. Install dependencies cleanly: `npm ci --omit=dev`
2. Verify database connectivity and boot the server: `npm start`
3. Confirm health check returns `200 OK`: `GET /healthz`
4. Create the single Owner account from localhost (or via bootstrap on first setup), then enable **2FA (TOTP)** in **Settings → Two-Factor Authentication** and store the 6 recovery codes in an offline password vault.

---

## 4. Webhook Configuration (`www.riskrule.in` & Support)

Both `POST /webhooks/support` and `POST /webhooks/riskrule` require:
- Header `X-RiskRule-Signature: sha256=<hex_hmac_sha256_of_raw_body>` computed with `RISKRULE_WEBHOOK_SECRET`.
- Header `X-RiskRule-Event-Id: <unique_event_id>` for replay-safe idempotency (duplicates return `200 { ok: true, duplicate: true }`).

Supported `POST /webhooks/riskrule` events:
- `user.signed_up` / `user.registered` — creates/updates permanent `RR-C-XXXX` customer & trader lead in `Lead Queue`.
- `broker.connected` / `broker.disconnected` — updates connected broker metadata and activity timeline.
- `broker.sync_failed` — auto-creates a `High`-priority `Broker Synchronization` support ticket (`#001`+) and assigns it to an available support employee.
- `payment.captured` / `subscription.activated` — updates trader plan tier, expiry, and records idempotent revenue in `company_transactions`.
- `subscription.cancelled` / `subscription.expired` — records cancellation/expiry status and timeline note.
- `org.created` / `org.payment_captured` — records B2B organization onboarding and payment revenue.

### RiskRule_company Control-Plane Bridge (Zero-Edit Sync)
Set `RISKRULE_API_URL`, `RISKRULE_ADMIN_EMAIL`, and `RISKRULE_ADMIN_PASSWORD` (plus optional read-only `RISKRULE_CORE_DATABASE_URL`) so the Owner can manage `RiskRule_company` users, organizations, affiliate payouts, brokers, platform rules, and system settings live from **Business Analytics → Company Platform**.

All deliveries (processed and failed) are audited in `webhook_deliveries` and visible to the Owner under **System Settings → Integrations & Webhook Health**.

---

## 5. Backups, Restore & Emergency Recovery

### Automated Backups
- **PostgreSQL:** Schedule daily `pg_dump --schema=riskrule_crm --format=custom` to encrypted object storage and test restores monthly into a staging database.
- **SQLite:** Run `npm run backup` via cron/Task Scheduler (`scripts/backup.mjs` writes a consistent verified snapshot).

### Emergency Owner Password & 2FA Recovery
If the Owner loses both password and 2FA device/recovery codes, run directly on the host with database access:

```powershell
$env:NEW_OWNER_PASSWORD="new-strong-password-at-least-12-chars"
npm.cmd run reset-owner-password
```

This resets the Owner password hash (scrypt), clears TOTP lock, revokes all existing Owner sessions, and clears `auth_rate_limits`.

---

## 6. Pre-Release Verification Gate

Before promoting any release to production, run:

```powershell
npm.cmd test
npm.cmd run test:e2e
npm.cmd run benchmark
```

Confirm:
- `npm test`: all automated tests pass (`0` failures), including architecture, RBAC, hardening, cross-panel, and disaster recovery tests.
- `npm run test:e2e`: real Chrome E2E passes across Employee, HR, and Owner panels on Desktop/Tablet/Mobile with `0` console/page/CSP errors.
- GitHub Actions CI (`.github/workflows/ci.yml`) passes both `test-sqlite` and `test-postgres` (PostgreSQL 16) jobs.
