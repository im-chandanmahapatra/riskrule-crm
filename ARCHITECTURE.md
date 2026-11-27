# Architecture

A single Node.js process serves a browser app and a JSON API over one database (SQLite by default, PostgreSQL optionally). There are no build steps and no runtime dependencies except `pg` for PostgreSQL.

```
Browser (ES modules)                         Server (Node 24)                         Storage
────────────────────                         ────────────────                         ───────
app.js  ── fetch ──────────────────────────► server.mjs  routing, sessions, throttling
 views/    string builders                      ├─ lib/http.mjs        headers, gzip, ETag, static files
 dialogs/  forms → command()                    ├─ lib/rate-limit.mjs  sign-in throttles
 core/     state, api, dialog                   ├─ lib/logger.mjs      structured logs
 lib/      pure helpers                         ├─ crm.mjs             leads, deals, plots, staff (state + act)
                                                ├─ operations.mjs      rentals, tasks, targets
                                                ├─ validation.mjs      input parsing and rules
                                                ├─ portal.mjs / sync.mjs / whatsapp.mjs   integrations
                                                └─ store.mjs ───────────────────────► SQLite or PostgreSQL
                                                                                       migrations/*.sql
```

## Request flow

1. `server.mjs` rejects unknown hosts, sets security headers and a request id, and routes.
2. `GET /api/state` authenticates the session, answers `304` if the revision tag matches, otherwise runs `state()` in a read-only transaction and returns everything the signed-in person may see.
3. `POST /api/action` authenticates, then runs `act()` in one write transaction. `act()` dispatches on `action`, checks permissions and version numbers, writes, and appends to the audit log. Either everything commits or nothing does.
4. After a commit the server bumps a revision counter so the next poll sees a changed tag.

The browser holds one snapshot (`core/state.mjs`), renders pages from it, and re-fetches after each action. It polls every 30 seconds with `If-None-Match`; an unchanged workspace costs a session lookup and a 304.

## Server modules

| Module | Responsibility |
| --- | --- |
| `server.mjs` | HTTP routing, cookies and sessions, origin checks, sign-in throttling, graceful shutdown. No business rules. |
| `crm.mjs` | `state(q, userId)` builds the permitted snapshot. `act(q, userId, input)` applies sales, deals, plots, staff and import actions. |
| `operations.mjs` | The same pair for rentals, leases, receipts, tasks and targets. `act()` falls through to it. |
| `validation.mjs` | `str`, `date`, `email`, `price`, `checkVersion`, `today` and the `fail(message, status)` helper. |
| `store.mjs` | `openStore(location)` returns `{ tx, ping, backup, close }` for either database and applies migrations. `q(sql, ...args)` uses `?` placeholders and returns camelCase rows. |
| `lib/*` | Small reusable pieces with no knowledge of the CRM: HTTP helpers, rate limiter, logger, backup, demo seed. |

Rules the code follows:

- Every database access happens inside `db.tx(...)`. Writes are serialised (SQLite queue, PostgreSQL advisory lock), so a handler never sees a half-applied change.
- Errors that should reach the user are raised with `fail(message, status)`. Anything else becomes a generic 500 and is logged without request data.
- Records that two people can edit carry a `version`; the client sends the version it saw and a mismatch returns 409.

## Database and migrations

`migrations/NNN_name.sql` files run once, in order, and are recorded in `schema_migrations`. A fresh database runs them all; an existing one runs only the new ones.

- Never edit a migration that has been released. Add the next number.
- Keep statements idempotent (`IF NOT EXISTS`) and free of semicolons inside strings or comments, because files are split on `;`.
- SQLite and PostgreSQL share the same SQL, so stay within the common subset.

## Roles and permissions

| Role | Sees | Can do |
| --- | --- | --- |
| Owner | Everything, including private leads and the audit log | Everything, and delegates grants |
| Manager | Leads assigned to their team, their team's rentals and tasks | Assign shared leads; approve reservations with the `approve` grant |
| HR | Shared queue, their team's totals | Assign leads (`assign`), manage employees (`staff`) when granted |
| Employee | Leads and tasks assigned to them | Work their own records |

`publish` can be granted to any role. Permissions are enforced in `crm.mjs` and `operations.mjs`; the browser only hides controls (`lib/ui-model.mjs: permissions`) and is never trusted.

## Browser code

```
lib/      pure helpers: no DOM, no shared state          (imports: lib)
core/     state, api client, dialogs, DOM handles         (imports: lib, core)
views/    functions that return an HTML string per page   (imports: lib, core, views)
dialogs/  forms that open in the modal and submit actions (imports: lib, core, views, dialogs)
app.js    composition root: routing, chrome, events       (imports: everything)
```

`test/architecture.test.mjs` enforces these import rules, forbids cycles, and checks that every import resolves. Because views are plain functions over `core/state.mjs`, `test/ui-render.test.mjs` renders every page and opens every dialog in Node for each role.

State is read through live bindings (`import { data, permission } from "../core/state.mjs"`) and changed only through `set({ ... })`. Late-bound callbacks in `core/hooks.mjs` (`refresh`, `sessionExpired`) let dialogs call back into the shell without importing it.

