import * as THREE from '../vendor/three/three.module.min.js';

export const eyeColours = Object.freeze({
  ice_blue: { top: [242, 249, 255], bot: [204, 232, 255], glow: 'rgba(165, 224, 255, 0.58)' },
  mint_green: { top: [232, 255, 245], bot: [164, 245, 210], glow: 'rgba(130, 240, 195, 0.56)' },
  soft_violet: { top: [244, 238, 255], bot: [202, 182, 255], glow: 'rgba(185, 160, 255, 0.56)' },
  amber: { top: [255, 244, 218], bot: [255, 206, 122], glow: 'rgba(255, 198, 105, 0.56)' },
  rose: { top: [255, 234, 242], bot: [255, 178, 206], glow: 'rgba(255, 165, 198, 0.56)' },
  frost_white: { top: [255, 255, 255], bot: [228, 236, 244], glow: 'rgba(235, 244, 255, 0.52)' }
});

const base = {
  wl: 1, wr: 1,
  hl: 1, hr: 1,
  rl: 0.44, rr: 0.44,
  sl: 0, sr: 0,
  tl: 0, tr: 0,
  bl: 0, br: 0,
  al: 0, ar: 0,
  winkL: 0, winkR: 0,
  ox: 0, oy: 0,
  sep: 0,
  mouth: 0,
  smile: 0.35,
  open: 0,
  glow: 1,
  tint: 0
};

export const expressions = Object.freeze({
  neutral: {},
  smiling: {
    wl: 1.05, wr: 1.05, hl: 0.88, hr: 0.88,
    al: 0.55, ar: 0.55, bl: 0.22, br: 0.22,
    mouth: 0.55, smile: 0.72, glow: 1.08
  },
  happy: {
    wl: 1.08, wr: 1.08, hl: 0.72, hr: 0.72,
    al: 0.95, ar: 0.95, bl: 0.38, br: 0.38,
    oy: -0.06, glow: 1.12
  },
  laughing: {
    wl: 1.12, wr: 1.12, hl: 0.58, hr: 0.58,
    al: 1.0, ar: 1.0, bl: 0.44, br: 0.44,
    winkL: 0.85, winkR: 0.85, oy: -0.08,
    mouth: 0.95, smile: 1.0, open: 0.52, glow: 1.22
  },
  excited: {
    wl: 1.12, wr: 1.12, hl: 1.18, hr: 1.18,
    al: 0.35, ar: 0.35, oy: -0.08,
    mouth: 0.85, smile: 0.9, open: 0.35, glow: 1.2
  },
  thinking: {
    wl: 0.95, wr: 1.02, hl: 0.62, hr: 0.92,
    tl: 0.32, tr: 0.08, sl: -0.06, sr: -0.04,
    ox: 0.42, oy: -0.28, glow: 0.92
  },
  curious: {
    wl: 0.94, wr: 1.12, hl: 0.84, hr: 1.12,
    sl: 0.08, sr: -0.06, ox: 0.25, oy: -0.1,
    mouth: 0.25, smile: 0.25, glow: 1.06
  },
  confused: {
    wl: 0.94, wr: 1.08, hl: 0.68, hr: 1.06,
    tl: 0.25, tr: 0.0, sl: 0.16, sr: -0.12,
    ox: -0.18, oy: -0.05, mouth: 0.45, smile: -0.25
  },
  concerned: {
    wl: 0.96, wr: 0.96, hl: 0.78, hr: 0.78,
    tl: 0.18, tr: 0.18, sl: -0.2, sr: 0.2,
    oy: 0.12, mouth: 0.4, smile: -0.35, glow: 0.88
  },
  surprised: {
    wl: 1.08, wr: 1.08, hl: 1.26, hr: 1.26,
    oy: -0.08, sep: 0.05,
    mouth: 0.9, smile: 0, open: 0.85, glow: 1.22
  },
  proud: {
    wl: 1.06, wr: 1.06, hl: 0.68, hr: 0.68,
    tl: 0.16, tr: 0.16, bl: 0.28, br: 0.28,
    al: 0.55, ar: 0.55, mouth: 0.5, smile: 0.75, glow: 1.1
  },
  focused: {
    wl: 1.08, wr: 1.08, hl: 0.48, hr: 0.48,
    tl: 0.26, tr: 0.26, bl: 0.18, br: 0.18,
    glow: 0.85
  },
  sleepy: {
    wl: 1.04, wr: 1.04, hl: 0.34, hr: 0.34,
    tl: 0.58, tr: 0.58, sl: 0.05, sr: -0.05,
    oy: 0.18, glow: 0.65
  },
  celebrating: {
    wl: 1.14, wr: 1.14, hl: 0.66, hr: 0.66,
    al: 1.0, ar: 1.0, bl: 0.42, br: 0.42,
    winkL: 0.45, winkR: 0.45, oy: -0.1,
    mouth: 0.95, smile: 1.0, open: 0.45, glow: 1.25
  },
  acknowledging: {
    wl: 1.04, wr: 1.04, hl: 0.84, hr: 0.84,
    al: 0.45, ar: 0.45, bl: 0.2, br: 0.2,
    mouth: 0.45, smile: 0.65, glow: 1.06
  },
  error: {
    wl: 0.92, wr: 0.92, hl: 0.74, hr: 0.74,
    tl: 0.2, tr: 0.2, sl: -0.18, sr: 0.18,
    oy: 0.1, mouth: 0.45, smile: -0.3, glow: 0.9, tint: 0.75
  },
  recovery: {
    wl: 0.94, wr: 1.02, hl: 0.78, hr: 0.88,
    tl: 0.15, tr: 0.08, sl: -0.12, sr: 0.1,
    oy: 0.05, mouth: 0.35, smile: 0.15, glow: 0.95, tint: 0.35
  },
  playful: {
    wl: 1.06, wr: 1.12, hl: 1.06, hr: 0.52,
    ar: 0.95, br: 0.35, winkR: 0.85,
    sl: -0.04, ox: 0.12, mouth: 0.65, smile: 0.85, glow: 1.14
  },
  attentive: {
    wl: 1.04, wr: 1.04, hl: 1.06, hr: 1.06,
    oy: -0.03, glow: 1.1
  }
});

