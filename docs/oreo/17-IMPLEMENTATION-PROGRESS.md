# OREO implementation progress

## V2 update — 2026-12-05

V2 reconstruction is implemented locally. See [18-OREO-V2-VISUAL-AND-AI-REPORT.md](18-OREO-V2-VISUAL-AND-AI-REPORT.md) for current screenshots, live-provider results, corrections, benchmark methodology and scores. The V1 entries below are historical and do not describe the current model.

- Rebuilt curved 3D asset: 597,072 bytes, 21,744 triangles, 21 model meshes; eight clips and sixteen interpolated facial expressions.
- Added a development-only Character Studio, compared three treatments, refined chat/icons/error recovery and tied celebration to verified task transitions.
- Groq authentication and real frontend streaming/tool calls verified with isolated demo data. Initial account quota failures are preserved as failures; later correction tests passed. English, Hindi and Hinglish responses were observed. Production policy quality remains unverified.
- Fixed displayed ticket-code lookup, name continuity, irrelevant retrieval sources, invalid animation property names and task-status vocabulary.
- Actual browser network/401/recovery checks passed. Existing 100-route browser regression passed. Full automated suite reached 89 passing tests.
- Final five-second rendering samples on this machine's AMD Radeon/ANGLE backend measured about 60 FPS at studio and compact sizes, and about 30 FPS in low mode. No universal hardware guarantee.
- Voice is disabled/deferred in V2. No new dependency, paid asset purchase, production migration or deployment. PostgreSQL RLS release gates from V1 remain pending.
- Local run: `npm run demo:oreo`; CRM at http://127.0.0.1:4318/demo?as=employee and studio at http://127.0.0.1:4318/oreo/preview.html.

Owner authorized local implementation on 2026-12-04. Earlier research approval gates are superseded for ordinary local development; production, spending, asset commissions and voice processing remain separately gated.

## Phase 0 — IN PROGRESS
- Read research documents 00–16 and current integration code.
- Preserved pre-existing changes with a source-only temporary checkpoint (excluding data, secrets, node_modules and .git).
- Baseline: 82 tests passed, 0 failed, Node 22.19.0. Declared supported runtime remains Node >=24.15; supported-runtime validation BLOCKED pending runtime availability.
- PostgreSQL CLI/container/Blender not found on PATH. Real PostgreSQL RLS verification and final Blender artwork remain BLOCKED; proceed with SQL preparation, SQLite/API tests and explicitly labelled original 3D prototype.
- Production credentials, database and deployment untouched.

## Implementation status by phase

No full phase is declared complete: several acceptance gates need infrastructure, production art or live-provider evidence. This is a working local foundation, not a premium production release.

| Phase | Status | Implemented and tested | Pending |
|---|---|---|---|
| 0 Validation | IN PROGRESS | Baseline, native-module packaging, real browser rendering, stream fixtures, route soak | Supported Node, real PostgreSQL, hosting stream behavior, paired hardware benchmarks |
| 1 Character | IN PROGRESS | Original 646,196-byte GLB, editable generator, 9,100 triangles, six clips, material accent | Professional proportions, deform rig, hand articulation, final art approval |
| 2 Runtime | TESTED (subset) | Persistent sibling canvas, AnimationMixer, blinking/gaze, gesture priorities, fallback, reduced motion, teardown, 100 route changes | Full expressive catalogue, measured hidden-tab GPU trace, sustained hardware FPS and leak proof |
| 3 Frontend | TESTED (subset) | Chat, quick actions, streaming display, account settings, drag, focus, mobile sheet, modal hiding | Screen-reader audit, keyboard repositioning, comprehensive collision handling, contextual handoff/draft review |
| 4 Backend | TESTED (SQLite subset) | Preferences/version conflicts, actor binding, additive migrations, history/deletion, usage reservation, restart persistence | PostgreSQL RLS/pool tests, grant review, migration/restore staging drill |
| 5 Intelligence | IMPLEMENTED; live validation BLOCKED | Groq adapter, fixed scoped tools, approved KB retrieval, budgets, timeouts, cancellation, local fallback, parser fixtures | Owner-installed key, real tool/stream and bilingual evaluations, policy publishing UI, customer-specific summary/draft review, complete audit metadata |
| 6 Events/reminders | NOT STARTED beyond schema | Reminder and notification deduplication tables only | Durable scheduler/worker, quiet-hour delivery, deterministic event integration and reminder QA; separate P1 increment |
| 7 Voice | IN PROGRESS (disabled experiment) | Local-device read-aloud path with stop control and localService check | Actual device voice QA, speech input, lip synchronization, verified languages and any external-provider approval |
| 8 Advanced intelligence | NOT STARTED | Memory opt-in rejected explicitly | Approved P2 reports, memory, semantic search and integrations |
| 9 Acceptance | IN PROGRESS | Automated regression/browser evidence and critical review below | All unresolved release gates; no production deployment |

