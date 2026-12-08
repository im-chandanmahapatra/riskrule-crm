# Technology decisions
Research date: 2026-12-04. Proposed, pending owner approval.

## Objective and current findings
Select the minimum architecture that fits the actual non-React Node/pg application and premium character requirement. No packages installed; no chosen future package pin is represented as tested.

| ADR | Decision | Alternatives and reasoning | Risk / validation |
|---|---|---|---|
| 01 Frontend | Native ES module companion controller | React/R3F/Drei island adds ecosystem to native app; full migration outside scope | Persistent sibling root must survive render() |
| 02 Renderer | Three WebGL2 + GLTFLoader + AnimationMixer | Procedural-only robot risks visual quality; WebGPU P3 | Pin compatible addons and benchmark actual bundle |
| 03 Art | Custom Blender body/rig + procedural digital face | Licensed/AI-assisted only after rights and topology review | Specialist availability and visual acceptance |
| 04 Animation | Small deterministic state machine; clip crossfades | GSAP/state-machine framework unnecessary initially | Priority/interrupt logic tested explicitly |
| 05 Compression | Measure uncompressed vs Meshopt vs Draco; pick one if beneficial | Installing all decoders adds payload/CSP maintenance | KTX2 only if texture memory warrants |
| 06 AI | Server native fetch to Groq; 20B default | 120B optional after evaluation; enterprise Llama pricing unresolved | Current account contract and Hindi quality |
| 07 Output | Separate text stream/tool orchestration/strict report modes | One strict streaming tool envelope contradicts current docs | Contract tests for every selected model/mode |
| 08 Retrieval | Approved scoped keyword retrieval first | FTS next; pgvector/hybrid only on demonstrated need | Unicode/Hinglish recall |
| 09 Persistence | Existing pg/private schema and custom sessions | Supabase Auth rewrite unnecessary | Runtime DB role/RLS hardening launch blocker |
| 10 History | Extend assistant_messages + conversation grouping | Duplicating chat/message stores complicates privacy/deletion | Backfill and latest-message ordering |
| 11 Events | Durable outbox + existing notifications; SSE invalidation reuse | Realtime needs authorization bridge; polling-only inefficient | Serverless/multi-instance correctness |
| 12 Reminders | DB cron persists notifications | Browser timer not closed-tab reliable; serverless setInterval unsuitable | Cron permissions and deployment tooling |
| 13 Voice | P1 explicit STT + optional browser synthesis | Groq English TTS preview/P3; no verified Hindi TTS | Headers currently block mic; device voice variance |
| 14 Fallback | Original static portrait + full text UI | Static-only final character violates vision | Functional parity, no dependency on WebGL |
| 15 Packaging | Self-host approved pinned ESM/addons/asset files | Runtime CDN conflicts with current CSP/supply-chain control | License inventory and static MIME extension review |
| 16 Architecture scale | Modular monolith | Agent frameworks, microservices, game engine excessive | Revisit when measured load—not feature count—requires |

## Minimal dependency envelope
Retain pg 8.23.1 and Node >=24.15 requirement as found; do not silently upgrade them for OREO. Proposed browser addition: three, including its own addons. Optional geometry/texture decoder artifacts only for selected compressed asset. Blender is offline authoring software, not a runtime dependency. No React, Drei, GSAP, LangChain, vector DB service, game engine or always-loaded speech model.

No bundler is present. Phase 0 compares a pinned self-hosted ESM vendor copy plus import-map/module mapping against a build-only bundler. Prefer reproducible minimal distribution; if import-map CSP requires awkward exceptions, a tiny offline bundling step may be justified. Do not claim that importing the entire unbuilt npm package automatically meets 250 KB gzip. Record exact version, license, asset hash and upgrade procedure.

## Decision order, dependencies and acceptance
Resolve hosting/DB/auth gates before sensitive AI; approve silhouette before detailed rig; validate shader/asset/CSP before final compression; evaluate retrieval before embeddings; evaluate 20B before model routing; choose notification channel before promising closed-tab delivery.
Accept this stack only if Phase 0 proves native app fit and deferred payload budget. Open decisions: Three version/distribution, hosting topology, DB migration tool, voice languages and retention. [16](16-IMPLEMENTATION-PLAN.md) turns these into owner approval gates.

## Official references
Accessed 2026-12-04: [Three WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html), [R3F compatibility](https://r3f.docs.pmnd.rs/getting-started/introduction), [Groq models](https://console.groq.com/docs/models), [Structured outputs](https://console.groq.com/docs/structured-outputs), [Supabase Cron](https://supabase.com/docs/guides/cron). Repository evidence is summarized in [01](01-EXISTING-CRM-AUDIT.md).

