# Backend, tools and event architecture
Research date: 2026-12-04. Proposed contracts; not existing endpoints unless identified.

## Objective and current findings
Reuse Node HTTP, custom sessions, domain visibility, notifications and existing audit. Existing /api/assistant/ask is nonstreaming and waits inside a transaction. Existing /api/events is in-process invalidation, not a durable event queue. Persistent-host and Vercel serverless paths both exist; production topology is unknown.

## Service boundaries and API
Proposed modules: lib/oreo/service.mjs, groq.mjs, tools.mjs, policy.mjs, events.mjs, reminders.mjs. server.mjs delegates; no separate microservice initially.
| Proposed endpoint | Request | Response / limits |
|---|---|---|
| GET/PATCH /api/oreo/preferences | PATCH {version,preferences} | {version,preferences}; own user, 8 KB |
| POST /api/oreo/messages | {conversationId?,requestId,text,context:{ticketId?,customerId?}} | Stream events defined in 05; text <=2,000 chars; IDs reauthorized |
| GET /api/oreo/history | {conversationId,cursor?,limit<=50} | Own completed messages; stable cursor |
| DELETE /api/oreo/history | {conversationId?,confirmationToken} | Deletion receipt; no other user's history |
| POST /api/oreo/action-confirmations | {proposalId,version,requestId} | Result or 409 stale proposal; one-use confirmation |
| GET /api/oreo/notifications | cursor, limit<=50 | Existing own notifications, durable cursor |
| POST/PATCH /api/oreo/reminders | Typed reminder fields | Confirmed own reminder + version |
| POST /api/internal/oreo/tick | Scheduler-authenticated bounded job | Counts only; not user/session-accessible |

Authentication and origin validation remain mandatory on every applicable route. Request IDs generated client-side are identifiers, never authority. No unrestricted model-selected endpoint. Session expiry stops streaming; no database connection held while waiting on client/provider.

## Tool schemas and common execution rules
Notation below defines JSON schema types: id = nonempty string <=100; date = ISO date; instant = RFC3339; zone = validated IANA string; cursor = opaque bounded string; enum values strict. Object schemas reject unknown properties. Every output includes {asOf:instant,sourceIds:id[],truncated:boolean}. Lists capped 50, nested ticket message excerpts capped 10. Errors use {code:INVALID|DENIED|NOT_FOUND|STALE|UNAVAILABLE|RATE_LIMITED,retryable:boolean}; unauthorized and absent object responses do not reveal existence.

All tools: server derives actor from session; rechecks row and field authorization at execution; parameterized SQL only; output projection; request/tool ID audit with redacted fields. Read tools have no domain side effect, no confirmation, safe retry within deadline and optional request-local cache. Writes need a fresh one-use proposal bound to actor, tool, argument digest, version and expiry (5 min), plus transactionally unique idempotency key; duplicate same arguments returns stored result, mismatched arguments returns 409. No model-produced confirmation counts as user confirmation.

| Tool / purpose | Input schema | Output schema | Roles and authorization | Exposure / side effect / specific failure |
|---|---|---|---|---|
| get_my_tasks: pending work | {status?:enum[Open,In progress,Done,all],cursor?:cursor} | {items:[{id,title,due,status}],nextCursor?} | All four roles; assignee=self; statuses verified in operations.mjs | Own task projection; read; reject unknown status |
| get_task_progress: completion counts | {from:date,to:date} | {completed:int,total:int,definition:string,period:{from,to}} | All; self, bounded <=366 days | No productivity score; read; unavailable if completion history absent |
| get_authorized_customer_details: context | {customerId:id} | {customer:{id,displayName},tickets:[{id,subject,status}],followups:[{id,due}]} | Existing customers.mjs visibility plus each linked record's predicate; HR/Owner broad access still field-minimized | No full email/phone by default; read; revoked link removed |
| search_knowledge_base: sources | {query:string<=500,limit:int1..5} | {items:[{id,title,excerpt,version,updatedAt}]} | All; approved audience/role ACL | No restricted documents in candidates or caches; read; no match is legitimate |
| get_pending_requests: status | {cursor?:cursor} | {items:[{id,type,status,createdAt}]} | Employee self; Manager team only permitted types; HR/Owner scoped HR access | Exclude complaints, private notes/documents; read |
| create_reminder: future alert | {title:string<=200,dueAt:instant,timezone:zone,entity?:{type:enum[task,ticket,customer],id}} | {id,dueAt,timezone,status,version} | All; own reminder and independently authorized entity | Write; explicit time/zone confirmation; unique actor/request key; reject past/ambiguous time |
| update_reminder: reschedule/cancel | {id,version:int,dueAt?:instant,status?:enum[pending,cancelled]} | {id,dueAt,status,version} | Owner of reminder only | Write; confirm; optimistic locking; stale version 409 |
| prepare_daily_report: work summary | {day:date} | {metrics:object,body:string,sources:array} | All self; separate scoped aggregate tools for team | Draft only; read; label missing metric |
| draft_customer_reply: compose | {ticketId:id,instruction:string<=1000} | {draft:string,sources:array,requiresReview:true} | ticketVisible and response-drafting permission | Never sends; no confirmation for draft, sending remains existing CRM action |
| navigate_to_page: navigation proposal | {page:enum from server allowlist,tab?:enum} | {page,tab?,label} | Role navigation mapping public/lib/constants.mjs verified server-side | No DB write; user clicks "Open"; no arbitrary URL/selector |
| get_authorized_team_metrics: workload | {from:date,to:date,team?:string<=100} | {counts:object,definitions:object,period:object} | Manager own team; HR allowed workload; Owner all | Aggregates only; suppress unsupported metrics and sensitive fields |
| get_business_summary: executive facts | {from:date,to:date,metrics:enum[]<=10} | {values:[{metric,value,unit,definition,source,quality}]} | Owner only | Fixed queries; no generated SQL; estimates distinctly labelled |
| request_human_assistance: escalation | {ticketId?:id,reason:string<=1000} | {proposalId,preview,allowedDestination,expiresAt} | Existing escalation authority, recipient server-selected | MVP prepares existing UI only; future write requires confirm/idempotency; never silently messages colleagues |

