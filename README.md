# Real estate CRM

This release supports one business and one owner per database. It covers land sales, rental units, rent collection, maintenance, staff assignments, and targets. Employees work assigned leads and tasks. Managers see their team's work. The owner controls private leads and can delegate shared lead assignment, employee administration, reservation approval, and listing publication.

## Run locally

Use Node.js 24.15 or newer. In PowerShell, start the persistent workspace with these commands.

```powershell
cd D:\CRM\app
npm.cmd ci
npm.cmd test
npm.cmd start
```

Open [the owner workspace](http://127.0.0.1:4317/) on the server computer. On first use, enter the owner's name, email, and password. Leave the fictional sample records option unchecked for an empty workspace. Use **Team → Add employee** to create staff accounts. Staff use the email and password their administrator sets.

To explore a separate sample workspace, run the following command in a second PowerShell window in the same directory.

```powershell
npm.cmd run demo
```

Open [the sample CRM](http://127.0.0.1:4318/demo). Its fictional data resets whenever the demo process restarts.

| Command | What it does |
| --- | --- |
| `npm start` | Runs the workspace |
| `npm run dev` | Runs the workspace and restarts when files change |
| `npm run demo` | Runs the sample workspace |
| `npm test` | Runs all tests (no services needed) |
| `npm run test:coverage` | Runs tests with a coverage report |
| `npm run backup` | Writes a verified backup of the SQLite database |
| `npm run benchmark` | Times the workspace snapshot with a large synthetic dataset |

Developers: see [ARCHITECTURE.md](ARCHITECTURE.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## Data and configuration

The persistent workspace defaults to `data/crm.sqlite`. `CRM_DATABASE_FILE` can point to a different SQLite file. Copy `.env.example` to `.env` to see every setting.

**Backups.** `npm run backup` writes a consistent, integrity-checked copy to `backups/crm-YYYYMMDD-HHMMSS.sqlite` while the server keeps running, and keeps the newest 14 (`npm run backup -- --keep 30 --dir D:\Backups`). Schedule it daily with Windows Task Scheduler. To restore, stop the server and replace `data/crm.sqlite` with a backup file. PostgreSQL deployments use the provider's managed backups.

**Upgrades.** The database schema is versioned in `migrations/`. Starting a newer version applies any new migrations automatically and records them; take a backup first.

For a Supabase PostgreSQL deployment, configure `DATABASE_URL` in the server environment or in a local `.env` file. Use a TLS-verified direct or session-pooler connection and a dedicated database role with permission to create and manage the private `land_crm` schema. Keep that schema out of the public Data API. Role and record access are checked by the CRM server. Staff accounts use the CRM's own password and session tables.

Changing the database connection selects a different workspace. Transferring existing records requires a separate data migration. Bootstrap the intended database locally before exposing the server through an HTTPS reverse proxy. Set `CRM_PUBLIC_ORIGIN` to the exact HTTPS origin and configure `HOST` and `PORT` for the host environment. Preserve the original Host header at the proxy. The first-owner setup requires loopback access. The default business time zone is Asia/Kolkata.

## Operations and security

- **Health.** `GET /api/health` returns `{"status":"ok"}` with the version and applied migrations, or 503 when the database is unreachable. Point your uptime monitor at it.
- **Logs.** The server writes one JSON line per request (method, path, status, milliseconds, request id) and never records request bodies, cookies or personal data. Each response carries an `X-Request-Id` to match a user's report to a log line. `CRM_LOG_LEVEL` sets the verbosity.
- **Shutdown.** Stopping the process (Ctrl+C or a service stop) finishes in-flight requests and closes the database cleanly.
- **Sign-in protection.** Failed attempts are limited per address and per account, so one person's mistakes or an attack on one account do not lock out everyone else. Behind a reverse proxy that overwrites `X-Forwarded-For`, set `CRM_TRUST_PROXY=1` so limits apply to the real client address.
- **Hardening.** Strict content security policy, `HttpOnly` same-site session cookies, HSTS and `Secure` cookies when `CRM_PUBLIC_ORIGIN` is HTTPS, same-origin checks on every change, and file access limited to the `public` folder. See [ARCHITECTURE.md](ARCHITECTURE.md#security-controls) for the full list.
- **Capacity.** The workspace stays fast to about 5,000 clients (snapshot about 190 ms, 0.7 MB compressed); measure your own data with `npm run benchmark`. Beyond that, lists should move to server-side paging; the plan is in [ARCHITECTURE.md](ARCHITECTURE.md#performance-and-capacity). Run one server process per database.

## Portal and launch scope

The portal connector runs once per minute when configured. It imports website submissions, deduplicates by source ID, and delivers approved price and availability changes. The owner can also run reconciliation from Plot Inventory. Connect a staging portal first and verify one enquiry and one mapped listing before enabling live publishing. See [portal setup and field mapping](PORTAL.md).

## Daily workflows

- Everyone can change their own password from the key icon beside their name. Changing it signs out every session for that account.
- Start on **Overview**. The owner can add staff and inventory, review due work, and see who assigned each lead or task.
- The owner can import clients from CSV with the columns name, phone or email, and optionally source, sourceId, plotCode, nextAction, due and interest. A plot code must match an existing plot.
- Use **Lead Queue** for unassigned enquiries and **Clients** for contact details, conversation history, next actions, and site visits. A contact with an international phone number has a link to open WhatsApp. Staff can record the outcome in the activity history.
- Keyboard: press `/` to find a client, `n` to add one and `?` to list shortcuts. Click a column heading in **Clients** to sort (ascending, descending, then back to the default order). A skip link at the top of every page jumps to the content.
- Use the **Find a client** search in the top bar from any page. **Clients** pages through 20 records at a time, shows each deal's stage as a step tracker, and lists the latest activity beside the record. Owners and managers can export the filtered client list as CSV.
- Use **Land Deals** to request and approve a plot reservation. Declining, withdrawing or releasing a reservation returns the deal to **Qualified**. Confirmation records the agreed sale amount, date, and credited staff member. **Reports** shows conversion by source and the recorded sales ledger. Older sales without an agreed amount still count toward conversion. The sales ledger can be exported as CSV.
- Use **Tasks** for work with an assignee, due date, and completion status. **Targets** tracks calls, follow-ups, site visits, and confirmed sales by person and calendar month. The owner can set targets across teams. Managers and HR staff with the staff-management grant can set them for their own team.
- Use **Rentals** to add each rentable unit and its managing team, create or renew a lease, record full or partial rent receipts, and assign maintenance. Employees see their maintenance work in Tasks. Tenant contacts and rent ledgers are available to the owner and the unit's team managers. Version checks protect concurrent edits.
- Each lease uses a fixed monthly rent due on its start-day anniversary, capped at month-end for shorter months. Each instalment falling within the inclusive lease term is charged in full. A receipt reversal keeps the original amount and correction reason in the ledger and restores the balance.

## WhatsApp Business intake

Set `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, and `WHATSAPP_PHONE_NUMBER_ID` in the server's secret store. Configure the WhatsApp Business **messages** subscription for the HTTPS callback `/webhooks/whatsapp`. The server answers the verification challenge and checks the signature and receiving phone ID before accepting a message. Retried message IDs are deduplicated. New conversations enter the shared queue. Further messages from that sender attach to their open WhatsApp enquiry. Non-text messages record their type or available caption. Staff reply through WhatsApp. [Meta webhook setup](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)

Verify production database access, portal mappings, and an inbound test message against your own staging accounts before launch. Accounts and sessions use this application's local authentication. MFA and automatic outbound WhatsApp delivery are outside this build.
