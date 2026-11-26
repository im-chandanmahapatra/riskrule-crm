# Contributing

Read [ARCHITECTURE.md](ARCHITECTURE.md) first; it explains the layers and shows how to add a page, an action or a migration.

## Setup

```powershell
cd D:\CRM\app
npm.cmd ci
npm.cmd test
npm.cmd run demo      # sample workspace at http://127.0.0.1:4318/demo
npm.cmd run dev       # real workspace with automatic restart
```

Node.js 24.15 or newer. Copy `.env.example` to `.env` for local settings. Do not commit `.env`, `data/` or `backups/`.

## Workflow

1. Write the failing test first when fixing a bug, and check it fails for the right reason.
2. Make the change in the smallest layer that owns it (see the table in ARCHITECTURE.md).
3. Run `npm test`. It checks behaviour, layering and syntax; a failure names the file.
4. For a visible change, open the demo and try it at phone width (375 px) and desktop width.
5. Update the README or ARCHITECTURE.md if behaviour, configuration or structure changed.

## Conventions

- **Server errors** that users should see use `fail("Plain sentence.", status)`. Do not return stack traces or database messages.
- **Writes** go through `act()` or `changeOperation()` inside one transaction, check `requireAccess(...)` and `checkVersion(...)`, and call `log(...)` for the audit trail.
- **SQL** uses `?` placeholders only. Never build SQL by concatenating input.
- **Migrations** are append-only. See ARCHITECTURE.md before adding one.
- **Browser HTML** is built from strings. Wrap every dynamic value in `h(...)`. Do not add inline `style=`, `onclick=` or inline scripts; the content security policy blocks them.
- **Imports** follow the layer rules. If `architecture.test.mjs` fails, the dependency points the wrong way; move the shared code down a layer instead of weakening the rule.
- **Copy** is short, plain and specific. Say what happened and what to do next.
- **Accessibility**: every control has a visible label or `aria-label`, focus is visible, and anything clickable is a `button` or `a`.

## Logging and data

Log events with `logger.info("message", { id, status })`. Never log request bodies, passwords, tokens, cookies, phone numbers or emails.

## Releases

Bump `version` in `package.json`, run `npm test` and `npm run benchmark`, take a backup with `npm run backup`, deploy, then check `GET /api/health`.
