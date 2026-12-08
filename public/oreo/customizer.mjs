import { createRenderer } from './renderer.mjs';
import { defaults as fallbackDefaults } from './defaults.mjs';

const MATERIALS = [
  { id: 'champagne', label: 'Original Champagne', swatch: '#e5dccb' },
  { id: 'pearl_titanium', label: 'Pearl Titanium', swatch: '#dfe4ea' },
  { id: 'graphite', label: 'Graphite', swatch: '#343b44' },
  { id: 'soft_lavender', label: 'Soft Lavender', swatch: '#dcd6ea' },
  { id: 'glacier_blue', label: 'Glacier Blue', swatch: '#d5e4ee' },
  { id: 'warm_sand', label: 'Warm Sand', swatch: '#d9c8b4' }
];

const EYE_COLOURS = [
  { id: 'ice_blue', label: 'Ice blue', swatch: '#bce2ff' },
  { id: 'mint_green', label: 'Mint green', swatch: '#9ef5cf' },
  { id: 'soft_violet', label: 'Soft violet', swatch: '#c7b3ff' },
  { id: 'amber', label: 'Amber', swatch: '#ffd07b' },
  { id: 'rose', label: 'Rose', swatch: '#ffb0ca' },
  { id: 'frost_white', label: 'Frost white', swatch: '#f1f5f9' }
];

const ACCENTS = [
  { id: '#89d8f3', label: 'Nova Cyan', swatch: '#19d4ff' },
  { id: '#a8b8ff', label: 'Periwinkle', swatch: '#a8b8ff' },
  { id: '#94d6bf', label: 'Mint', swatch: '#94d6bf' },
  { id: '#ffb86c', label: 'Amber', swatch: '#ffb86c' },
  { id: '#f48fb1', label: 'Rose', swatch: '#f48fb1' }
];

const PERSONALITIES = [
  { id: 'professional', label: 'Professional', desc: 'Concise, work-focused, restrained.' },
  { id: 'friendly', label: 'Friendly', desc: 'Warm tone, natural smiles & balance.' },
  { id: 'playful', label: 'Playful', desc: 'Expressive reactions & occasional winks.' }
];

const INTENSITIES = [
  { id: 'off', label: 'Still' },
  { id: 'subtle', label: 'Quiet' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'expressive', label: 'Expressive' }
];

const BEHAVIOURS = [
  ['idleActivities', 'Autonomous idle activities'],
  ['cursorTracking', 'Cursor-aware eye tracking'],
  ['occasionalSmiling', 'Occasional smiling'],
  ['playfulExpressions', 'Playful expressions & winks'],
  ['greetings', 'Daily greetings'],
  ['celebrations', 'Task & milestone celebrations'],
  ['reminders', 'Reminder reactions'],
  ['contextualAssistance', 'Contextual assistance'],
  ['sleepInactivity', 'Sleep during inactivity'],
  ['wakeAnimation', 'Wake-up animation'],
  ['reducedMotion', 'Reduced-motion mode'],
  ['focus', 'Focus mode (quiet posture)']
];

async function api(path, body, method = 'GET') {
  const res = await fetch('/api/oreo/' + path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Error(err.error || 'Could not update companion preferences.');
  }
  return res.json();
}

