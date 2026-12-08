# Rendering and animation R&D
Research date: 2026-12-04. All budgets proposed; no renderer benchmark performed.

## Objective and current project findings
Provide premium interactive 3D without introducing a frontend framework. Native ES modules and root DOM replacement make an isolated Three.js controller the best fit. No existing WebGL canvas or rig was found.

## Viable architectures
| Architecture | Quality / fit | Dependencies and bundle impact | Lifecycle / trade-off |
|---|---|---|---|
| Native Three.js + authored GLB + procedural face | Full quality; matches current native app | three + selected addons; optional single codec decoder | Explicit resource ownership; recommended |
| React island + R3F + Drei + GLB | Same visual ceiling, convenient helpers | Adds react/react-dom/fiber and selected drei; larger integration surface | Separate React root; no benefit from CRM React reuse because none exists |
| Three.js procedural robot + animated meshes | Interactive and small asset payload | three; substantial custom geometry code | Good blockout; high art/refinement risk for final consumer-tech quality |
| Three WebGPU renderer + GLB | Future-capable same character | Different material/testing surface | P3; browser/device support must be feature-tested; not needed for tiny dock |

R3F documentation pairs v8 with React 18 and v9 with React 19; v10 is alpha in retrieved docs. Do not install a React version to enable Oreo. Drei is useful only with Fiber; GSAP is unnecessary because AnimationMixer and small easing functions cover clips and dock transitions. CSS/SVG/static original render is a required fallback, not the final 3D character.

## Recommended rendering contract
Pin one tested Three version during Phase 0; current WebGLRenderer requires WebGL2 (WebGL1 removed since r163). Load self-hosted ESM/addons through a reviewed module distribution approach, not runtime CDN imports. Native fetch Groq remains server-side. One renderer, one camera, one AnimationMixer; one cached GLB load promise. Mount in #oreo-root sibling to existing app root only after authentication; route changes update context, never recreate scene. Dispose fully on logout/account switch/disable.

Provisional asset target: <=2 MB GLB, 15–25k triangles, <=28 bones, <=8 draw calls and <=4 material groups (eye implementation may alter count). Compare actual uncompressed, Meshopt and Draco exports including decoder download/decode time. Choose one geometry codec only when net transfer savings justify it. KTX2/Basis helps texture GPU residency but adds transcoder complexity; small flat-color materials may be cheaper without it. Reuse atlas and baked AO, clamp texture size, avoid real-time shadow passes/postprocessing. Mesh compression does not reduce final vertex memory by the compressed file ratio.

On-demand rendering: sleep after each finite idle burst; schedule next blink/pose timer rather than animate continuously. While gesture/audio/drag active use requestAnimationFrame, then stop. DPR cap 1.5 desktop, 1 low-tier initially. Downshift to 30 FPS and static after sustained missed frame budget. Hide-page event stops timers/audio/rendering; resume based on current state, do not replay old celebrations. Handle ResizeObserver and visual viewport, contextlost preventDefault + fallback; restore once from retained manifest/cached resources, repeated failure stays static.

Dispose geometry/material/texture/render targets; stop/uncache mixer actions; remove observers/listeners; release ImageBitmap resources where owned; renderer.dispose; do not dispose shared cached resources still in use. Track ownership/refcounts and renderer.info in soak tests. Error boundary is a native controller try/catch/fallback, not a React component.

## Complete animation catalogue
All rows inherit transition rule T: crossfade 150–250 ms through neutral; higher priority may preempt, equal priority coalesces, lower priority drops after TTL. Priority 5 focus/stop overrides 4 direct interaction, 3 service/reminder, 2 gesture, 1 calm, 0 idle. Listening/speaking are mutually exclusive. Body and face channels have explicit ownership; voice_sync owns mouth only while speaking.
All rows inherit accessibility A: reduced-motion disables body movement, shows static appropriate face plus text/ARIA status; hidden/focus suppresses nonessential animation. L = low extra transform/uniform work; M = skeletal clip/more changing joints. Costs are relative hypotheses, not measured milliseconds.

