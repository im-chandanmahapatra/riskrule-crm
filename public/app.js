/* Application shell: routing, page chrome, sign-in, polling and global event handling.
   Pages live in views/, dialogs in dialogs/, shared state in core/state.mjs. */
import { root, dialog } from "./core/dom.mjs";
import {
  data,
  permission,
  current,
  selected,
  query,
  stage,
  assignee,
  pageIndex,
  sort,
  shown,
  setup,
  set,
} from "./core/state.mjs";
import { api, forgetState, command } from "./core/api.mjs";
import { hooks } from "./core/hooks.mjs";
import { takeBootState, bootFinished } from "./core/boot.mjs";
import { toast, showDialog, clearSubmit, submitHandler, download } from "./core/dialog.mjs";
import {
  person,
  plot,
  lead,
  labelPlot,
  queue,
  openLeads,
  accessiblePages,
} from "./core/state-selectors.mjs";
import { safe as h, permissions, dayKey, filterLeads } from "./lib/ui-model.mjs";
import { navGroups, pageIntro, navIcon, PAGE_ROWS } from "./lib/constants.mjs";
import { icon } from "./lib/icons.mjs";
import { btn, empty, inputField, checkField, skeletonShell } from "./lib/html.mjs";
import { initials } from "./lib/format.mjs";
import { views } from "./views/registry.mjs";
import { dialogActions } from "./dialogs/registry.mjs";
import { metrics, notifications } from "./views/overview.mjs";
import { leadView, sortLeads } from "./views/leads.mjs";
import { operations } from "./views/registry.mjs";

const compact = () => window.matchMedia("(max-width: 1199px)").matches;
const clientPages = ["Clients", "Lead Queue"];

/* ---------- Data loading ---------- */
/* early: a response promise started by core/boot.mjs before the app code finished loading. */
async function refresh(early = null) {
  const next = await api("state", undefined, { early });
  set({ data: next, permission: permissions(next.me) });
  render();
}
/* Workspace-shaped placeholder while the first snapshot loads (after sign-in or a retry). */
function showSkeleton() {
  root.setAttribute("aria-busy", "true");
  root.innerHTML = skeletonShell();
}

/* Progress bar for requests the person is waiting on. It appears only if a request takes longer
   than a moment, so fast responses never flicker, and a note appears if it is unusually slow. */
let inflight = 0;
let showTimer = null;
let slowTimer = null;
hooks.loading = (delta) => {
  inflight = Math.max(0, inflight + delta);
  const page = document.documentElement;
  if (inflight > 0 && !showTimer) {
    showTimer = setTimeout(() => page.classList.add("is-loading"), 150);
    slowTimer = setTimeout(() => page.classList.add("is-slow"), 5000);
  } else if (inflight === 0) {
    clearTimeout(showTimer);
    clearTimeout(slowTimer);
    showTimer = slowTimer = null;
    page.classList.remove("is-loading", "is-slow");
  }
};
hooks.refresh = refresh;
hooks.render = () => render();

let checkingUpdates = false;
/* Polls quietly for changes made by other people. Skips while the user is typing or a dialog is open. */
async function checkForUpdates() {
  if (
    !data ||
    checkingUpdates ||
    document.hidden ||
    dialog.open ||
    document.activeElement?.matches("input, select, textarea")
  )
    return;
  const previous = data;
  checkingUpdates = true;
  try {
    const next = await api("state", undefined, { conditional: true });
    if (
      next === null ||
      data !== previous ||
      dialog.open ||
      document.activeElement?.matches("input, select, textarea")
    )
      return;
    set({ data: next, permission: permissions(next.me) });
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  } catch (error) {
    if (error.status === 401 && data === previous) sessionExpired();
  } finally {
    checkingUpdates = false;
  }
}
window.setInterval(checkForUpdates, 30000);
document.addEventListener("visibilitychange", checkForUpdates);
window.addEventListener("offline", () =>
  toast("You are offline. Changes can't be saved until you reconnect.", "error"),
);
window.addEventListener("online", () => {
  toast("You are back online.", "info");
  if (data) checkForUpdates();
  else if (root.querySelector('[data-op="retry"]')) appActions.retry();
});