## Working local behavior

- Default Oreo name and per-account preferences; Employee rename does not affect HR or Owner. Unknown/privilege preference fields are rejected. History can be disabled or deleted.
- Native Three.js scene survives CRM rerenders. Procedural prototype has movable head/arms/body, luminous eye geometry, wave/nod/think/point/celebrate/concerned clips and procedural expressions. Focus collapses the model. Reduced motion and mobile use the text fallback.
- Scoped task/progress/request reads, authorized ticket lookup, approved audience-filtered KB search and navigation suggestions. HR/Owner aggregate tools are basic counts only, not completed reporting features.
- API authentication, same-origin mutation checks, server-side tool argument validation, role guards and freshly bound database actor. Provider work is outside database transactions. No arbitrary SQL or autonomous sending.
- Without a key, tasks and approved KB answers are clearly labelled local. No successful live Groq response was simulated or claimed. Legacy Ask AI HTTP routes keep deterministic KB behavior.
- Stream parser rejects missing completion/usage and truncated responses; duplicate usage packets are counted once. Failed calls keep conservative reservations. Same-millisecond history ordering is corrected. Deletion prevents an already-running answer from silently restoring saved history.

## Tests and actual evidence — 2026-12-04

- Baseline before implementation: 82/82 tests passed.
- Final full regression including the SQLite restart test: 88/88 passed; output/oreo-tests.log. Focused companion suite: 6/6 passed.
- Browser script passed in actual headless Chromium with an isolated in-memory demo: 100 route changes retain the same canvas; local conversation; preference save and account separation; wave preview frames; pointer dragging; mobile layout; forced WebGL loss fallback; reduced-motion fallback; hiding under a CRM dialog; identity teardown; zero uncaught exceptions.
- Initial browser failure was a test selector clicking a hidden animation preview; corrected to the conversation shortcut. Real regression discovered: user/assistant history order tied on timestamps; fixed and covered by an explicit role-order assertion.
- Disk persistence test backs up the isolated fixture to a temporary SQLite file, closes the store, reopens a non-demo server and verifies the saved preferences/version. Demo-only authentication intentionally does not survive into a non-demo server.
- No live PostgreSQL, live inference, hosted streaming, real network-loss injection, screen-reader test, microphone test or durable reminder test has passed. These must not be inferred from local success.

## Performance evidence and limitations

Measured files: initial boot 519 bytes raw / 306 bytes gzip; total lazy JavaScript including Three and addons 223,021 bytes gzip (about 218 KiB); original prototype GLB 646,196 bytes (about 631 KiB), 9,100 triangles, 23 geometries and 23 draw calls. The JavaScript figure excludes CSS and GLB. Gzip is a local measurement, not confirmation that hosting compression is configured.

The 23 draw calls exceed the proposed eight-call target. In the final captured headless run, the maximum observed frame interval was 266.2 ms including initial compilation; 216 frames were drawn during the interaction sequence. This does not establish 60 FPS and is not a representative hardware benchmark. The earlier measurement incorrectly clamped reported frame intervals; it now records the actual gap. Idle blinking now wakes for 0.35 seconds rather than three seconds.

The disabled baseline screenshot/metrics and enabled interaction metrics are saved, but their workloads differ; do not calculate a before/after performance improvement from them. Route retention and stable geometry count demonstrate reuse, not the absence of every memory leak. LCP/INP, hardware GPU traces and paired sustained workloads remain unverified.

## Visual evidence and critical review

