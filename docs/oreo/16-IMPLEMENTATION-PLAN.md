# OREO implementation plan — owner review
Prepared 2026-12-04 **after completing and reviewing documents 00–15**.
**IMPLEMENTATION STATUS: NOT STARTED. APPROVAL REQUIRED BEFORE EXECUTION.**

## Objective, evidence and decision status
Deliver the P0 companion in the existing native-JavaScript/Node CRM without replacing its authentication or unrelated pages. Research documents are the design baseline, not executable approval. All paths marked proposed below are future files; no such application files have been created by this assignment.

Research cross-check completed before drafting this plan: 16 research files existed; local cross-links resolved except the intentionally pending plan; diagram fences balanced. Compared tool statuses against operations.mjs and corrected Done/In progress. Reviewed source-based findings, cost arithmetic and schema reuse. Added static MIME/header validation because lib/http.mjs rejects unknown extensions. The critical self-audit in 15 reduced scope and makes security/performance prototypes gates rather than assumed successes.

## Release scope and sequencing
**MVP:** original polished 3D dock and fallback; text panel; per-account name/preferences; focus/reduced motion; grounded approved KB; own tasks/pending work; authorized ticket/customer summaries; response drafts; human escalation UI handoff; authorized navigation; usage caps and deletion controls. No autonomous external action.

**P1:** durable custom/deadline reminders and deterministic events, optional voice after privacy/header approval, HR/Owner-specific summaries and reports. These are separate increments, not requirements to launch all features together. **P2:** opt-in memory, semantic retrieval if needed, conversational analytics with evidence, calendar/training/satisfaction integrations after actual data exists. **P3:** dance/walking, WebGPU, preview TTS.

Sequence: owner approval → Phase 0 → art Phase 1 plus approved backend Phase 4 → runtime Phase 2 → UX Phase 3 → intelligence Phase 5 → Phase 9 MVP readiness/pilot. Phases 6–8 follow as separate releases and each repeat relevant Phase 9 gates. Numbering follows requested workstreams, not a claim all ten must ship simultaneously. Art and backend may overlap only with stable contracts and available personnel.

## Shared implementation rules
Every phase requires reviewed change scope, small isolated commits, no unrelated CRM redesign, no credential values in code/logs, and rollback flags. Credentials are installed by the owner only when needed after approval. Production migration/deployment approval is separate from permission to prototype locally. Do not invoke paid inference or purchase assets merely because this plan exists.

Versioned flags proposed: OREO_ENABLED, OREO_3D_ENABLED, OREO_AI_ENABLED, OREO_ACTIONS_ENABLED, OREO_EVENTS_ENABLED, OREO_VOICE_ENABLED. Only non-sensitive capabilities reach browser state. Owner name/preferences never control permissions.

Common definition of done: code reviewed, phase acceptance evidence recorded, applicable tests pass, operation/rollback documented, no unresolved critical security defects, and owner review gate met where listed. Estimates are focused person-days, not elapsed schedules or vendor quotes.

## Phase 0 — Technical validation (MVP prerequisite)
**Objectives / scope:** establish deployed reality and prove risky integration boundaries before committing to implementation.
**Detailed tasks:**
1. Record current checkout/deployed commit and existing user changes; verify Node/runtime, DB schema version, role grants, PostgreSQL version, hosting plan and browser/device fleet.
2. Inspect actual migration lifecycle and choose approved staging PostgreSQL path for RLS/function tests; determine runtime versus migration roles.
3. Build approved disposable prototypes for persistent sibling canvas, local module distribution/CSP/GLB MIME, compression decode and streaming response cancellation.
4. Demonstrate provider wait outside DB transactions and actor-bound query behavior under pooled reuse. Test Groq text/tool/schema capabilities separately after key approval.
5. Record CRM baseline/paired test methodology and bilingual KB evaluation corpus; obtain policy reviewer and initial concept brief.

**Paths:** existing package.json, public/index.html, public/app.js, public/core/state.mjs, lib/http.mjs, store.mjs, server.mjs, api/index.mjs, vercel.json; proposed isolated prototype paths selected after approval, never automatically part of production.
**Dependencies / assets:** docs 01, 05, 11–15; provisional artist blockout only after rights approval; representative devices and anonymized fixtures.
**Credentials:** none for static/read-only checks; staging DB and restricted Groq test key only for approved prototypes. Never production data/key by default.
**Database / API:** no production changes; validate /api/oreo/messages draft contract and staging actor session flow.
**Security / performance:** prove missing actor denied, no BYPASSRLS runtime, no lock held during 30 s mocked inference; establish LCP/INP and payload baselines.
**Effort:** 4–6 engineer-days.
**Acceptance / testing:** prototype report contains pass/fail traces, exact package pin, streaming host result, asset/MIME result, permissions and unresolved blockers.
**Rollback:** remove/disable isolated prototypes; no production mutations.
**Definition of done / owner gate:** owner accepts validation results, selected stack, infrastructure and revised estimate before production work.