All dynamic text goes through `safe()` (exported as `h`) before it enters HTML. The content security policy forbids inline scripts and styles, so there is no inline `style=` or `onclick=`.

## Extending

**Add a page**
1. Write `views/mypage.mjs` exporting a function that returns HTML.
2. Register it in `views/registry.mjs`, add its name to `navGroups` and `pageIntro` in `lib/constants.mjs`, and add an access rule to `accessiblePages()` in `core/state-selectors.mjs`.
3. Add header buttons for it in `pageActions()` in `app.js`.

**Add an action** (for example "archive a lead")
1. In `crm.mjs` or `operations.mjs`, add a `case "archiveLead":` that checks permission and version, writes, and calls `log(...)`.
2. Add a dialog in `dialogs/` that calls `saved("archiveLead", payload, "Lead archived.")` and register it in `dialogs/registry.mjs`.
3. Add a test in `test/workflows.test.mjs` covering success, permission denial and a stale version.

**Add a column or table**: create the next `migrations/NNN_*.sql`, then read it in `state()` if the browser needs it.

## Security controls

- Passwords: scrypt with a per-user salt, 12–256 characters, compared in constant time. Unknown emails verify against a decoy hash so timing does not reveal which accounts exist.
- Sessions: random 256-bit tokens stored only as SHA-256 digests, `HttpOnly`, `SameSite=Strict`, `Secure` over HTTPS, 12-hour lifetime, revoked on password change and deactivation.
- Throttling: failed sign-ins are limited per address (20 per 10 minutes) and per account (8 per 10 minutes) with `Retry-After`.
- Requests: JSON only, 1 MB limit, same-origin check on every write, host allow-list, request timeouts.
- Static files: resolved inside `public/`, dotfiles and unknown types refused.
- Headers: strict CSP (`default-src 'self'`, no inline script or style), `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP, and HSTS when `CRM_PUBLIC_ORIGIN` is HTTPS.
- Data: parameterised SQL only; CSV exports neutralise spreadsheet formulas; logs never contain bodies, cookies or personal data.
- Auditing: every state-changing action appends to `audit`.

## Performance and capacity

`npm run benchmark` seeds a synthetic workspace and times the snapshot (SQLite, in memory, 4 activities per lead):

| Leads | `state()` median | Payload | Gzipped |
| --- | --- | --- | --- |
| 1,000 | 37 ms | 1.3 MB | 0.14 MB |
| 5,000 | 187 ms | 6.4 MB | 0.70 MB |
| 20,000 | 860 ms | 25.6 MB | 2.8 MB |

What keeps this fast: indexed queries, memoised column-name conversion, one cached date formatter, gzip, and conditional polling. Comfortable range today is about **5,000 leads**. The limit is design, not hardware: the browser receives the whole permitted workspace.

**Scaling path.** When a workspace outgrows that, move lists to the server: add `GET /api/leads?search=&stage=&sort=&page=` backed by the indexes in `migrations/002`, return aggregate counts for the overview and reports, and load activities per client on demand. The view and dialog structure above means only `state()` consumers (`views/`) and `core/state.mjs` change.

**One process per database.** The revision counter that powers 304 responses lives in the server process. On Vercel (`VERCEL=1`) or with `CRM_MULTI_INSTANCE=1`, several processes share the database, so the snapshot tag becomes a hash of the snapshot instead: polls still get a 304 when nothing changed, and never miss a change made through another instance.

**Loading path (browser).** `index.html` paints a workspace-shaped skeleton with no script, lists every module as `modulepreload` so they download in parallel, and loads `core/boot.mjs` first, which starts `GET /api/state` while the rest of the code downloads. A signed-in visit costs one API request. Requests the person waits on show a thin progress bar after 150 ms and a "slow connection" note after 5 s; reads time out after 25 s with a clear message. `test/architecture.test.mjs` fails if a module is missing from the preload list or the skeleton in `index.html` drifts from `skeletonShell()`.

**Vercel.** `vercel.json` pins the function to `bom1` (Mumbai) next to the Supabase database in `ap-south-1`; every query is a network round trip, so the function and database must share a region. Change both together. Static files get the same security headers as the API. Each PostgreSQL transaction opens with one round trip (`BEGIN`, lock and `search_path` together) and `/api/state` identifies the user and builds the snapshot in one transaction.

## Testing

`npm test` runs everything with the built-in runner and needs no services.

| File | Covers |
| --- | --- |
| `workflows.test.mjs`, `persistence.test.mjs` | Business rules, permissions, concurrency, offboarding |
| `server.test.mjs`, `hardening.test.mjs`, `performance.test.mjs` | HTTP behaviour, headers, throttling, caching, migrations, backups |
| `portal.test.mjs`, `sync.test.mjs`, `whatsapp.test.mjs` | Integrations |
| `ui-render.test.mjs`, `clients-ui.test.mjs` | Every page and dialog per role, helpers |
| `architecture.test.mjs` | Layering, cycles, syntax of every file |

When a test is added for a bug, confirm it fails without the fix.
