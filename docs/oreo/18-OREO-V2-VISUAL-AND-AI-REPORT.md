# Oreo V2 — visual reconstruction and live AI verification

Updated 2026-12-05. **Implemented locally; original procedural prototype, not final commissioned artwork. No production deployment or database migration performed.**

## Run and inspect

- CRM demo: http://127.0.0.1:4318/demo?as=employee
- Character Studio: http://127.0.0.1:4318/oreo/preview.html
- Restart locally with `npm run demo:oreo`. This launcher explicitly uses an isolated in-memory demo and does not inherit production database or messaging configuration. Demo changes reset on restart.
- The owner-supplied Groq credential is stored only in ignored local environment configuration. It is not reproduced here. Git ignore and deployment ignore checks passed; a source/report/log scan found no credential-like value outside that file. Because it was pasted into chat, rotate it after validation.

## Audit and reconstruction

V1 had a shallow rounded-box visor, small nearly frontal framing, fixed ring eyes, no actual ground shadow, a mostly uniform bright material response and limited rigid motion. The white body disappeared into the CRM's light surfaces. Expressions mostly changed ring scale. Small text-symbol controls lacked consistency. Functionality did not meet the visual brief.

V2 replaces the model with original superellipsoid shell geometry, a convex superellipse glass surface and a curved UV-mapped digital display. A rigid joint hierarchy separates torso, neck, head, shoulders, hands and feet. The larger head, fuller torso, compact boots, inset chest indicator and side caps create an intentionally friendly silhouette. Analytical surface normals replace unstable pole normals. Same-material rigid children are merged without merging animated joints.

The source remains editable in scripts/build-oreo-assets.mjs. The exported GLB is 597,072 bytes, 21,744 triangles and 21 model meshes. It is genuine real-time Three.js geometry, visible from front, side, back and arbitrary rotations. It is not a prerendered image or CSS-transformed mascot. It is also not a sculpted, UV-painted, artist-authored final asset.

### Materials, camera and lighting

Pearl ceramic uses a physical material with controlled clearcoat, moderate roughness and restrained metalness. Silver trim, slate joints, muted blue hand/sole pieces and an emissive chest light separate parts on white. The convex obsidian display combines PBR reflections and a modest emissive face texture. No bloom or full-screen post-processing pipeline was added.

A perspective camera rests at a three-quarter angle. PMREM room reflections, a warm key, cool hemisphere fill and lavender rim provide shape. A small translucent radial contact shadow anchors the feet; a low-opacity directional shadow adds orientation without a background card. The first browser pass exposed an inverted face texture and an overly hard shadow; both were corrected before final capture.

### Presentation comparison

| Treatment | Actual browser result | Decision |
|---|---|---|
| A — Floating | Transparent canvas, unobtrusive contact shadow, strongest balance of silhouette and CRM integration | Selected for the CRM |
| B — Dock | Metallic oval base creates separation but competes with the feet and occupies more screen area; two extra visible draw calls | Kept as a development comparison |
| C — Ambient | Restrained lavender lighting/contact tint; attractive on grey but adds little clarity over A on white | Kept as a development comparison |

All three were captured in output/playwright/oreo-v2-concept-A.png, -B.png and -C.png. These are real browser renders of the same geometry, not concept illustrations.

## Face and motion

The face is a 640×400 dynamic canvas texture on the convex display mesh. This is appropriate for a robot's digital screen: the character itself remains fully three-dimensional. Eye shapes, left/right opening, gaze/pupils, highlights, eyebrow position/angle, mouth curvature/opening and a restrained thinking indicator are independently parameterized. Shape values interpolate exponentially rather than snapping. The texture updates at approximately 30 Hz during animation and has mipmap generation disabled; scene motion can render faster.

Implemented expression buttons: **neutral, happy, excited, thinking, curious, confused, concerned, surprised, proud, celebrating, sleepy, focused, acknowledging, recovery, playful and attentive**. Happy/celebrating eyes use curved closed shapes, not just color changes. A wink uses asymmetric eyelids. Concerned and confused shapes differ through brow/eye asymmetry and head pose. Expression recognition is still subjective; a formal user study has not been performed.

