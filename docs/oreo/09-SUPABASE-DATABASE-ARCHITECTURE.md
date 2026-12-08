# Database architecture
Research date: 2026-12-04. Design only; no SQL migration created or executed.

## Objective and current schema findings
Preserve custom staff IDs, sessions and riskrule_crm schema. Do not assume auth.users or auth.uid(). Existing data: assistant_messages, kb_articles, notifications, notification_reads, ai_usage_logs, audit, tasks, support_tickets, customers, employee_requests. conversations/team_messages are human messaging, not AI history. Source migrations use text identifiers and ISO text dates to support SQLite and PostgreSQL.

## Candidate decisions
| Candidate | Decision / reason |
|---|---|
| companion_preferences | New P0: per-user validated settings |
| companion_conversations | New P0: grouping and retention; human conversations cannot safely substitute |
| companion_messages | Reject duplicate table; extend assistant_messages |
| companion_memories | New only P2 after explicit consent |
| companion_reminders | New P1; tasks do not model personal timed delivery |
| companion_events | New P1 durable outbox, not duplicate activity history |
| companion_notifications | Reject; extend notifications |
| companion_tool_executions | New P0 before writes; confirmations/idempotency and request usage ledger |
| companion_usage_metrics | Reject; extend ai_usage_logs aggregation from ledger |
| companion_feedback | Defer; minimal approved feedback in tool ledger/aggregate, no free-text surveillance |
| companion_audit_logs | Reject; reuse audit for business mutations, tool ledger for execution metadata |

## Proposed physical schema contract
Portable schema uses text UUIDs, normalized UTC ISO timestamps, integer booleans and JSON serialized to text with application schema validation. PostgreSQL companion indexes may use native features separately; if owner prefers native timestamptz/jsonb, add dialect adapters first. All IDs generated server-side. Below fields are complete initial minimums, not claims of existing columns.

| Table | Columns and constraints | Indexes / relationships / retention |
|---|---|---|
| companion_preferences (P0) | user_id text PK FK staff(id); settings text NOT NULL default '{}'; version integer >=1; updated_at text NOT NULL | One row/user; settings <=8 KB, approved keys only; delete with staff account; no role override |
| companion_conversations (P0) | id text PK; user_id text NOT NULL FK staff; title text <=120; summary text default ''; summary_source_version text default ''; created_at,updated_at,expires_at text NOT NULL; version integer >=1 | (user_id,updated_at,id), (expires_at); UNIQUE(id,user_id) for composite child ownership; default 30-day expiry |
| assistant_messages (existing, extend P0) | Preserve id,user_id,role,body,sources,ticket_id,draft_reply,engine,created_at; add conversation_id text nullable for backfill, request_id text, status text enum[pending,complete,failed,cancelled], model text, prompt_version text | Composite FK(conversation_id,user_id) to conversations(id,user_id); UNIQUE(user_id,request_id,role) where request_id nonnull; (conversation_id,created_at,id); body capped 16 KB; cascade conversation deletion; 30 days |
| companion_tool_executions (P0) | id text PK; user_id text FK staff; conversation_id text nullable; request_id text; tool_name text; args_digest text; proposal text default ''; confirmation_digest text default ''; expires_at text; expected_version integer; state text enum[reserved,proposed,confirmed,running,succeeded,failed,cancelled]; result_ref text default ''; reserved_tokens integer >=0; input_tokens,output_tokens integer >=0; estimated_cost_microusd integer >=0; model text; prompt_version text; attempts integer >=0; created_at,updated_at text | UNIQUE(user_id,request_id,tool_name); (user_id,created_at); (state,expires_at); conversation FK with SET NULL on deletion; proposal holds minimal bounded confirmed fields, no secrets; prompt/body never stored here; reads 30 days, writes 180 days |
| companion_reminders (P1) | id text PK; user_id text FK staff; title text <=200; due_at text; timezone text; local_intent text <=100; entity_type text enum[none,task,ticket,customer]; entity_id text nullable; status text enum[pending,delivered,cancelled]; version integer >=1; request_id text; created_at,updated_at text | UNIQUE(user_id,request_id); (status,due_at,id); (user_id,due_at); polymorphic entity requires server validation, no pretend FK; delivered/cancelled delete after 90 days |
| companion_events (P1) | id text PK; user_id text FK staff; event_type text; entity_type text; entity_id text; entity_version integer; dedupe_key text UNIQUE; payload text <=2 KB; status text enum[pending,leased,delivered,dead]; available_at,lease_until,created_at text; attempts integer>=0; error_code text default '' | (status,available_at,id), (lease_until); no private message bodies; delivered 7 days, dead 30 days; user deletion cascades |
| notifications (existing, extend P1) | Preserve existing columns; add event_key text nullable UNIQUE; expires_at text nullable; delivered_at text nullable | Existing user/read/time index reused; (expires_at); own user FK; 90-day retention, important unread items policy reviewed |
| ai_usage_logs (existing, extend P0) | Preserve user/day requests/input/output; add reserved_tokens integer>=0, estimated_cost_microusd integer>=0, failures integer>=0 | Existing UNIQUE(user_id,day); retain 90 days of per-user aggregate; account budgets also checked transactionally from ledger |
| companion_memories (P2) | id text PK; user_id text FK staff; content text <=500; approved_at text NOT NULL; source_message_id text nullable; expires_at,created_at,updated_at text; version integer>=1 | (user_id,expires_at); source message SET NULL; max 20/user; default 90-day reconfirmation; delete immediately on request |
| kb_articles (existing, extend P0) | Add publication_status text enum[draft,approved,retired]; audience text enum[all_staff,hr_owner,owner]; version integer>=1; reviewed_by text nullable FK staff; reviewed_at text; effective_at text | (publication_status,audience,updated_at); slug unique reused; do not auto-approve existing seed text |

