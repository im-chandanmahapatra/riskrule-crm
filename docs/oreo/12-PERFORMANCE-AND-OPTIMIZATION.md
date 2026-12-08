# Performance and optimization
Research date: 2026-12-04. Targets are provisional and unproven.

## Objective and current measured baseline
Keep ordinary CRM work responsive. Read-only filesystem measurement with Node readFileSync + gzipSync:
| File | Raw bytes | Offline gzip bytes |
|---|---:|---:|
| public/app.js | 66,443 | 16,199 |
| public/styles.css | 108,033 | 19,060 |
| public/index.html | 5,953 | 1,117 |

These are individual file sizes, NOT full dependency graph size, actual network transfer or browser performance. Browser LCP/INP/FPS/CPU/GPU/memory/battery were not measured. Production database latency and concurrency were not measured. scripts/benchmark.mjs and test/performance.test.mjs create/migrate databases, so were not executed under research-only restrictions.

Source-level bottleneck hypotheses: root.innerHTML rerender, full KB scans and state snapshots, synchronous gzip work, serialized writes/global advisory lock, provider request within write transaction. Their production severity needs measurement. Existing ETag/invalidation and cached formatting already reduce repeated work.

## Provisional incremental budgets
| Metric | Acceptance target | Measurement |
|---|---|---|
| Initial CRM JS overhead | <=5 KB gzip bootstrap; no Three/GLB on critical path | Cold-cache HAR + script graph |
| Lazy companion JS | <=250 KB gzip including required loader/codec; exception review if exceeded | Production distribution artifact, not package install size |
| Runtime GLB | Prefer <=2 MB | Exact delivered bytes, compare quality |
| Draws / triangles / bones | <=8 / 25k / 28 standard | renderer.info and export manifest |
| LCP regression | <=100 ms and <=5% paired median; p75 goal <=2.5 s where baseline permits | Same device/network/routes; 10+ runs |
| INP | p75 <=200 ms; incremental <=20 ms | Realistic table/filter/dialog interactions |
| Active animation | 60 FPS standard; p95 frame <=20 ms | 30 s gesture/interaction trace |
| Low-tier | 30 FPS p95 <=40 ms or static | Thermal/battery-aware test |
| Idle CPU | <=1 percentage-point incremental median after settling | 5 min quiet trace vs disabled |
| Active CPU / GPU | <=5 / <=10 percentage-point incremental median provisional | OS tooling, record measurement variance |
| JS heap delta | <=30 MB steady state | Browser heap snapshots |
| Estimated GPU allocation | <=32 MB standard, <=16 MB low | Texture/render-target calculations; browser reports incomplete |
| Route leak | <=5 MB retained growth after 100 route cycles + GC | Heap and renderer resource counts |
| Hidden tab | No companion animation frames; audio stopped | Visibility trace |
| Battery | <=3 percentage-point extra drain/hour in paired laptop trial | Same brightness/workload/radio; repeat and report noise |
| CRM mutation p95 | <=5% incremental regression under AI delay | Separate concurrent write load, no held provider lock |

Absolute targets cannot erase a slow existing baseline; report baseline and incremental results separately. Failure lowers quality or blocks rollout; do not relabel failed performance as acceptable without owner decision.

## Quality tiers and resource management
| Tier | Configuration | Use |
|---|---|---|
| Standard | DPR<=1.5; 60 FPS active; 1024 atlas; baked lighting; no shadow maps | Office desktop/laptop that passes tests |
| Low | DPR1; 30 FPS active; 512 atlas; simpler material | Integrated/thermal-constrained devices |
| Static | Original transparent portrait + functional text controls | No WebGL2, reduced-motion preference, repeated context loss, mobile default |

Do not use hardware fingerprinting as a permission decision. Begin conservatively and observe frame budget; avoid repeated capability tests. Lazy dynamic import after authenticated shell settles/explicit open; cache a single load promise and immutable hashed asset URLs. Do not prefetch every animation variant. Consider compressed textures only when measured GPU savings justify codec payload. Disable bloom, dynamic shadows and particles; bake AO and reflection environment. Animation burst scheduling avoids continuous idle work.

Static serving needs approved updates: lib/http.mjs denies unknown extensions and currently lacks .glb, .ktx2, .wasm and audio entries. Vercel headers also lack GLB immutable caching. Add only required safe MIME extensions and decoder worker/CSP rules in implementation; never widen static access indiscriminately. Both lib/http.mjs and vercel.json currently disable microphone.

## Future benchmark matrix
| Device class | Representative configuration to procure | Scenarios |
|---|---|---|
| Integrated desktop | Intel UHD-class, 8 GB, 1080p | Tables, animation, 100 route switches, idle 30 min |
| Office laptop | 8–16 GB, integrated graphics, battery | Same plus unplugged 1-hour comparison, sleep/resume |
| Mid-range | 16 GB and modern integrated/discrete GPU | 60 FPS, streaming chat + CRM activity |
| Mobile Android | 4–6 GB mid-range | Static default, optional low tier, keyboard/rotation |
| iPhone/iPad | Supported Safari device | WebGL context restore, permission/playback and viewport |
Actual models/browser versions must be recorded, not invented here. Test Chrome/Edge/Firefox/Safari latest supported fleet plus one prior managed version; support matrix set after fleet inventory.

## Procedure, acceptance and dependencies
Pair feature-disabled/enabled with same data/network; cold/warm cache, online/offline, reduced motion, context loss and provider timeout. Record median/p75/p95, trace and build/asset hash; no screenshots alone as performance evidence. Stop rollout if CRM typing/selection regresses. Dependencies: approved prototype, devices and data fixtures. Open: full import graph budget and deployed cache behavior.

Official references accessed 2026-12-04: [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), [Three WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html), [GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html). Budget numbers are engineering proposals, not vendor guarantees.

