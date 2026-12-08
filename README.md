# RiskRule CRM (`riskrulecrm`)

Full-stack internal Customer Support, HR Operations, Manager Supervision, and Executive SaaS CRM built for **[www.riskrule.in](https://www.riskrule.in)**.

Zero-bundler ES modules on Node.js 22+/24+, SQLite (`node:sqlite`) for local development/CI and **Supabase PostgreSQL** (`riskrule_crm` private schema via `pg@8.23.1`) for production, strict `Content-Security-Policy: default-src 'self'`, and role-tailored workspaces for **Employee**, **HR**, **Manager**, and **Owner**.

---

## Current Development Status

- **Frontend & Design System:** Complete (`Cobalt Blue #0645C0`, `Soft Sky-Blue #E8F2FF` sidebar, `Obsidian Graphite` dark mode, official RR brand logo, `6`-viewport Chrome E2E verified).
- **Backend Architecture & Next Phase:** Blueprinted in [RISKRULE_CRM_MASTER_ARCHITECTURE.md](RISKRULE_CRM_MASTER_ARCHITECTURE.md) (Supabase PostgreSQL migration, permanent `RR-C-XXXX` `customers` table, `personal_notes`, `confidential_complaints`, `gemini-2.5-flash` RAG, and scoped `/api/bootstrap` + `/api/dashboard` endpoints).

---

## Local Setup & Commands

Use **Node.js 22+** (`24.15+` recommended). Copy `.env.example` to `.env` when configuring external services.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd start
```

| Command | Purpose |
| --- | --- |
| `npm start` | Persistent workspace on `http://127.0.0.1:4317` (`data/crm.sqlite`) |
| `npm run dev` | Persistent workspace with `--watch` auto-restart |
| `npm run demo` | Isolated in-memory demo with 1-click **Dev Role Selector** on `http://127.0.0.1:4318/demo` |
| `npm test` | Runs the full `80`-test Node unit & integration suite |
| `npm run test:e2e` | Runs the real headless Chrome CDP E2E suite across 6 viewports (`1920px`–`390px`) |
| `npm run benchmark` | Benchmarks `state()` latency and payload sizes |
| `npm run reset-owner-password` | Emergency CLI Owner password & lock recovery |

---

## Repository Structure

```text
├── server.mjs / api/index.mjs   # Native HTTP server & Vercel serverless entrypoint
├── store.mjs / migrations/      # Dual SQLite + PostgreSQL adapter & 001..009 SQL migrations
├── crm.mjs, tickets.mjs, hr.mjs # Domain business logic (support, HR, owner, messaging, AI)
├── lib/                         # HTTP, TOTP 2FA, rate-limiting, uploads, comms, demo seeder
├── public/                      # Zero-bundler ESM SPA (views/, dialogs/, core/, lib/, styles.css)
├── scripts/                     # Chrome E2E, screenshot capture, backup, benchmark, CLI tools
├── test/                        # 80 automated architecture, rendering, security & workflow tests
└── RISKRULE_CRM_MASTER_ARCHITECTURE.md
```

---

## Documentation

- **[RISKRULE_CRM_MASTER_ARCHITECTURE.md](RISKRULE_CRM_MASTER_ARCHITECTURE.md)** — Master Frontend Audit, Cleanup Summary, Supabase Schema, API Matrix, AI Architecture, INR Cost R&D & 12-Phase Backend Roadmap.
- **[ARCHITECTURE.md](ARCHITECTURE.md)** · **[DEPLOYMENT.md](DEPLOYMENT.md)** · **[PORTAL.md](PORTAL.md)** · **[CONTRIBUTING.md](CONTRIBUTING.md)**