/* ---------- Routing ---------- */
function decodePage() {
  try {
    return decodeURIComponent(location.hash.slice(1)) || "Overview";
  } catch {
    return "Overview";
  }
}
function navTo(page) {
  location.hash = encodeURIComponent(page);
  if (current === page) render();
}

/* ---------- Page chrome ---------- */
function navCount(page) {
  const n =
    page === "Lead Queue"
      ? queue().length
      : page === "Land Deals"
        ? data.reservations.filter((r) => r.status === "Pending").length
        : page === "Follow-ups"
          ? openLeads().filter((l) => l.due && l.due.slice(0, 10) <= dayKey()).length
          : 0;
  return n ? `<span class="count" aria-label="${n} waiting">${n}</span>` : "";
}
function pageActions(page) {
  const actions = [];
  if (page === "Tasks") actions.push(btn("Add task", "task", "", true, "plus"));
  if (page === "Rentals") actions.push(btn("Add property", "property", "", true, "plus"));
  if (page === "Targets" && (permission.manager || permission.staff))
    actions.push(btn("Set target", "target", "", true, "plus"));
  if (clientPages.includes(page)) {
    if (permission.owner || permission.manager)
      actions.push(btn("Export CSV", "exportLeads", "", false, "download"));
    if (permission.owner) actions.push(btn("Import CSV", "import"));
    actions.push(btn("Add client", "create", "", true, "plus"));
  }
  if (page === "Plot Inventory" && permission.owner) {
    if (data.portalEnabled) actions.push(btn("Sync portal", "sync"));
    actions.push(btn("Import CSV", "import"), btn("Add plot", "plot", "", true, "plus"));
  }
  if (page === "Team" && permission.staff)
    actions.push(btn("Add employee", "staff", "", true, "plus"));
  if (page === "Overview") actions.push(btn("Add client", "create", "", true, "plus"));
  return actions.join("");
}
function render() {
  if (!data) return;
  const requested = decodePage();
  const page = accessiblePages().includes(requested) ? requested : "Overview";
  set({ current: page });
  const allowed = accessiblePages();
  const navigation = navGroups
    .map(([group, items]) => {
      const links = items
        .filter((p) => allowed.includes(p))
        .map(
          (p) =>
            `<a class="nav-item" href="#${encodeURIComponent(p)}" ${p === page ? 'aria-current="page"' : ""}>${icon(navIcon[p])}<span>${h(p)}</span>${navCount(p)}</a>`,
        )
        .join("");
      return links ? `<div class="nav-group"><p>${group}</p>${links}</div>` : "";
    })
    .join("");
  const user = data.me;
  const group = navGroups.find(([, items]) => items.includes(page))[0];
  const title =
    page === "Overview" ? "Workspace overview" : page === "Clients" ? "Client directory" : page;
  const today = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());
  const count = data.notifications.length;
  bootFinished();
  root.setAttribute("aria-busy", "false");
  document.title = title + " · 3VENI Sphere";
  root.innerHTML = `<a class="skip-link" href="#main" data-op="skip">Skip to content</a><div class="shell"><aside class="sidebar" id="nav"><div class="brand"><img src="/logo.png" alt=""><div><span class="wordmark"><span class="w-1">3VENI</span> <span class="w-2">Sphere</span></span><span class="tagline">Invest with confidence</span></div></div><nav class="nav" aria-label="Workspace">${navigation}</nav><div class="profile"><span class="avatar">${h(initials(user.name))}</span><div><strong>${h(user.name)}</strong><small>${h(user.role)} · ${h(user.team)}</small></div><div class="profile-tools"><button class="icon-btn" type="button" data-op="account" aria-label="Account settings" title="Account settings">${icon("key")}</button><button class="icon-btn" type="button" data-op="logout" aria-label="Sign out" title="Sign out">${icon("logout")}</button></div></div></aside><button class="scrim" data-op="menu" aria-label="Close navigation" tabindex="-1"></button><div class="workspace"><header class="topbar"><button class="mobile-menu icon-btn" data-op="menu" aria-controls="nav" aria-expanded="false" aria-label="Open navigation">${icon("menu")}</button><div class="breadcrumb"><span>${group}</span><span aria-hidden="true">/</span><strong>${h(page)}</strong></div><form class="global-search search-box" id="global-search" role="search">${icon("search")}<input type="search" name="q" placeholder="Find a client" aria-label="Find a client"></form><div class="top-tools"><time>${icon("calendar")}${h(today)}</time><button class="icon-btn" type="button" data-op="shortcuts" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">${icon("help")}</button><button class="icon-btn alert-button" data-op="alerts" aria-label="Notifications (${count})" title="Notifications">${icon("bell")}${count ? "<i>" + (count > 99 ? "99+" : count) + "</i>" : ""}</button></div></header><main class="content" id="main" tabindex="-1" data-page="${h(page)}"><div class="page-head"><div><h1>${h(title)}</h1><p>${h(pageIntro[page] || "")}</p></div><div class="actions">${pageActions(page)}</div></div><div id="view">${(page === "Clients" ? metrics() : "") + views[page]()}</div></main></div></div>`;
}
/* Redraws the current page body without rebuilding the page chrome. */
function redraw() {
  document.getElementById("view").innerHTML =
    (current === "Clients" ? metrics() : "") + views[current]();
}
/* Redraws only the client register, keeping focus in the control that changed. */
function drawLeads(focus) {
  const active = focus && document.getElementById(focus);
  const caret = focus === "search" ? active?.selectionStart : null;
  document.getElementById("view").innerHTML =
    (current === "Clients" ? metrics() : "") + leadView();
  const next = focus && document.getElementById(focus);
  if (next) {
    next.focus();
    if (caret != null) next.setSelectionRange(caret, caret);
  }
}

