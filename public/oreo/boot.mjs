let instance = null;
let epoch = 0;
let identity = '';
let unmountBuddy = null;
let buddyNode = null;

async function syncBuddyMount() {
  const target = document.getElementById('oreo-buddy-mount');
  if (target === buddyNode) return;
  unmountBuddy?.();
  unmountBuddy = null;
  buddyNode = target;
  if (!target || !identity) return;
  try {
    const { mountBuddyCustomizer } = await import('./customizer.mjs');
    if (document.getElementById('oreo-buddy-mount') !== target) return;
    unmountBuddy = await mountBuddyCustomizer(target);
  } catch {
    target.textContent = 'Customize Your Buddy could not load.';
  }
}

window.addEventListener('crm:rendered', syncBuddyMount);
window.addEventListener('crm:view-rendered', syncBuddyMount);

window.addEventListener('crm:identity', async (event) => {
  const user = event.detail;
  if ((user?.id || '') === identity) return;
  identity = user?.id || '';
  const version = ++epoch;
  unmountBuddy?.();
  unmountBuddy = null;
  buddyNode = null;
  instance?.dispose();
  instance = null;
  if (!user || user.oreoEnabled === false) return;
  try {
    const { mountCompanion } = await import('./panel.mjs');
    if (version !== epoch) return;
    const mounted = await mountCompanion(user);
    if (version !== epoch) mounted?.dispose();
    else {
      instance = mounted;
      syncBuddyMount();
    }
  } catch {
    /* CRM remains available when the optional companion cannot load. */
  }
});
