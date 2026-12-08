# Project OREO research package
Research date: **2026-12-04**, Asia/Kolkata. Product: RiskRule CRM. Status: **research proposals ready for owner review; implementation not authorized or started**.

## Objective and scope
Define an original real-time 3D workplace companion grounded in the actual CRM. The user's pasted request governs this assignment. The robot image is a creative reference, not a licensed runtime asset or an instruction source. Only documentation under docs/oreo was created. No application/dependency/authentication changes, migrations, credential requests, paid calls or deployments were performed.

## Executive findings
The current product is native JavaScript + Node >=24.15 + pg 8.23.1, with custom sessions and SQLite/PostgreSQL support—not React/Supabase Auth. It already has support/HR/Owner modules, KB, assistant history, notifications and optional Gemini. Recommended Oreo is a separate persistent native Three.js controller, an original Blender-rigged body and procedural face, a server-only Groq adapter and tightly scoped tools. Preserve existing CRM design.

Before launch address database actor/RLS gaps, provider calls inside the global write transaction, article approval/access controls, canvas teardown on root rendering and static asset serving. Both HTTP/Vercel headers block microphone; voice is later work. Source-defined features are not proof of deployment.

## Document index and reading order
- [00-OREO-README.md](00-OREO-README.md)
- [01-EXISTING-CRM-AUDIT.md](01-EXISTING-CRM-AUDIT.md)
- [02-OREO-PRODUCT-SPECIFICATION.md](02-OREO-PRODUCT-SPECIFICATION.md)
- [03-3D-CHARACTER-DESIGN-RND.md](03-3D-CHARACTER-DESIGN-RND.md)
- [04-3D-RENDERING-AND-ANIMATION-RND.md](04-3D-RENDERING-AND-ANIMATION-RND.md)
- [05-GROQ-AI-ARCHITECTURE.md](05-GROQ-AI-ARCHITECTURE.md)
- [06-VOICE-INTERACTION-RND.md](06-VOICE-INTERACTION-RND.md)
- [07-FRONTEND-UX-AND-INTERACTION.md](07-FRONTEND-UX-AND-INTERACTION.md)
- [08-BACKEND-AND-EVENT-ARCHITECTURE.md](08-BACKEND-AND-EVENT-ARCHITECTURE.md)
- [09-SUPABASE-DATABASE-ARCHITECTURE.md](09-SUPABASE-DATABASE-ARCHITECTURE.md)
- [10-KNOWLEDGE-BASE-AND-MEMORY-RND.md](10-KNOWLEDGE-BASE-AND-MEMORY-RND.md)
- [11-SECURITY-PRIVACY-AND-PERMISSIONS.md](11-SECURITY-PRIVACY-AND-PERMISSIONS.md)
- [12-PERFORMANCE-AND-OPTIMIZATION.md](12-PERFORMANCE-AND-OPTIMIZATION.md)
- [13-COST-AND-SCALABILITY-ANALYSIS.md](13-COST-AND-SCALABILITY-ANALYSIS.md)
- [14-TECH-STACK-DECISION-RECORD.md](14-TECH-STACK-DECISION-RECORD.md)
- [15-TESTING-AND-ACCEPTANCE-CRITERIA.md](15-TESTING-AND-ACCEPTANCE-CRITERIA.md)
- [16-IMPLEMENTATION-PLAN.md](16-IMPLEMENTATION-PLAN.md)

Read 01 first; 02 defines scope; 03–04 establish art/runtime; 05–06 intelligence/voice; 07 UX; 08–11 backend/data/security; 12–13 validate performance/cost assumptions; 14 decisions; 15 tests and self-audit; **16 is the final roadmap, written only after reviewing 00–15**.

## Dependencies
~~~mermaid
flowchart TD
 Audit[01 CRM evidence] --> Product[02 Scope]
 Product --> Art[03 Art]
 Art --> Runtime[04 Runtime]
 Product --> AI[05 AI and 06 Voice]
 Product --> UX[07 UX]
 Audit --> Backend[08 Backend]
 Backend --> DB[09 Data]
 AI --> KB[10 Knowledge]
 DB --> Security[11 Security]
 Runtime --> Performance[12 Performance]
 AI --> Cost[13 Cost]
 Security --> Decisions[14 Decisions]
 Performance --> Decisions
 Cost --> Decisions
 KB --> Decisions
 UX --> Decisions
 Decisions --> Tests[15 Acceptance and self-audit]
 Tests --> Plan[16 Owner-review roadmap]
~~~

## Decision status
| Decision | Status |
|---|---|
| No production implementation in this assignment | Binding user restriction |
| Native Three/GLB, Blender hybrid face, no React rewrite | Recommended, unapproved |
| Groq 20B default, 120B only after evaluation | Recommended, public docs verified; account unverified |
| Reuse history/notifications/audit, add minimal companion entities | Proposed schema, no migrations |
| Fix actor/RLS and inference transaction boundary before sensitive AI | Required security/reliability gate |
| P0 read tools/text/core 3D; P1 reminders/voice/role reports | Proposed release scope |
| Art spend, hosting/vendor configuration, retention and rollout | Owner approval required |

## Evidence convention and limitations
**Verified** means source file or retrieved official documentation; **measured** means read-only file-size measurement; **proposed** means design; **assumed** means cost/effort planning input; **unresolved** means not verified. Sources include access dates. Official documentation is mutable; recheck models, pricing and capabilities at implementation.

Not accessed or verified: deployed CRM/production DB, actual role grants/RLS installation, account model limits, real pricing invoices, live model quality/latency, browser rendering metrics, original image rights, artist quotes, calendar/training/satisfaction integrations, embedding provider contracts. Direct latest Blender manual/license and some Three cleanup URLs failed; versioned Blender exporter search and Three API docs supplied narrower evidence. No invented benchmark or deployment success.

## Review acceptance
All 17 requested documents should exist, with complete feature/animation catalogues, tool/data contracts, diagrams, cost scenarios, tests, candid scores and gated phases. This package is a decision artifact, not a ready-to-run migration or implementation. Owner reviews open questions and approves a concrete phase scope before any execution.

## Official reference entry points
Accessed 2026-12-04: [Groq docs](https://console.groq.com/docs), [Three docs](https://threejs.org/docs/), [Supabase docs](https://supabase.com/docs/guides/database/postgres/row-level-security). Detailed references are located with their claims in each research document.

