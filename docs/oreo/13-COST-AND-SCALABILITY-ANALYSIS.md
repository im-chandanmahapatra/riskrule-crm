# Cost and scalability
Research date: 2026-12-04. USD; taxes, FX and negotiated discounts excluded. Estimates, not quotes.

## Objective and current findings
Size recurring costs without assuming free tiers or that AI dominates total ownership cost. Existing app hosting/database plan and invoices were not accessed. Gemini is present today; this model estimates prospective Groq only, not current billing. Account-specific limits remain unknown.

## Verified public price inputs
20B text: $0.17 input/$0.36 output per million tokens; 120B: $0.33/$0.71. Turbo STT: $0.04/hour; full Whisper: $0.111/hour. English Orpheus: $22/million characters, preview-only. Pricing source: current Groq model catalog, not old launch articles.

Supabase Pro starts at $25/month, first project included; listed allowances include 8 GB database, 100 GB file storage and 250 GB egress. Listed overages: database $0.125/GB, file storage $0.0213/GB, uncached egress $0.09/GB, cached egress $0.03/GB. These allowances are shared with CRM, not dedicated to Oreo. Compute upgrades, backups/PITR and additional projects can add charges. No production free-tier assumption.

## Usage assumptions and reproducible formula
22 working days/month. "Turn" includes aggregate billable input/output across its tool follow-ups; if real multi-call turns exceed these allowances, costs scale directly. Output allowance includes billable reasoning tokens, not just visible words. No cache discounts assumed.
| Usage | Turns/user/day | Input/output tokens per turn | Billed STT minutes/user/day | Optional TTS chars/user/day |
|---|---:|---:|---:|---:|
| Low | 5 | 1,000 / 200 | 1 | 1,000 |
| Normal | 20 | 2,500 / 400 | 5 | 5,000 |
| Heavy | 100 | 6,000 / 1,000 | 20 | 20,000 |

Text = users ×22×turns×(input×0.17 + output×0.36)/1,000,000.
STT = users×22×billedMinutes/60×0.04. Minimum 10-second STT billing means many short utterances increase billed minutes.
Optional TTS = users×22×characters/1,000,000×22.
Known subtotal = $25 + text + STT. Text-only MVP = subtotal minus STT. If existing Pro capacity covers Oreo, incremental database base charge may be $0; full service cost still exists.

## Monthly scenarios
Each cell: **text / STT / known subtotal including $25 database base**. These are not total all-in hosting costs.
| Employees | Low | Normal | Heavy |
|---:|---:|---:|---:|
| 10 | $0.27 / $0.15 / $25.41 | $2.50 / $0.73 / $28.24 | $30.36 / $2.93 / $58.29 |
| 25 | $0.67 / $0.37 / $26.03 | $6.26 / $1.83 / $33.09 | $75.90 / $7.33 / $108.23 |
| 50 | $1.33 / $0.73 / $27.06 | $12.52 / $3.67 / $41.18 | $151.80 / $14.67 / $191.47 |
| 100 | $2.66 / $1.47 / $29.13 | $25.04 / $7.33 / $57.37 | $303.60 / $29.33 / $357.93 |
| 500 | $13.31 / $7.33 / $45.64 | $125.18 / $36.67 / $186.85 | $1518.00 / $146.67 / $1689.67 |

Optional English preview TTS adds $0.484 / $2.42 / $9.68 per user/month (low/normal/heavy): at 100 employees, $48.40/$242/$968; at 500, $242/$1,210/$4,840. It is excluded from recommended production subtotal because preview lifecycle and Hindi limitations are unresolved. Browser synthesis has no direct API fee but testing/support still costs money.

Routing 10% of identical turns to 120B replaces the corresponding rates: normal 20B text ~$0.25036/user/month; 120B ~$0.48796; blended ~$0.27412. This is a sensitivity calculation, not a reason to add a router. Add 20–30% inference contingency for retries, longer context and summarization; enforce caps, then replace assumptions with actual telemetry.

## Other operating costs and scalability
| Cost | Planning treatment |
|---|---|
| Application hosting/streaming | Existing Vercel or Node plan unknown; reserve $20–100/month at small pilot, $100–500 at 500 users as unverified planning allowance, not published tariff |
| Scheduling | One bounded cron tick/minute (~43,200/month); consumes DB compute; not priced as free independent service |
| Database history | Normal 500 users ~0.88 GB raw messages/month; ~1.8–2.6 GB with overhead; shared CRM storage matters |
| Heavy history | ~4.4 GB raw/month at 500; ~9–13 GB with overhead; exceeds base 8 GB before CRM data |
| Knowledge retrieval | Keyword/FTS uses existing DB/CPU; no embedding bill in MVP |
| Embeddings | $0 in MVP; provider not selected; later tokens × verified rate plus vector storage/reindexing |
| Asset hosting/bandwidth | 2 MB×users×devices×cold downloads; 500 users×2 devices×2 releases ≈4 GB/month plus JS/audio; hash caching essential |
| Audio bandwidth | TTS WAV can dominate; duration/sample-format-dependent; not included in 4 GB |
| External notifications | Excluded until channel selected; email/WhatsApp/push fees and support must be separately quoted |
| Maintenance | 2–5 engineer-days/month planning allowance for model deprecations, dependency/security updates, KB review and operations; not an API charge |

Illustrative 100-user normal subtotal $57.37 plus hosting allowance $20–100 gives ~$77–157/month before contingency, maintenance, optional TTS and shared-resource overages. 500 normal subtotal $186.85 plus $100–500 allowance gives ~$287–687/month on the same exclusions. These ranges are budget placeholders, not validated deployment invoices.

At 500 normal users: 10,000 turns/day; if spread over 8 hours ~21 turns/min and ~60k aggregate tokens/min. A 5x login burst is ~105 turns/min and ~300k tokens/min, above the published 250k TPM model baseline despite low daily dollar cost. Queue/summarize deterministic briefings, cap concurrency and request account limits before rollout. Do not make AI calls for each task event.

## One-time development and art
Custom original art/rig/approved clip set: 15–30 artist-days. At illustrative $150–400/day: $2,250–12,000, not a freelancer quote. MVP engineering including validation/security: ~45–71 engineer-days; at illustrative $200–500/day: $9,000–35,500, plus art. Later P1/P2 work and independent security review extra. Confirm estimates against [16](16-IMPLEMENTATION-PLAN.md) after research review; no spending authorized.

## Acceptance, risks and open questions
Owner approves monthly cap, per-user limits, vendor data terms and art budget. Verify actual billing/usage including reasoning, multi-call turns and failed attempts before 25→100→500 rollout. No model-price promise beyond access date. Open: hosting plan, Supabase utilization, inference entitlement, notification channel, labor rates and taxes.
Official references accessed 2026-12-04: [Groq model prices](https://console.groq.com/docs/models), [STT billing](https://console.groq.com/docs/speech-to-text), [Supabase pricing](https://supabase.com/pricing), [Groq rate limits](https://console.groq.com/docs/rate-limits). Other amounts are clearly labelled assumptions.

