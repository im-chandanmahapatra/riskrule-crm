# Knowledge, retrieval and memory
Research date: 2026-12-04.

## Objective and current findings
Answer company questions from authorized, current evidence. assistant.mjs already scores title/category/tags/summary/body and returns top three kb_articles. Its tokenizer removes non-ASCII text, making direct Hindi retrieval inadequate. assistantState exposes all articles and the schema has no publication/role metadata. Detailed seeded refund/pricing/SLA claims require company verification before being treated as authoritative.

## Retrieval approaches
| Approach | Benefits | Limitations / cost | Decision |
|---|---|---|---|
| Existing keyword scoring | Tiny dependencies; already works for English support terms | Full scan; weak synonyms/Hindi; no document ACL | Improve for small reviewed corpus first |
| PostgreSQL full-text search | Indexed ranking and phrase queries; no embedding service | Language dictionaries do not solve Hinglish code-switching | P1 when corpus size/latency warrants |
| Semantic pgvector | Paraphrase/multilingual recall | Embedding provider, model versioning, reindexing, storage and privacy | P2 only after measured recall failure |
| Hybrid keyword + vector | Exact IDs plus semantic recall; rank fusion | More retrieval tuning and operational complexity | Later benchmark candidate, not MVP default |

MVP: approved role-filtered articles, Unicode normalization/tokenization, curated Hindi/Hinglish synonyms and exact ticket/product identifiers. Search role-filtered rows first, then rank; never search everything and redact afterward. Small corpus scan acceptable only when measured p95 <100 ms and bounded article count. Move to indexed FTS when corpus exceeds agreed threshold (provisional 500 articles or observed latency), not because RAG is fashionable.

Groq's retrieved model catalog/API material did not establish a supported embedding model/endpoint. This is an evidence limitation, not a claim that no future capability exists. Do not design against OpenAI-compatible /embeddings merely by assumption. If semantics becomes necessary, evaluate a separate multilingual provider or self-hosted encoder. Candidate comparison: OpenAI text-embedding-3-small managed endpoint versus Cohere multilingual embeddings versus local multilingual sentence encoder; current prices, data terms and Hindi benchmark were not verified, so none is selected or costed. Dedicated provider review is a prerequisite, not hidden project scope.

## Proposed answer pipeline
~~~mermaid
flowchart LR
 Q[Question] --> A[Actor and role filter]
 A --> K[Approved current KB]
 K --> R[Bounded lexical retrieval]
 R --> C[Versioned source excerpts]
 C --> G[Groq grounded answer]
 G --> V[Source ID and claim checks]
 V --> O[Answer with links or uncertainty]
~~~
Initially cite whole short articles; for long documents split by semantic headings into proposed 300–500-token chunks with 50-token overlap and document/section/version/audience metadata. Preserve tables and policy exceptions; do not split away qualification text. Chunks inherit ACL and freshness. Cap 3–5 excerpts and total context budget. Citation list must contain only retrieved IDs and visible URLs; verify exact numeric/policy claims against source excerpts. Automated validation cannot prove all entailment; unsupported high-impact policy answers abstain or route to human.

Add review status, effective date and reviewer as in 09. Publishing invalidates caches and pending summaries. Cache retrieval by actor scope/version/query, never globally by question alone. Recheck permissions on citation navigation. If no reliable answer: "I cannot verify that policy from the approved knowledge base" plus relevant authorized contact path. No general model knowledge may invent company rules.

## Memory boundaries and retention
| Kind | Contents / location | Retention and deletion | Authorization |
|---|---|---|---|
| Session context | Current route, selected ticket ID; browser memory | Clear on route change when irrelevant, logout/account switch | Reauthorize every server use |
| Conversation history | assistant_messages + conversations | Default 30 days; own clear/delete; optional history off | Own user, including Owner isolation |
| Preferences | Explicit settings | Until reset/account deletion | Own user |
| Approved long-term memory | User-confirmed non-sensitive fact | P2; 90-day expiry/reconfirm; max20 | Own only; inspect/edit/delete |
| Company knowledge | Reviewed shared KB | Versioned; retire old policy; owner policy for archive | Document audience ACL |
| Temporary CRM context | Query projection | Request lifetime; no broad snapshot caching | Current row/field scope |
| Conversation summary | Derived history with source version | Same conversation expiry; delete/rebuild with source changes | Own user; lower trust than fresh CRM |

History-off mode returns response without permanent message body; usage/audit metadata still retained with transparent notice. A short-lived in-memory stream buffer is bounded and purged. Consent does not authorize storing passwords, health/psychological inference or sensitive HR judgments. No autonomous memory scraping of notes, complaints or colleague messages.

## Dependencies, trade-offs, acceptance and questions
Depends on policy publication owner, Unicode fixtures, read authorization and citation UI. Keyword retrieval is cheaper and auditable but may underperform code-switching; measure recall@3 and answer accuracy with 100 labelled questions (English/Hindi/Hinglish plus no-answer and injection examples). Proposed gate: >=90% relevant source recall and zero restricted-document candidates. Failing language coverage triggers curated corpus work before adding embeddings. Open: actual KB size, approved company policy list and translation reviewer.
Official references accessed 2026-12-04: [Supabase FTS](https://supabase.com/docs/guides/database/full-text-search), [Hybrid search](https://supabase.com/docs/guides/ai/hybrid-search), [Groq catalog](https://console.groq.com/docs/models), [Groq API](https://console.groq.com/docs/api-reference). Embedding candidates are explicitly unverified alternatives.