| ID | Trigger | Duration seconds | Priority | Loop | Interruptible | Cooldown | Face | Body | Cost |
|---|---|---|---|---|---|---|---|---|---|
| blink | Idle timer | 0.12–0.22 | 0 | No | Yes | 3–8 s | eyelid close | none | L |
| breathe | Visible idle | 3 s burst | 0 | 2 cycles | Yes | 20 s | neutral | torso <1% | L |
| sway | Idle variation | 2 | 0 | No | Yes | 40 s | neutral | weight shift | L |
| head_scan | Idle timer | 1.5 | 0 | No | Yes | 30 s | soft gaze | yaw <8° | L |
| stretch | Long idle | 2.5 | 0 | No | Yes | 10 min | relaxed | small arm extension | M |
| arm_relax | Idle | 1.2 | 0 | No | Yes | 60 s | neutral | wrist/shoulder settle | L |
| pose_change | Idle | 1.5 | 0 | No | Yes | 3 min | neutral | alternate stance | M |
| cursor_track | Pointer within dock interaction region | <=3 | 1 | While hover | Yes | 1 s | gaze clamp | head yaw <=15° | L |
| eye_contact | Dock selected | 0.4 | 2 | Hold | Yes | 1 s | center eyes | face forward | L |
| head_tilt | Clarification | 0.8 | 2 | No | Yes | 10 s | curious | roll <=8° | L |
| wave | Explicit hello/open | 1.6 | 2 | No | Yes | 30 min | happy | one arm wave | M |
| nod | Confirmed action | 0.7 | 2 | No | Yes | 3 s | calm | single nod | L |
| shake_head | Unavailable requested action | 0.8 | 2 | No | Yes | 10 s | neutral | gentle no | L |
| look_at_ui | Guidance target validated | 0.8 | 2 | Hold <=3 s | Yes | 5 s | directional eyes | head turn | L |
| point | User requests navigation help | 1.4 | 2 | Hold <=3 s | Yes | 10 s | attentive | arm toward visible target | M |
| ack | Click/tap | 0.3 | 2 | No | Yes | 0.5 s | eye brightening | small nod | L |
| drag | User drags handle | gesture length | 4 | While drag | Yes | 0 | focused | pose hold; canvas reposition | L |
| dock | Release/reposition command | 0.35 | 3 | No | Yes | 0.5 s | calm | smooth snap | L |
| walk_float | Explicit tour only | <=2 | 2 | No | Yes | 60 s | attentive | bounded translation | M |
| happy | Positive verified outcome | 1.2 | 2 | No | Yes | 30 s | upturned arcs | head lift | L |
| excited | User-invoked preview/milestone | 2 | 2 | No | Yes | 10 min | wide friendly | small arm lift | M |
| thinking | Inference pending | 2 s burst | 2 | Max 2 bursts | Yes | 5 s | gaze aside | chin tilt | L |
| curious | Clarify ambiguous request | 1.2 | 2 | No | Yes | 10 s | asymmetric eyes | tilt | L |
| listening | Mic recording starts | Until stop <=60 s | 4 | Pose hold | Yes | 0 | attentive | lean slight; no looping dance | L |
| speaking | Explicit audio playback | Audio length | 3 | While audio | Yes | 0 | mouth amplitude | subtle head motion | M |
| concerned | Verified issue/escalation | 1.2 | 3 | No | Yes | 60 s | soft narrowed eyes | small lean | L |
| confused | Cannot resolve user intent | 1 | 2 | No | Yes | 15 s | uneven eye arcs | tilt | L |
| surprised | User-invoked preview | 0.6 | 2 | No | Yes | 5 min | brief larger eyes | tiny recoil | L |
| calm | Settled interaction | 0.5 | 1 | Hold | Yes | 2 s | neutral | rest pose | L |
| sleepy | User-selected reduced presence | 1 | 0 | No | Yes | 30 min | half closed | lower head | L |
| celebrating | Verified milestone | 2.5 | 2 | No | Yes | 10 min | happy | two-arm lift | M |
| waiting | Slow service | 0.8 | 1 | Hold | Yes | 10 s | calm | rest | L |
| recover | Service recovers | 1 | 3 | No | Yes | 60 s | calm smile | nod | L |
| morning_greeting | First login in workday | 1.6 | 2 | No | Yes | 1 local day | happy | wave | M |
| task_complete | Committed task event | 1 | 2 | No | Yes | 30 s | happy | nod | L |
| major_milestone | Verified new milestone | 3 | 2 | No | Yes | 1 local day | celebrating | arm lift | M |
| focus | User enables focus | 0.4 | 5 | Hold | Yes | 0 | neutral | dock shrink/settle | L |
| reminder | Due persisted notification | 1 | 3 | No | Yes | 60 s | attentive | small hand raise | L |
| onboard | Explicit start tour | 1.6 | 2 | No | Yes | 1 session | friendly | wave then point | M |
| farewell | Opt-in end-of-day, visible | 1.4 | 1 | No | Yes | 1 local day | calm | small wave | M |
| guide | User advances tour step | 1.4 | 2 | No | Yes | 3 s | attentive | point after target check | M |
| voice_sync | Audio frame analysis | Audio length | 3 | While audio | Yes | 0 | mouth only | none | L |
| dance | User opt-in celebration | <=4 | 1 | No | Yes | 1 local day | happy | short in-place steps | M |

