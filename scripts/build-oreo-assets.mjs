import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Polyfill FileReader for Node-based GLTFExporter binary output.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = b;
      this.onloadend?.();
    });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = 'data:' + blob.type + ';base64,' + Buffer.from(b).toString('base64');
      this.onloadend?.();
    });
  }
};

mkdirSync('public/vendor/three', { recursive: true });
mkdirSync('public/assets/oreo', { recursive: true });

for (const [source, target] of [
  ['build/three.core.min.js', 'three.core.min.js'],
  ['build/three.module.min.js', 'three.module.min.js'],
  ['examples/jsm/loaders/GLTFLoader.js', 'GLTFLoader.js'],
  ['examples/jsm/utils/BufferGeometryUtils.js', 'BufferGeometryUtils.js'],
  ['examples/jsm/environments/RoomEnvironment.js', 'RoomEnvironment.js'],
  ['LICENSE', 'LICENSE.txt']
]) {
  const code = readFileSync('node_modules/three/' + source, 'utf8')
    .replaceAll("from 'three'", "from './three.module.min.js'")
    .replaceAll("from '../utils/BufferGeometryUtils.js'", "from './BufferGeometryUtils.js'");
  writeFileSync('public/vendor/three/' + target, code);
}

// ============================================================================
// OREO — NOVA V5 (Locked Reference Reconstruction)
// - Broad, smoothly rounded capsule-shaped head with thick champagne/cream bezel
// - Large curved glossy black glass face panel with top camera tab & bottom mic notch
// - Short recessed articulated neck with subtle mechanical seam
// - Compact organic bell/pear-shaped torso with clean chest (no third-party branding)
// - Thin U-shaped cyan illumination strip hugging the torso
// - Side-mounted rounded movement modules (no humanoid arms or oversized feet)
// ============================================================================
const root = new THREE.Group();
root.name = 'Oreo';

const shellMat = new THREE.MeshPhysicalMaterial({
  color: 0xe5dccb,
  roughness: 0.33,
  metalness: 0.03,
  clearcoat: 0.55,
  clearcoatRoughness: 0.26,
  sheen: 0.16,
  sheenRoughness: 0.58,
  sheenColor: new THREE.Color(0xfff8ee)
});
shellMat.name = 'Ceramic';

const podMat = new THREE.MeshPhysicalMaterial({
  color: 0xe1d7c6,
  roughness: 0.34,
  metalness: 0.03,
  clearcoat: 0.52,
  clearcoatRoughness: 0.28,
  sheen: 0.14,
  sheenRoughness: 0.6,
  sheenColor: new THREE.Color(0xfff8ee)
});
podMat.name = 'CeramicPod';

const seamMat = new THREE.MeshStandardMaterial({
  color: 0x3b4048,
  roughness: 0.44,
  metalness: 0.32
});
seamMat.name = 'Joint';

const bezelDarkMat = new THREE.MeshStandardMaterial({
  color: 0x111419,
  roughness: 0.24,
  metalness: 0.16
});
bezelDarkMat.name = 'BezelDark';

const glassMat = new THREE.MeshPhysicalMaterial({
  color: 0x05070a,
  roughness: 0.05,
  metalness: 0.08,
  clearcoat: 1.0,
  clearcoatRoughness: 0.04,
  reflectivity: 0.96
});
glassMat.name = 'DisplayGlass';

const cyanGlowMat = new THREE.MeshStandardMaterial({
  color: 0x19d4ff,
  emissive: 0x0dc7f5,
  emissiveIntensity: 1.45,
  roughness: 0.18,
  metalness: 0.08
});
cyanGlowMat.name = 'IceBlue';

function mesh(name, geometry, material, x = 0, y = 0, z = 0, parent = root) {
  const obj = new THREE.Mesh(geometry, material);
  obj.name = name;
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}

function group(name, x = 0, y = 0, z = 0, parent = root) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function superellipsoid(rx, ry, rz, expXY = 0.6, expZ = 0.66, segU = 56, segV = 32) {
  const g = new THREE.SphereGeometry(1, segU, segV);
  const pos = g.attributes.position;
  const norm = g.attributes.normal;
  const sgnPow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);
    pos.setXYZ(i, sgnPow(ux, expXY) * rx, sgnPow(uy, expXY) * ry, sgnPow(uz, expZ) * rz);

    const nx = (Math.sign(ux) * Math.pow(Math.abs(ux) + 1e-6, 2 - expXY)) / rx;
    const ny = (Math.sign(uy) * Math.pow(Math.abs(uy) + 1e-6, 2 - expXY)) / ry;
    const nz = (Math.sign(uz) * Math.pow(Math.abs(uz) + 1e-6, 2 - expZ)) / rz;
    const n = new THREE.Vector3(nx, ny, nz).normalize();
    norm.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

