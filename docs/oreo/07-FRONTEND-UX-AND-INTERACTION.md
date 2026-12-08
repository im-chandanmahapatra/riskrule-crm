# Frontend UX and interaction
Research date: 2026-12-04. Proposed integration, no UI changes.

## Objective and current findings
Make Oreo globally reachable without obstructing work. Existing app uses a cobalt/neutral design system, role-specific navigation, dialogs and a personal notes drawer; root.innerHTML replacement is routine. Preserve those surfaces. Add a sibling companion root and synchronize only authorized route/context IDs through a small controller.

## Modes and interaction rules
| Mode | User value | Behavior / exit |
|---|---|---|
| Docked | Constant discoverability | 96–128 px character, labelled keyboard-accessible button and separate drag handle |
| Speech bubble | Brief contextual cue | Max two lines, dismissible, no focus steal; one at a time |
| Expanded | Text work and optional voice | ~360–420 px desktop side panel; citations, suggested questions, report preview, settings |
| Focus | Minimal interruption | 40–48 px static button; noncritical bubbles/gestures paused |
| Guided tour | Learn current feature | Explicit start, Next/Back/Skip; visible authorized anchors only |
| Celebration | Recognize verified completion | <=3 s normally; optional dance <=4 s, no audio by default |
| Offline/error | Remain useful | Static character, cached non-sensitive help, retry; no fake live metrics or queued writes |

Use existing Inter typography and CSS variables; no unrelated page redesign. Character blue is an accent, not a new neon interface. Render model output as text; approved links and source cards are constructed by application code.

## Rough responsive wireframes
~~~text
DESKTOP 1440x900
+----------+----------------------------+-------------------+
| Existing | CRM header                 | Oreo panel (open) |
| sidebar  | table/forms unchanged      | Sources + answer  |
|          |                            | Input / mic / stop |
|          | protected action zone      |          [Oreo]   |
+----------+----------------------------+-------------------+
LAPTOP 1280x720
+--------+-----------------------------------------------+
| nav    | CRM content                                  |
|        |          [overlay panel only when requested] |
|        | table action area reserved     [dock]        |
+--------+-----------------------------------------------+
TABLET 768x1024
+-------------------------------------------------------+
| existing compact navigation                           |
| CRM content                                           |
|                                                       |
| [requested assistant sheet: <=70vh, close visible]     |
| input above on-screen keyboard                 [dock] |
+-------------------------------------------------------+
MOBILE 390x844
+--------------------------+
| CRM header               |
| CRM                      |
|                          |
| [48px Oreo control]      |
| safe area / existing nav |
+--------------------------+
Open -> full-height accessible sheet, static small portrait,
message list, sources, composer above keyboard; no roaming 3D.
~~~
Wireframes are spatial proposals, not screenshots of existing pages.

## Placement, layering and input
Prefer reserved shell space where available. Snapping to four safe corners uses viewport padding, safe-area insets, notes drawer/dialog bounds and known action rectangles; if no collision-free position exists, collapse to inline header control. Recalculate on resize and sheet/dialog changes, not every frame. Overlay container pointer-events:none; active controls pointer-events:auto. Never block table actions with an invisible canvas.

Drag with Pointer Events/capture on dedicated handle; clamp position, snap on release and persist normalized coordinates per viewport class. Keyboard "Move companion" menu provides corners and reset, so dragging is not mandatory. Modal dialogs outrank companion; do not compete with existing top-layer dialogs. Define explicit layer tokens after inspecting existing z-indexes in Phase 0.

Focus: dock is reachable by Tab; Enter opens, Escape closes and restores focus; modal sheet traps focus, desktop nonmodal panel does not. aria-live polite announces completed short answers, not every streamed token or blink. Alert priority reserved for truly critical events. Respect prefers-reduced-motion, 200% zoom, high contrast and 44px touch controls.

## Preference storage contract
| Preference | Server synchronization | Device-local detail / default |
|---|---|---|
| Name, professional/balanced/friendly tone | Own companion_preferences | Oreo / balanced; name 1–40 characters |
| English/Hindi/Hinglish | Own preference | English until selected; no factual differences |
| Voice enable, speed, preferred voice | Own preference | Off; validate installed voice locally; speed bounded 0.75–1.5 |
| Animation intensity, accent, size | Own preference | Balanced, ice blue, medium; reduced-motion overrides |
| Screen position | Optional default corner synced | Normalized position per device/viewport; clamp after resize |
| Greetings, reminders, celebrations | Own preference | Quiet respectful defaults; granular opt-out |
| Focus mode, working/quiet hours, IANA zone | Own preference | Current session focus may be local; zone defaults CRM Asia/Kolkata |
| Memory consent and chat history | Server only | Memory off; history policy explicitly presented |
| Reset to default | Confirm own preferences reset | Clear device cache too; history deletion separate |

Local storage keys include staff ID for non-sensitive UI preferences, cleared on logout/account change; never store chat, tokens, memory, customer context or audio. Server updates carry version for optimistic concurrency. Last-write-wins only for cosmetic values; consent changes require current version. Changing companion name does not alter system identity, permissions or secrets.

## Alternatives, acceptance and dependencies
Floating always-on 3D maximizes visibility but obstructs dense tables; reserved dock + adaptive collapse is preferred. Full-page assistant loses context; panel is preferred. Mobile default static sacrifices motion for battery and usable space.
Depends on [04](04-3D-RENDERING-AND-ANIMATION-RND.md) lifecycle and [09](09-SUPABASE-DATABASE-ARCHITECTURE.md) preferences. Verify zero overlaps in all role routes with notes drawer, dialogs and on-screen keyboard. Open: actual smallest office viewport and preferred default corner. User-test normal work before celebrating visual polish.

## Evidence and official references
Repository: public/app.js render, public/styles.css variables, public/core/dialog.mjs, public/views/notes-drawer.mjs and public/lib/constants.mjs. Accessed 2026-12-04: [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices); [SpeechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis). Accessibility targets are proposed acceptance requirements; no conformance claim.