Eight authored GLB clips: **wave, nod, thinking, point, celebrate, concerned, stretch and curious**. Rotation tracks are resampled with eased timing and blended with AnimationMixer. A separate parent pose handles gaze and expression posture without overwriting animated joint tracks. Idle blinking varies between approximately five and nine seconds, with an occasional stretch. Breathing/weight movement runs only during bounded active windows. The character sleeps between interactions instead of moving continuously.

Application mappings:

- Message submit → thinking; first response chunk → attentive; successful completion → nod.
- Greeting/open → wave; request failure → recovery/concerned; drag → surprise.
- Task celebration requires a successful CRM task-status response confirming a transition to Done. Repeating Done does not manufacture a completion event.
- A conversational claim of completion is not a task event and triggers no verified achievement.
- Focus/reduced motion suppress body animation; hidden-document events stop rendering/timers. No model-generated animation code is executed and no extra AI calls are used for animation.
- Reminder and milestone reactions are not falsely wired to nonexistent events. Durable reminder delivery remains outside this V2 iteration.

## Interface and development studio

The chat now uses the existing local SVG icon system, a restrained slate/ceramic palette, refined spacing, legible messages, smaller quick actions and a visible retry path. Assistant emphasis is formatted using safe text nodes/strong/code elements; provider HTML is never inserted. A failed empty answer stops its loading animation and displays a clear failure state. The connection label changes to “live response” only after an actual Groq text chunk arrives.

The studio includes front/side/back/three-quarter views, rotation, zoom, size, six backgrounds, key/rim lights, ceramic roughness, shadows, quality, idle/turntable toggles, all expressions, all gestures and frame metrics. It has a local development capability check, is disabled in production/serverless environments, and its three files are excluded from Vercel deployment. Normal employee UI does not expose these controls unless explicitly running the local development build.

Voice work was deferred as requested. Existing voice-related code is preserved but the server advertises voice disabled. No microphone, TTS service or lip-synchronization work was added.

## Live Groq results

The supplied credential authenticated successfully, and the models endpoint confirmed openai/gpt-oss-20b. A real server-side streaming greeting returned 17 text chunks. No credential was sent to the CRM browser. All subsequent live CRM tests used the actual frontend and isolated demo records; no production employee/customer data was sent. The approved knowledge article in the harness was explicitly labelled a test fixture, not company policy.

The initial test sequence encountered genuine provider limits. Diagnostic metadata showed the account near its 200,000-token daily allowance. Failed requests were recorded as failures. Long Retry-After values now return a clear wait message without repeated rapid retries. Later, after cooldown, the requested conversation sequence could be exercised.

| Check | Result and limit |
|---|---|
| Authentication/model/streaming | VERIFIED against real Groq; chunks streamed through the CRM frontend |
| English introduction/capabilities | Passed; responses are model-generated |
| Hinglish pending tasks | Passed; returned the three authorized demo tasks in mixed Roman Hindi/English |
| Hindi work status | Passed on final live retest after correcting an imprecise “Closed” label; response used the actual Open/In progress/Done enum. Evidence: output/playwright/oreo-v2-language-check.json |
| Work-progress grounding | Passed using get_task_progress; current counts distinguished from historical productivity |
| Knowledge assistance | Passed with approved fixture retrieval and a visible source; real company policy quality is not established by a fixture |
| Name change | Live proposal followed by an explicit UI click saved Nova; account scope preserved |
| Continuity | Initial short-window denial of the rename was caught; eight-message context plus explicit saved-name grounding fixed it; retest recalled Nova |
| Customer/support ticket context | Initial displayed-code lookup failed; fixed numeric-code normalization; retest summarized authorized RR-T-0001 without email/phone fields |
| “I completed my work” | Correctly contrasted the statement with three recorded Open tasks; no automatic status update or celebration |
| Invalid credential | Actual Groq 401 and actual browser error display verified using a deliberately invalid test value |
| Rate limit | Actual 429 observed; bounded retry behavior and long-delay suppression also covered by offline contract tests |
| Network interruption/recovery | Browser network was disabled, then restored; retry recovered to explicitly labelled local assistance. This is not claimed as a live-provider recovery test |

Evidence: oreo-v2-first-live-results.json preserves the initial failures; oreo-v2-evidence.json contains the longer live run; oreo-v2-retest.json contains six successful correction tests and server-side tool/usage metadata; oreo-v2-error-evidence.json records browser fault and verified-task-event tests. Raw test answers remain local in output/playwright. A provider's successful response is not a guarantee of perfect advice: review drafts and company-specific guidance.