## Phase 1 — Premium original character (MVP)
**Objectives / scope:** original professional visual identity, core rig and animation clips; later catalogue variants may follow.
**Detailed tasks:** commission orthographic concepts; choose distinctive silhouette; approve materials; model/retopologize/UV; create mechanical limb rig and face node contract; bake core idle/blink/wave/nod/think/point/focus/recovery clips; export validation/compression comparison; derive original fallback render. Retain source and rights manifest.
**Paths:** proposed design/oreo/character.blend, design/oreo/materials.md, public/assets/oreo/oreo.<hash>.glb, manifest.json and fallback.<hash>.webp. Source art may live outside public and in an owner-approved asset repository; large binary storage choice must be explicit.
**Dependencies / assets:** Phase 0 packaging contract; all deliverables in 03, expression sheet and skeleton contract in 04.
**Credentials:** none for local Blender; no paid image-to-3D/marketplace account without purchase approval.
**Database / API:** none; manifest contract {version,hash,nodes,clips,materials,bounds,triangles,drawCalls}.
**Security / performance:** rights documented; no scripts or remote texture links embedded; target <=2 MB runtime model, <=25k triangles/28 bones.
**Effort:** 15–30 artist-days plus 2–3 engineer-days asset review/integration support.
**Acceptance / testing:** owner signs front/side/back/three-quarter and 96–160px browser views; all joint poses clean; export manifest and runtime comparison pass.
**Rollback:** revert asset version/hash; retain prior approved fallback.
**Definition of done / owner gate:** approved original asset with editable sources, rights, core clips and measured size. Blockout cannot be declared finished art.

## Phase 2 — Companion runtime (MVP)
**Objectives / scope:** persistent isolated renderer, safe animation execution and complete fallback.
**Detailed tasks:** add sibling authenticated #oreo-root; lazy-load pinned Three/selected addons; cache GLB; implement state/priority/face/body ownership; clip blending; bounded cursor tracking; context loss recovery; reduced quality; hidden-page suspension; dispose on logout; introduce runtime feature flag.
**Paths:** proposed public/oreo/runtime.mjs, renderer.mjs, animation-machine.mjs, gestures.mjs, asset-loader.mjs; existing public/index.html, public/app.js and static serving configuration.
**Dependencies / assets:** Phase 0 and approved Phase 1 core rig/fallback.
**Credentials:** none.
**Database / API:** none; in-process validated {event,expression?,gesture?} contract; actor-independent visuals only.
**Security / performance:** no eval/model selectors; static allowlist additions narrowly scoped; <=5 KB initial bootstrap; lazy payload target <=250 KB gzip; 60/30 FPS targets from 12.
**Effort:** 8–12 engineer-days.
**Acceptance / testing:** route changes retain one scene; all clip transitions and forced WebGL loss pass; no event-loop animation while hidden; 100-route resource soak within budget.
**Rollback:** OREO_3D_ENABLED off → original static control and text UI; pin prior asset/runtime version.
**Definition of done:** renderer cannot break existing app or block keyboard input; traces and teardown evidence recorded.

## Phase 3 — Frontend interaction and personalization (MVP)
**Objectives / scope:** dock, bubble, text panel, settings, focus, responsive and accessible navigation.
**Detailed tasks:** implement public/oreo shell independent of root rerenders; adapt existing tokens/dialogs; keyboard drag alternative and safe-corner snapping; overlap detection for notes drawer/modals; citation cards and draft review; language/name/tone UI; local position cache and server preference synchronization; suggested questions scoped by role.
**Paths:** proposed public/oreo/panel.mjs, preferences.mjs, placement.mjs, context.mjs, oreo.css; existing public/core/frontend-services.mjs, public/lib/constants.mjs and public/styles.css only for reviewed integration tokens.
**Dependencies / assets:** Phase 2, Phase 4 preferences contract; temporary mocked contract acceptable in approved staging.
**Credentials:** existing authenticated test staff; no new external service.
**Database / API:** GET/PATCH /api/oreo/preferences; future message stream interface; no client role authority.
**Security / performance:** text-safe rendering, no sensitive localStorage; on account switch clear context; no full CRM snapshot copied to companion.
**Effort:** 6–9 engineer-days.
**Acceptance / testing:** all four wireframe classes, reduced motion, screen reader, 200% zoom, keyboard focus and notes/modal collision checks; custom name isolated across two users.
**Rollback:** disable shell flag; existing Ask AI view stays available; preserve preference rows.
**Definition of done:** P0 interaction parity without voice or proactive interruptions; users can disable character while keeping text.

