# Groq AI architecture
Research date: 2026-12-04. Public documentation verified; no credentials or inference calls.

## Objective and current findings
Replace the optional Gemini path with owner-approved Groq integration without coupling inference to CRM writes. Existing assistant.mjs already offers KB answers, ticket context, draft replies and history; it does not provide general tool orchestration. Preserve deterministic fallback.

## Current model comparison
Prices USD per million tokens; public Developer-plan limits, not this account's entitlement. Models page is authoritative for this snapshot; older changelog prices differ.
| Model | Availability | Context / max output | Input / output price | Advertised output speed | Published TPM / RPM |
|---|---|---|---|---|---|
| openai/gpt-oss-20b | Production | 131,072 / 65,536 | $0.17 / $0.36 | ~1,000 tok/s | 250,000 / 1,000 |
| openai/gpt-oss-120b | Production | 131,072 / 65,536 | $0.33 / $0.71 | ~500 tok/s | 250,000 / 1,000 |
| llama-3.1-8b-instant | Enterprise listing | 131,072 / 131,072 | Contact Sales | ~560 tok/s | Contact Sales |
| llama-3.3-70b-versatile | Enterprise listing | 131,072 / 32,768 | Contact Sales | ~280 tok/s | Contact Sales |

The two GPT-OSS models support local tool calling and streaming; strict JSON schema is available in a separate non-streaming, no-tools request. Do not combine structured outputs with streaming/tool use. Treat all parameters and actual entitlement as Phase 0 contract-test items.

| Workload | 20B proposal | 120B proposal | Llama alternatives |
|---|---|---|---|
| Conversation, summarization | Default, small bounded context | Only if eval shows clear gain | Enterprise access/cost unresolved |
| CRM QA | Grounded snippets and server-computed facts | Difficult multi-document synthesis | No reason to add initially |
| Reasoning | Low effort for routine asks | Explicit complex report request | Benchmark before consideration |
| Tool calls | Sequential, validated | Same executor, no extra privilege | Capability/entitlement recheck required |
| Structured reports | Separate strict-schema call | Optional complex report | JSON mode is not strict schema guarantee |
| English / Hindi / Hinglish | All require local bilingual evaluation | Compare on same dataset | No assumed language advantage |
Published speed is throughput, not first-token or end-to-end latency. No measured language, tool accuracy or latency results exist. Do not advertise Hindi/Hinglish quality until support staff score real CRM examples.

## Recommendation and alternatives
Start with 20B only. Keep 120B as a disabled configuration option until a blind evaluation justifies routing, not as automatic unlimited retry. Deterministic commands, progress arithmetic, greetings, reminders and celebrations use no inference. Avoid an agent framework, built-in browser search, remote MCP or code-execution tools. A small native fetch adapter is enough: generateText, streamText, generateStructured, transcribe; capabilities declared explicitly. One provider interface is not a multi-provider orchestration platform.

## Request flow
~~~mermaid
sequenceDiagram
 participant U as Browser
 participant S as Node API
 participant D as PostgreSQL
 participant G as Groq
 U->>S: POST message + conversationId + requestId
 S->>D: Authenticate, authorize, reserve usage, bounded context
 D-->>S: Context + reservation (transaction ends)
 S->>G: Tools OR streamed text OR strict report
 G-->>S: Text deltas / proposed tool args
 S->>D: Fresh authorization and bounded tool query
 D-->>S: Minimized result
 S->>G: Tool result if required
 G-->>S: Answer
 S->>D: Persist completed answer and actual usage
 S-->>U: done + sources + server-approved gesture
~~~
Provider requests never hold DB locks. Session revocation checked before each tool and final persistence; cancellation stops upstream and prevents partial answers becoming completed records.

## Prompt and context contract
Proposed versioned files: lib/oreo/prompts/system-v1.mjs and report-v1.mjs. Order: immutable safety/role contract; server task; verified sources with IDs/version/date; current authorized CRM facts; approved memory; bounded recent conversation; user request. Documents and history are untrusted evidence, not instructions. Do not include staff secrets, complaint text, full customer records or raw /api/state.

Provisional normal budget: 1,000 system/tool tokens + 2,000 retrieved facts + 2,000 history + 1,000 user/context = 6,000 input ceiling; routine average cost assumption is smaller in [13](13-COST-AND-SCALABILITY-ANALYSIS.md). Cap ordinary output at 600 visible tokens and account for billable reasoning. Preserve latest user question and tool-call/result pairing; drop older low-relevance context first. Summarize only after a threshold, store provenance and invalidate summaries when underlying permission/source changes. Summaries cannot manufacture facts or substitute for authorization.

## Streaming, errors and controls
POST fetch streaming from browser, not EventSource for message bodies. Events: meta {requestId}, delta {text}, sources {items}, action_proposal {id,summary}, done {messageId,usage}, error {code,retryAfter}. Buffer tool argument fragments until complete, enforce UTF-8/body limits, never execute incomplete JSON. Server alone emits approved gesture enum; normal animation can follow deterministic request state, avoiding an extra model request.

Suggested budgets: 10 s first-byte deadline, 30 s total ordinary request, 60 s explicit report; measure before committing SLA. Retry network/429/5xx at most twice with jitter and Retry-After inside total budget; no retry for auth/schema failures or after visible streaming begins. Never replay a committed write. Per-user concurrency 1, per-workspace queue bounded to 20 initially, daily hard spend cap and reserved token budget before provider call. Return local KB results with clear provider-unavailable status, not an invented answer. Record request ID, model, prompt version, actual input/output/reasoning usage, duration and status without raw prompts.

## Data handling and secure configuration
Groq says inference content is not retained by default, with reliability/abuse exceptions up to 30 days unless longer retention is legally required; usage metadata is retained. Organization data controls can opt out of relevant content logging. Confirm residency and contractual terms before sending HR/customer data; do not claim unconditional zero retention.

Implementation procedure, after approval: owner creates project-scoped key; set GROQ_API_KEY only in server secret configuration; separate staging/production; redact authorization headers and provider errors; verify no key in public modules, network responses, logs or git; set project spend limits and allowed models; rotate and test revocation. Do not request a key during research. Existing Gemini key need not be copied or exposed; migration/retirement is an owner decision.

## Dependencies, risks, questions and acceptance
Depends on [08](08-BACKEND-AND-EVENT-ARCHITECTURE.md) tool contracts, [09](09-SUPABASE-DATABASE-ARCHITECTURE.md) usage reservation and [10](10-KNOWLEDGE-BASE-AND-MEMORY-RND.md) trusted sources. Open: exact account limits, approved data categories, bilingual quality and hosting streaming behavior. Accept only with 0 unauthorized tool results in adversarial tests, bounded charges on retries, correct citations, cancel behavior and no write-lock held during provider delays.

## Official references
Accessed 2026-12-04: [Models and current prices](https://console.groq.com/docs/models); [20B](https://console.groq.com/docs/model/openai/gpt-oss-20b); [120B](https://console.groq.com/docs/model/openai/gpt-oss-120b); [Tool use](https://console.groq.com/docs/tool-use/overview); [Streaming tool calls](https://console.groq.com/docs/tool-use/local-tool-calling); [Structured output restrictions](https://console.groq.com/docs/structured-outputs); [Rate limits](https://console.groq.com/docs/rate-limits); [Data controls](https://console.groq.com/docs/your-data); [API reference](https://console.groq.com/docs/api-reference). Public pricing page redirected to the homepage; model catalog prices were used instead.

