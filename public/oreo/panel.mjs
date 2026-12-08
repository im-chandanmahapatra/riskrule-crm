import { icon } from "../lib/icons.mjs";

function renderText(element, text) {
  const fragment = document.createDocumentFragment();
  for (const part of String(text).replace(/^\s*-\s+/gm, '• ').split(/(\*\*[^*]+\*\*|`[^`]+`)/g)) {
    if (part.startsWith('**') && part.endsWith('**')) {
      const strong = document.createElement('strong');
      strong.textContent = part.slice(2, -2);
      fragment.append(strong);
    } else if (part.startsWith('`') && part.endsWith('`')) {
      const code = document.createElement('code');
      code.textContent = part.slice(1, -1);
      fragment.append(code);
    } else {
      fragment.append(document.createTextNode(part));
    }
  }
  element.replaceChildren(fragment);
}

async function api(path, body, method = 'GET', signal) {
  const response = await fetch('/api/oreo/' + path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal
  });
  if (!response.ok) {
    const e = await response.json().catch(() => ({}));
    throw Error(e.error || 'Companion unavailable.');
  }
  return response;
}

export async function mountCompanion(user) {
  const config = await (await api('preferences')).json();
  let prefs = config.preferences;
  let version = config.version;
  let runtime = null;
  let disposed = false;
  let controller = null;
  let dragged = false;
  let minimized = Boolean(prefs.compact);
  let lastText = '';
  let bubbleTimer = 0;

  if (!document.querySelector('link[data-oreo]')) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/oreo/oreo.css';
    css.dataset.oreo = '';
    document.head.append(css);
  }

  const host = document.createElement('section');
  host.id = 'oreo-root';
  host.setAttribute('aria-label', 'Work companion');
  host.innerHTML = `
    <div class="oreo-bubble" role="status" hidden></div>
    <div class="oreo-dock">
      <div class="oreo-model" title="Click Oreo">
        <div class="oreo-fallback" aria-hidden="true"><span>◉ ◉</span><small>⌣</small></div>
      </div>
      <div class="oreo-dock-controls">
        <button class="oreo-grip" aria-label="Drag companion" title="Drag companion">${icon("menu", 14)}</button>
        <button class="oreo-open" aria-expanded="false">
          <span class="oreo-online" aria-hidden="true"></span>
          <span class="oreo-name">Oreo</span>
        </button>
        <button class="oreo-minimize" aria-label="Minimize companion" title="Minimize 3D view">${icon("chevronDown", 14)}</button>
        <button class="oreo-focus" aria-label="Toggle focus mode" title="Focus mode">${icon("moon", 14)}</button>
      </div>
    </div>
    <section class="oreo-panel" aria-label="Companion conversation" hidden>
      <header>
        <div>
          <span class="oreo-eyebrow">OREO · NOVA COMPANION</span>
          <h2></h2>
          <small class="oreo-connection">Ready to help</small>
        </div>
        <button class="oreo-settings-toggle" aria-label="Companion settings">${icon("settings", 17)}</button>
        <button class="oreo-close" aria-label="Close companion">${icon("close", 18)}</button>
      </header>
      <div class="oreo-settings" hidden>
        <p class="oreo-prototype">OREO — Nova · Real-time 3D CRM Companion</p>
        <label>Companion name<input name="name" maxlength="40"></label>
        <label>Personality<select name="personality"><option value="professional">Professional</option><option value="friendly">Friendly</option><option value="playful">Playful</option></select></label>
        <label>Language<select name="language"><option>English</option><option>Hindi</option><option>Hinglish</option></select></label>
        <label>Size<select name="size"><option value="small">Compact</option><option value="medium">Standard</option><option value="large">Large</option></select></label>
        <label>Position<select name="corner"><option value="right">Bottom right</option><option value="left">Bottom left</option></select></label>
        <label>Activity<select name="intensity"><option value="off">Still</option><option value="subtle">Quiet</option><option value="balanced">Balanced</option><option value="expressive">Expressive</option></select></label>
        <label>Accent<select name="accent"><option value="#89d8f3">Nova Cyan</option><option value="#a8b8ff">Periwinkle</option><option value="#94d6bf">Mint</option><option value="#ffb86c">Amber</option><option value="#f48fb1">Rose</option></select></label>
        <label>Timezone<input name="timezone"></label>
        <label>Quiet hours start<input type="time" name="quietStart"></label>
        <label>Quiet hours end<input type="time" name="quietEnd"></label>
        <div class="oreo-checks"></div>
        <button class="oreo-save">Save preferences</button>
        <button class="oreo-clear">Delete my chat history</button>
        <button type="button" class="oreo-open-buddy">Customize Your Buddy in Profile →</button>
        <p class="oreo-setting-status" role="status"></p>
      </div>
      <div class="oreo-conversation">
        <div class="oreo-welcome">
          <span class="oreo-orbit">${icon("layers", 22)}</span>
          <h3>Make room<br>for a clearer day.</h3>
          <p>Ask about your work, tickets, or policies. Oreo is ready when you are.</p>
        </div>
        <div class="oreo-messages" role="log" aria-label="Conversation"></div>
        <div class="oreo-quick">
          <button>My pending tasks</button>
          <button>My progress</button>
          <button>Find a company policy</button>
        </div>
        <form class="oreo-composer">
          <label class="sr-only" for="oreo-input">Message your companion</label>
          <textarea id="oreo-input" maxlength="2000" rows="2" placeholder="What can I help you with?"></textarea>
          <div>
            <span>Answers respect your access</span>
            <button type="button" class="oreo-stop" hidden>Stop</button>
            <button type="submit" class="oreo-send" aria-label="Send message">${icon("send", 17)}</button>
          </div>
        </form>
        <p class="oreo-status" role="status"></p>
        <button class="oreo-retry" hidden>Try again</button>
      </div>
    </section>
  `;

  const $ = (s) => host.querySelector(s);
  const messages = $('.oreo-messages');
  const panel = $('.oreo-panel');
  const settings = $('.oreo-settings');
  const life = new AbortController();
  const listen = (el, type, fn) => el.addEventListener(type, fn, { signal: life.signal });

  for (const [key, label] of Object.entries({
    greetings: 'Daily greeting',
    reminders: 'Reminder notifications',
    celebrations: 'Celebrate completed work',
    focus: 'Focus mode',
    voice: 'Read aloud on request (device voice)',
    history: 'Save chat history'
  })) {
    const row = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = key;
    row.append(input, document.createTextNode(label));
    $('.oreo-checks').append(row);
  }

  function syncSideClass() {
    const rect = host.getBoundingClientRect();
    const isLeft = rect.left + rect.width / 2 < innerWidth / 2;
    host.dataset.side = isLeft ? 'left' : 'right';
  }

  function apply() {
    host.hidden = prefs.visible === false;
    host.dataset.size = prefs.size;
    host.dataset.focus = String(prefs.focus);
    host.dataset.corner = prefs.corner;
    host.dataset.autohide = String(prefs.autoHide !== false);
    minimized = Boolean(prefs.compact) || minimized;
    host.dataset.minimized = String(minimized);
    host.style.setProperty('--oreo-accent', prefs.accent);
    $('h2').textContent = prefs.name;
    $('.oreo-name').textContent = prefs.name;
    for (const el of settings.querySelectorAll('[name]')) {
      if (el.type === 'checkbox') el.checked = prefs[el.name];
      else el.value = el.name === 'personality' && prefs.personality === 'balanced' ? 'friendly' : prefs[el.name];
    }
    runtime?.update(prefs);
    if (prefs.scale !== undefined) runtime?.configure({ size: Number(prefs.scale) });
    syncSideClass();
  }

  function bubble(text) {
    if (prefs.focus || prefs.speechBubbles === false || prefs.visible === false || disposed) return;
    clearTimeout(bubbleTimer);
    $('.oreo-bubble').textContent = text;
    $('.oreo-bubble').hidden = false;
    bubbleTimer = setTimeout(() => {
      if (!disposed) $('.oreo-bubble').hidden = true;
    }, 5200);
  }

  function open(value = true) {
    panel.hidden = !value;
    $('.oreo-open').setAttribute('aria-expanded', String(value));
    if (value) {
      syncSideClass();
      $('#oreo-input').focus();
      runtime?.gesture('wave');
    } else {
      $('.oreo-open').focus();
    }
  }

  listen($('.oreo-open'), 'click', () => {
    if (!dragged) open(panel.hidden);
  });
  listen($('.oreo-close'), 'click', () => open(false));
  listen($('.oreo-minimize'), 'click', () => {
    minimized = !minimized;
    host.dataset.minimized = String(minimized);
    $('.oreo-minimize').setAttribute('aria-label', minimized ? 'Restore 3D view' : 'Minimize companion');
    $('.oreo-minimize').title = minimized ? 'Restore 3D view' : 'Minimize 3D view';
    if (!minimized) runtime?.gesture('nod', true);
  });
  listen($('.oreo-model'), 'click', () => {
    if (dragged || prefs.focus) return;
    runtime?.gesture('curious', true);
    runtime?.expression('curious');
  });

  listen($('.oreo-open-buddy'), 'click', () => {
    open(false);
    location.hash = 'Settings';
    setTimeout(() => {
      document.querySelector('[data-op="settingsTab"][data-id="buddy"]')?.click();
    }, 60);
  });

  listen(host, 'keydown', (e) => {
    if (e.key === 'Escape') {
      open(false);
      window.speechSynthesis?.cancel();
    }
    if (e.key === 'Enter' && !e.shiftKey && e.target === $('#oreo-input')) {
      e.preventDefault();
      $('.oreo-composer').requestSubmit();
    }
  });

  listen($('.oreo-settings-toggle'), 'click', () => {
    settings.hidden = !settings.hidden;
    $('.oreo-conversation').hidden = !settings.hidden;
  });

  async function persist(next) {
    const result = await (await api('preferences', { version, preferences: next }, 'PATCH')).json();
    prefs = result.preferences;
    version = result.version;
    apply();
    window.dispatchEvent(new CustomEvent('crm:oreo-updated', { detail: { preferences: prefs, version } }));
  }

  listen($('.oreo-focus'), 'click', () =>
    persist({ focus: !prefs.focus }).catch((e) => bubble(e.message))
  );

  listen($('.oreo-save'), 'click', async () => {
    const next = {};
    for (const el of settings.querySelectorAll('[name]')) {
      next[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    }
    try {
      await persist(next);
      $('.oreo-setting-status').textContent = 'Saved for your account.';
      host.style.removeProperty('left');
      host.style.removeProperty('top');
      host.style.removeProperty('right');
      host.style.removeProperty('bottom');
      syncSideClass();
    } catch (e) {
      $('.oreo-setting-status').textContent = e.message;
    }
  });

  listen($('.oreo-clear'), 'click', async () => {
    if (!confirm('Delete your saved companion chat history?')) return;
    try {
      const cleared = await (await api('history', null, 'DELETE')).json();
      version = cleared.version;
      controller?.abort();
      messages.replaceChildren();
      $('.oreo-setting-status').textContent = 'Your saved chat history was deleted.';
    } catch (e) {
      $('.oreo-setting-status').textContent = e.message;
    }
  });

  function message(role, text) {
    $('.oreo-welcome').hidden = true;
    const el = document.createElement('div');
    el.className = 'oreo-message ' + role;
    if (role === 'assistant') renderText(el, text);
    else el.textContent = text;
    messages.append(el);
    messages.scrollTop = messages.scrollHeight;
    return el;
  }

  async function send(text) {
    if (controller || !text.trim()) return;
    lastText = text;
    $('.oreo-retry').hidden = true;
    controller = new AbortController();
    $('#oreo-input').value = '';
    message('user', text);

    const answer = message('assistant', '');
    const answerText = document.createElement('span');
    answerText.className = 'oreo-answer-text';
    answer.append(answerText);
    answer.dataset.state = 'loading';

    let began = false;
    let engine = 'local';
    let answerBuffer = '';
    $('.oreo-stop').hidden = false;
    $('.oreo-send').disabled = true;
    runtime?.gesture('thinking', true);
    runtime?.expression('thinking');
    $('.oreo-status').textContent = 'Working on your question…';

    let complete = false;
    try {
      const response = await api('messages', { text, requestId: crypto.randomUUID() }, 'POST', controller.signal);
      let pending = '';
      const decoder = new TextDecoder();

      for await (const chunk of response.body) {
        pending += decoder.decode(chunk, { stream: true });
        let end;
        while ((end = pending.indexOf('\n\n')) >= 0) {
          const packet = pending.slice(0, end);
          pending = pending.slice(end + 2);
          const event = packet.match(/^event: (.+)$/m)?.[1];
          const raw = packet.match(/^data: (.+)$/m)?.[1];
          if (!raw) continue;
          const value = JSON.parse(raw);

          if (event === 'delta') {
            if (!began) {
              runtime?.gesture('speaking', true);
              runtime?.expression('attentive');
              if (engine === 'groq') $('.oreo-connection').textContent = 'Groq · live response';
              began = true;
            }
            answerBuffer += value.text;
            renderText(answerText, answerBuffer);
            messages.scrollTop = messages.scrollHeight;
          }
          if (event === 'meta') {
            engine = value.engine;
            $('.oreo-connection').textContent =
              value.engine === 'local' ? 'Local assistance · AI not configured' : 'Groq · connecting';
          }
          if (event === 'sources' && value.items.length) {
            const list = document.createElement('small');
            list.className = 'oreo-sources';
            list.textContent = 'Sources: ' + value.items.map((s) => s.title).join(' · ');
            answer.append(list);
          }
          if (event === 'preference_proposal') {
            const applyName = document.createElement('button');
            applyName.className = 'oreo-proposal';
            applyName.textContent = 'Use ' + value.name;
            listen(applyName, 'click', async () => {
              try {
                await persist({ name: value.name });
                applyName.textContent = 'Name updated';
                applyName.disabled = true;
                runtime?.gesture('nod', true);
              } catch (e) {
                $('.oreo-status').textContent = e.message;
              }
            });
            answer.append(applyName);
          }
          if (event === 'navigation') {
            const link = document.createElement('a');
            link.textContent = 'Open ' + value.page;
            link.href = '#' + encodeURIComponent(value.page);
            answer.append(link);
          }
          if (event === 'error') throw Error(value.message);
          if (event === 'done') {
            complete = true;
            answer.dataset.state = 'complete';
            $('.oreo-status').textContent =
              value.engine === 'local'
                ? 'Local result. No AI request was made.'
                : 'Answer complete. Review drafts before using them.';
            runtime?.gesture('nod', true);
            runtime?.expression('acknowledging');
          }
        }
      }
      if (!complete) throw Error('Connection ended before the answer completed.');

      if (config.capabilities?.voice && prefs.voice && 'speechSynthesis' in window) {
        const speak = document.createElement('button');
        speak.textContent = 'Read aloud';
        listen(speak, 'click', () => {
          speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(answer.firstChild?.textContent || answer.textContent);
          u.lang = prefs.language === 'Hindi' ? 'hi-IN' : 'en-IN';
          u.rate = prefs.voiceSpeed;
          const localVoice = speechSynthesis
            .getVoices()
            .find((v) => v.localService && v.lang.startsWith(u.lang.slice(0, 2)));
          if (!localVoice) {
            $('.oreo-status').textContent = 'No local device voice is available for this language.';
            return;
          }
          u.voice = localVoice;
          $('.oreo-stop').hidden = false;
          u.onend = u.onerror = () => {
            $('.oreo-stop').hidden = true;
            runtime?.gesture('calm', true);
          };
          speechSynthesis.speak(u);
          runtime?.gesture('speaking', true);
        });
        answer.append(speak);
      }
    } catch (e) {
      answer.dataset.state = 'failed';
      if (!answerText.textContent) answerText.textContent = 'No answer was received.';
      $('.oreo-status').textContent =
        e.name === 'AbortError'
          ? 'Stopped. Partial answer was not saved.'
          : e.name === 'TypeError'
            ? 'Connection interrupted. Check your network and try again.'
            : e.message;
      $('.oreo-retry').hidden = e.name === 'AbortError';
      runtime?.gesture('concerned', true);
      runtime?.expression(e.name === 'AbortError' ? 'concerned' : 'error');
    } finally {
      controller = null;
      $('.oreo-stop').hidden = true;
      $('.oreo-send').disabled = false;
    }
  }

  listen($('.oreo-retry'), 'click', () => send(lastText));
  listen($('.oreo-composer'), 'submit', (e) => {
    e.preventDefault();
    send($('#oreo-input').value);
  });
  for (const button of $('.oreo-quick').children) {
    listen(button, 'click', () => send(button.textContent));
  }
  listen($('.oreo-stop'), 'click', () => {
    controller?.abort();
    window.speechSynthesis?.cancel();
    $('.oreo-stop').hidden = true;
    runtime?.gesture('calm', true);
  });

  // Draggable companion with screen-edge snapping
  let drag = null;
  listen($('.oreo-grip'), 'pointerdown', (e) => {
    if (e.button !== 0) return;
    const r = host.getBoundingClientRect();
    drag = { x: e.clientX - r.left, y: e.clientY - r.top, startX: e.clientX, startY: e.clientY };
    dragged = false;
    e.target.setPointerCapture(e.pointerId);
    runtime?.gesture('drag', true);
  });
  listen($('.oreo-grip'), 'pointermove', (e) => {
    if (!drag) return;
    dragged = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 5;
    host.style.left = Math.max(8, Math.min(innerWidth - host.offsetWidth - 8, e.clientX - drag.x)) + 'px';
    host.style.top = Math.max(8, Math.min(innerHeight - host.offsetHeight - 8, e.clientY - drag.y)) + 'px';
    host.style.right = 'auto';
    host.style.bottom = 'auto';
    syncSideClass();
  });
  listen($('.oreo-grip'), 'pointerup', () => {
    if (!drag) return;
    drag = null;
    const leftVal = parseFloat(host.style.left);
    const topVal = parseFloat(host.style.top);
    if (Number.isFinite(leftVal)) {
      const maxLeft = innerWidth - host.offsetWidth - 14;
      if (leftVal < 36) host.style.left = '14px';
      else if (leftVal > maxLeft - 22) host.style.left = maxLeft + 'px';
    }
    if (Number.isFinite(topVal)) {
      const maxTop = innerHeight - host.offsetHeight - 16;
      if (topVal > maxTop - 22) host.style.top = maxTop + 'px';
    }
    syncSideClass();
    runtime?.gesture('calm', true);
    try {
      localStorage.setItem(
        'oreo-position:' + user.id,
        JSON.stringify({ x: parseFloat(host.style.left) / innerWidth, y: parseFloat(host.style.top) / innerHeight })
      );
    } catch {}
    setTimeout(() => {
      dragged = false;
    }, 0);
  });

  listen(window, 'resize', syncSideClass);

  // Real-time synchronization from Customize Your Buddy
  listen(window, 'crm:oreo-updated', (e) => {
    const detail = e.detail;
    if (!detail?.preferences) return;
    prefs = detail.preferences;
    if (detail.version !== undefined) version = detail.version;
    minimized = Boolean(prefs.compact);
    apply();
  });
  listen(window, 'crm:oreo-preview-active', () => {
    host.dataset.previewActive = 'true';
    runtime?.pause();
  });
  listen(window, 'crm:oreo-preview-inactive', () => {
    delete host.dataset.previewActive;
    runtime?.resume();
  });

  listen(window, 'crm:task-completed', () => {
    if (prefs.celebrations && !prefs.focus) {
      runtime?.gesture('happy', true);
      bubble('Task marked complete in the CRM. Nicely done.');
    }
  });
  listen(window, 'crm:milestone-reached', () => {
    if (prefs.celebrations && !prefs.focus) {
      runtime?.gesture('celebrate', true);
      bubble('Verified milestone reached! Great momentum.');
    }
  });
  listen(window, 'crm:reminder-due', (e) => {
    if (prefs.reminders && !prefs.focus) {
      runtime?.gesture('reminder', true);
      bubble(e.detail?.message || 'You have a CRM reminder due.');
    }
  });
  listen(window, 'offline', () => {
    $('.oreo-connection').textContent = 'Offline · reconnect to use CRM data';
    controller?.abort();
  });
  listen(document, 'visibilitychange', () => {
    if (document.hidden) {
      window.speechSynthesis?.cancel();
      controller?.abort();
    }
  });
  listen($('.oreo-model'), 'oreo-render-error', () => {
    runtime?.dispose();
    runtime = null;
    $('.oreo-fallback').hidden = false;
    $('.oreo-status').textContent = '3D is unavailable. Text assistance still works.';
  });

  host.oreoMetrics = () => runtime?.metrics() || { mode: 'fallback' };
  if (!config.capabilities?.voice) settings.querySelector('[name=voice]').closest('label').hidden = true;

  const previews = document.createElement('div');
  previews.className = 'oreo-quick';
  for (const name of ['wave', 'nod', 'thinking', 'happy', 'concerned', 'surprised', 'celebrate', 'point']) {
    const b = document.createElement('button');
    b.textContent = name;
    listen(b, 'click', () => runtime?.gesture(name, true));
    previews.append(b);
  }
  if (config.capabilities?.preview) {
    settings.append(previews);
    const link = document.createElement('a');
    link.href = '/oreo/preview.html';
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'Open Nova Character Lab';
    link.className = 'oreo-studio-link';
    settings.append(link);
  }

  document.body.append(host);
  apply();

  try {
    const p = JSON.parse(localStorage.getItem('oreo-position:' + user.id) || 'null');
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y) && innerWidth > 600) {
      host.style.left = Math.max(8, Math.min(innerWidth - host.offsetWidth - 8, p.x * innerWidth)) + 'px';
      host.style.top = Math.max(8, Math.min(innerHeight - host.offsetHeight - 8, p.y * innerHeight)) + 'px';
      host.style.right = 'auto';
      host.style.bottom = 'auto';
      syncSideClass();
    }
  } catch {}

  if (
    config.capabilities?.three !== false &&
    innerWidth > 600 &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    import('./renderer.mjs')
      .then((m) => m.createRenderer($('.oreo-model'), prefs))
      .then((r) => {
        if (disposed) {
          r.dispose();
          return;
        }
        runtime = r;
        $('.oreo-fallback').hidden = true;
        host.dataset.renderer = 'webgl';
      })
      .catch(() => {
        host.dataset.renderer = 'fallback';
      });
  }

  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: prefs.timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format();
  const quiet =
    prefs.quietStart > prefs.quietEnd
      ? hour >= prefs.quietStart || hour < prefs.quietEnd
      : hour >= prefs.quietStart && hour < prefs.quietEnd;
  if (prefs.greetings && !quiet) bubble('Hello ' + user.name.split(' ')[0] + '. Ready when you are.');

  api('history')
    .then((r) => r.json())
    .then((data) => {
      if (!disposed && !messages.children.length) {
        for (const m of data.messages) message(m.role, m.body);
      }
    })
    .catch(() => {});

  return {
    dispose() {
      disposed = true;
      clearTimeout(bubbleTimer);
      life.abort();
      controller?.abort();
      runtime?.dispose();
      window.speechSynthesis?.cancel();
      host.remove();
    },
    metrics: () => runtime?.metrics()
  };
}