Detailed enums for task/request states must be copied from domain code during Phase 0. The conceptual contracts do not imply these tools already exist. Audit read tools as metadata only with 30-day retention; writes 180 days unless owner policy differs. Never log secret/sensitive arguments.

## Event registry
| Domain event | Producer / validation | Priority / deterministic behavior |
|---|---|---|
| user.login / workday.started | Auth success; user zone; first-day dedupe | Low greeting / optional briefing |
| task.assigned / updated | Committed task version | Normal recipient notice; merge updates |
| task.completed | Persisted transition, not UI click | Low appreciation; milestone rule check |
| task.overdue | Scheduled due-time scan and current status | Normal summary; suppress if complete |
| reminder.due | Claimed due reminder and valid user | High own notification |
| ticket.assigned / resolved | Committed ticket state | Normal notice / acknowledgement |
| milestone.achieved | Deterministic unique rule/version | Low opt-in celebration |
| leave.submitted | Authorized request commit | Normal designated HR notification |
| critical.escalation | Validated ticket priority/escalation | Critical persistent alert; minimal payload |
| workday.ended | Zone/work schedule, opt-in | Low farewell; do not infer attendance |
| focus.activated | Own explicit preference | Immediate suppress nonessential queue |
| employee.joined | Approved onboarding event | Normal authorized onboarding; no public PII |

## Durable delivery and reminder scheduling
~~~mermaid
flowchart LR
 D[Domain mutation] --> T[Same DB transaction]
 T --> O[Proposed companion_events outbox]
 O --> W[Bounded scheduler worker]
 W --> N[Existing notifications]
 N --> I[Existing SSE invalidation or conditional refresh]
 I --> B[Browser fetches authorized notifications]
 B --> A[Cooldown / quiet / focus arbiter]
 A --> C[Bubble and approved clip]
~~~
Event key: eventType:entityId:version:recipient. Unique DB constraint, not in-memory Set. Worker claims a bounded batch with lease/attempt state; PostgreSQL SKIP LOCKED or equivalent atomic claim, SQLite serialized claim for tests only. Notification insert and delivered marker in one transaction; unique notification event key protects retries. Retry 1/5/15 min, max 5 then dead-letter status and operator alert. At-least-once delivery plus idempotency, not a promise of exactly-once external delivery.

Recommended production scheduler: Supabase Cron invokes a narrowly scoped DB function once/minute to claim due reminders and persist notifications; avoid an extra Edge Function for simple SQL-only dispatch. A server worker alternative is valid only on confirmed always-on hosting. Node setInterval in a serverless instance is not reliable closed-tab scheduling. Cron setup and PostgreSQL function migration require approved provider-specific migration tooling.

Store due_at in UTC plus IANA timezone and original local intent; recurring rules deferred. Resolve DST ambiguous/missing local time explicitly. Default Asia/Kolkata follows CRM, but user zone is independent. Respect working/quiet windows; critical notifications remain persistent, no auto-audio. Offline user sees missed items on next login, grouped into a digest; never replay a backlog of animations.

Closed browser: server can persist a due notification, but cannot display an in-app bubble. External Web Push/email/WhatsApp needs explicit channel opt-in, delivery infrastructure and cost review. Browser timers alone are best-effort open-tab reminders. Push/service worker capability is not currently verified.

Cross-tab BroadcastChannel communicates only account-scoped notification IDs and leader heartbeat. One visible tab leads animations; durable read state belongs on server. Session/account change clears channel. Shared payload must not contain message/customer data. No extra high-frequency polling: reuse SSE invalidation/current conditional refresh, and resume fetch on visibility/network recovery.

## Alternatives, dependencies, risks and acceptance
Supabase Realtime would require custom session-to-authorized-channel integration; not a free substitution for Supabase Auth. Defer until multi-instance latency/load justifies it. Edge Functions add deployment/secrets duplication; use only for external delivery.
Dependencies: schema 09, policy 11, hosting decision. Acceptance: 100 duplicate event deliveries produce one notification; process crash/lease expiry recovers; changed permission blocks tool/output; due notification p95 <=90 s under load (target, not measured). Open: scheduler availability, supported deployment plan and external notification channel.
Official references accessed 2026-12-04: [Supabase Cron](https://supabase.com/docs/guides/cron), [Groq local tools](https://console.groq.com/docs/tool-use/local-tool-calling), [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html). Application-specific contracts and scheduling choices are original proposals.