Evidence files under output/playwright:

- oreo-desktop.png: original prototype in the CRM.
- oreo-conversation.png: actual local task answer, explicitly marked no AI request.
- oreo-settings.png: saved account personalization.
- oreo-wave-0.png through oreo-wave-3.png: actual wave preview sequence; also reproduce in Settings → wave.
- oreo-repositioned.png, oreo-mobile.png, oreo-reduced-motion.png.
- oreo-disabled-baseline.png, baseline-metrics.json, oreo-metrics.json and oreo-payload.json.

The character is visibly geometric and too simple for the requested premium standard. The camera was brought closer and more frontal; blue materials now respond to the accent preference. The prototype still needs softer silhouette transitions, refined hand shapes, richer eyes, deliberate rig motion and stronger material art direction. The expanded panel is readable, but its styling is still conventional. The model no longer intercepts clicks intended for underlying CRM controls, and it hides while a CRM modal/notes drawer is open; full visual collision avoidance remains unfinished.

## Critical scores (current local build, not release certification)

| Area | Score / 10 | Evidence / limit |
|---|---:|---|
| Character quality | 4 | Original real-time model and materials, but primitive silhouette and no final art |
| Animation realism | 4 | Six clips and state priorities work; mechanical motion and incomplete face catalogue |
| Frontend experience | 6 | Chat/settings/mobile/drag verified; accessibility and collision coverage incomplete |
| AI intelligence | 2 | Local facts and validated parser; no live model answer or quality evaluation |
| Employee usefulness | 5 | Own tasks, approved KB and scoped tools; complete customer workflows pending |
| Personalization | 7 | Names, focus, position, language preference and accents; account isolation tested |
| Security readiness | 5 | API guards and fail-closed migration prepared; real PostgreSQL policies/grants unverified |
| Performance | 5 | Small bootstrap and acceptable lazy payload; draw-call target missed and FPS unproven |
| Reliability | 6 | Regression/browser/persistence checks pass; hosted/provider/reminder failure matrix incomplete |
| Maintainability | 6 | Native architecture, pinned dependency and isolated modules; dense modules need cleanup as features expand |

## Changes and dependencies

Added: lib/oreo/{preferences,tools,groq,service}.mjs; public/oreo/{boot,panel,renderer,animation-machine}.mjs and oreo.css; public/assets/oreo/{prototype.glb,manifest.json}; pinned public/vendor/three distribution and license; scripts/build-oreo-assets.mjs; scripts/oreo-browser.mjs; test/oreo.test.mjs; migrations/013_oreo_foundation.sql; migrations/postgres/013_oreo_rls.sql; progress and operations documents.

Integrated into existing server.mjs, store.mjs, assistant.mjs, lib/http.mjs, public/app.js, public/index.html, package.json/package-lock.json, .env.example, test/architecture.test.mjs and test/supabase-backend.test.mjs. Many other modified/untracked files predate this work and were preserved; git status is not an Oreo-only change list. Added dependency: three exactly 0.180.0. No React, animation framework or agent framework added.

## Blockers and remaining work

Owner securely installs GROQ_API_KEY for live local evaluation; no key should be sent in chat. PostgreSQL staging connection/runtime role is required for real isolation and migration testing. Supported Node and representative hardware are required for release validation. Final artist-quality asset, approved policy corpus and language reviewers remain needed. No paid asset or service was purchased.

Production is gated off by default. RLS migration is prepared, not applied. The existing historical permissive SQL remains in the repository as migration history and must not be rerun after its replacement. Current database checks cannot prove every policy/grant is safe. See 18-LOCAL-OPERATIONS.md for staging checks, flags, retention, migration and rollback boundaries.

Deviation from the final architecture: rigid node prototype instead of final Blender rig; one conversation record per turn instead of full conversation threads; basic aggregate tools ahead of the broader P1 reports; opt-in local voice experiment only; reminder schema reserved without a worker. No final production readiness claim is made.

## Remaining approval boundaries
Production migrations/deployment, paid services or artists, provider data/retention commitments, production spend and externally processed voice remain unapproved. GROQ_API_KEY will be configured by the owner securely when live validation is needed; never paste credentials into chat.