export async function mountBuddyCustomizer(container) {
  if (!document.querySelector('link[data-oreo-customizer]')) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/oreo/customizer.css';
    css.dataset.oreoCustomizer = '';
    document.head.append(css);
  }

  let disposed = false;
  let runtime = null;
  let saved = null;
  let draft = null;
  let version = 0;
  let dirty = false;
  let stageBg = 'light';

  window.dispatchEvent(new CustomEvent('crm:oreo-preview-active'));

  container.innerHTML = `<div class="obc-loading">Loading Customize Your Buddy…</div>`;

  try {
    const res = await api('preferences');
    if (disposed) return () => {};
    saved = { ...fallbackDefaults, ...res.preferences };
    if (saved.personality === 'balanced') saved.personality = 'friendly';
    draft = { ...saved };
    version = res.version;
  } catch (e) {
    container.innerHTML = `<div class="obc-error">${e.message}</div>`;
    window.dispatchEvent(new CustomEvent('crm:oreo-preview-inactive'));
    return () => {};
  }

  container.innerHTML = `
    <section class="panel obc-root">
      <div class="section-head obc-head">
        <div>
          <h2>Customize Your Buddy</h2>
          <p class="muted">Make your companion truly yours. Personalize its appearance, personality and the way it interacts with you.</p>
        </div>
        <span class="obc-dirty-pill" hidden>Unsaved changes</span>
      </div>

      <div class="obc-grid">
        <div class="obc-preview-col">
          <div class="obc-stage" data-bg="light">
            <div class="obc-stage-top">
              <span class="obc-badge">OREO · NOVA</span>
              <div class="obc-bg-toggle">
                <button type="button" data-stage-bg="light" class="is-active">Light</button>
                <button type="button" data-stage-bg="dark">Dark</button>
              </div>
            </div>
            <div class="obc-canvas-host" aria-label="Live 3D companion preview"></div>
            <div class="obc-angles">
              <button type="button" data-angle="0">Front</button>
              <button type="button" data-angle="0.34" class="is-active">3/4</button>
              <button type="button" data-angle="1.57">Side</button>
              <button type="button" data-angle="3.14">Rear</button>
            </div>
          </div>

          <div class="obc-test-box">
            <div class="obc-label">Local Expression &amp; Activity Preview <small>(zero AI tokens)</small></div>
            <div class="obc-test-pills">
              <button type="button" data-test-exp="smiling">Smile</button>
              <button type="button" data-test-exp="happy">Happy</button>
              <button type="button" data-test-exp="curious">Curious</button>
              <button type="button" data-test-exp="thinking">Thinking</button>
              <button type="button" data-test-exp="surprised">Surprised</button>
              <button type="button" data-test-exp="sleepy">Sleepy</button>
              <button type="button" data-test-exp="celebrating">Celebrate</button>
              <button type="button" data-test-ges="wakeup">Wake Up</button>
            </div>
          </div>
        </div>

        <div class="obc-controls-col">
          <div class="obc-group">
            <label class="obc-field">
              <span>Companion Name</span>
              <input type="text" id="obc-name" maxlength="40" placeholder="Oreo">
            </label>
          </div>

          <div class="obc-group">
            <div class="obc-label">Body Finish</div>
            <div class="obc-swatches" id="obc-materials"></div>
          </div>

          <div class="obc-group">
            <div class="obc-label">Digital Eye Colour</div>
            <div class="obc-swatches" id="obc-eyes"></div>
          </div>

          <div class="obc-group">
            <div class="obc-label">Chest Accent Lighting</div>
            <div class="obc-accent-row">
              <div class="obc-swatches" id="obc-accents"></div>
              <label class="obc-inline-check"><input type="checkbox" id="obc-glow"> Glow</label>
              <label class="obc-slider"><span>Intensity</span><input type="range" id="obc-accent-int" min="0.2" max="2.0" step="0.05"></label>
            </div>
          </div>

          <div class="obc-group">
            <div class="obc-label">Character Size</div>
            <div class="obc-seg-row">
              <div class="obc-seg" id="obc-size">
                <button type="button" data-val="small">Compact</button>
                <button type="button" data-val="medium">Standard</button>
                <button type="button" data-val="large">Large</button>
              </div>
              <label class="obc-slider"><span>Scale</span><input type="range" id="obc-scale" min="0.75" max="1.15" step="0.01"></label>
            </div>
          </div>

          <div class="obc-group">
            <div class="obc-label">Personality</div>
            <div class="obc-cards" id="obc-personality"></div>
          </div>

          <div class="obc-group">
            <div class="obc-label">Activity Intensity</div>
            <div class="obc-seg" id="obc-intensity"></div>
          </div>

          <div class="obc-group">
            <div class="obc-label">Workspace Presence</div>
            <div class="obc-presence-grid">
              <label class="obc-check"><input type="checkbox" id="obc-visible"><span>Show companion in workspace</span></label>
              <label class="obc-check"><input type="checkbox" id="obc-bubbles"><span>Show speech bubbles</span></label>
              <label class="obc-check"><input type="checkbox" id="obc-autohide"><span>Auto-hide during modals</span></label>
              <label class="obc-check"><input type="checkbox" id="obc-compact"><span>Start in compact pill mode</span></label>
              <div class="obc-dock-pick">
                <span>Dock corner</span>
                <div class="obc-seg" id="obc-corner">
                  <button type="button" data-val="left">Left</button>
                  <button type="button" data-val="right">Right</button>
                </div>
              </div>
            </div>
          </div>

          <div class="obc-group">
            <div class="obc-label">Behaviour Preferences</div>
            <div class="obc-behaviour-grid" id="obc-behaviours"></div>
          </div>
        </div>
      </div>

      <footer class="obc-footer">
        <p class="obc-status" role="status"></p>
        <div class="obc-actions">
          <button type="button" class="btn ghost" id="obc-restore">Restore defaults</button>
          <button type="button" class="btn ghost" id="obc-cancel">Cancel</button>
          <button type="button" class="btn primary" id="obc-save">Save customization</button>
        </div>
      </footer>
    </section>
  `;

  const $ = (s) => container.querySelector(s);
  const statusEl = $('.obc-status');
  const dirtyPill = $('.obc-dirty-pill');

  function setStatus(msg, kind = '') {
    statusEl.textContent = msg;
    statusEl.dataset.kind = kind;
  }

  function markDirty(val = true) {
    dirty = val;
    dirtyPill.hidden = !dirty;
  }

  function syncUI() {
    $('#obc-name').value = draft.name;
    $('#obc-glow').checked = draft.accentGlow !== false;
    $('#obc-accent-int').value = String(draft.accentIntensity ?? 1.25);
    $('#obc-scale').value = String(draft.scale ?? 1);
    $('#obc-visible').checked = draft.visible !== false;
    $('#obc-bubbles').checked = draft.speechBubbles !== false;
    $('#obc-autohide').checked = draft.autoHide !== false;
    $('#obc-compact').checked = Boolean(draft.compact);

    for (const b of $('#obc-materials').children) b.classList.toggle('is-active', b.dataset.val === draft.bodyMaterial);
    for (const b of $('#obc-eyes').children) b.classList.toggle('is-active', b.dataset.val === draft.eyeColour);
    for (const b of $('#obc-accents').children) b.classList.toggle('is-active', b.dataset.val === draft.accent);
    for (const b of $('#obc-size').children) b.classList.toggle('is-active', b.dataset.val === draft.size);
    for (const b of $('#obc-personality').children) b.classList.toggle('is-active', b.dataset.val === draft.personality);
    for (const b of $('#obc-intensity').children) b.classList.toggle('is-active', b.dataset.val === draft.intensity);
    for (const b of $('#obc-corner').children) b.classList.toggle('is-active', b.dataset.val === draft.corner);

    for (const [key] of BEHAVIOURS) {
      const cb = container.querySelector(`[data-beh="${key}"]`);
      if (cb) cb.checked = Boolean(draft[key]);
    }
    runtime?.update(draft);
  }

  // Build Swatches & Controls
  for (const m of MATERIALS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'obc-swatch';
    b.dataset.val = m.id;
    b.innerHTML = `<i style="background:${m.swatch}"></i><span>${m.label}</span>`;
    b.onclick = () => {
      draft.bodyMaterial = m.id;
      markDirty();
      syncUI();
    };
    $('#obc-materials').append(b);
  }

  for (const e of EYE_COLOURS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'obc-swatch';
    b.dataset.val = e.id;
    b.innerHTML = `<i style="background:${e.swatch}"></i><span>${e.label}</span>`;
    b.onclick = () => {
      draft.eyeColour = e.id;
      markDirty();
      syncUI();
    };
    $('#obc-eyes').append(b);
  }

  for (const a of ACCENTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'obc-swatch obc-swatch-dot';
    b.dataset.val = a.id;
    b.title = a.label;
    b.setAttribute('aria-label', a.label);
    b.innerHTML = `<i style="background:${a.swatch}"></i>`;
    b.onclick = () => {
      draft.accent = a.id;
      markDirty();
      syncUI();
    };
    $('#obc-accents').append(b);
  }

  for (const p of PERSONALITIES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'obc-card';
    b.dataset.val = p.id;
    b.innerHTML = `<strong>${p.label}</strong><small>${p.desc}</small>`;
    b.onclick = () => {
      draft.personality = p.id;
      markDirty();
      syncUI();
    };
    $('#obc-personality').append(b);
  }

  for (const i of INTENSITIES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.val = i.id;
    b.textContent = i.label;
    b.onclick = () => {
      draft.intensity = i.id;
      markDirty();
      syncUI();
    };
    $('#obc-intensity').append(b);
  }

  for (const [key, label] of BEHAVIOURS) {
    const row = document.createElement('label');
    row.className = 'obc-check';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.dataset.beh = key;
    cb.onchange = () => {
      draft[key] = cb.checked;
      markDirty();
      syncUI();
    };
    row.append(cb, document.createTextNode(label));
    $('#obc-behaviours').append(row);
  }

  $('#obc-name').oninput = (e) => {
    draft.name = e.target.value;
    markDirty();
  };
  $('#obc-glow').onchange = (e) => {
    draft.accentGlow = e.target.checked;
    markDirty();
    syncUI();
  };
  $('#obc-accent-int').oninput = (e) => {
    draft.accentIntensity = Number(e.target.value);
    markDirty();
    syncUI();
  };
  $('#obc-scale').oninput = (e) => {
    draft.scale = Number(e.target.value);
    markDirty();
    syncUI();
  };
  for (const [id, key] of [
    ['#obc-visible', 'visible'],
    ['#obc-bubbles', 'speechBubbles'],
    ['#obc-autohide', 'autoHide'],
    ['#obc-compact', 'compact']
  ]) {
    $(id).onchange = (e) => {
      draft[key] = e.target.checked;
      markDirty();
    };
  }

  for (const b of $('#obc-size').children) {
    b.onclick = () => {
      draft.size = b.dataset.val;
      draft.scale = b.dataset.val === 'small' ? 0.85 : b.dataset.val === 'large' ? 1.08 : 1.0;
      markDirty();
      syncUI();
    };
  }
  for (const b of $('#obc-corner').children) {
    b.onclick = () => {
      draft.corner = b.dataset.val;
      markDirty();
      syncUI();
    };
  }

  // Stage & Local Preview Controls
  for (const b of container.querySelectorAll('[data-stage-bg]')) {
    b.onclick = () => {
      stageBg = b.dataset.stageBg;
      $('.obc-stage').dataset.bg = stageBg;
      for (const other of container.querySelectorAll('[data-stage-bg]')) {
        other.classList.toggle('is-active', other === b);
      }
    };
  }

  for (const b of container.querySelectorAll('[data-angle]')) {
    b.onclick = () => {
      runtime?.configure({ angle: Number(b.dataset.angle) });
      for (const other of container.querySelectorAll('[data-angle]')) {
        other.classList.toggle('is-active', other === b);
      }
    };
  }

  for (const b of container.querySelectorAll('[data-test-exp]')) {
    b.onclick = () => runtime?.expression(b.dataset.testExp);
  }
  for (const b of container.querySelectorAll('[data-test-ges]')) {
    b.onclick = () => runtime?.gesture(b.dataset.testGes, true);
  }

  // Save, Cancel, Restore Defaults
  $('#obc-save').onclick = async () => {
    const name = draft.name.trim();
    if (!name || name.length > 40 || /[\u0000-\u001f<>]/.test(name)) {
      setStatus('Companion name must be 1–40 valid characters.', 'error');
      return;
    }
    draft.name = name;
    $('#obc-save').disabled = true;
    setStatus('Saving customization…');
    try {
      const result = await api('preferences', { version, preferences: draft }, 'PATCH');
      saved = { ...result.preferences };
      draft = { ...saved };
      version = result.version;
      markDirty(false);
      syncUI();
      setStatus('Customization saved and applied across your workspace.', 'success');
      window.dispatchEvent(new CustomEvent('crm:oreo-updated', { detail: { preferences: saved, version } }));
    } catch (e) {
      setStatus(e.message, 'error');
    } finally {
      $('#obc-save').disabled = false;
    }
  };

  $('#obc-cancel').onclick = () => {
    if (dirty && !confirm('Discard your unsaved companion changes?')) return;
    draft = { ...saved };
    markDirty(false);
    syncUI();
    setStatus('Unsaved changes discarded.', 'info');
  };

  $('#obc-restore').onclick = () => {
    if (!confirm('Restore Oreo to the default Nova appearance and Friendly settings?')) return;
    draft = { ...saved, ...fallbackDefaults };
    markDirty(true);
    syncUI();
    setStatus('Defaults loaded into preview. Click Save customization to apply.', 'info');
  };

  syncUI();

  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    try {
      runtime = await createRenderer($('.obc-canvas-host'), draft, { width: 320, height: 340, idle: true });
      if (disposed) {
        runtime.dispose();
        runtime = null;
      }
    } catch {
      $('.obc-canvas-host').innerHTML = '<div class="obc-error">3D preview unavailable in this browser.</div>';
    }
  } else {
    $('.obc-canvas-host').innerHTML = '<div class="obc-error">Reduced motion is active.</div>';
  }

  return () => {
    disposed = true;
    runtime?.dispose();
    runtime = null;
    window.dispatchEvent(new CustomEvent('crm:oreo-preview-inactive'));
  };
}