## Phase 4 — Database and backend foundation (MVP)
**Objectives / scope:** minimal persistent model, authorization, quota reservation and explicit DB transaction boundaries.
**Detailed tasks:** separate session lookup from actor-bound domain transactions; establish least-privilege runtime role; replace missing-actor permissive policies in approved migration; implement preferences/conversations/tool ledger; extend messages/usage and KB approval fields; backfill per-user history; fix latest history ordering; enforce deletion; build bounded service/request contracts.
**Paths:** existing store.mjs, server.mjs, assistant.mjs, bootstrap.mjs, migrations/supabase-rls.sql (review source, do not rewrite already-applied migration history); proposed lib/oreo/service.mjs, policy.mjs, repository.mjs, migrations/013_oreo_foundation.sql if number remains free; separate reviewed PostgreSQL deployment migrations for functions/RLS.
**Dependencies / assets:** Phase 0 identity/hosting decision; schema 09 and policy 11; fixtures for all four roles.
**Credentials:** owner-installed staging DB runtime and migration credentials; separate production credentials only at deployment gate.
**Database / API:** additive P0 schema in 09; preference/history/message contracts in 08; private schema not browser-exposed. No auth.users assumptions.
**Security / performance:** RLS fail closed and constrained runtime role; query limits/indexes; no inference inside transaction; no generic SQL endpoints.
**Effort:** 8–12 engineer-days.
**Acceptance / testing:** PostgreSQL cross-user CRUD, pooled identity leak, account deletion, backfill counts, reservation races and backup restore drill pass.
**Rollback:** disable new routes/flag, preserve additive tables; revert application adapter if compatible; restore from verified backup only under explicit incident procedure.
**Definition of done / owner gate:** reviewed migration and permissions approved before production execution; independent security review of actor boundary complete.

## Phase 5 — Groq intelligence (MVP)
**Objectives / scope:** grounded text assistance, scoped read tools, drafts and navigation; no autonomous writes.
**Detailed tasks:** implement native-fetch Groq adapter; approved model config; bounded prompting/history/retrieval; Unicode KB search and approved source gating; streaming/cancel; separate strict-report request mode; 13 conceptual tools narrowed to MVP read/UI proposals; per-user/workspace budgets; actual usage reconciliation; local fallback; deterministic approved gesture suggestions.
**Paths:** proposed lib/oreo/groq.mjs, prompts/system-v1.mjs, retrieval.mjs, tools.mjs, schemas.mjs; existing assistant.mjs KB logic adapted, public/oreo/panel.mjs and frontend-services.mjs integrated.
**Dependencies / assets:** Phase 4, reviewed KB and bilingual evaluation set, Phase 3 UI.
**Credentials:** GROQ_API_KEY server-only; owner configures model access/spend/data controls. Do not retain an unused Gemini dependency path without an explicit transition decision.
**Database / API:** P0 tables reused; POST /api/oreo/messages stream and history; all write tools disabled, escalation returns reviewed UI proposal.
**Security / performance:** max tool rounds 3 and total tool calls 5 per turn; low bounded output, actual usage including reasoning; 30 s ordinary deadline; no built-in search/code execution. Separate 10 s first-byte target from published model throughput.
**Effort:** 9–15 engineer-days.
**Acceptance / testing:** prompt injection/IDOR tests, fixed counts, >=90% agreed grounded QA threshold, bilingual review, mock 429/disconnect/partial stream; authorized live model contract tests after owner configuration.
**Rollback:** OREO_AI_ENABLED off; deterministic task/KB and existing UI remain; retire exposed key if incident.
**Definition of done / owner gate:** owner approves vendor processing and pilot cost cap; no unavailable language-quality claims. MVP proceeds to Phase 9.

