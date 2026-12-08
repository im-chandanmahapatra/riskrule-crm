# 3D character design R&D
Research date: 2026-12-04. Proposal; no model or image asset has been created.

## Objective and current findings
Produce an original premium workplace robot that reads clearly at 96–160 CSS pixels. The supplied reference shows a rounded white body, oversized head, dark visor, blue illuminated eyes and articulated limbs. It also bears a creator mark; ownership and reuse permission are unverified. Use aesthetic attributes, not tracing, texture extraction, watermark removal or a copied silhouette. No character asset pipeline exists in the CRM.

## Original design brief
Propose a slightly tapered head with a distinctive asymmetric upper seam, narrower rounded-rectangle visor, oval eye arcs instead of identical circular rings, compact articulated three-finger hands and a small offset capsule status light. Reduce baby-like head/body exaggeration; retain friendly eye contact and restrained movement. Owner approves orthographic concepts before modelling. OREO is a codename; public name/trademark clearance remains an owner decision, not a legal conclusion.

Front: head width 1.0 normalized unit; torso width ~0.60; full height ~1.65. These are art-direction starting ratios, not final geometry. Feet must ground the silhouette; the face should remain legible in dark/light CRM themes.

## Anatomy and skeleton
~~~mermaid
flowchart TD
 Root[Root / dock anchor] --> Pelvis[Pelvis and torso]
 Pelvis --> Neck[Neck swivel]
 Neck --> Head[Oversized head shell]
 Head --> Face[Obsidian digital face]
 Face --> Eyes[Independent left and right eye controls]
 Face --> Mouth[Procedural mouth]
 Pelvis --> Light[Status light]
 Pelvis --> LS[Left shoulder joint]
 LS --> LA[Upper arm / elbow / forearm]
 LA --> LH[Wrist / hand / fingers]
 Pelvis --> RS[Right shoulder joint]
 RS --> RA[Upper arm / elbow / forearm]
 RA --> RH[Wrist / hand / fingers]
 Pelvis --> LL[Left hip / leg / foot]
 Pelvis --> RL[Right hip / leg / foot]
~~~
Export deform hierarchy: root > pelvis > torso > neck > head; torso > shoulder.L/R > upper_arm.L/R > forearm.L/R > wrist.L/R > fingers; pelvis > thigh.L/R > shin.L/R > foot.L/R. Separate face controls are runtime uniforms/meshes, not arbitrary model-driven code. Target 18–28 deform bones; rigid mechanical sections single-bone weighted; soft hand transitions carefully weighted. Rig controls and IK remain in .blend; bake approved clips to exported bones. Apply scale, neutral rest pose, consistent units, Y-up export, named clips and node contract. Avoid animated scale on joints.

## Production approach comparison
Estimates below are planning judgement, not vendor quotes; size assumes subsequent optimization.
| Approach | Quality / complexity | Cost assumption | Runtime size and performance | Rig / flexibility / maintenance | Commercial rights |
|---|---|---|---|---|---|
| Custom Blender | Highest control; specialist modelling/UV/rig work | 15–30 artist-days | Target <=2 MB; 15–25k triangles | Excellent; editable source and named skeleton | Commission explicit rights assignment; third-party inputs separately licensed |
| Code-generated Three geometry | Good prototype, difficult premium silhouette | 4–10 engineer-days plus art review | Small download, potentially many meshes/draws | Easy transforms; hard organic refinement; code maintenance | Original code/assets; dependency license review |
| Image-to-3D plus cleanup | Variable topology, hidden surfaces and symmetry | 8–20 artist-days plus approved provider fee | Raw assets often need reduction; no assumed size | Retopology, UVs, separate limbs and manual rig still needed | Provider plan terms and source-image rights; output is not clearance |
| Licensed customizable asset | Predictable starting quality; identity less unique | 5–12 artist-days plus license quote | Inspect before purchase; optimize to same limits | Rig/license may restrict edits; source availability varies | Require commercial web distribution, modification and client-delivery rights |
| Custom body + procedural digital face | Premium controllable body and responsive expressions | 15–25 artist-days + 3–6 runtime days | Small face textures or geometry; few extra draws | Best separation of body clips and facial controls | Original commissioned body, licensed dependencies; recommended |

AI asset generation is optional concept exploration only, not a production shortcut. Meshy's official rigging documentation describes supported body classes; Oreo's oversized head and short limbs still require deformation tests. No tool subscription or licensed asset purchase is authorized in research.

## Materials and lighting specification
| Surface | Proposed values | Purpose and trade-off |
|---|---|---|
| White satin shell | Nonmetal; roughness 0.28–0.40; slightly warm white | Visible curvature without glossy toy plastic |
| Visor | Near-black blue; roughness 0.12–0.20; minimal clearcoat if justified | Broad controlled reflection; opaque, avoid costly transmission |
| Joints | Dark blue-grey; roughness ~0.45 | Read articulation without mechanical clutter |
| Accents | Desaturated ice blue; roughness ~0.35 | Echo existing sky palette; user palette is bounded |
| Eyes/status | Emissive face shapes; no bloom pass by default | Readable on small canvas; clamp intensity |
Use one small prefiltered studio environment, one key light and weak fill; baked occlusion and a simple soft contact ellipse. No real-time shadow map in dock mode. Test tone mapping and color-space settings against Blender renders; offline render beauty does not prove browser quality. Texture atlas maximum 1024 initially, with 512 tier; prioritize silhouette over texture detail.

## Required deliverables and pipeline gates
| Deliverable | Review criterion |
|---|---|
| Front, side, back, three-quarter concept views | Original silhouette, consistent proportions, clean seam/joint design |
| Material board and lighting reference | Browser-achievable values, light/dark theme legibility |
| Expression sheet | All emotional states in [04](04-3D-RENDERING-AND-ANIMATION-RND.md); no distress/manipulative faces |
| Source .blend, textures and rights manifest | Editable organized collections; no missing fonts/textures or unlicensed HDRIs |
| Skeleton/rig specification and control map | Independent arms/hands, head limits, nonintersecting full pose range |
| Animation clips | Named clips, neutral entry/exit poses, no baked locomotion drift |
| Optimized GLB + manifest | Export validator clean, correct bounds, triangle/material/texture/clip counts and hash |
| Static transparent fallback | Derived from original approved model, 1x/2x sizes; identical identity |
| Browser turntable review | 96/128/160 px, light/dark, standard/reduced quality |

Pipeline: concept approval → sculpt/blockout → retopology → UV/materials → rig → keyframe clips → bake/export → validate → compress comparison → browser lighting match → performance and originality review. Keep an uncompressed master; compression is reproducible, never the only source asset.

## Dependencies, risks and acceptance
Depends on owner-approved visual direction, commissioned specialist and runtime node contract. Biggest risks are mediocre proportions, short-arm rig intersections, face readability and commercial rights. Reject a procedural blockout as final even if it meets size budget. Accept only after owner art sign-off and measured browser performance; allow a documented >2 MB exception if quality benefits justify it. Open: artist availability, final hand design and fallback licensing.

## Official references
Accessed 2026-12-04: [Blender glTF exporter](https://docs.blender.org/manual/en/5.0/addons/import_export/scene_gltf2.html) supports bone/object and shape-key animation; compatible material export needs care. [glTF specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.pdf). [Meshy rigging](https://docs.meshy.ai/en/api/rigging), [Meshy plan rights summary](https://docs.meshy.ai/en/webapp/pricing). Blender latest manual and license page could not be retrieved directly; versioned manual search was available. Asset-specific legal terms remain unverified.