/* ---------- Sign-in ---------- */
function signInScreen(isSetup) {
  forgetState();
  set({ data: null, permission: null, selected: "", setup: isSetup });
  bootFinished();
  root.setAttribute("aria-busy", "false");
  document.title = isSetup ? "Set up workspace · 3VENI Sphere" : "Sign in · 3VENI Sphere";
  const title = isSetup ? "Set up your workspace" : "Welcome back";
  root.innerHTML =
    '<main class="login"><form id="auth" novalidate><div class="lockup"><img class="logo" src="/logo.png" alt=""><span class="wordmark"><span class="w-1">3VENI</span> <span class="w-2">Sphere</span></span><span class="tagline">Invest with confidence</span></div><h1>' +
    title +
    "</h1><p>" +
    (isSetup
      ? "Create the Owner account for this business."
      : "Sign in to your real estate workspace.") +
    "</p>" +
    (isSetup
      ? inputField("Owner name", "name", "", "text", 'required autocomplete="name"')
      : "") +
    inputField("Email", "email", "", "email", 'required autocomplete="username"') +
    inputField(
      "Password",
      "password",
      "",
      "password",
      isSetup
        ? 'required minlength="12" maxlength="256" autocomplete="new-password"'
        : 'required autocomplete="current-password"',
      isSetup ? "Use at least 12 characters." : "",
    ) +
    (isSetup
      ? checkField("Include fictional sample clients and plots", "demo", false, true)
      : "") +
    '<div class="form-error" role="alert"></div><button class="btn primary" type="submit">' +
    (isSetup ? "Create workspace" : "Sign in") +
    "</button></form></main>";
  root.querySelector("input")?.focus();
}
/* Signed-in people (the usual case) need one request: the snapshot that boot.mjs already started.
   Only when that is refused do we ask whether the workspace still needs its first Owner. */
async function start() {
  try {
    try {
      await refresh(takeBootState());
      return;
    } catch (error) {
      if (error.status !== 401) throw error;
    }
    const info = await api("setup");
    signInScreen(info.required);
  } catch (error) {
    bootFinished();
    root.setAttribute("aria-busy", "false");
    root.innerHTML =
      '<main class="login"><div class="panel">' +
      empty(error.message, "Workspace unavailable", btn("Try again", "retry", "", true)) +
      "</div></main>";
  }
}
function sessionExpired() {
  if (dialog.open) dialog.close();
  signInScreen(false);
  toast("Your session ended. Sign in to continue.", "info");
}
hooks.sessionExpired = sessionExpired;
hooks.signedOut = () => signInScreen(false);
function setMenu(open) {
  root.querySelector(".shell")?.classList.toggle("menu-open", open);
  root.querySelector(".mobile-menu")?.setAttribute("aria-expanded", String(open));
}

