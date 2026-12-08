import * as THREE from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/GLTFLoader.js';
import { RoomEnvironment } from '../vendor/three/RoomEnvironment.js';
import { AnimationMachine } from './animation-machine.mjs';
import { createFace, expressions } from './face.mjs';

export const bodyMaterials = Object.freeze({
  champagne: { color: 0xe5dccb, pod: 0xe1d7c6, roughness: 0.33, metalness: 0.03, clearcoat: 0.55 },
  pearl_titanium: { color: 0xdfe4ea, pod: 0xd8dee6, roughness: 0.26, metalness: 0.22, clearcoat: 0.68 },
  graphite: { color: 0x343b44, pod: 0x2d333c, roughness: 0.32, metalness: 0.38, clearcoat: 0.55 },
  soft_lavender: { color: 0xdcd6ea, pod: 0xd4cde4, roughness: 0.34, metalness: 0.04, clearcoat: 0.55 },
  glacier_blue: { color: 0xd5e4ee, pod: 0xccdde9, roughness: 0.32, metalness: 0.06, clearcoat: 0.58 },
  warm_sand: { color: 0xd9c8b4, pod: 0xd1bfa9, roughness: 0.4, metalness: 0.03, clearcoat: 0.38 }
});

const expressionFor = {
  calm: 'neutral',
  blink: 'neutral',
  doubleBlink: 'neutral',
  breathe: 'neutral',
  wave: 'happy',
  nod: 'acknowledging',
  smile: 'smiling',
  laugh: 'laughing',
  lookAround: 'curious',
  wakeup: 'surprised',
  thinking: 'thinking',
  listening: 'attentive',
  speaking: 'attentive',
  happy: 'happy',
  concerned: 'concerned',
  recovery: 'recovery',
  surprised: 'surprised',
  sleepy: 'sleepy',
  focus: 'focused',
  celebrate: 'celebrating',
  point: 'curious',
  reminder: 'attentive',
  drag: 'surprised',
  stretch: 'sleepy',
  curious: 'curious',
  playful: 'playful'
};

const lightingPresets = {
  studio: { key: 2.9, keyColor: 0xfff5e8, fill: 1.15, rim: 2.25, rimColor: 0xd0e6ff, env: 0.58 },
  daylight: { key: 3.3, keyColor: 0xffffff, fill: 1.4, rim: 1.9, rimColor: 0xe2f0ff, env: 0.68 },
  contrast: { key: 3.6, keyColor: 0xfff1de, fill: 0.78, rim: 3.1, rimColor: 0x9fd2ff, env: 0.45 },
  warm: { key: 2.8, keyColor: 0xffe4c4, fill: 1.05, rim: 2.0, rimColor: 0xffd7b5, env: 0.52 }
};

