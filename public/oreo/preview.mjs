import { createRenderer } from './renderer.mjs';
import { expressions } from './face.mjs';

const $ = (s) => document.querySelector(s);
const prefs = { focus: false, intensity: 'balanced', accent: '#89d8f3' };

try {
  const access = await fetch('/api/oreo/preview-config');
  if (!access.ok) throw Error('Development preview disabled.');

  const compact = new URLSearchParams(location.search).has('compact');
  const runtime = await createRenderer($('#character'), prefs, {
    width: compact ? 248 : 650,
    height: compact ? 276 : 600
  });
  runtime.configure({ idle: false });
  $('#loading').hidden = true;
  window.oreoPreview = runtime;

  const select = (parent, button) => {
    for (const b of parent.querySelectorAll('button')) b.classList.toggle('selected', b === button);
  };

  for (const name of Object.keys(expressions)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.dataset.expression = name;
    b.classList.toggle('selected', name === 'neutral');
    b.onclick = () => {
      runtime.expression(name);
      $('#expression-name').textContent = name;
      select($('#expressions'), b);
    };
    $('#expressions').append(b);
  }

  for (const name of ['wave', 'nod', 'thinking', 'point', 'celebrate', 'concerned', 'surprised', 'happy', 'stretch', 'curious', 'reminder']) {
    const b = document.createElement('button');
    b.textContent = name;
    b.dataset.gesture = name;
    b.onclick = () => runtime.gesture(name, true);
    $('#gestures').append(b);
  }

  for (const key of ['angle', 'zoom', 'size', 'light', 'rim', 'roughness', 'clearcoat', 'glow']) {
    $('#' + key).oninput = (e) => runtime.configure({ [key]: Number(e.target.value) });
  }
  for (const key of ['idle', 'rotate', 'shadows']) {
    $('#' + key).onchange = (e) => runtime.configure({ [key]: e.target.checked });
  }
  $('#quality').onchange = (e) => runtime.configure({ quality: e.target.value });

  for (const b of document.querySelectorAll('[data-lighting]')) {
    b.onclick = () => {
      runtime.configure({ lighting: b.dataset.lighting });
      select($('#lighting-presets'), b);
    };
  }

  for (const b of document.querySelectorAll('[data-angle]')) {
    b.onclick = () => {
      runtime.configure({ angle: Number(b.dataset.angle) });
      $('#angle').value = b.dataset.angle;
      for (const other of document.querySelectorAll('[data-angle]')) other.classList.toggle('selected', other === b);
    };
  }

  for (const b of document.querySelectorAll('[data-size]')) {
    b.onclick = () => {
      runtime.configure({ size: Number(b.dataset.size) });
      $('#size').value = b.dataset.size;
      for (const other of document.querySelectorAll('[data-size]')) other.classList.toggle('selected', other === b);
    };
  }

  for (const b of document.querySelectorAll('[data-concept]')) {
    b.onclick = () => {
      runtime.configure({ concept: b.dataset.concept });
      select(b.parentElement, b);
    };
  }

  $('#crm-mode').onclick = () => {
    const mock = $('.crm-mock');
    const active = mock.hidden;
    mock.hidden = !active;
    $('#crm-mode').classList.toggle('selected', active);
    $('#stage').classList.toggle('crm-preview-active', active);
  };

  for (const b of document.querySelectorAll('[data-bg]')) {
    b.style.background = b.dataset.bg;
    b.onclick = () => {
      $('#stage').style.background = b.dataset.bg;
    };
  }

  const timer = setInterval(() => {
    const m = runtime.metrics();
    $('#metrics').textContent = `${m.activeFps.toFixed(1)} active FPS · ${m.drawCalls} draws · ${m.triangles.toLocaleString()} tris · ${m.quality}`;
  }, 750);

  window.addEventListener(
    'pagehide',
    () => {
      clearInterval(timer);
      runtime.dispose();
    },
    { once: true }
  );
} catch {
  $('#loading').textContent = '3D could not initialize. Check WebGL support and reload.';
}