/* ---------- Actions that belong to the shell (dialogs register in dialogs/registry.mjs) ---------- */
const sheet = () => (current === "Lead Queue" ? queue() : data.leads);
const visibleClients = () =>
  sortLeads(filterLeads(sheet(), data.plots, query, stage, assignee), sort);
const appActions = {
  skip: () => document.getElementById("main")?.focus(),
  menu: () => setMenu(!root.querySelector(".shell").classList.contains("menu-open")),
  close: () => dialog.close(),
  retry: () => {
    showSkeleton();
    return start();
  },
  alerts: () => showDialog("Notifications", notifications()),
  shortcuts: () =>
    showDialog(
      "Keyboard shortcuts",
      '<ul class="shortcuts"><li><span>Find a client</span><kbd>/</kbd></li><li><span>Add a client</span><kbd>n</kbd></li><li><span>Show this list</span><kbd>?</kbd></li><li><span>Close a dialog</span><kbd>Esc</kbd></li></ul>',
    ),
  async logout() {
    await api("logout", {});
    signInScreen(false);
    toast("You signed out.", "info");
  },
  page: (id) => navTo(id),
  rentView(id) {
    operations.setRentalView(id);
    document.getElementById("view").innerHTML = operations.views.Rentals();
    root.querySelector('.section-nav [aria-pressed="true"]')?.focus({ preventScroll: true });
  },
  chartMode(id) {
    if (!["source", "stage"].includes(id)) return;
    set({ chartMode: id });
    document.getElementById("view").innerHTML = views.Overview();
    root.querySelector('.distribution [aria-pressed="true"]')?.focus({ preventScroll: true });
  },
  pageTo(id) {
    set({ pageIndex: Math.max(0, Number(id) || 0) });
    drawLeads();
    root.querySelector(".client-register")?.scrollIntoView({ block: "start" });
  },
  /* Click a column: ascending, then descending, then back to the default order. */
  sort(key) {
    const next =
      sort.key !== key ? { key, dir: "asc" } : sort.dir === "asc" ? { key, dir: "desc" } : { key: "", dir: "asc" };
    set({ sort: next, pageIndex: 0 });
    drawLeads();
    root.querySelector(`.sort-btn[data-id="${key}"]`)?.focus({ preventScroll: true });
  },
  /* key is "list|step": reveal another step of rows in a long list. */
  showMore(key) {
    const [name, size] = key.split("|");
    const step = Number(size) || PAGE_ROWS;
    set({ shown: { ...shown, [name]: (shown[name] ?? step) + step } });
    redraw();
  },
  dismissToast: () => document.getElementById("status").replaceChildren(),
  exportLeads() {
    const list = visibleClients();
    download(
      "clients-" + dayKey() + ".csv",
      list.map((l) => ({
        name: l.name,
        phone: l.phone,
        email: l.email,
        source: l.source,
        stage: l.stage,
        plotCode: plot(l.plotId)?.code || "",
        assignedTo: person(l.assigneeId)?.name || "",
        nextAction: l.nextAction,
        due: l.due,
        interest: l.interest,
        createdAt: l.createdAt,
      })),
    );
    toast(list.length + " clients exported.", "info");
  },
  exportSales() {
    download(
      "sales-" + dayKey() + ".csv",
      data.sales.map((s) => ({
        client: lead(s.leadId)?.name || "",
        plotCode: plot(lead(s.leadId)?.plotId)?.code || "",
        plot: labelPlot(lead(s.leadId)?.plotId),
        soldOn: s.soldOn,
        amount: s.amount,
        creditedTo: person(s.creditedTo)?.name || "",
      })),
    );
    toast(data.sales.length + " sales exported.", "info");
  },
  async sync() {
    const result = await command("sync", {});
    await refresh();
    toast(result.imported + " enquiries imported · " + result.published + " listings delivered.");
  },
  open(id) {
    set({ query: "", stage: "", assignee: "", selected: id, revealSelected: true });
    if (dialog.open) dialog.close();
    navTo("Clients");
    if (compact()) setTimeout(() => root.querySelector(".detail")?.focus(), 50);
  },
  select(id) {
    set({ selected: id });
    if (clientPages.includes(current)) drawLeads();
    else render();
    if (compact()) root.querySelector(".detail")?.focus();
    else root.querySelector("tr.selected .name-button")?.focus({ preventScroll: true });
  },
};
async function operate(op, id) {
  const action = Object.hasOwn(dialogActions, op)
    ? dialogActions[op]
    : Object.hasOwn(appActions, op)
      ? appActions[op]
      : null;
  if (action) await action(id);
}