## Phase 6 — Proactive events and reminders (P1)
**Objectives / scope:** reliable due notifications and restrained deterministic appreciation; no AI required.
**Detailed tasks:** add durable outbox and reminders; transactionally emit task/ticket/request events; dedupe and cooldown rules; DB cron tick and lease retry/dead letters; persist existing notifications; offline digest and timezone clarification; cross-tab leader; own reminder confirmation/update; optional channel design only after explicit approval.
**Paths:** proposed lib/oreo/events.mjs, reminders.mjs, public/oreo/events.mjs; existing operations.mjs, tickets.mjs, hr.mjs, notes.mjs, lib/events.mjs; proposed next-numbered reminder migration and provider-specific cron deployment file.
**Dependencies / assets:** Phases 4–5, hosting/Cron access, approved reminder/celebration clips and quiet-hour settings.
**Credentials:** database scheduler role; external push/email/WhatsApp secrets only if separately authorized.
**Database / API:** companion_reminders/events, notifications event key; create/update confirmation endpoint; SQL cron worker preferred, internal tick endpoint only for chosen alternative.
**Security / performance:** actor/recipient validated; broadcast invalidation only; bounded batch and minute scheduler, not browser polling; target persisted due notification p95<=90 s.
**Effort:** 7–12 engineer-days.
**Acceptance / testing:** duplicate races, crash recovery, offline/closed-tab persistence, timezone/DST, revoked access and focus/quiet suppression; confirm no inference on basic events.
**Rollback:** disable scheduler and event producer flags; keep pending reminders visible and disclose delivery paused; no silent discard.
**Definition of done / owner gate:** closed-tab behavior described accurately; external delivery and associated spend need separate approval.

## Phase 7 — Voice (P1; preview TTS remains P3)
**Objectives / scope:** explicit short recording, transcription, optional supported playback and immediate stop.
**Detailed tasks:** review privacy notice; enable microphone=(self) only where approved in lib/http.mjs and vercel.json; add bounded media endpoints; capture/stop/transcript review; turbo/full Whisper comparison; browser voice selection and unavailable-Hindi fallback; amplitude mouth control for playable audio; revoke tracks/resources on every exit.
**Paths:** proposed public/oreo/voice.mjs, lib/oreo/voice.mjs; existing security header/static MIME code; settings UI.
**Dependencies / assets:** Phase 5, listening/speaking face states, voice device/language evaluation.
**Credentials:** existing server Groq key with STT access; no extra TTS provider selected.
**Database / API:** no persistent audio table; /api/oreo/voice/transcribe and optional speak contract from 06; transient audio only, chat retention controls apply.
**Security / performance:** user gesture required; 60 s/8 MB application limit; no remote audio URL; first playable/transcription targets measured; stop <=100 ms target.
**Effort:** 5–9 engineer-days.
**Acceptance / testing:** 60 test utterances, office noise, name/time correction, mic deny/revoke, autoplay/interrupt, track shutdown and header parity.
**Rollback:** voice flag off and restore mic-blocking header; text remains complete.
**Definition of done / owner gate:** explicit consent/processing approval and demonstrated language support; Groq preview TTS not promoted by default.

## Phase 8 — HR and Owner capabilities (P1/P2)
**Objectives / scope:** factual authorized summaries, policy explanations and reports; no personnel decisions.
**Detailed tasks:** version metric dictionary and source queries; minimize HR fields; approve KB audiences; implement team/business aggregate read tools; label facts/estimates/observations; tie reports to period and source; add missing-data states. Calendar/training/satisfaction integrations remain separately estimated P2 dependencies.
**Paths:** existing hr.mjs, owner.mjs, public/views/hr.mjs, public/views/owner.mjs for reuse, not page redesign; proposed lib/oreo/metrics.mjs and prompts/report-v1.mjs.
**Dependencies / assets:** Phase 5, data-owner approvals and metric fixtures; Phase 6 only for proactive briefings.
**Credentials:** existing auth/DB/Groq; no new calendar or survey credentials without separate approval.
**Database / API:** reuse CRM aggregates; no speculative satisfaction table; get_authorized_team_metrics/get_business_summary fixed contracts, optional strict report output.
**Security / performance:** role-plus-field restrictions; no complaint/private-history inclusion; bounded date ranges and indexed aggregate queries; cache by permitted scope/version.
**Effort:** 8–14 engineer-days for present-data P1 reports; external-source P2 not included.
**Acceptance / testing:** accounting/count reconciliation, team isolation, source quality labels, unavailable-metric refusal and confidential-data exclusion.
**Rollback:** disable role tools and scheduled summaries, retain existing CRM dashboards.
**Definition of done / owner gate:** HR and Owner sign off on metric definitions, permitted data and no-employment-decision boundary.