Tool ledger must distinguish multiple calls of same tool in a turn: request_id is a server-generated execution request ID derived from parent message ID + call ordinal; retry reuses it. Store parent message ID in bounded proposal metadata if necessary. Entire message usage reservation can use reserved tool_name='inference'; settlement aggregates actual usage without double counting. Reconcile abandoned reservations after deadline, preserving charges for provider work already incurred.

## RLS and permission design
For user-owned preferences/conversations/messages/reminders/memories/notifications: actor must be nonempty and row.user_id equals transaction actor for SELECT/INSERT/UPDATE/DELETE; WITH CHECK prevents reparenting. Owner/HR do not inherit access to another user's private companion chats. Messages additionally require conversation ownership. Tool ledger users can read only safe own result projection through API; only runtime executor can create/transition state. Events are worker-only writes and minimal own notification projection, not client-readable raw queue. Usage logs own summaries; Owner gets an approved aggregate view, not conversation content. KB read policy filters approved audience; publishing restricted to approved existing administration role.

The current policy's missing-actor allow clauses must not be copied. Runtime DB role must not own tables or have BYPASSRLS; separate migration owner, minimum grants, schema not exposed to browser Data API. SET LOCAL actor is trusted only because the server controls connection/query code; it is not a defense against compromised server credentials. Authenticate sessions through a narrowly scoped lookup before opening actor-bound business transaction. Worker identity gets narrowly scoped queue permissions, not a universal missing-actor bypass. Test pooled connection reuse between users.

SQLite has no PostgreSQL RLS: maintain explicit predicates and use disposable PostgreSQL for isolation tests. FORCE ROW LEVEL SECURITY may help owner behavior but cannot constrain superusers/BYPASSRLS; actual connection role must be inspected.

## ER diagram
~~~mermaid
erDiagram
 staff ||--o| companion_preferences : owns
 staff ||--o{ companion_conversations : owns
 companion_conversations ||--o{ assistant_messages : contains
 staff ||--o{ companion_reminders : schedules
 staff ||--o{ companion_events : receives
 companion_events o|--o| notifications : materializes
 staff ||--o{ companion_tool_executions : authorizes
 companion_conversations o|--o{ companion_tool_executions : relates
 staff ||--o{ ai_usage_logs : meters
 staff ||--o{ companion_memories : approves
 kb_articles }o--o{ assistant_messages : cited_by_id
~~~
Citation/event relationships may be logical references rather than physical FK; preserve source version and handle deleted sources without exposing stale content.

## Migration strategy and growth
After owner approval: reconcile next available migration number (013 only if still free); backup and restore drill; add tables/nullable columns; backfill existing assistant messages into per-user legacy conversations in bounded batches; validate counts/ownership; add constraints/indexes; switch feature flag. Existing portable runner splits on semicolons, so RLS/functions/cron require separate reviewed PostgreSQL migration path. Do not put procedural bodies into that runner. Prefer additive rollback: disable feature and preserve new data, not destructive down migrations. Retention cleanup runs bounded batches with deleted-account cascade reviewed against legacy FKs.

Storage estimate: normal 20 turns/user/day ×22 days ×2 messages ×2 KB ≈1.76 MB/user/month before indexes/TOAST/metadata; reserve 2–3x, so 500 users ~1.8–2.6 GB for 30-day history plus events/ledger. Heavy 100 turns ~8.8 MB/user/month raw, 500 users ~4.4 GB raw and ~9–13 GB provisioned. Measure actual row sizes; summaries and multiple tool calls can increase ledger growth. Audio is never retained; one asset version ~2 MB is shared, not per-user.

## Acceptance, dependencies and questions
Depends on staff lifecycle and actual database role/version; schema changes require explicit approval. Acceptance: cross-user CRUD denied, missing actor denied, no worker bypass for unrelated tables, correct backfill and rollback, unique retry behavior, deletion reaches history/memory/caches. Open: legal retention requirements, hosted DB version, deployment migration tooling and whether durable reminders are launch requirements.
Official references accessed 2026-12-04: [PostgreSQL RLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Supabase Cron](https://supabase.com/docs/guides/cron). Schema design is original, not vendor-provided SQL.