### Data minimization and correctness repairs

General conversation no longer automatically includes the user's task list. Retrieval is requested only when needed. Common query words are excluded from lexical KB matching, and irrelevant greeting citations were removed. Intent-specific tools reduce prompt payload. Ticket display codes are parsed to numeric database values rather than compared as arbitrary strings to an integer column. Tools retain existing authenticated visibility checks. Unknown/prototype-property animation names are rejected. History remains bounded and per account; there is no new long-term memory.

## Performance and verification

No dependencies were added for V2. Existing Three.js 0.180.0 remains pinned. Before the final text-formatting adjustment, lazy JavaScript measured 227,539 bytes gzip (about 222 KiB), versus V1's 223,021 bytes; the 519-byte bootstrap remains unchanged. The model is smaller than V1's 646,196-byte asset despite a more articulated shape. There are 21 model mesh draws, plus presentation surfaces; shadows have additional rendering cost and visible draw count is not a complete GPU-work measure.

The first benchmark on this machine's AMD Radeon/ANGLE Direct3D11 backend measured approximately 44 FPS in the 650×600 studio and 47 FPS at the 250×285 CRM size, with low quality intentionally capped around 30 FPS. Other browser testing was active during that earlier run, so it is not a controlled baseline for attributing a percentage speedup. Subsequent optimization merged five mesh draws, removed dynamic texture mipmap work, limited face texture uploads and cached shadows between updates.

Final measurements used a two-second warmup and five uninterrupted seconds per sample, with no other browser test running:

| Size / mode | Active frames | FPS | p95 frame interval | Maximum frame interval | Visible draws |
|---|---:|---:|---:|---:|---:|
| Studio 650×600 / high | 301 | 60.06 | 17.0 ms | 17.9 ms | 23 |
| Studio 650×600 / low | 150 | 30.03 | 33.5 ms | 34.0 ms | 23 |
| CRM 250×285 / high | 301 | 60.06 | 17.0 ms | 17.2 ms | 23 |
| CRM 250×285 / low | 150 | 30.03 | 33.6 ms | 33.8 ms | 23 |

Rendering backend: AMD Radeon(TM) Graphics through ANGLE Direct3D11, in headless Chromium. The quality field in raw metrics calls high mode “standard”; the benchmark explicitly selected high. Final data is output/playwright/oreo-v2-benchmark.json; the earlier sample is preserved separately. This establishes approximately 60 FPS for the measured workload on this machine, not a universal or sustained fleet-wide guarantee. No LCP/INP or hours-long GPU leak claim is made.

The existing full browser regression passed with 100 route changes retaining the same canvas, account-specific settings, dragging, mobile fallback, reduced motion, modal hiding, forced WebGL failure and identity teardown. Additional V2 captures exercised all expressions, gestures, viewpoints, backgrounds and three treatments. Offline and invalid-key tests produced zero uncaught browser exceptions. Full automated regression: 89 tests passed, zero failed in the final rerun; evidence is output/oreo-v2-tests.log. Final visual sweep also recorded zero browser errors in output/playwright/oreo-v2-visual-evidence.json.

A local source/report/log credential scan found zero credential-like values outside ignored environment configuration. Real PostgreSQL RLS staging verification remains pending from V1; these changes do not claim to have completed that release gate.

## Before and after evidence

V1:

![V1 in the CRM](C:/Users/HP/OneDrive/Desktop/CRM/output/playwright/oreo-v1-before.png)

V2, actual development studio:

![V2 floating treatment](C:/Users/HP/OneDrive/Desktop/CRM/output/playwright/oreo-v2-concept-A.png)

Additional captures: oreo-v2-crm.png, oreo-v2-chat.png, oreo-v2-front.png, oreo-v2-side.png, oreo-v2-back.png, oreo-v2-expression-*.png, oreo-v2-gesture-*.png and oreo-v2-live-*.png. Studio gesture buttons provide the reproducible live animation demonstration; still images alone do not demonstrate timing.

## Critical evaluation

These are evidence-informed subjective prototype scores, not externally certified ratings. The requested 9/10 visual target has not yet been met.

