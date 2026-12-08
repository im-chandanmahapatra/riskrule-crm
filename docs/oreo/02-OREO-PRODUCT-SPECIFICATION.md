# OREO product specification
Research date: 2026-12-04. All companion features below are proposed; underlying CRM data may already exist.

## Objective and personas
OREO is an optional contextual workplace companion with useful work access, a real 3D presence and restrained event-driven behavior. Employee: find next action and resolve support requests. HR: explain policies and summarize authorized operations. Owner: understand verified business metrics. Existing Manager role must also work safely; it receives self tools and explicitly scoped team capabilities, never Owner powers.

A custom name defaults to Oreo and is isolated per staff account. Disable, text-only and reduced-motion settings are first-class. Personality changes tone, not permission or factual standards. No surveillance, psychological inference, fabricated productivity scores, autonomous HR decisions or unreviewed outbound messages.

## Complete feature registry
P0 = MVP; P1 = production enhancement; P2 = advanced; P3 = experimental. Complexity S/M/L is relative implementation complexity, not a delivery estimate. Each feature title states the user value. Permissions in this table are further narrowed by [11](11-SECURITY-PRIVACY-AND-PERMISSIONS.md). "Optional" AI means deterministic data remains available when inference fails.

| ID / user value | Priority | Complexity | Required data | Permissions | AI dependency | Animation | Acceptance criterion |
|---|---|---|---|---|---|---|---|
| E01 General conversational assistance | P0 | M | Question + bounded history | self | Yes | thinking | Useful concise answer; unknown company facts marked unknown |
| E02 Company knowledge questions | P0 | M | Approved kb_articles | KB scope | Yes | thinking | Policy answer cites current approved source or abstains |
| E03 Daily work briefing | P1 | M | tasks, leads, support_tickets | self | Optional | greet | Counts reconcile with authorized source and local date |
| E04 Assigned task overview | P0 | S | tasks | self | No | ack | Only assigned visible tasks; pagination and due date |
| E05 Task prioritization | P1 | M | tasks due/status, declared urgency | self | Optional | point | Explain ordering; no fabricated productivity score |
| E06 Deadline reminders | P1 | M | tasks + reminder schedule | self | No | reminder | Due item delivered once within scheduler target |
| E07 Custom reminders | P1 | M | User text/time/zone | self | Optional parse | reminder | Confirm absolute date/time and zone before save |
| E08 Customer follow-up reminders | P1 | M | leads.due + customer link | visible customers | No | reminder | Revoked customer access removes identifying detail |
| E09 Customer history assistance | P0 | M | customers, visible leads/tickets | customer scope | Yes | thinking | Exclude inaccessible linked records and private notes |
| E10 Support ticket summaries | P0 | M | support_tickets, ticket_messages | ticketVisible | Yes | thinking | Show source ticket/time; no omitted escalation |
| E11 Customer response drafting | P0 | M | Approved KB + ticket | ticketVisible | Yes | ack | Editable draft; never automatically sent |
| E12 Ticket resolution guidance | P0 | M | KB + ticket state | ticketVisible | Yes | point | Cites playbook; no automatic resolution |
| E13 Knowledge article recommendations | P0 | S | KB matches | KB scope | No | point | Relevant source links, permission checked on open |
| E14 Daily and weekly progress | P1 | M | tasks/activity period | self | No | calm | Computed numerator/denominator and period visible |
| E15 Pending work summaries | P0 | M | tasks, tickets, requests | self scoped | Optional | thinking | Counts match server query; no double counting |
| E16 End-of-day reports | P1 | M | Verified daily aggregates | self | Optional | farewell | Preview only; source date/timezone visible |
| E17 Natural-language navigation | P0 | S | Allowed navigation registry | route allowlist | Optional | point | Only authorized route enum; keyboard alternative |
| E18 New employee onboarding | P1 | M | onboarding_items + guide | self | Optional | wave | Resumable steps; never marks training done merely by viewing |
| E19 Achievement recognition | P1 | M | Verified task/recognition event | recipient | No | happy | Opt-in private recognition, deduplicated |
| E20 Milestone celebrations | P1 | M | Verified milestone rules | recipient | No | celebrate | One short animation; quiet/focus suppression |
| E21 Focus mode | P0 | S | Preferences | self | No | focus | Stops nonessential movement and messages immediately |
| E22 Human escalation | P0 | M | Current ticket + proposed message | ticket scope | Optional | concerned | Open existing escalation UI with user review; no silent send |
| E23 Task blockage reporting | P1 | M | Task + user description | task scope | Optional | concerned | Confirmed report uses existing workflow or approved new contract |
| E24 Personal productivity suggestions | P2 | L | User-requested workload aggregate | self | Yes | calm | No employee ranking, psychological inference or hidden monitoring |
| H01 Authorized employee overview | P1 | M | staff allowlisted fields | HR/Owner | Optional | calm | No auth hash, salary or confidential document content |
| H02 Attendance and leave summaries | P1 | M | attendance_logs, employee_requests, leave_balances | HR/Owner scoped | Optional | thinking | Counts/date boundaries match existing HR rules |
| H03 Leave request assistance | P1 | M | Own leave balance + request | self / HR policy | Optional | ack | Preview existing request form; human submits |
| H04 Employee onboarding | P1 | M | onboarding_items | HR/Owner | Optional | wave | Authorized person and checklist only |
| H05 Company policy explanations | P1 | M | Reviewed policy KB | policy ACL | Yes | thinking | No invented entitlement; source and effective date |
| H06 Anniversary and birthday reminders | P2 | M | Opt-in staff date fields | HR/Owner scoped | No | happy | Missing/withheld date produces no guess; no public disclosure by default |
| H07 Interview scheduling assistance | P2 | L | No verified calendar module | HR/Owner | Optional | ack | Draft slot proposal only until calendar integration approved |
| H08 Team workload summaries | P1 | M | Authorized task/ticket aggregates | HR/Owner | Optional | thinking | Aggregate factual workload, no individual performance inference |
| H09 Internal announcement drafting | P1 | S | announcements + request | HR/Owner | Yes | ack | Draft reviewed through existing announcement permissions |
| H10 Training reminders | P2 | M | No verified training curriculum; onboarding links | HR/Owner | No | reminder | Training source approved before scheduling |
| H11 HR report generation | P1 | L | HR scoped aggregates | HR/Owner | Yes | thinking | No hiring, firing, pay or disciplinary recommendations |
| H12 Employee milestone recognition | P1 | M | recognitions + consent | HR/Owner | No | celebrate | Private by default and existing publication review respected |
| O01 Executive daily briefing | P1 | M | Approved KPI queries | Owner | Yes | greet | All numbers traceable to period/query |
| O02 Business performance summaries | P1 | L | owner.mjs measures | Owner | Yes | thinking | Verified values separated from generated observations |
| O03 Customer support analytics | P1 | M | support_tickets aggregates | Owner | Optional | thinking | Correct visible denominators and resolved-state definitions |
| O04 Ticket resolution trends | P1 | M | Available timestamps/history | Owner | Optional | thinking | Missing history reported; no invented durations |
| O05 Customer satisfaction insights | P2 | L | No verified survey data | Owner | Yes | calm | Unavailable until reliable satisfaction source exists |
| O06 Operational bottleneck identification | P2 | L | Queue age and workload data | Owner | Yes | concerned | Hypotheses labelled, no causal claim from correlation |
| O07 Department workload summaries | P1 | M | staff.team + workload | Owner | Optional | thinking | Unassigned team bucket and date range disclosed |
| O08 Critical issue alerts | P1 | M | Verified escalation events | Owner | No | reminder | Persistent alert; no private payload broadcast |
| O09 Business reporting | P1 | L | Approved aggregate contract | Owner | Yes | thinking | Read-only report; no auto external sharing |
| O10 Conversational analytics | P2 | L | Allowlisted metric query functions | Owner | Yes | thinking | No generated SQL; unsupported query declined |
| O11 KPI explanations | P1 | S | Versioned metric dictionary | Owner | Optional | point | Formula, source and limitations visible |
| O12 Strategic observations | P2 | L | Verified aggregate evidence | Owner | Yes | calm | Observation separated from fact and estimate |