export function createFace() {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = true;
  texture.anisotropy = 2;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;

  let current = { ...base };
  let target = { ...base };
  let name = 'neutral';
  let eyePalette = eyeColours.ice_blue;
  let blink = 1;
  let gaze = { x: 0, y: 0 };

  function select(value) {
    if (!Object.hasOwn(expressions, value)) return false;
    name = value;
    target = { ...base, ...expressions[value] };
    return true;
  }

  function setEyeColour(key) {
    eyePalette = eyeColours[key] || eyeColours.ice_blue;
  }

  function drawRoundedOval(w, h, rFrac, arch) {
    const hw = w / 2;
    const hh = h / 2;
    const bend = arch * Math.min(26, hh * 0.65);
    const steps = 40;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      const x = hw * Math.sign(c) * Math.pow(Math.abs(c), 0.72);
      const yBase = hh * Math.sign(s) * Math.pow(Math.abs(s), 0.72);
      const y = yBase - bend * (1 - (x / hw) * (x / hw)) * (s < 0 ? 0.65 : 1.0);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawEye(cx, cy, w, h, round, slant, topLid, botLid, arch, wink, glow, tint) {
    ctx.save();
    const gx = gaze.x * 18 + current.ox * 24;
    const gy = gaze.y * 12 + current.oy * 18;
    ctx.translate(cx + gx, cy + gy);
    ctx.rotate(slant);

    const effectiveH = Math.max(5, h * blink * (1 - wink * 0.72));
    const [tr, tg, tb] = eyePalette.top;
    const [br, bg, bb] = eyePalette.bot;

    const r0 = Math.round(tr + tint * (255 - tr));
    const g0 = Math.round(tg - tint * 24);
    const b0 = Math.round(tb - tint * 75);
    const r1 = Math.round(br + tint * (245 - br));
    const g1 = Math.round(bg - tint * 45);
    const b1 = Math.round(bb - tint * 110);

    const grad = ctx.createLinearGradient(0, -effectiveH / 2, 0, effectiveH / 2);
    grad.addColorStop(0, `rgb(${r0},${g0},${b0})`);
    grad.addColorStop(1, `rgb(${r1},${g1},${b1})`);

    ctx.shadowColor = tint > 0.2 ? 'rgba(255, 195, 115, 0.55)' : eyePalette.glow;
    ctx.shadowBlur = 16 * glow;
    ctx.fillStyle = grad;

    if (wink > 0.65 && blink > 0.4) {
      ctx.lineCap = 'round';
      ctx.lineWidth = 18;
      ctx.strokeStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-w * 0.44, 8);
      ctx.quadraticCurveTo(0, -effectiveH * 0.62, w * 0.44, 8);
      ctx.stroke();
    } else {
      drawRoundedOval(w, effectiveH, round, arch);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(-w * 0.18, -effectiveH * 0.24, w * 0.13, Math.max(2, effectiveH * 0.14), -0.25, 0, Math.PI * 2);
      ctx.fill();

      if (topLid > 0.02) {
        ctx.fillStyle = '#040609';
        ctx.fillRect(-w * 0.65, -effectiveH * 0.65, w * 1.3, effectiveH * topLid * 1.05);
      }
      if (botLid > 0.02) {
        ctx.fillStyle = '#040609';
        ctx.beginPath();
        ctx.ellipse(0, effectiveH * (0.58 - botLid * 0.36), w * 0.68, effectiveH * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function draw(dt, t, blinkAmount = 1, pointer = { x: 0, y: 0 }) {
    blink = blinkAmount;
    gaze = pointer;

    const k = 1 - Math.exp(-dt * 12);
    for (const key of Object.keys(base)) {
      current[key] += (target[key] - current[key]) * k;
    }

    ctx.fillStyle = '#040609';
    ctx.fillRect(0, 0, 640, 420);

    const eyeY = 205;
    const baseSep = 112 + current.sep * 120;
    const eyeW = 104;
    const eyeH = 144;

    drawEye(
      320 - baseSep,
      eyeY,
      eyeW * current.wl,
      eyeH * current.hl,
      current.rl,
      current.sl,
      current.tl,
      current.bl,
      current.al,
      current.winkL,
      current.glow,
      current.tint
    );

    drawEye(
      320 + baseSep,
      eyeY,
      eyeW * current.wr,
      eyeH * current.hr,
      current.rr,
      current.sr,
      current.tr,
      current.br,
      current.ar,
      current.winkR,
      current.glow,
      current.tint
    );

    if (current.mouth > 0.05) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.88, current.mouth);
      const [tr, tg, tb] = eyePalette.top;
      ctx.strokeStyle = current.tint > 0.2 ? '#ffdcb0' : `rgb(${tr},${tg},${tb})`;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.shadowColor = eyePalette.glow;
      ctx.shadowBlur = 8;

      const mx = 320 + gaze.x * 8 + current.ox * 10;
      const my = 314 + gaze.y * 4;
      ctx.beginPath();
      if (current.open > 0.18) {
        ctx.ellipse(mx, my, 12 + current.smile * 8, 6 + current.open * 13, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.moveTo(mx - 20, my);
        ctx.quadraticCurveTo(mx, my + current.smile * 20, mx + 20, my);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (name === 'thinking') {
      ctx.save();
      const [tr, tg, tb] = eyePalette.top;
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * 4.5 - i * 0.9));
        ctx.fillStyle = `rgb(${tr},${tg},${tb})`;
        ctx.beginPath();
        ctx.arc(298 + i * 22, 338, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (name === 'celebrating' || name === 'laughing') {
      ctx.save();
      const [tr, tg, tb] = eyePalette.top;
      ctx.fillStyle = `rgb(${tr},${tg},${tb})`;
      for (let i = 0; i < 4; i++) {
        const phase = t * 3.2 + i * 1.6;
        ctx.globalAlpha = 0.3 + 0.55 * Math.abs(Math.sin(phase));
        const sx = i % 2 === 0 ? 112 + i * 15 : 528 - i * 15;
        const sy = 105 + Math.sin(phase * 0.7) * 18 + (i > 1 ? 150 : 0);
        ctx.beginPath();
        ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    texture.needsUpdate = true;
  }

  draw(1, 0);
  return {
    texture,
    select,
    setEyeColour,
    draw,
    get name() {
      return name;
    },
    dispose() {
      texture.dispose();
    }
  };
}
