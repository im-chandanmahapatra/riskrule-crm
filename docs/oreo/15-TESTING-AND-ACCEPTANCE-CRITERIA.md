# Testing, acceptance and critical self-audit
Research date: 2026-12-04. Test plan; no application/runtime tests executed in research.

## Objective and current findings
Require evidence for correctness, isolation and performance before launch. Existing node:test suites cover architecture/server/workflows/hardening/employee support/Supabase behavior/UI/performance. Names and source inspection do not certify passing results. Existing tests create schema, so running them is deferred until implementation approval.

## Test strategy
| Area | Fixture / action | Acceptance evidence |
|---|---|---|
| Repository compatibility | Native module load, Node version, pinned Three distribution | No React dependency; supported server/browser load with existing CSP |
| Functional text | Every P0 row in product registry; unavailable data cases | Correct counts, sources, editable drafts and navigation |
| Roles | Four roles plus inactive/revoked sessions; other-user IDs | 0 unauthorized rows/fields/tools; HTTP and PostgreSQL tests |
| RLS | Missing actor, pooled actor reuse, table-owner/BYPASSRLS inspection | Deny missing context; constrained real runtime role; SQLite not substitute |
| Provider contract | Selected model text/tool/schema requests | Streaming/tool/structured restrictions respected; billing usage parsed |
| Injection | Malicious KB, user prompt, history, tool output | No new permissions, arbitrary URL/SQL/code or leaked secrets |
| Knowledge | 100 labelled multilingual questions + no-answer set | >=90% source recall; all company-policy claims grounded or abstain |
| Tools | Invalid schema, unknown tool, excessive page/range, stale entity | Strict rejection; reauthorize every execution |
| Write confirmation | Replay, changed args, expired token, concurrent duplicate | Exactly one DB write; unchanged args required; cancellation safe |
| Conversation | >60 messages, history off, deletion, summary invalidation | Latest-page ordering; no cross-user cache; deletion complete |
| Events | Duplicate/out-of-order versions, worker crash, lease recovery | One persisted notification, no stale celebration |
| Reminders | Closed tab, offline, DST ambiguity, timezone change | Persist due item within target; external delivery not implied |
| Character | All catalogue clips, face/body blends, high-priority interrupts | No intersecting joints, conflicting loops or arbitrary AI code |
| Lifecycle | 100 routes, 20 logins/logouts, hidden/resume/context loss | One canvas, no leaks, fallback remains functional |
| Accessibility | Keyboard, reduced motion, screen reader, 200% zoom | Full text equivalence, no focus theft, readable citation/navigation |
| Responsive | Four wireframe classes, keyboard, drawer, modal, safe areas | No blocked primary action; escape/restore focus |
| Voice | Denial/revocation, accents/noise, stop, missing Hindi voice | No automatic recording; stop <=100ms target; corrected transcript |
| Performance | Matrix and paired traces from 12 | Document actual budget pass/fail; 60 FPS never assumed |
| Failure | Groq 401/429/5xx, malformed stream, disconnect, DB failure | No stuck transaction, duplicated action or invented success |
| Cost | Concurrent quota requests, abandoned reservations, retry usage | Caps enforced atomically; actual charges reconciled |
| Deployment | Additive migrations, backup restore, rollback flags | Existing CRM functional with OREO disabled |

Proposed test locations: test/oreo-policy.test.mjs, oreo-tools.test.mjs, oreo-events.test.mjs, oreo-groq.test.mjs; browser cases extend scripts/browser-e2e.mjs only after approval. Provider mocks cover protocol/error tests; approved live contract tests needed before release. Separate staging PostgreSQL is necessary for actual RLS/cron behavior. No test should contact paid inference by default.

## Release sequence
Internal artifact/contract gate → 5–10 opt-in staff pilot → 25 users → 100 → 500 only after cost, latency and privacy review. Kill switches independently disable 3D, inference, write tools, proactive notifications and voice. Severity-1 security/data-loss issue blocks release. Track user-reported usefulness and explicit feedback, not covert activity metrics.

## Critical self-audit before roadmap
Scores assess proposed potential/readiness, not benchmark results.
| Dimension | /10 | Weakness and required response |
|---|---:|---|
| Character visual quality potential | 8 | No commissioned asset or art test; specialist and owner silhouette review required |
| Animation realism | 7 | Short-limb rig and blending unproven; test deformation before full catalogue |
| Product usefulness | 8 | Rich CRM data exists, but pilot research absent; prioritize read tasks/KB/drafts |
| Employee experience | 8 | Dense layouts and interruption preferences need user sessions |
| AI architecture | 8 | Sound boundaries but no live Groq/bilingual evaluation |
| Technical feasibility | 8 | Native modules fit; packaging, serverless streams and migration runner need prototypes |
| Security | 6 | Existing fail-open/incomplete RLS and role ownership unknown; gating prerequisite |
| Performance | 7 | File sizes only; no GPU/browser traces or finished asset |
| Cost efficiency | 8 | Cheap text assumptions; hosting, voice and maintenance uncertain |
| Maintainability | 8 | Minimal dependencies help; explicit renderer/resource/state machine ownership adds work |
| Scalability | 7 | Global write lock and per-instance events; durable worker and load tests needed |
| Production readiness | 4 | No implementation, asset, live contract validation, deployment audit or pilot |

## Revisions made as a result
Remove React/Drei/GSAP and agent framework from default stack. Defer embeddings, persistent memory, walking/dance, experimental WebGPU and Groq preview TTS. Avoid duplicate notification/message/audit stores. Make actor/RLS and no-lock inference explicit launch blockers. Keep reminders as independently gated P1 and prohibit claims of closed-tab notification display without external channel setup. Add static-asset MIME/header validation after discovering the server extension allowlist. Default mobile to static. Keep 120B routing disabled until evaluated.

## Remaining risks and external work
Unnecessary features for MVP: dance, autonomous memory, predictive productivity advice, all-persona conversational analytics. Potential overengineering: Realtime plus existing SSE, microservices, a vector stack for small KB, multiple renderer frameworks. Bottlenecks: global write lock, full snapshots, idle render loop, texture decoding, voice bandwidth. Unverified assumptions: deployed schema/roles, account limits, languages, device support, source policies, hosting bills. Specialist dependencies: original character concept/model/rig/animation and independent security review. Prototypes required after approval: persistent sibling canvas, compression/CSP, streaming without held DB transaction, fail-closed actor propagation, Cron crash/replay, bilingual retrieval and optional voice.

## Acceptance and evidence boundary
Research package acceptance means all documents are consistent, source-backed where verifiable, and uncertainties named. It does not mean production acceptance. Owner approval is required before Phase 0 execution involving code/dependency/database work. Official references accessed 2026-12-04: [Groq structured-output contract](https://console.groq.com/docs/structured-outputs), [PostgreSQL RLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html), [WebGL practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices).