The inherited T/A rules apply to every row and are required implementation fields. Cooldown persisted by user for day-level events; per-session gesture cooldown otherwise. Do not infer emotions from employee behavior; names refer to character interaction states.

## State machine and validated gesture system
~~~mermaid
stateDiagram-v2
 [*] --> Loading
 Loading --> Idle: Asset ready
 Loading --> Static: Failure or no WebGL2
 Idle --> Interacting: User click or approved gesture
 Interacting --> Idle: Clip end
 Idle --> Listening: Explicit microphone
 Listening --> Thinking: Stop and submit transcript
 Thinking --> Speaking: User-approved playback
 Thinking --> Idle: Text answer
 Speaking --> Idle: End or stop
 Idle --> Focus: User preference
 Interacting --> Focus: Focus takes precedence
 Focus --> Idle: User exits
 Idle --> Suspended: Page hidden
 Suspended --> Idle: Visible
 Idle --> Static: Context lost
 Static --> Loading: Single explicit retry
~~~
Global transitions from any state: logout → destroyed; disable → static/text UI; hidden → suspended; stop playback → calm. Queue max three transient gestures, TTL 5 s; durable notifications remain in history independently. Drag takes exclusive body ownership. Pointing requires current authorized target bounding rect; target disappears → cancel. Model may suggest {expression: approvedEnum,gesture: approvedEnum}; server validates and event engine arbitrates. Never evaluate model code, selectors, bone transforms or URLs.

## Acceptance, dependencies and risks
Depends on [03](03-3D-CHARACTER-DESIGN-RND.md) asset manifest and [12](12-PERFORMANCE-AND-OPTIMIZATION.md) device tests. Test every clip, interruption pair, hidden/resume and 100 route switches. Accept no intersections, duplicate canvases, idle infinite render loop or leaked resources. Open: selected Three pin, decoder CSP needs and artist-export clip names. GPU failure must not disable chat.

## Official references
Accessed 2026-12-04: [Three GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html), [AnimationMixer](https://threejs.org/docs/pages/AnimationMixer.html), [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html), [R3F compatibility](https://r3f.docs.pmnd.rs/getting-started/introduction), [WebGPU approach](https://threejs.org/manual/pages/webgpurenderer), [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices). Cleanup manual URLs could not be fetched; disposal behavior must be checked against the pinned implementation.