| Platform user value | Priority | Complexity | Data / permissions | AI | Animation | Acceptance |
|---|---|---|---|---|---|---|
| Rename, language, tone, controls | P0 | M | Own preferences only | No | Preview | Account switching never inherits private preferences |
| Premium 3D dock + expanded text UI | P0 | L | Approved asset; authenticated user | No | Core catalogue | Useful across routes, static fallback always works |
| Quiet hours and focus suppression | P0 | M | Own IANA zone/preferences | No | None | No noncritical interruption in quiet windows |
| Voice input/output | P1 | L | Explicit mic/playback consent | STT/output optional | Listen/speak | Text parity and immediate stop |
| Approved persistent memory | P2 | M | Explicitly approved facts, own user | Optional | Ack | Inspect/edit/delete, no inferred sensitive memories |
| Semantic/hybrid retrieval | P2 | L | Permissioned documents + embeddings | Retrieval provider | Thinking | Demonstrable recall gain over keyword baseline |
| Walking tour and optional dance | P3 | L | Explicit user invocation | No | Walk/dance | No obstruction, short, off by default |
| WebGPU renderer experiment | P3 | L | Capability-tested device | No | Same clips | Measured benefit before promotion |

## Journeys
1. "What are my pending tasks?" → server identifies staff → scoped query → count/list with due dates → optional prioritized explanation → user selects task. No inference required for totals.
2. "What is our refund policy?" → approved KB search → source/updated date → grounded answer or explicit inability to verify → escalation link. Seed text alone is not sufficient approval.
3. "Remind me to contact this customer at 4 PM" → resolve customer permission and date/zone → show confirmation with absolute timestamp → store once → scheduler notification. If 4 PM has passed, ask which date.
4. "Prepare today's work summary" → local business-day range → deterministic aggregates → optional prose → editable preview. No auto-post.
5. "Show unresolved support requests" → reuse visible ticket scope; show status definitions and pagination.
6. "How much work have I completed today?" → defined completion metric, source timestamps and known data gaps; no generalized productivity score.
7. "Take me to the knowledge base" → authorized Ask AI/KB tab for Employee/HR, approved role-specific KB route for Owner; Manager route handled by registry, not guessed.
8. Owner asks for trends → approved query → factual values with comparison period → separately labelled observations.
9. Task completed → confirmed persisted event → deterministic appreciation → at most one short celebration if opted in.