export async function createRenderer(host, prefs, options = {}) {
  const width = options.width || 248;
  const height = options.height || 276;

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setSize(width, height);
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(29, width / height, 0.1, 40);
  let viewAngle = options.angle ?? 0.34;
  let zoom = 1;
  const aim = new THREE.Vector3(0, 0.94, 0);

  function cameraView() {
    const dist = 5.45 / zoom;
    camera.position.set(Math.sin(viewAngle) * dist, 1.05 + 0.62 / zoom, Math.cos(viewAngle) * dist);
    camera.lookAt(aim);
  }
  cameraView();

  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, 0.045);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.58;
  room.dispose();
  pmrem.dispose();

  const fill = new THREE.HemisphereLight(0xdcebff, 0x8a8175, 1.15);
  scene.add(fill);

  const key = new THREE.DirectionalLight(0xfff5e8, 2.9);
  key.position.set(-2.4, 6.2, 3.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -2;
  key.shadow.camera.right = 2;
  key.shadow.camera.top = 2.8;
  key.shadow.camera.bottom = -1;
  key.shadow.normalBias = 0.025;
  key.shadow.bias = -0.00025;
  key.shadow.radius = 3.2;
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xd0e6ff, 2.25);
  rim.position.set(2.8, 3.2, -3.2);
  scene.add(rim);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ opacity: 0.09 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.015;
  floor.receiveShadow = true;
  scene.add(floor);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sc = shadowCanvas.getContext('2d');
  const gradient = sc.createRadialGradient(64, 64, 6, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(26, 34, 44, 0.28)');
  gradient.addColorStop(0.55, 'rgba(26, 34, 44, 0.09)');
  gradient.addColorStop(1, 'rgba(26, 34, 44, 0)');
  sc.fillStyle = gradient;
  sc.fillRect(0, 0, 128, 128);

  const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 1.9),
    new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false })
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.018;
  scene.add(contact);

  const dock = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.88, 0.94, 0.055, 64),
    new THREE.MeshPhysicalMaterial({ color: 0x3b444f, roughness: 0.3, metalness: 0.65, clearcoat: 0.4 })
  );
  base.position.y = 0.025;
  dock.add(base);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.84, 0.011, 8, 64),
    new THREE.MeshStandardMaterial({ color: 0x32e2ff, emissive: 0x10c8f5, emissiveIntensity: 0.7, roughness: 0.3 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.056;
  dock.add(ring);
  dock.visible = false;
  scene.add(dock);

  let gltf;
  try {
    gltf = await new GLTFLoader().loadAsync('/assets/oreo/prototype.glb');
  } catch (e) {
    environment.dispose();
    shadowTexture.dispose();
    renderer.dispose();
    throw e;
  }

  const pose = new THREE.Group();
  pose.add(gltf.scene);
  scene.add(pose);

  const accents = new Set();
  const shells = new Set();
  const pods = new Set();
  gltf.scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      for (const m of [o.material].flat()) {
        if (m.name === 'IceBlue') accents.add(m);
        if (m.name === 'Ceramic') shells.add(m);
        if (m.name === 'CeramicPod') pods.add(m);
      }
    }
  });

  const face = createFace();
  const display = gltf.scene.getObjectByName('Display');
  display.material.map = face.texture;
  display.material.emissiveMap = face.texture;
  display.material.color.set(0x05070a);
  display.material.emissive.set(0xffffff);
  display.material.emissiveIntensity = 0.94;
  display.material.roughness = 0.05;
  display.material.clearcoat = 1.0;
  display.material.clearcoatRoughness = 0.04;
  display.material.needsUpdate = true;

  host.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const mixer = new THREE.AnimationMixer(gltf.scene);
  const machine = new AnimationMachine();
  const actions = new Map(gltf.animations.map((c) => [c.name, mixer.clipAction(c)]));

  let raf = 0;
  let timer = 0;
  let glanceTimer = 0;
  let disposed = false;
  let paused = false;
  let prev = 0;
  let activeUntil = 0;
  let currentAction = null;
  let frames = 0;
  let maxGap = 0;
  let lastFrame = 0;
  let slow = 0;
  let low = false;
  let autoQuality = true;
  let lastShadow = 0;
  let lastFace = 0;
  let forcedFace = null;
  let rotation = false;
  let idleEnabled = options.idle !== false;
  let blinkStart = -10;
  let doubleBlink = false;
  let lastState = '';
  let poseX = 0;
  let poseZ = 0;
  let poseY = 0;
  let lastInteractionAt = performance.now();
  let sleeping = false;
  let autonomousGaze = { x: 0, y: 0, until: 0 };

  const gaps = [];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = { x: 0, y: 0 };

  function isMotionAllowed() {
    return !prefs.focus && !prefs.reducedMotion && !reduced.matches && prefs.intensity !== 'off';
  }

  function applyAppearance(p) {
    const matPreset = bodyMaterials[p.bodyMaterial] || bodyMaterials.champagne;
    for (const m of shells) {
      m.color.setHex(matPreset.color);
      m.roughness = matPreset.roughness;
      m.metalness = matPreset.metalness;
      m.clearcoat = matPreset.clearcoat;
    }
    for (const m of pods) {
      m.color.setHex(matPreset.pod);
      m.roughness = matPreset.roughness + 0.01;
      m.metalness = matPreset.metalness;
      m.clearcoat = matPreset.clearcoat;
    }
    face.setEyeColour(p.eyeColour || 'ice_blue');

    const rawAccent = p.accent || '#89d8f3';
    const colorHex = rawAccent.toLowerCase() === '#89d8f3' ? '#19d4ff' : rawAccent;
    const glowEnabled = p.accentGlow !== false;
    const glowIntensity = glowEnabled ? Number(p.accentIntensity ?? 1.25) : 0;
    for (const m of accents) {
      m.color.set(glowEnabled ? colorHex : '#2d3748');
      m.emissive.set(colorHex);
      m.emissiveIntensity = glowIntensity;
    }

    if (p.scale !== undefined) {
      pose.scale.setScalar(THREE.MathUtils.clamp(Number(p.scale), 0.72, 1.18));
    }
  }

  applyAppearance(prefs);

  function draw(t) {
    raf = 0;
    if (disposed || paused || document.hidden) return;
    if (low && t - lastFrame < 32) {
      raf = requestAnimationFrame(draw);
      return;
    }

    const gap = Math.max(0, t - prev);
    const dt = Math.min(gap / 1000, 0.05);
    prev = t;
    lastFrame = t;

    const state = machine.tick();
    const seconds = t / 1000;
    const motion = isMotionAllowed();
    const intensityScale =
      prefs.intensity === 'subtle' ? 0.55 : prefs.intensity === 'expressive' ? 1.2 : 1.0;

    mixer.update(motion ? dt : 0);

    if (state !== lastState) {
      if (!forcedFace) face.select(expressionFor[state] || 'neutral');
      lastState = state;
    }

    const k = 1 - Math.exp(-dt * 7.5);
    const expression = forcedFace || expressionFor[state] || 'neutral';

    let targetX =
      expression === 'surprised'
        ? -0.08
        : expression === 'curious'
          ? 0.06
          : expression === 'proud'
            ? -0.03
            : expression === 'sleepy'
              ? 0.1
              : expression === 'concerned' || expression === 'error'
                ? 0.065
                : 0;
    let targetZ =
      expression === 'confused'
        ? 0.09
        : expression === 'curious'
          ? -0.075
          : expression === 'thinking'
            ? -0.06
            : expression === 'playful'
              ? -0.055
              : 0;
    const activePointer =
      prefs.cursorTracking !== false && (pointer.x !== 0 || pointer.y !== 0)
        ? pointer
        : t < autonomousGaze.until
          ? autonomousGaze
          : { x: 0, y: 0 };

    let targetYaw = activePointer.x * 0.15;

    if (state === 'speaking' && motion) {
      targetX += Math.sin(seconds * 5.2) * 0.028 * intensityScale;
      targetZ += Math.cos(seconds * 2.6) * 0.02 * intensityScale;
    } else if (state === 'listening' && motion) {
      targetX += 0.035;
      targetZ += -0.03;
    } else if (state === 'reminder' && motion) {
      targetX += Math.sin(seconds * 4.2) * 0.04;
    }

    poseX += (targetX * intensityScale - poseX) * k;
    poseZ += (targetZ * intensityScale - poseZ) * k;
    pose.rotation.x = motion ? poseX : 0;
    pose.rotation.z = motion ? poseZ : 0;

    const desiredY = rotation ? seconds * 0.65 : targetYaw;
    pose.rotation.y += (desiredY - pose.rotation.y) * k;

    const breatheAmp = 0.0075 * intensityScale;
    const targetPosY = motion && idleEnabled ? Math.sin(seconds * 1.45) * breatheAmp : 0;
    poseY += (targetPosY - poseY) * k;
    pose.position.y = poseY;

    // Single or double blink curve
    const blinkElapsed = seconds - blinkStart;
    let lid = 1;
    if (blinkElapsed >= 0 && blinkElapsed <= 0.22) {
      lid = 1 - Math.sin((blinkElapsed / 0.22) * Math.PI) * 0.96;
    } else if (doubleBlink && blinkElapsed >= 0.27 && blinkElapsed <= 0.48) {
      lid = 1 - Math.sin(((blinkElapsed - 0.27) / 0.21) * Math.PI) * 0.96;
    }

    if (t - lastFace >= 24 || !motion) {
      face.draw(motion ? Math.min((t - lastFace) / 1000, 0.1) : 1, seconds, lid, activePointer);
      lastFace = t;
    }

    if (t - lastShadow >= 33) {
      renderer.shadowMap.needsUpdate = true;
      lastShadow = t;
    }

    renderer.render(scene, camera);
    frames++;
    maxGap = Math.max(maxGap, gap);

    if (gap > 0 && frames > 5) {
      gaps.push(gap);
      if (gaps.length > 240) gaps.shift();
      if (autoQuality && gap > 26 && ++slow > 50) {
        low = true;
        renderer.setPixelRatio(1);
      }
    }

    if ((t < activeUntil || rotation) && motion) {
      raf = requestAnimationFrame(draw);
    }
  }

  function wake(seconds = 1) {
    if (disposed || paused || document.hidden) return;
    activeUntil = Math.max(activeUntil, performance.now() + seconds * 1000);
    if (!raf) {
      prev = performance.now();
      raf = requestAnimationFrame(draw);
    }
  }

  function gesture(name, force = false) {
    if (disposed || !machine.request(name, { force })) return false;
    forcedFace = null;
    const now = performance.now();
    if (name === 'blink' || name === 'doubleBlink') {
      blinkStart = now / 1000;
      doubleBlink = name === 'doubleBlink';
    } else {
      doubleBlink = false;
    }

    currentAction?.fadeOut(0.24);
    const clipMap = {
      reminder: 'nod',
      recovery: 'concerned',
      smile: 'happy',
      playful: 'curious'
    };
    const clipName = clipMap[name] || name;
    const action = actions.get(clipName);
    if (action && isMotionAllowed()) {
      action.reset().setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = false;
      action.fadeIn(0.22).play();
      currentAction = action;
    }

    face.select(expressionFor[name] || 'neutral');
    lastState = name;
    wake(name === 'blink' ? 0.45 : name === 'doubleBlink' ? 0.65 : Math.max(2.5, (action?.getClip().duration || 1.2) + 0.5));
    return true;
  }

  // Autonomous Local Living Behaviour Engine (zero Groq calls)
  let lastSmileAt = 0;
  let lastStretchAt = 0;
  let lastLookAt = 0;
  let lastPlayfulAt = 0;

  function pickIdleActivity() {
    const now = performance.now();
    const personality = prefs.personality || 'friendly';
    const intensity = prefs.intensity || 'balanced';

    // Inactivity sleep check (~3 minutes idle)
    if (prefs.sleepInactivity !== false && now - lastInteractionAt > 180000) {
      sleeping = true;
      gesture('sleepy', false);
      return;
    }
    if (sleeping) {
      sleeping = false;
      if (prefs.wakeAnimation !== false) gesture('wakeup', true);
      return;
    }

    if (prefs.idleActivities === false || intensity === 'off') return;
    if (intensity === 'subtle') {
      // Quiet mode: only natural blinking
      gesture('blink', false);
      return;
    }

    const freqMult = intensity === 'expressive' ? 0.6 : 1.0;
    const pool = [
      { name: 'blink', weight: 46 },
      { name: 'doubleBlink', weight: 14 }
    ];

    if (now - lastLookAt > 20000 * freqMult) {
      pool.push({ name: 'lookAround', weight: personality === 'professional' ? 8 : 14 });
    }
    if (prefs.occasionalSmiling !== false && now - lastSmileAt > 45000 * freqMult) {
      pool.push({ name: 'smile', weight: personality === 'professional' ? 6 : 16 });
    }
    if (now - lastStretchAt > 120000 * freqMult) {
      pool.push({ name: 'stretch', weight: 7 });
    }
    if (prefs.playfulExpressions !== false && personality !== 'professional' && now - lastPlayfulAt > 60000 * freqMult) {
      pool.push({ name: 'playful', weight: personality === 'playful' ? 14 : 6 });
      if (personality === 'playful') pool.push({ name: 'happy', weight: 8 });
    }

    const total = pool.reduce((s, item) => s + item.weight, 0);
    let r = Math.random() * total;
    let chosen = 'blink';
    for (const item of pool) {
      r -= item.weight;
      if (r <= 0) {
        chosen = item.name;
        break;
      }
    }

    if (chosen === 'smile') lastSmileAt = now;
    if (chosen === 'stretch') lastStretchAt = now;
    if (chosen === 'lookAround') lastLookAt = now;
    if (chosen === 'playful' || chosen === 'happy') lastPlayfulAt = now;

    if (forcedFace && (chosen === 'blink' || chosen === 'doubleBlink')) {
      blinkStart = now / 1000;
      doubleBlink = chosen === 'doubleBlink';
      wake(0.65);
    } else {
      gesture(chosen, false);
    }
  }

  function scheduleIdle() {
    clearTimeout(timer);
    if (disposed || paused) return;
    if (idleEnabled && !document.hidden && isMotionAllowed()) {
      pickIdleActivity();
    }
    const baseMs = prefs.intensity === 'expressive' ? 2800 : prefs.intensity === 'subtle' ? 6500 : 3500;
    const spanMs = prefs.intensity === 'expressive' ? 3200 : 4500;
    timer = setTimeout(scheduleIdle, baseMs + Math.random() * spanMs);
  }

  function scheduleGlance() {
    clearTimeout(glanceTimer);
    if (disposed || paused) return;
    if (idleEnabled && !document.hidden && isMotionAllowed() && prefs.idleActivities !== false && prefs.intensity !== 'subtle') {
      autonomousGaze = {
        x: (Math.random() - 0.5) * 0.85,
        y: (Math.random() - 0.5) * 0.45,
        until: performance.now() + 1800 + Math.random() * 1400
      };
      wake(2.2);
    }
    glanceTimer = setTimeout(scheduleGlance, 10000 + Math.random() * 18000);
  }

  const noteActivity = () => {
    const wasSleeping = sleeping;
    lastInteractionAt = performance.now();
    if (wasSleeping && !paused && !disposed) {
      sleeping = false;
      if (prefs.wakeAnimation !== false && isMotionAllowed()) {
        gesture('wakeup', true);
      }
    }
  };

  const move = (e) => {
    noteActivity();
    if (prefs.cursorTracking === false) return;
    const r = host.getBoundingClientRect();
    const near =
      e.clientX > r.left - 90 && e.clientX < r.right + 90 && e.clientY > r.top - 70 && e.clientY < r.bottom + 70;
    const x = near ? THREE.MathUtils.clamp((e.clientX - r.left - r.width / 2) / r.width, -0.65, 0.65) : 0;
    const y = near ? THREE.MathUtils.clamp((e.clientY - r.top - r.height / 2) / r.height, -0.45, 0.45) : 0;
    if (x !== pointer.x || y !== pointer.y) {
      pointer.x = x;
      pointer.y = y;
      wake(0.55);
    }
  };

  const visibility = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    clearTimeout(timer);
    clearTimeout(glanceTimer);
    if (!document.hidden && !paused) {
      wake(0.2);
      scheduleIdle();
      scheduleGlance();
    }
  };

  const loss = (e) => {
    e.preventDefault();
    host.dispatchEvent(new CustomEvent('oreo-render-error'));
  };

  window.addEventListener('pointermove', move);
  window.addEventListener('keydown', noteActivity, { passive: true });
  document.addEventListener('visibilitychange', visibility);
  renderer.domElement.addEventListener('webglcontextlost', loss);

  wake(0.8);
  scheduleIdle();
  scheduleGlance();

  return {
    gesture,
    expression(name) {
      if (!Object.hasOwn(expressions, name)) return false;
      const movement = {
        excited: 'celebrate',
        celebrating: 'celebrate',
        laughing: 'laugh',
        smiling: 'smile',
        proud: 'nod',
        acknowledging: 'nod',
        curious: 'curious',
        playful: 'playful',
        concerned: 'concerned',
        error: 'concerned',
        recovery: 'concerned',
        surprised: 'surprised',
        happy: 'happy',
        sleepy: 'sleepy'
      }[name];
      if (movement) gesture(movement, true);
      else currentAction?.fadeOut(0.25);
      face.select(name);
      forcedFace = name;
      wake(1.5);
      return true;
    },
    configure(settings = {}) {
      if (settings.angle !== undefined) viewAngle = Number(settings.angle);
      if (settings.zoom !== undefined) zoom = THREE.MathUtils.clamp(Number(settings.zoom), 0.65, 1.5);
      if (settings.rotate !== undefined) rotation = Boolean(settings.rotate);
      if (settings.idle !== undefined) idleEnabled = Boolean(settings.idle);
      if (settings.shadows !== undefined) {
        renderer.shadowMap.enabled = Boolean(settings.shadows);
        floor.visible = contact.visible = Boolean(settings.shadows);
      }
      if (settings.lighting && lightingPresets[settings.lighting]) {
        const p = lightingPresets[settings.lighting];
        key.intensity = p.key;
        key.color.setHex(p.keyColor);
        fill.intensity = p.fill;
        rim.intensity = p.rim;
        rim.color.setHex(p.rimColor);
        scene.environmentIntensity = p.env;
      }
      if (settings.light !== undefined) key.intensity = Number(settings.light);
      if (settings.rim !== undefined) rim.intensity = Number(settings.rim);
      if (settings.roughness !== undefined) {
        for (const m of shells) m.roughness = Number(settings.roughness);
        for (const m of pods) m.roughness = Number(settings.roughness) + 0.01;
      }
      if (settings.clearcoat !== undefined) {
        for (const m of shells) m.clearcoat = Number(settings.clearcoat);
        for (const m of pods) m.clearcoat = Number(settings.clearcoat);
      }
      if (settings.glow !== undefined) {
        for (const m of accents) m.emissiveIntensity = Number(settings.glow);
      }
      if (settings.quality) {
        autoQuality = settings.quality === 'auto';
        low = settings.quality === 'low';
        renderer.setPixelRatio(
          settings.quality === 'high' ? Math.min(devicePixelRatio, 2) : low ? 1 : Math.min(devicePixelRatio, 1.75)
        );
      }
      if (settings.concept) {
        dock.visible = settings.concept === 'B';
        scene.environmentIntensity = settings.concept === 'C' ? 0.72 : 0.58;
        contact.material.color.set(settings.concept === 'C' ? 0xd2e7ff : 0xffffff);
      }
      if (settings.size !== undefined) pose.scale.setScalar(Number(settings.size));
      cameraView();
      wake(1.2);
    },
    update(p) {
      prefs = { ...prefs, ...p };
      applyAppearance(prefs);
      if (prefs.focus) machine.request('focus', { force: true });
      else if (machine.state === 'focus') machine.request('calm', { force: true });
      wake(0.8);
    },
    pause() {
      paused = true;
      cancelAnimationFrame(raf);
      raf = 0;
      clearTimeout(timer);
      clearTimeout(glanceTimer);
    },
    resume() {
      if (!paused || disposed) return;
      paused = false;
      wake(0.6);
      scheduleIdle();
      scheduleGlance();
    },
    resetMetrics() {
      gaps.length = 0;
      frames = 0;
      maxGap = 0;
      slow = 0;
    },
    metrics() {
      const sorted = [...gaps].sort((a, b) => a - b);
      return {
        frames,
        maxFrameMs: maxGap,
        activeFps: gaps.length ? 1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length) : 0,
        p95FrameMs: sorted[Math.floor(sorted.length * 0.95)] || 0,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        quality: low ? 'low' : 'standard',
        expression: face.name
      };
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      clearTimeout(glanceTimer);
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('keydown', noteActivity);
      renderer.domElement.removeEventListener('webglcontextlost', loss);
      mixer.stopAllAction();
      mixer.uncacheRoot(gltf.scene);
      const materials = new Set();
      const geometries = new Set();
      scene.traverse((o) => {
        if (o.geometry) geometries.add(o.geometry);
        for (const m of [o.material].flat()) if (m) materials.add(m);
      });
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      face.dispose();
      environment.dispose();
      shadowTexture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
