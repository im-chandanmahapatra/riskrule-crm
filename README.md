# RiskRule CRM (`riskrulecrm`)

Full-stack internal Customer Support, HR Operations, Manager Supervision, and Executive SaaS CRM built for **[www.riskrule.in](https://www.riskrule.in)**.

Zero-bundler ES modules on Node.js 22+/24+, SQLite (`node:sqlite`) for local tests/fallback and **Neon PostgreSQL** (`riskrule_crm` schema via `pg@8.23.1`) for production/dev, strict `Content-Security-Policy: default-src 'self'`, and role-tailored workspaces for **Employee**, **HR**, **Manager**, and **Owner**.

---

## How `CRM_RISKRULE` & `RiskRule_company` Connect

`RiskRule_company` (the public trading journal app on `http://localhost:3000` / `riskrule.in`) and `CRM_RISKRULE` (this internal company CRM on `http://127.0.0.1:4317`) are **separate applications with separate Neon PostgreSQL databases**:

```text
┌─────────────────────────────┐         HMAC-SHA256 webhooks & /api/support          ┌─────────────────────────────┐
│      RiskRule_company       │ ──────────────────────────────────────────────────▶ │        CRM_RISKRULE         │
│  App Server (:3000)         │                                                     │  CRM Server (:4317)         │
│  Neon DB: public (37 tbls)  │ ◀────────────────────────────────────────────────── │  Neon DB: riskrule_crm      │
│  (Product users, trades,    │   1. REST Bridge (/api/admin/* via RISKRULE_API_URL) │  (57 tbls, role: crm_app)   │
│   billing, orgs, brokers)   │   2. Read-only SQL sync (SELECT via crm_core_ro)    │  (Staff, leads, tickets, HR)│
└─────────────────────────────┘                                                     └─────────────────────────────┘
```

### Rules Every Developer Must Follow
1. **Separate Databases & Roles:** CRM writes ONLY to its own `riskrule-crm` Neon database (`DATABASE_URL` as `crm_app`, schema `riskrule_crm`). Never point `DATABASE_URL` at `RiskRule_company`'s database or mix `riskrule_crm` tables into `RiskRule_company`.
2. **Read-Only Core Sync (`company-sync.mjs`):** CRM reads `RiskRule_company` product tables strictly via `RISKRULE_CORE_DATABASE_URL` using the read-only `crm_core_ro` Postgres role (`SELECT` on 9 `public` tables). `USER` accounts sync into CRM `customers`/`leads`; internal `ADMIN`/`SUPER_ADMIN` accounts are skipped from customer/lead pipelines.
3. **Real-Time Webhooks (`riskrule-webhook.mjs`):** `RiskRule_company` pushes user, broker, billing, payment, and `/api/support` ticket events to CRM, verified via shared `RISKRULE_WEBHOOK_SECRET`.
4. **Admin Actions & Support Replies (`riskrule-bridge.mjs`):** CRM pushes plan updates or in-app support replies back to `RiskRule_company` via `RISKRULE_API_URL` (authenticated with `RISKRULE_ADMIN_EMAIL` / `RISKRULE_ADMIN_PASSWORD`, falling back to email if no bridge session exists).
5. **Separate Secrets & AI Keys:** Keep CRM `GROQ_API_KEY` / `GEMINI_API_KEY` / session secrets independent from `RiskRule_company` `.env` so rate limits, quotas, and blast radius stay isolated.

---

## Local Setup & Commands

Use **Node.js 22+** (`24.15+` recommended). Copy `.env.example` to `.env` when configuring external services.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run dev
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local workspace with `--watch` + `--raw-public` on `http://127.0.0.1:4317` |
| `npm start` | Serves built production bundle (`dist/public`) on `http://127.0.0.1:4317` |
| `npm run build` | Builds hardened frontend bundle to `dist/public` (`0` sourcemaps) |
| `npm test` | Runs the full automated Node unit & integration suite (`101` tests) |
| `npm run test:e2e` | Runs the real headless Chrome CDP E2E suite across 6 viewports (`1920px`–`390px`) |
| `npm run benchmark` | Benchmarks `state()` latency and payload sizes |
| `npm run reset-owner-password` | Emergency CLI Owner password & lock recovery |

---

## Repository Structure

```text
├── server.mjs / api/index.mjs       # Native HTTP server & Vercel serverless entrypoint
├── store.mjs / migrations/          # Dual SQLite + PostgreSQL adapter & 001..014 SQL migrations
├── company-sync.mjs                 # Read-only sync from RiskRule_company (crm_core_ro -> riskrule_crm)
├── riskrule-bridge.mjs / webhook    # Admin REST bridge & signed HMAC-SHA256 webhook receiver
├── crm.mjs, tickets.mjs, hr.mjs     # Domain business logic (support, HR, owner, messaging, AI)
├── lib/                             # HTTP, TOTP 2FA, rate-limiting, uploads, comms
├── public/                          # Zero-bundler ESM SPA (views/, dialogs/, core/, lib/, styles.css)
├── scripts/                         # Chrome E2E, build, backup, benchmark, CLI tools
├── test/                            # Automated architecture, rendering, security & workflow tests
└── RISKRULE_CRM_MASTER_ARCHITECTURE.md
```

---

## Documentation

- **[DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md)** — Quickstart reference explaining how `CRM_RISKRULE` & `RiskRule_company` connect (DB boundaries, `crm_core_ro`, webhooks, bridge, and shared env contract).
- **[RISKRULE_CRM_MASTER_ARCHITECTURE.md](RISKRULE_CRM_MASTER_ARCHITECTURE.md)** — Master Frontend Audit, Cleanup Summary, PostgreSQL Schema, API Matrix, AI Architecture, INR Cost R&D & 12-Phase Backend Roadmap.
- **[ARCHITECTURE.md](ARCHITECTURE.md)** · **[DEPLOYMENT.md](DEPLOYMENT.md)** · **[PORTAL.md](PORTAL.md)** · **[CONTRIBUTING.md](CONTRIBUTING.md)**