## Approaches and recommendation
| Scope | Benefit | Trade-off |
|---|---|---|
| P0 text + core 3D + read tools | Useful with controlled data access | No closed-tab custom reminder until scheduler milestone |
| P0 plus all voice/HR/analytics | Broad demo | Too many unresolved dependencies; reject |
| Static icon only | Fast build | Does not satisfy premium character requirement; fallback only |
Release P0 first; add P1 server reminders as a separately gated production increment. HR/Owner keep existing CRM views until OREO-specific read contracts pass testing.

## Success criteria, dependencies and questions
Pilot acceptance: >=90% correct grounded answers on agreed test set, 100% deterministic counts match fixtures, zero unauthorized disclosures, no automatic external actions, >=80% task-completion success in 8–12 representative user sessions (proposed thresholds). Measure usefulness by voluntary task completion and feedback, not hidden monitoring.
Depends on source review, original art, API permission contracts and [15](15-TESTING-AND-ACCEPTANCE-CRITERIA.md). Open: pilot group, approved policies, desired languages at MVP and whether reminders are a launch gate.

## Evidence and references
Repository evidence: public/lib/constants.mjs, employee/hr/owner views, tasks/support/HR schemas, assistant.mjs. Public technical references accessed 2026-12-04: [Groq tool use](https://console.groq.com/docs/tool-use/overview), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security). Priorities and user-value judgements are proposals, not externally validated user research.

