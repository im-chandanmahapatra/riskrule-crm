# Existing CRM audit
Research date: 2026-12-04 (Asia/Kolkata). Status: source inspection, not a deployed-system certification.

## Objective and evidence boundary
Determine integration points before selecting OREO architecture. Inspected the working tree, including untracked modules; it contains substantial pre-existing changes. No application startup, dependencies, migrations, credentials, production endpoints or database contents were used. Starting this app is not read-only: openStore automatically applies migrations. Existing tests and benchmark were inspected, not executed for that reason. No applicable AGENTS.md was found in the repository search.

## Verified architecture
| Area | Evidence in repository | Finding |
|---|---|---|
| Runtime | package.json | Node >=24.15; ES modules; application version 1.1.0; pg 8.23.1 is sole declared dependency |
| Frontend | public/app.js; public/core/state.mjs; public/views/registry.mjs | Native DOM/template rendering, centralized module state and role-specific views; no React, Next.js, bundler or Three.js |
| Backend | server.mjs; api/index.mjs; vercel.json | Node HTTP application; serverless adapter; Vercel configuration uses bom1; deployed topology unverified |
| Persistence | store.mjs | node:sqlite locally; pg Pool for PostgreSQL; private riskrule_crm schema default; camelCase result mapping |
| Migrations | migrations/001_initial.sql through 012_hr_rules_ai_and_storage.sql | Twelve numbered migration files; automatic startup migration runner; separate supabase-rls.sql not included in numbered runner |
| Authentication | crm.mjs hashPassword/checkPassword; server.mjs identify/signIn | Custom staff/session authentication, scrypt hashes, digest-based session lookup, cookie protection; not Supabase Auth |
| Roles | migrations/001_initial.sql; validation.mjs | Owner, Manager, HR, Employee; domain checks and grants; one Owner index |
| AI | assistant.mjs runAskRiskRuleEngine | Optional GEMINI_API_KEY / gemini-2.5-flash; keyword KB fallback; no Groq implementation |
| Live updates | lib/events.mjs; public/app.js | In-process SSE revision broadcasts; conditional refresh/polling fallback; not durable domain-event delivery |
| Styling | public/styles.css | Cobalt #0645C0, neutral #F4F5F7, white surfaces, sky sidebar, light/dark; Inter, Space Grotesk, JetBrains Mono local fonts |

## Implemented in code versus missing
| Domain | Implemented code/schema | OREO gap |
|---|---|---|
| Employee | tasks, leads and follow-ups; support_tickets/ticket_messages; employee_requests; attendance_logs; public/views/employee.mjs | Unified briefing, conversational scoped queries, reliable timed reminders |
| HR | hr.mjs; leave_balances, onboarding_items, employee_documents, recognitions | Natural-language access; no verified interview-calendar/training programme system |
| Owner | owner.mjs; revenue/subscription/affiliate and workload views | Authorized conversational metric definitions and provenance |
| Customers | customers.mjs; customers, customer_merges, leads; Customer 360 | Field-minimized tool projection with current access recheck |
| Knowledge | kb_articles; weighted English keyword matching; top three sources | Publishing/review metadata, role boundaries, Hindi retrieval |
| Assistant | assistant_messages; clear history; usage request cap; reply templates | Conversation grouping, real usage metering, streaming, controlled tools |
| Notifications | notifications and notification_reads; notes.mjs | Due-time queue, dedupe keys, durable replay, cross-tab arbitration |
| Communication | messaging.mjs; conversations, conversation_members, team_messages, announcements | Do not repurpose team conversations as private AI history |
| Personal records | personal_notes, revisions, confidential_complaints | Exclude from AI by default; not implicit companion memory |
| Security | origin checks, auth rate limits, optional TOTP, upload controls | Complete actor-bound RLS and dedicated database runtime role verification |

These are repository implementations, not evidence that migrations are applied or features are deployed. Customer satisfaction has no verified survey dataset. Do not infer it from ticket resolution or sentiment. Seed KB articles contain detailed product claims and prices; their presence in code does not establish business-policy truth.

## Integration risks and findings
1. **Write lock during inference:** server.mjs /api/assistant/ask wraps changeAssistant in db.tx; assistant.mjs awaits the external provider inside it. store.mjs acquires a global PostgreSQL advisory write lock or serializes SQLite transactions. A slow model can block other CRM writes. Proposed fix: short authorize/reserve transaction, provider outside transaction, short reauthorize/persist transaction.
2. **RLS is incomplete and fail-open:** supabase-rls.sql covers four personal-data tables and permits missing/empty app.current_user_id. store.mjs supports actor settings but the assistant route does not pass actor. Runtime DB role ownership/BYPASSRLS is unknown. SQL predicates currently matter; these policies are not proof of database isolation.
3. **Renderer remount hazard:** public/app.js render replaces root.innerHTML. A canvas inside that root would be destroyed on routine rendering. Mount companion as an authenticated sibling with its own lifecycle.
4. **Knowledge overexposure risk:** assistantState fetches all KB articles; schema has no document ACL. Future restricted HR content cannot be placed there without both retrieval and state-endpoint filtering.
5. **History correctness:** assistantState selects ascending history LIMIT 60, returning oldest rather than latest after enough messages.
6. **Usage estimates incomplete:** current input token estimate uses question length/4 and ignores injected context; not billing-grade.
7. **Broadcast confidentiality:** event bus stores user IDs but broadcast sends to every subscriber. Keep existing payload limited to invalidation; do not append private ticket/HR content.
8. **Voice currently blocked:** vercel.json Permissions-Policy sets microphone=(); inspect corresponding lib/http.mjs at implementation. CSP self-only requires locally hosted assets/decoders and an explicit media/worker review.
9. **Compatibility constraint:** migrations use portable text dates/IDs. PostgreSQL-only functions/RLS need a separate reviewed path; runner splits SQL on semicolons and is unsuitable for arbitrary procedural function bodies.
10. **Scaling risk:** per-instance events and one global advisory lock are not durable distributed queues.

## Alternatives and recommendation
| Option | Benefit | Cost / decision |
|---|---|---|
| Add native JS companion to present app | Preserves rendering, auth, deployment and tests | Recommended; isolate lifecycle and APIs |
| React/R3F island | Declarative graphics ecosystem | Adds React solely for one feature; unnecessary now |
| Rewrite CRM to React | Broader UI restructuring | Outside scope; reject |

## Reusable infrastructure
Reuse validation.mjs, domain visibility checks (tickets.mjs ticketVisible; customers.mjs visible-customer scope), notifications, audit, ai_usage_logs, theme tokens, icons, dialogs and frontend services. Reuse logic only after verifying projection/authorization; never give the model the full /api/state snapshot.

## Dependencies, open questions and acceptance
Owner must establish deployed commit/schema, actual DB role, PostgreSQL version, hosting plan, browser fleet and policy approver. Confirm whether HR's current broad customer access is intended. Acceptance: Phase 0 records those facts; cross-role tests and no-lock inference regression pass before AI launch. Performance observations are source-level hypotheses except file sizes in [12](12-PERFORMANCE-AND-OPTIMIZATION.md).

## Official references
Accessed 2026-12-04: [Node SQLite](https://nodejs.org/api/sqlite.html) is a follow-up compatibility reference; runtime not exercised. [PostgreSQL RLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) explains owner/bypass behavior. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) informs proposed hardening, not evidence of deployment.