/* ---------- Global events ---------- */
document.addEventListener("click", async (event) => {
  const target = event.target;
  if (target === dialog) {
    dialog.close();
    return;
  }
  const control = target.closest("[data-op]");
  const record = target.closest("tr[data-select]");
  if (!control && !record) {
    if (!target.closest(".sidebar") || target.closest(".nav-item")) setMenu(false);
    return;
  }
  if (record && !control && target.closest("a, button")) return;
  if (control?.tagName === "A") event.preventDefault();
  try {
    await operate(control?.dataset.op || "select", control?.dataset.id || record?.dataset.select);
  } catch (error) {
    if (error.status === 401) sessionExpired();
    else toast(error.message, "error");
  }
});
root.addEventListener("input", (event) => {
  if (event.target.id === "search") {
    set({ query: event.target.value, pageIndex: 0 });
    drawLeads("search");
  }
});
root.addEventListener("change", (event) => {
  if (event.target.id === "stage") {
    set({ stage: event.target.value, pageIndex: 0 });
    drawLeads("stage");
  }
  if (event.target.id === "assignee") {
    set({ assignee: event.target.value, pageIndex: 0 });
    drawLeads("assignee");
  }
});
const typing = (el) => el?.matches("input, select, textarea, [contenteditable]");
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !dialog.open) setMenu(false);
  if (!data || dialog.open || event.ctrlKey || event.metaKey || event.altKey || typing(document.activeElement))
    return;
  if (event.key === "/") {
    event.preventDefault();
    root.querySelector("#global-search input")?.focus();
  } else if (event.key === "n") {
    event.preventDefault();
    operate("create").catch(() => {});
  } else if (event.key === "?") {
    event.preventDefault();
    appActions.shortcuts();
  }
});
window.addEventListener("hashchange", () => {
  set({ query: "", stage: "", assignee: "", pageIndex: 0, shown: {} });
  if (data) {
    render();
    window.scrollTo(0, 0);
  }
});
document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (form.id === "global-search") {
    event.preventDefault();
    const text = new FormData(form).get("q")?.toString() || "";
    set({ query: text, stage: "", assignee: "", pageIndex: 0 });
    if (current !== "Clients") location.hash = "Clients";
    setTimeout(() => {
      render();
      const input = document.getElementById("search");
      input?.focus();
      input?.setSelectionRange(text.length, text.length);
    }, 0);
    return;
  }
  if (form.id !== "dialog-form" && form.id !== "auth") return;
  event.preventDefault();
  if (form.dataset.busy === "true") return;
  const errorNode = form.querySelector('[role="alert"]');
  errorNode.textContent = "";
  const invalid = [...form.elements].find((el) => el.willValidate && !el.checkValidity());
  if (invalid) {
    const label = invalid.closest("label")?.firstChild?.textContent?.trim();
    errorNode.textContent = (label ? label + ": " : "") + invalid.validationMessage;
    invalid.focus();
    return;
  }
  const fields = Object.fromEntries(new FormData(form));
  const submit = form.querySelector('[type="submit"]');
  form.dataset.busy = "true";
  if (submit) {
    submit.disabled = true;
    submit.classList.add("loading");
  }
  try {
    if (form.id === "auth") {
      await api(setup ? "setup" : "login", setup ? { ...fields, demo: fields.demo === "on" } : fields);
      showSkeleton();
      try {
        await refresh();
      } catch (error) {
        signInScreen(false);
        toast(error.message, "error");
      }
    } else if (submitHandler()) {
      await submitHandler()(fields, form);
    }
  } catch (error) {
    if (error.status === 401 && form.id !== "auth") sessionExpired();
    else {
      errorNode.textContent = error.message;
      if (error.status === 409 && data) await refresh().catch(() => {});
    }
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.classList.remove("loading");
    }
    form.dataset.busy = "false";
  }
});
dialog.addEventListener("close", clearSubmit);
start();