function createDisplayPanel(a, b, zBase, bulge = 0.078, exp = 0.54) {
  const pos = [];
  const uv = [];
  const idx = [];
  const rings = 22;
  const segments = 80;

  for (let r = 0; r <= rings; r++) {
    const k = r / rings;
    for (let j = 0; j <= segments; j++) {
      const t = (j / segments) * Math.PI * 2;
      const x = a * k * Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), exp);
      const y = b * k * Math.sign(Math.sin(t)) * Math.pow(Math.abs(Math.sin(t)), exp);
      const z = zBase + bulge * (1 - 0.62 * (x / a) ** 2 - 0.42 * (y / b) ** 2);
      pos.push(x, y, z);
      uv.push((x / a) * 0.5 + 0.5, (y / b) * 0.5 + 0.5);

      if (r < rings && j < segments) {
        const n = r * (segments + 1) + j;
        idx.push(n, n + segments + 1, n + 1, n + 1, n + segments + 1, n + segments + 2);
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);

  const normals = [];
  for (let i = 0; i < pos.length; i += 3) {
    const nx = (1.24 * bulge * pos[i]) / (a * a);
    const ny = (0.84 * bulge * pos[i + 1]) / (b * b);
    const n = new THREE.Vector3(nx, ny, 1).normalize();
    normals.push(n.x, n.y, n.z);
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return g;
}

// Organic bell/pear torso matching Nova's compact lower-body silhouette
function createTorsoGeometry() {
  const pts = [
    new THREE.Vector2(0.0, -0.45),
    new THREE.Vector2(0.27, -0.445),
    new THREE.Vector2(0.44, -0.41),
    new THREE.Vector2(0.54, -0.32),
    new THREE.Vector2(0.585, -0.17),
    new THREE.Vector2(0.58, 0.0),
    new THREE.Vector2(0.535, 0.16),
    new THREE.Vector2(0.455, 0.30),
    new THREE.Vector2(0.36, 0.40),
    new THREE.Vector2(0.28, 0.445),
    new THREE.Vector2(0.0, 0.45)
  ];
  const g = new THREE.LatheGeometry(pts, 64);
  g.scale(1.0, 1.0, 0.87);
  g.computeVertexNormals();
  return g;
}

function torsoFrontZ(x, y) {
  const t = THREE.MathUtils.clamp((y + 0.45) / 0.9, 0, 1);
  const r =
    t < 0.34
      ? THREE.MathUtils.lerp(0.44, 0.586, Math.sin((t / 0.34) * (Math.PI / 2)))
      : THREE.MathUtils.lerp(0.586, 0.28, Math.pow((t - 0.34) / 0.66, 1.35));
  const inside = Math.max(0.02, r * r - x * x);
  return Math.sqrt(inside) * 0.87 + 0.006;
}

function createChestLightStrip() {
  const pts = [];
  const steps = 36;
  for (let i = 0; i <= steps; i++) {
    const u = (i / steps) * 2 - 1;
    const x = u * 0.51;
    const y = -0.17 + 0.38 * Math.pow(Math.abs(u), 1.82);
    const z = torsoFrontZ(x, y) + 0.002;
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 72, 0.013, 10, false);
}

// ---- Build Hierarchy ----
const body = group('Torso', 0, 0.47, 0, root);
mesh('BodyShell', createTorsoGeometry(), shellMat, 0, 0, 0, body);

// Thin U-shaped cyan illumination strip (clean chest, zero third-party branding)
mesh('ChestLight', createChestLightStrip(), cyanGlowMat, 0, 0, 0, body);

// Lower-front dark acoustic/sensor pill slot
const ventGroup = group('FrontVent', 0, -0.305, 0.472, body);
const ventGeo = new THREE.CapsuleGeometry(0.017, 0.088, 8, 16);
ventGeo.rotateZ(Math.PI / 2);
mesh('VentSlot', ventGeo, bezelDarkMat, 0, 0, 0, ventGroup);

// Short recessed neck with subtle mechanical collar seam
mesh('NeckCollar', new THREE.CylinderGeometry(0.275, 0.30, 0.045, 40), seamMat, 0, 0.442, 0, body);
const neck = group('Neck', 0, 0.485, 0, body);
mesh('NeckCore', new THREE.CylinderGeometry(0.24, 0.26, 0.095, 36), shellMat, 0, 0.02, 0, neck);

// ---- Broad Rounded Capsule Head ----
const head = group('Head', 0, 0.455, 0.01, neck);
mesh('HeadShell', superellipsoid(0.90, 0.625, 0.56, 0.56, 0.64, 64, 36), shellMat, 0, 0, 0, head);

// Curved glossy black face glass inset cleanly inside thick cream bezel
mesh('DisplayBezel', createDisplayPanel(0.742, 0.476, 0.495, 0.070, 0.52), bezelDarkMat, 0, -0.008, 0, head);
mesh('Display', createDisplayPanel(0.724, 0.460, 0.503, 0.075, 0.52), glassMat, 0, -0.008, 0, head);

// Subtle top camera tab & bottom mic notch (matching Nova reference bezel)
const topTabGeo = new THREE.CapsuleGeometry(0.012, 0.13, 6, 12);
topTabGeo.rotateZ(Math.PI / 2);
mesh('TopNotch', topTabGeo, bezelDarkMat, 0, 0.436, 0.514, head);

const bottomTabGeo = new THREE.CylinderGeometry(0.062, 0.080, 0.026, 24);
bottomTabGeo.rotateX(Math.PI / 2);
bottomTabGeo.scale(1.35, 0.46, 1);
mesh('BottomNotch', bottomTabGeo, shellMat, 0, -0.445, 0.524, head);
mesh('MicPinhole', new THREE.SphereGeometry(0.013, 12, 10), bezelDarkMat, 0, -0.446, 0.538, head);

// ---- Side-Mounted Rounded Movement Modules ----
// Flush-contoured modules hugging the lower torso flanks (no humanoid arms or oversized feet).
for (const sign of [-1, 1]) {
  const suffix = sign < 0 ? 'L' : 'R';
  const arm = group('Arm' + suffix, sign * 0.51, -0.105, 0.01, body);

  // Subtle recessed mechanical seam ring
  mesh('ModuleSeam' + suffix, new THREE.CylinderGeometry(0.18, 0.18, 0.04, 24), seamMat, -sign * 0.01, 0.0, 0, arm).rotation.z =
    Math.PI / 2;

  // Smooth rounded wheel/pod module resting cleanly at ground level
  const podGeo = superellipsoid(0.145, 0.335, 0.305, 0.74, 0.72, 36, 24);
  const pod = mesh('PodShell' + suffix, podGeo, podMat, sign * 0.045, -0.045, 0.01, arm);
  pod.rotation.z = -sign * 0.04;
}

// ============================================================================
// ANIMATION CLIPS (Head, Torso & Side-Module Articulation)
// ============================================================================
function track(node, axis, angles, duration) {
  const q = new THREE.Quaternion();
  const times = [];
  const values = [];
  const ax = new THREE.Vector3(...axis).normalize();
  const substeps = 6;
  for (let i = 0; i < angles.length - 1; i++) {
    for (let j = 0; j < substeps; j++) {
      const f = j / substeps;
      const e = f * f * f * (f * (f * 6 - 15) + 10);
      times.push(((i + f) * duration) / (angles.length - 1));
      values.push(...q.setFromAxisAngle(ax, angles[i] + (angles[i + 1] - angles[i]) * e).toArray());
    }
  }
  times.push(duration);
  values.push(...q.setFromAxisAngle(ax, angles.at(-1)).toArray());
  return new THREE.QuaternionKeyframeTrack(node + '.quaternion', times, values, THREE.InterpolateLinear);
}

const clip = (name, duration, tracks) =>
  new THREE.AnimationClip(
    name,
    duration,
    tracks.map(([node, axis, angles]) => track(node, axis, angles, duration))
  );

const clips = [
  clip('wave', 2.2, [
    ['ArmL', [0, 0, 1], [0, 0.05, -0.68, -0.46, -0.68, -0.46, -0.1, 0]],
    ['Head', [0, 0, 1], [0, 0.05, -0.09, -0.07, -0.09, 0]],
    ['Torso', [0, 0, 1], [0, -0.03, 0.045, 0.02, 0]]
  ]),
  clip('nod', 1.2, [['Neck', [1, 0, 0], [0, -0.05, 0.16, -0.04, 0.13, -0.02, 0]]]),
  clip('thinking', 2.8, [
    ['Head', [0, 0, 1], [0, -0.11, -0.13, -0.1, 0]],
    ['Neck', [1, 0, 0], [0, -0.06, -0.08, -0.05, 0]],
    ['ArmR', [1, 0, 0], [0, -0.18, -0.24, -0.18, 0]]
  ]),
  clip('point', 2.2, [
    ['ArmR', [0, 0, 1], [0, -0.05, 0.55, 0.58, 0.12, 0]],
    ['Neck', [0, 1, 0], [0, 0.16, 0.2, 0.04, 0]]
  ]),
  clip('celebrate', 2.5, [
    ['ArmL', [0, 0, 1], [0, 0.06, -0.72, -0.52, -0.75, -0.08, 0]],
    ['ArmR', [0, 0, 1], [0, -0.06, 0.72, 0.52, 0.75, 0.08, 0]],
    ['Torso', [0, 0, 1], [0, -0.06, 0.07, -0.05, 0.03, 0]],
    ['Neck', [1, 0, 0], [0, -0.1, 0.05, -0.08, 0]]
  ]),
  clip('concerned', 2.0, [
    ['Head', [0, 0, 1], [0, 0.11, 0.09, 0]],
    ['Neck', [1, 0, 0], [0, 0.09, 0.08, 0]]
  ]),
  clip('stretch', 3.2, [
    ['ArmL', [0, 0, 1], [0, 0.04, -0.42, -0.44, 0]],
    ['ArmR', [0, 0, 1], [0, -0.04, 0.42, 0.44, 0]],
    ['Neck', [1, 0, 0], [0, -0.11, -0.11, 0]]
  ]),
  clip('curious', 2.0, [
    ['Neck', [0, 0, 1], [0, -0.15, -0.12, 0]],
    ['Head', [0, 1, 0], [0, 0.12, 0.14, 0]]
  ]),
  clip('surprised', 1.1, [
    ['Neck', [1, 0, 0], [0, -0.14, -0.08, 0]],
    ['ArmL', [0, 0, 1], [0, -0.28, -0.18, 0]],
    ['ArmR', [0, 0, 1], [0, 0.28, 0.18, 0]]
  ]),
  clip('happy', 1.6, [
    ['Torso', [0, 0, 1], [0, -0.05, 0.05, -0.03, 0]],
    ['ArmL', [0, 0, 1], [0, -0.25, -0.14, 0]],
    ['ArmR', [0, 0, 1], [0, 0.25, 0.14, 0]]
  ]),
  clip('lookAround', 2.6, [
    ['Neck', [0, 1, 0], [0, -0.26, -0.22, 0.26, 0.22, 0]],
    ['Head', [0, 0, 1], [0, 0.04, 0.04, -0.04, -0.04, 0]]
  ]),
  clip('wakeup', 1.8, [
    ['Neck', [1, 0, 0], [0.16, 0.14, -0.08, 0]],
    ['ArmL', [0, 0, 1], [0, -0.22, -0.1, 0]],
    ['ArmR', [0, 0, 1], [0, 0.22, 0.1, 0]]
  ])
];

// Merge rigid same-material siblings to keep draw calls minimal while keeping animated groups intact.
root.traverse((parent) => {
  const buckets = new Map();
  for (const child of parent.children) {
    if (!child.isMesh || child.name === 'Display') continue;
    const items = buckets.get(child.material) || [];
    items.push(child);
    buckets.set(child.material, items);
  }
  for (const [material, items] of buckets) {
    if (items.length < 2) continue;
    const parts = items.map((item) => {
      item.updateMatrix();
      return item.geometry.clone().applyMatrix4(item.matrix);
    });
    const geometry = mergeGeometries(parts);
    if (!geometry) {
      for (const part of parts) part.dispose();
      continue;
    }
    const combined = new THREE.Mesh(geometry, material);
    combined.name = parent.name + '_' + (material.name || 'Detail');
    for (const item of items) parent.remove(item);
    parent.add(combined);
    for (const part of parts) part.dispose();
  }
});

const bytes = await new GLTFExporter().parseAsync(root, { binary: true, animations: clips });
writeFileSync('public/assets/oreo/prototype.glb', Buffer.from(bytes));

let triangles = 0;
let meshes = 0;
root.traverse((o) => {
  if (o.isMesh) {
    meshes++;
    triangles += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3;
  }
});

writeFileSync(
  'public/assets/oreo/manifest.json',
  JSON.stringify(
    {
      status: 'oreo-nova-v5-locked-reference',
      version: 5,
      three: '0.180.0',
      bytes: bytes.byteLength,
      triangles,
      meshes,
      rig: 'articulated neck, head, torso and side movement modules matching Oreo Nova reference',
      clips: clips.map((c) => c.name),
      sha256: createHash('sha256').update(Buffer.from(bytes)).digest('hex')
    },
    null,
    2
  )
);

console.log(JSON.stringify({ bytes: bytes.byteLength, triangles, drawCalls: meshes }));