| Area | /10 | Reason |
|---|---:|---|
| Geometry | 7.5 | Rounded volumetric shell and articulated hierarchy; still procedural, with simple hands/feet |
| Realistic 3D depth | 8.5 | Convex display, perspective, side/back evidence and moving joints |
| Materials | 7.5 | Controlled PBR/clearcoat; final bespoke surface detailing absent |
| Lighting | 7.5 | Key/fill/rim/environment and contact shadow; cast shadow still visibly approximated |
| White-background visibility | 8 | Slate joints, display, shaded edges and small contact shadow distinguish the silhouette |
| Facial expressions | 8 | Sixteen interpolated shapes with independent eye/brow/mouth controls; formal legibility evaluation pending |
| Emotional transitions | 7.5 | Smooth interpolation and blended clips; no animator-authored transition library |
| Body movements | 7 | Eased anticipation and follow-through; limited shoulder/hand anatomy and no deform rig |
| Personality | 7.5 | Asymmetry, wink, gaze and restrained idle variation; needs more art-directed secondary movement |
| Interface | 8 | Consistent SVG controls, typography, retries and studio; full accessibility audit pending |
| Groq functionality | 8 | Real streaming, tools, languages and corrective retests; rate limits and model wording still require care |
| Employee usefulness | 7.5 | Authorized tasks/ticket/KB context and honest completion handling; not a replacement for production-policy review |
| Performance | 8 | About 60 FPS measured on this AMD machine after optimization, bounded idle rendering; fleet and sustained-load validation pending |
| Originality | 8 | Original geometry/display/animations; recognizable friendly robot category rather than a distinctive finished industrial design |
| Overall premiumness | 7.5 | Clear improvement over V1, but professional sculpting/material art and animator refinement remain necessary for the 9/10 target |

Next visual work should focus on sculpted hand/foot transitions, a more distinctive shell silhouette, carefully authored gesture holds, expression recognition at 100–160 px, and a softer shadow technique with measured cost. A professional asset artist would improve these areas more effectively than adding more post-processing. No artist, asset or paid service was purchased.

## Files changed in this iteration

- Character: scripts/build-oreo-assets.mjs; public/assets/oreo/prototype.glb and manifest.json; public/oreo/renderer.mjs, face.mjs and animation-machine.mjs.
- Interface/studio: public/oreo/panel.mjs, oreo.css, preview.html, preview.css and preview.mjs; existing public/lib/icons.mjs reused unchanged.
- AI/authenticated data: lib/oreo/groq.mjs, service.mjs and tools.mjs; server.mjs development/voice gates.
- Verified application event: operations.mjs and public/core/api.mjs task-completion result/event.
- Local tooling and tests: scripts/oreo-local.mjs, oreo-browser.mjs, oreo-v2-browser.mjs, oreo-v2-errors.mjs, oreo-v2-benchmark.mjs and oreo-live-check.mjs; package.json; test/oreo.test.mjs and architecture.test.mjs; .vercelignore.
- Existing progress/operations documentation updated. One new V2 report added. Many unrelated dirty/untracked files predate this work and were preserved. No blanket reset or commit was performed.

## Research references and how they were used

- [Energize Lab — Eilik](https://www.energizelab.com/eilik/) and [official product page](https://store.energizelab.com/products/eilik): reference for readable face states, brief physical reactions and pauses. The original supplied robot image remained the primary shape/palette reference. No Eilik geometry, animation, assets or branding was copied.
- [Origin UI redirects to coss UI](https://coss.com/ui): verified the intended public resource; used spacing and composer/control hierarchy as design reference. It is a React library, so no components were installed. “Origin Kit” was not treated as a separately verified resource.
- [21st.dev](https://21st.dev/) and [React Bits](https://reactbits.dev/): browsed for interface and micro-interaction references; no React/runtime dependency added.
- [Rive state-machine documentation](https://rive.app/docs/editor/state-machine/state-machine): reference for state transitions and separating animation layers. The implementation remains native Three.js.
- [Three.js clearcoat example](https://threejs.org/examples/webgl_materials_physical_clearcoat.html) and [examples](https://threejs.org/examples/): physical-material and lighting reference; local pinned implementation retained.
- [Spline](https://spline.design/): interactive material/lighting inspector reference; no Spline runtime or external asset service installed.
- [Groq models](https://console.groq.com/docs/models) and [tool-use overview](https://console.groq.com/docs/tool-use/overview): approved model/capability verification, supplemented by real authenticated tests. Documentation availability alone was not counted as successful inference.