## Phase 9 — Production readiness (MVP and repeated per increment)
**Objectives / scope:** demonstrate security, UX, performance, reliability and rollback readiness before deployment.
**Detailed tasks:** run 15 test matrix on staging; independent authorization review; profile 12 device matrix; reduced-motion/accessibility review; verify provider/DB retention and spend caps; record dependency/assets licenses; validate deployment MIME/cache/CSP and streaming behavior; restore drill; staged opt-in pilot and monitoring/incident ownership.
**Paths:** proposed test/oreo-*.test.mjs, scripts/oreo-benchmark.mjs, docs/oreo validation evidence updates; existing scripts/browser-e2e.mjs, .github/workflows/ci.yml and DEPLOYMENT.md only after approved implementation scope.
**Dependencies / assets:** P0 phases 0–5 for MVP; later phase 6/7/8 gates repeat relevant checks. Final approved model/fallback and test devices.
**Credentials:** staging first; production secrets only owner-installed at release approval; monitored billing access handled by owner.
**Database / API:** execute only separately approved additive migrations; recheck all public/API contracts and RLS with actual runtime role.
**Security / performance:** zero critical data-access findings; measured budgets, no fabricated 60 FPS claim; alerts for spend/latency/queue/dead letters without prompt logging.
**Effort:** 8–14 engineer-days initial readiness; later incremental verification additional.
**Acceptance / testing:** evidence-backed sign-off, successful 5–10 user pilot, rollback within agreed recovery window, backup restore proven, no unresolved blocker. Report exceptions honestly.
**Rollback:** disable relevant flags first; stop scheduler/voice/AI independently; restore previous application/art version; retain additive data unless explicitly approved restore needed.
**Definition of done / owner gate:** explicit production deployment approval, named operational owner and signed evidence. This plan does not grant deployment permission.

## Effort and cost reconciliation
MVP engineering: Phase 0 (4–6) + Phase 1 support (2–3) + Phase 2 (8–12) + Phase 3 (6–9) + Phase 4 (8–12) + Phase 5 (9–15) + Phase 9 (8–14) = **45–71 engineer-days**, plus **15–30 artist-days**. P1 workstreams 6–8 add **20–35 engineer-days** plus repeated readiness checks. One engineer cannot parallelize their own days; a small staffed team may overlap art/backend and UI against stable contracts. Calendar commitment follows Phase 0.

Cost model in 13 is consistent with a 20B default and no production paid TTS. Normal 100-user known monthly service subtotal ~$57.37 including transcription/base DB; text-only ~$50.04. Hosting/maintenance/overages and optional integrations are additional. No purchase or service upgrade is authorized.

## Owner decisions requiring approval
| Gate | Concrete decision |
|---|---|
| Before execution | Approve this research-derived roadmap and selected first phase; no approval assumed |
| Scope | P0 launch, languages and pilot group; whether durable reminders must precede launch |
| Art | Original silhouette/material direction, commissioned artist, rights and budget |
| Technical | Three packaging/version, deployment topology, staging DB and migration strategy |
| Security | Runtime role/RLS repair, existing HR customer scope, permitted provider data |
| Privacy | History/memory/event retention, vendor controls, deletion and backup policy |
| Finance | Monthly cap, user quotas, hosting upgrades and account rate-limit requirements |
| Voice | Microphone header change, consent notice and demonstrated language coverage |
| External actions | Any outbound notification/channel or autonomous write expansion |
| Release | Production migration/deployment after evidence, pilot and rollback review |

## Unresolved evidence and acceptance of plan
No production database, actual hosting/account limits, final art, bilingual model evaluation or live performance evidence was available. These are named Phase 0/release gates, not hidden assumptions. The design's subjective readiness score remains 4/10 until implemented and tested; see 15 for all twelve candid scores. Research completion is not production readiness.

Official references accessed 2026-12-04 are attached to their findings in 01–15, particularly [Groq model catalog](https://console.groq.com/docs/models), [structured output restrictions](https://console.groq.com/docs/structured-outputs), [Three renderer](https://threejs.org/docs/pages/WebGLRenderer.html), [Supabase Cron](https://supabase.com/docs/guides/cron) and [PostgreSQL RLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html).

**RESEARCH COMPLETED — IMPLEMENTATION PLAN READY FOR OWNER REVIEW.**

**IMPLEMENTATION STATUS: NOT STARTED.**

**APPROVAL REQUIRED BEFORE EXECUTION.**

