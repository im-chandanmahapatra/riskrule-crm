# OREO local operations and rollback

Status: local prototype; not approved for production. Updated 2026-12-04.

V2 update (2026-12-05): use `npm run demo:oreo` for the isolated local demo with the securely configured Groq key and Character Studio. Voice is now always advertised disabled for this iteration; the earlier voice experiment below is preserved as historical context. Live model/authentication, frontend streaming and scoped tools have now been tested with demo data; see 18-OREO-V2-VISUAL-AND-AI-REPORT.md for results, real quota failures and corrected retests. Context now uses up to eight recent messages. Do not infer production readiness from these local tests.

## Run and validate

Use the repository's supported Node >=24.15 runtime. This implementation was exercised on the available Node 22.19.0, so supported-runtime verification remains pending.

`npm run demo` starts the isolated demo; no provider key is required. `npm test` runs CRM regression tests. `npm run test:oreo` exercises companion contracts, roles, stream parsing and SQLite persistence. `npm run test:oreo-browser` launches isolated headless Chrome/Edge and writes evidence under output/playwright. `npm run build:oreo` regenerates the original prototype GLB and pinned local Three.js modules.

For ordinary local configuration, enable OREO_ENABLED=1. OREO_3D_ENABLED=0 keeps the text companion and fallback. OREO_AI_ENABLED=0 forces deterministic local answers, even if a provider key exists. OREO_VOICE_ENABLED defaults off. If deliberately enabled, read-aloud only selects a browser voice marked localService; microphone capture and external speech services are not implemented.

For a live Groq test, the owner must install GROQ_API_KEY securely in the server environment and enable OREO_AI_ENABLED=1. Do not send the key in chat. No live inference was performed during these tests. The only allowed model is openai/gpt-oss-20b; another model requires a tested tool contract and revised cost reservation before expanding the allowlist. The current [Groq model listing](https://console.groq.com/docs/models) confirms the model and $0.17/$0.36 per-million input/output rates (checked 2026-12-04). Account entitlement and actual streaming/tool behavior still require a live test.

## Database preparation — staging first

Migration 013 adds companion preferences, turn conversations, usage ledger, budget buckets, reminder scaffolding, KB approval/audience/version, message linkage and notification deduplication. No reminder scheduler is shipped in this increment. Existing KB articles default to draft; Oreo retrieval requires approved articles. The legacy Ask AI route retains deterministic all-staff KB compatibility.

PostgreSQL production/serverless startup no longer applies migrations by default. Use separate approved migration credentials; keep CRM_AUTO_MIGRATE=0 on runtime servers. Explicit CRM_AUTO_MIGRATE=1 is a migration operator opt-in and must not be used to bypass the production approval boundary. Local SQLite retains its existing automatic migration behavior.

Before production, apply and test the portable migration and migrations/postgres/013_oreo_rls.sql on an isolated staging database. The latter targets riskrule_crm; review the search_path if using another schema. It replaces historical missing-actor policies, enables and forces RLS, and grants no roles. Do not rerun the old permissive supabase-rls.sql afterward.

Use a restricted application role that owns no protected tables, has neither superuser nor BYPASSRLS, and cannot assume a privileged role. Review existing grants and every additional policy: permissive PostgreSQL policies combine with OR, so an unexpected policy can defeat intended isolation. The runtime checks flags/role properties but is not a complete policy audit.

Required staging checks: absent actor sees no protected rows; Employee/HR/Owner cross-user reads and writes; confidential complaint recipient scopes; notification delivery; actor settings disappear after transaction/pool reuse; authentication and bootstrap still work; revoked sessions cannot invoke tools or persist an answer; reservations serialize under contention. SQLite tests do not establish PostgreSQL RLS correctness. No PostgreSQL migration was applied in this task.

## Retention and usage

Each completed nonsensitive turn currently creates a conversation record. Six recent messages enter model context; history displays the newest 40. Tool-derived ticket/HR/business answers are not saved. Thirty-day retention is enforced on reads and expired rows are cleaned during that user's next request; no background retention worker exists yet. Delete History also invalidates in-flight persistence through the preferences version.

Requests have a unique per-user identifier, one active inference per user, a default 60 daily requests, and shared day/month cost buckets. Reserve $0.03 before provider work; settle successful calls against validated token usage. Failed or interrupted calls retain the reservation conservatively, so the ledger is a spending ceiling rather than an invoice. No automatic retry after visible response streaming. Global queue admission and complete billing reconciliation remain pending.

Provider calls occur after context transactions close. Tools run in separate freshly authenticated transactions. The browser never receives the key. Model output is rendered as text. Only fixed read tools and navigation suggestions exist; no SQL execution, auto-send or autonomous business mutation.

## Rollback

Set OREO_ENABLED=0 to disable companion routes and mounting. Set OREO_AI_ENABLED=0 to stop provider calls while retaining local assistance, or OREO_3D_ENABLED=0 to isolate renderer problems. Redeploy only through the separately approved deployment process.

Keep additive tables and user preferences during a rollback. Do not drop tables, erase usage records or restore permissive RLS to make old application code work. Revert only against a reviewed checkpoint compatible with the migrated schema. Take and restore a staging backup before considering any production migration. Repository changes predating this work must be preserved; a blanket git reset is inappropriate.
