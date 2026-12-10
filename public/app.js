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
  entryScreen,
  sidebarCollapsed,
  notesOpen,
  selectedNoteId,
  bulkLeadIds,
  ticketNoteMode,
  assistantTicketId,
  companyTab,
  companyState,
  set,
} from "./core/state.mjs";
import { api, apiRequest, forgetState, setStateTag, command, uploadAttachment } from "./core/api.mjs";
import { hooks } from "./core/hooks.mjs";
import { takeBootState, bootFinished, applyTheme } from "./core/boot.mjs";
import { toast, showDialog, clearSubmit, submitHandler, download } from "./core/dialog.mjs";
import { notesService, complaintsService, aiAssignmentContract } from "./core/frontend-services.mjs";
import {
  person,
  plot,
  lead,
  ticket,
  article,
  labelPlot,
  queue,
  openLeads,
  openTickets,
  isEmployee,
  isHr,
  isManager,
  isOwner,
  defaultPage,
  activeNavGroups,
  accessiblePages,
  unreadMessageCount,
  unreadNotificationCount,
} from "./core/state-selectors.mjs";
import { safe as h, permissions, dayKey, filterLeads } from "./lib/ui-model.mjs";
import { buildCustomerIndex, permanentTicketId } from "./lib/identity.mjs";
import { pageIntro, navIcon, PAGE_ROWS } from "./lib/constants.mjs";
import { icon } from "./lib/icons.mjs";
import { clearSensitiveStores } from "./core/frontend-services.mjs";
import { btn, empty, inputField, skeletonShell } from "./lib/html.mjs";
import { availabilityDot, initials } from "./lib/format.mjs";
import { views, operations } from "./views/registry.mjs";
import { dialogActions } from "./dialogs/registry.mjs";
import { notifications } from "./views/overview.mjs";
import { sortLeads } from "./views/leads.mjs";
import { personalNotesDrawer } from "./views/notes-drawer.mjs";

const compact = () => window.matchMedia("(max-width: 1199px)").matches;

/* ---------- Data loading & Live SSE ---------- */
let eventStream = null;
function stopEvents() {
  if (eventStream) {
    try {
      eventStream.close();
    } catch {}
    eventStream = null;
  }
}
function startEvents() {
  if (eventStream || typeof EventSource === "undefined") return;
  try {
    const es = new EventSource("/api/events");
    es.addEventListener("update", () => {
      checkForUpdates();
    });
    es.onerror = () => {
      // Fall back gracefully to 30s ETag polling on serverless / disconnects
      if (es.readyState === EventSource.CLOSED) {
        eventStream = null;
      }
    };
    eventStream = es;
  } catch {
    eventStream = null;
  }
}
let hydratedForUser = "";
async function refresh(early = null, prefetched = null) {
  const scrollChat = root.querySelector(".chat-messages")?.scrollTop ?? null;
  const scrollThread = root.querySelector(".ticket-thread")?.scrollTop ?? null;
  const next = prefetched?.state || (await api("state", undefined, { early }));
  if (prefetched?.etag) setStateTag(prefetched.etag);
  set({ data: next, permission: permissions(next.me) });
  render();
  startEvents();
  if (next.me?.id && hydratedForUser !== next.me.id) {
    hydratedForUser = next.me.id;
    const jobs = [notesService.hydrate(next.me.id), complaintsService.hydrate()];
    if (["Owner", "HR"].includes(next.me.role)) jobs.push(aiAssignmentContract.hydrate());
    Promise.allSettled(jobs).then(() => {
      if (data?.me?.id === next.me.id) render();
    });
  }
  if (scrollChat != null) {
    const el = root.querySelector(".chat-messages");
    if (el) el.scrollTop = scrollChat;
  }
  if (scrollThread != null) {
    const el = root.querySelector(".ticket-thread");
    if (el) el.scrollTop = scrollThread;
  }
}
async function loadCompanyTab(tab = companyTab) {
  if (!isOwner()) return;
  const endpoint =
    tab === "users"
      ? "company/users"
      : tab === "orgs"
        ? "company/organizations"
        : tab === "affiliates"
          ? "company/affiliates"
          : tab === "brokers"
            ? "company/brokers"
            : tab === "settings"
              ? "company/settings"
              : "company/overview";
  set({ companyState: { loading: true, error: "" } });
  try {
    const res = await apiRequest(endpoint);
    set({ companyState: { loading: false, error: "", [tab]: res } });
  } catch (err) {
    set({ companyState: { loading: false, error: err.message } });
  }
  render();
}
function showSkeleton() {
  root.setAttribute("aria-busy", "true");
  root.innerHTML = skeletonShell();
}

let inflight = 0;
let showTimer = null;
let slowTimer = null;
hooks.loading = (delta) => {
  inflight = Math.max(0, inflight + delta);
  const page = document.documentElement;
  if (inflight > 0 && !showTimer) {
    showTimer = setTimeout(() => page.classList.add("is-loading"), 150);
    slowTimer = setTimeout(() => page.classList.add("is-slow"), 10000);
  } else if (inflight === 0) {
    clearTimeout(showTimer);
    clearTimeout(slowTimer);
    showTimer = slowTimer = null;
    page.classList.remove("is-loading", "is-slow");
  }
};
hooks.refresh = refresh;
hooks.render = () => render();
hooks.toast = toast;

let checkingUpdates = false;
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

/* ---------- Routing & Legacy Deep-Link Aliases ---------- */
let keepSearchOnNextHash = false;
function decodePage() {
  try {
    return decodeURIComponent(location.hash.slice(1)) || defaultPage();
  } catch {
    return defaultPage();
  }
}
function resolveRoute(requested) {
  const allowed = accessiblePages();
  if (allowed.includes(requested)) return requested;
  // Backward-compatible aliases so existing notification links & bookmarks land on the right tab
  const aliasMap = {
    Overview: () => defaultPage(),
    Dashboard: () => defaultPage(),
    "Support Tickets": () => {
      if (isOwner()) {
        set({ ownerTeamTab: "escalations" });
        return "Team & Complaints";
      }
      set({ supportTab: "tickets" });
      return "Support & Customers";
    },
    Customers: () => {
      set({ supportTab: "customers" });
      return "Support & Customers";
    },
    "My Tasks": () => {
      set({ myWorkTab: "tasks" });
      return "My Work";
    },
    Tasks: () => {
      if (isManager()) {
        set({ managerWorkTab: "tasks" });
        return "Team Workload";
      }
      set({ myWorkTab: "tasks" });
      return isEmployee() ? "My Work" : defaultPage();
    },
    Requests: () => {
      set({ myWorkTab: "requests" });
      return "My Work";
    },
    "My Performance": () => {
      set({ myWorkTab: "performance" });
      return "My Work";
    },
    "Follow-ups": () => {
      set({ myWorkTab: "followups" });
      return isEmployee() ? "My Work" : defaultPage();
    },
    "Ask RiskRule": () => {
      set({ askAiTab: "ask" });
      return "Ask AI";
    },
    "Knowledge Base": () => {
      if (isOwner()) {
        set({ ownerSettingsTab: "kb" });
        return "Settings";
      }
      set({ askAiTab: "kb" });
      return "Ask AI";
    },
    "Team & Messages": () => (isOwner() ? "Team & Complaints" : "Team"),
    Onboarding: () => {
      set({ hrEmpTab: "onboarding" });
      return "Employees";
    },
    "Attendance & Shifts": () => {
      set({ hrEmpTab: "attendance" });
      return "Employees";
    },
    Documents: () => {
      set({ hrEmpTab: "documents" });
      return "Employees";
    },
    Milestones: () => {
      set({ hrEmpTab: "milestones" });
      return "Employees";
    },
    "Leave & Requests": () => {
      set({ hrWorkTab: "requests" });
      return "Work & Requests";
    },
    "Performance & Workload": () => {
      set({ hrWorkTab: "workload" });
      return "Work & Requests";
    },
    "HR Reports": () => {
      set({ hrWorkTab: "reports" });
      return "Work & Requests";
    },
    "Support Analytics": () => {
      set({ ownerAnalyticsTab: "support" });
      return "Business Analytics";
    },
    Reports: () => {
      set({ ownerAnalyticsTab: "revenue" });
      return "Business Analytics";
    },
    Traders: () => {
      if (isEmployee()) {
        set({ supportTab: "customers" });
        return "Support & Customers";
      }
      if (isHr()) return "Lead Management";
      if (isManager()) {
        set({ managerWorkTab: "traders" });
        return "Team Workload";
      }
      set({ ownerAnalyticsTab: "traders" });
      return "Business Analytics";
    },
    "Lead Queue": () => {
      if (isHr()) {
        set({ hrLeadTab: "unassigned" });
        return "Lead Management";
      }
      if (isManager()) {
        set({ managerWorkTab: "traders" });
        return "Team Workload";
      }
      set({ ownerAnalyticsTab: "traders" });
      return "Business Analytics";
    },
    Subscriptions: () => {
      if (isManager()) {
        set({ managerWorkTab: "subscriptions" });
        return "Team Workload";
      }
      set({ ownerAnalyticsTab: "subscriptions" });
      return "Business Analytics";
    },
    "Plans & Tiers": () => {
      set({ ownerAnalyticsTab: "plans" });
      return "Business Analytics";
    },
    "Billing & Desks": () => {
      if (isManager()) {
        set({ managerWorkTab: "billing" });
        return "Team Workload";
      }
      set({ ownerAnalyticsTab: "billing" });
      return "Business Analytics";
    },
    Targets: () => {
      if (isManager()) {
        set({ managerWorkTab: "targets" });
        return "Team Workload";
      }
      return defaultPage();
    },
    Affiliates: () => {
      set({ ownerAnalyticsTab: "affiliates" });
      return "Business Analytics";
    },
    Escalations: () => {
      set({ ownerTeamTab: "escalations" });
      return isOwner() ? "Team & Complaints" : "Support & Customers";
    },
    "HR Operations": () => "People",
    "Audit Log": () => {
      set({ ownerSettingsTab: "audit" });
      return "Settings";
    },
    "System Settings": () => {
      set({ ownerSettingsTab: "workspace" });
      return "Settings";
    },
  };
  const resolved = aliasMap[requested]?.() || defaultPage();
  return allowed.includes(resolved) ? resolved : defaultPage();
}
function navTo(page, { preserveSearch = false } = {}) {
  const target = data ? resolveRoute(page) : page;
  if (preserveSearch) keepSearchOnNextHash = true;
  location.hash = encodeURIComponent(target);
  if (current === target) {
    keepSearchOnNextHash = false;
    render();
  }
}

/* ---------- Page chrome ---------- */
function navCount(page) {
  const n =
    page === "Support & Customers"
      ? openTickets().length
      : page === "My Work"
        ? (data.tasks || []).filter((t) => t.status !== "Done").length +
          openLeads().filter((l) => l.assigneeId === data.me.id && l.due && l.due.slice(0, 10) <= dayKey()).length
        : page === "Team" || page === "Team & Complaints"
          ? unreadMessageCount() + (isOwner() ? (data.tickets || []).filter((t) => t.status === "Escalated").length : 0)
          : page === "Lead Management"
            ? queue().length
            : page === "Work & Requests"
              ? (data.employeeRequests || []).filter((r) => r.status === "Pending").length
              : page === "Notifications"
                ? unreadNotificationCount()
                : 0;
  return n ? `<span class="count" aria-label="${n} waiting">${n > 99 ? "99+" : n}</span>` : "";
}
function pageActions(page) {
  const actions = [];
  if (page === "Dashboard" && isEmployee()) {
    actions.push(
      btn("Add task", "task", "", false, "plus"),
      btn("Raise ticket", "newTicket", "", true, "ticket"),
    );
    return actions.join("");
  }
  if (page === "Dashboard" && isHr()) {
    actions.push(
      btn("Announcement", "newAnnouncement", "", false, "megaphone"),
      ...(permission.staff ? [btn("Add employee", "staff", "", true, "plus")] : []),
    );
    return actions.join("");
  }
  if (page === "Support & Customers") {
    actions.push(btn("Raise ticket", "newTicket", "", true, "plus"));
    return actions.join("");
  }
  if (page === "My Work") {
    actions.push(
      btn("New request", "newRequest", "", false, "clipboard"),
      btn("Add task", "task", "", true, "plus"),
    );
    return actions.join("");
  }
  if (page === "Team" || page === "Team & Complaints") {
    actions.push(
      ...(["Owner", "Manager", "HR"].includes(data.me.role)
        ? [btn("New announcement", "newAnnouncement", "", false, "megaphone")]
        : []),
    );
    return actions.join("");
  }
  if (page === "Employees" && permission.staff) {
    actions.push(btn("Add employee", "staff", "", true, "plus"));
    return actions.join("");
  }
  if (page === "Lead Management") {
    actions.push(
      btn("Import CSV", "import", "", false),
      btn("Add lead", "create", "", true, "plus"),
    );
    return actions.join("");
  }
  if (page === "Overview" && isOwner()) {
    actions.push(
      btn("Announcement", "newAnnouncement", "", false, "megaphone"),
      btn("People", "page", "People", false, "team"),
    );
    return actions.join("");
  }
  if (page === "Overview" && isManager()) {
    actions.push(
      btn("Assign task", "task", "", false, "plus"),
      btn("Team Chat", "page", "Team", true, "chat"),
    );
    return actions.join("");
  }
  if (page === "Team Workload" && isManager()) {
    actions.push(
      btn("Set target", "target", "", false, "target"),
      btn("Add task", "task", "", true, "plus"),
    );
    return actions.join("");
  }
  return actions.join("");
}

function render() {
  if (!data) return;
  window.dispatchEvent(new CustomEvent('crm:identity', { detail: {id:data.me.id,name:data.me.name,oreoEnabled:Boolean(data.capabilities?.oreoEnabled)} }));
  const requested = decodePage();
  const allowed = accessiblePages();
  const page = resolveRoute(requested);
  set({ current: page });
  const groups = activeNavGroups();
  const navigation = groups
    .map(([group, items]) => {
      const links = items
        .filter((p) => allowed.includes(p))
        .map(
          (p) =>
            `<a class="nav-item" href="#${encodeURIComponent(p)}" title="${h(p)}" data-tooltip="${h(p)}" ${p === page ? 'aria-current="page"' : ""}>${icon(navIcon[p])}<span class="nav-label">${h(p)}</span>${navCount(p)}</a>`,
        )
        .join("");
      return links ? `<div class="nav-group"><p>${group}</p>${links}</div>` : "";
    })
    .join("");
  const user = data.me;
  const group = groups.find(([, items]) => items.includes(page))?.[0] || "Workspace";
  const firstName = String(user.name || "").trim().split(/\s+/)[0] || "there";
  const hrNow = new Date().getHours();
  const greeting =
    hrNow < 12 ? "Good morning" : hrNow < 17 ? "Good afternoon" : "Good evening";
  const title =
    page === "Dashboard"
      ? isEmployee()
        ? `${greeting}, ${firstName}`
        : "HR Operational Dashboard"
      : page === "Overview" && isOwner()
        ? "Executive Overview"
        : page;
  const intro =
    page === "Dashboard" && isEmployee()
      ? "Your daily support tickets, assigned leads, shift status, and team updates."
      : page === "Dashboard" && isHr()
        ? "Team presence, incoming lead allocation, support goal coverage, and pending requests."
        : pageIntro[page] || "";
  const today = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());
  const count =
    isEmployee() || isHr()
      ? unreadNotificationCount()
      : data.notifications.length;
  const dark = document.documentElement.dataset.theme === "dark";
  const searchPlaceholder = isEmployee()
    ? "Search RR-C-0001, RR-T-0001, #001, customer, email…"
    : isHr()
      ? "Search employee, lead, Customer ID, or ticket…"
      : "Search customer, RR-C-0001, ticket, or team member…";
  const showNotesBtn = isEmployee() || isHr();
  const noteCount = showNotesBtn ? notesService.list(user.id).length : 0;
  const att = data.todayAttendance;
  const sidebarQuickHtml = `<div class="sidebar-quick" aria-label="Quick access">
    <p class="sidebar-quick-label">Quick Access</p>
    ${allowed.includes("Notifications") ? `<button type="button" class="sidebar-quick-btn" data-op="page" data-id="Notifications" ${page === "Notifications" ? 'aria-current="page"' : ""}>${icon("bell", 20)}<span>Notifications</span>${count ? `<span class="sidebar-quick-pill">${count > 99 ? "99+" : count}</span>` : ""}</button>` : ""}
    ${showNotesBtn ? `<button type="button" class="sidebar-quick-btn" data-op="toggleNotes">${icon("note", 20)}<span>Personal Notes</span>${noteCount ? `<span class="sidebar-quick-pill">${noteCount}</span>` : ""}</button>` : ""}
    ${allowed.includes("Settings") ? `<button type="button" class="sidebar-quick-btn" data-op="page" data-id="Settings" ${page === "Settings" ? 'aria-current="page"' : ""}>${icon("settings", 20)}<span>Settings</span></button>` : ""}
    ${
      showNotesBtn
        ? `<div class="sidebar-shift-card">
            <div>
              <strong>${att ? (att.clockOut ? "Shift Completed" : "Shift Active") : "Ready for Shift"}</strong>
              <small>${att ? (att.clockOut ? "Clocked out today" : "Clocked in today") : "Not clocked in yet"}</small>
            </div>
            ${
              !att
                ? btn("Clock In", "clockAttendance", "in", true)
                : !att.clockOut
                  ? btn("Clock Out", "clockAttendance", "out", false)
                  : ""
            }
          </div>`
        : ""
    }
  </div>`;
  bootFinished();
  root.setAttribute("aria-busy", "false");
  document.title = title + " · RiskRule CRM";
  root.innerHTML = `<a class="skip-link" href="#main" data-op="skip">Skip to content</a><div class="shell${sidebarCollapsed ? " is-collapsed" : ""}"><aside class="sidebar" id="nav"><div class="brand"><img src="/logo.png" alt="RiskRule"><div class="brand-text"><span class="wordmark"><span class="w-1">RISK</span><span class="w-2">RULE</span><span class="w-badge">CRM</span></span><span class="tagline">Trade with discipline</span></div><button class="icon-btn sidebar-toggle" type="button" data-op="toggleSidebar" aria-label="${sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}" title="${sidebarCollapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}">${icon(sidebarCollapsed ? "expand" : "collapse")}</button></div><nav class="nav" aria-label="Workspace">${navigation}</nav>${sidebarQuickHtml}<div class="profile"><span class="conv-avatar"><span class="avatar">${h(initials(user.name))}</span>${availabilityDot(user.availability)}</span><div class="profile-info"><strong>${h(user.name)}</strong><small>${h(user.role)} · ${h(user.availability || "Available")}</small></div><div class="profile-tools"><button class="icon-btn" type="button" data-op="${allowed.includes("Settings") ? "page" : "account"}" data-id="${allowed.includes("Settings") ? "Settings" : ""}" aria-label="Profile and Settings" title="Profile, My Notes & Settings">${icon("settings")}</button><button class="icon-btn" type="button" data-op="logout" aria-label="Sign out" title="Sign out">${icon("logout")}</button></div></div></aside><button class="scrim" data-op="menu" aria-label="Close navigation" tabindex="-1"></button><div class="workspace"><header class="topbar"><div class="topbar-left"><button class="mobile-menu icon-btn" data-op="menu" aria-controls="nav" aria-expanded="false" aria-label="Open navigation">${icon("menu")}</button>${showNotesBtn ? `<button class="btn ghost notes-trigger${notesOpen ? " is-active" : ""}" type="button" data-op="toggleNotes" aria-label="Personal Quick Notes (${noteCount})" title="Personal Quick Notes (m)">${icon("note")}<span>Notes</span>${noteCount ? `<span class="notes-badge">${noteCount}</span>` : ""}</button>` : ""}<div class="breadcrumb"><span>${h(group)}</span><span aria-hidden="true">/</span><strong>${h(page)}</strong></div></div><form class="global-search search-box" id="global-search" role="search">${icon("search")}<input type="search" name="q" placeholder="${h(searchPlaceholder)}" aria-label="${h(searchPlaceholder)}"></form><div class="top-tools"><time>${icon("calendar")}${h(today)}</time><button class="icon-btn" type="button" data-op="theme" aria-label="${dark ? "Switch to light mode" : "Switch to dark mode"}" title="${dark ? "Light mode" : "Dark mode"}">${icon(dark ? "sun" : "moon")}</button><button class="icon-btn" type="button" data-op="shortcuts" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">${icon("help")}</button><button class="icon-btn alert-button" data-op="${allowed.includes("Notifications") ? "page" : "alerts"}" data-id="${allowed.includes("Notifications") ? "Notifications" : ""}" aria-label="Notifications (${count})" title="Notifications">${icon("bell")}${count ? "<i>" + (count > 99 ? "99+" : count) + "</i>" : ""}</button></div></header><main class="content" id="main" tabindex="-1" data-page="${h(page)}"><div class="page-head"><div><h1>${h(title)}</h1><p>${h(intro)}</p></div><div class="actions">${pageActions(page)}</div></div><div id="view">${views[page]()}</div></main></div>${personalNotesDrawer()}</div>`;
  window.dispatchEvent(new CustomEvent('crm:rendered', { detail: { page } }));
}

function updateBulkQuotaReadout(form) {
  const summary = document.getElementById("bulk-quota-summary");
  if (!summary || !form) return;
  const available = Number(summary.dataset.available || 0);
  const total = [...form.querySelectorAll('input[type="number"]')].reduce(
    (s, inp) => s + Math.max(0, Math.floor(Number(inp.value) || 0)),
    0,
  );
  const remaining = Math.max(0, available - total);
  const over = total > available;
  summary.classList.toggle("is-over", over);
  summary.innerHTML = over
    ? `<span>Allocated: <strong>${total}</strong> / ${available}</span><span>Over capacity by <strong>${total - available}</strong></span>`
    : `<span>Allocated: <strong>${total}</strong> / ${available}</span><span>Remaining unassigned: <strong>${remaining}</strong></span>`;
}

function redraw(focusId = "") {
  const active = focusId && document.getElementById(focusId);
  const caret = active && "selectionStart" in active ? active.selectionStart : null;
  const viewNode = document.getElementById("view");
  if (viewNode) viewNode.innerHTML = views[current]();
  const next = focusId && document.getElementById(focusId);
  if (next) {
    next.focus();
    if (caret != null && next.setSelectionRange)
      next.setSelectionRange(caret, caret);
  }
  window.dispatchEvent(new CustomEvent('crm:rendered', { detail: { page: current } }));
}

/* ---------- Unauthenticated Entry: Clean Sign-in & First-Run Setup ---------- */
function signInScreen(isSetup) {
  hydratedForUser = "";
  window.dispatchEvent(new CustomEvent('crm:identity', { detail: null }));
  stopEvents();
  forgetState();
  clearSensitiveStores();
  set({ data: null, permission: null, selected: "", setup: isSetup, entryScreen: "login" });
  bootFinished();
  root.setAttribute("aria-busy", "false");
  document.title = isSetup ? "Set up workspace · RiskRule CRM" : "Sign in · RiskRule CRM";
  const title = isSetup ? "Initialize RiskRule CRM" : "Welcome back";
  const dark = document.documentElement.dataset.theme === "dark";
  root.innerHTML =
    '<main class="login"><button class="icon-btn login-theme-btn" type="button" data-op="theme" aria-label="' +
    (dark ? "Switch to light mode" : "Switch to dark mode") +
    '" title="' +
    (dark ? "Light mode" : "Dark mode") +
    '">' +
    icon(dark ? "sun" : "moon") +
    '</button><form id="auth" novalidate><div class="lockup"><img class="logo" src="/logo.png" alt="RiskRule"><span class="wordmark"><span class="w-1">RISK</span><span class="w-2">RULE</span><span class="w-badge">CRM</span></span><span class="tagline">Trade with discipline</span></div><h1>' +
    title +
    "</h1><p>" +
    (isSetup
      ? "Create the Owner account for riskrule.in CRM."
      : "Sign in to your RiskRule trader operations workspace.") +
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
      ? ""
      : '<div id="auth-totp-row" hidden>' +
        inputField(
          "Authenticator or recovery code",
          "totp",
          "",
          "text",
          'autocomplete="one-time-code" inputmode="numeric" maxlength="32"',
          "Enter the 6-digit code from your authenticator app or a recovery code.",
        ) +
        "</div>") +
    '<div class="form-error" role="alert"></div><button class="btn primary" type="submit">' +
    (isSetup ? "Launch workspace" : "Sign in") +
    "</button>" +
    (isSetup
      ? ""
      : '<div class="actions">' +
        btn("Forgot password?", "forgotPassword", "", "ghost") +
        btn("Have a reset token?", "resetPasswordDialog", "", "ghost") +
        "</div>") +
    '<div class="login-foot">Connected workspace for <strong>riskrule.in</strong></div></form></main>';
  root.querySelector("input")?.focus();
}

async function start() {
  try {
    try {
      await refresh(takeBootState());
      return;
    } catch (error) {
      if (error.status !== 401) throw error;
    }
    const info = await api("setup");
    set({ setup: Boolean(info.required) });
    signInScreen(Boolean(info.required));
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

function runSmartSearch(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return;
  const lower = text.toLowerCase();
  const custIndex = buildCustomerIndex(data);

  // Match Permanent Ticket ID (RR-T-0001) or #001
  const ticketNumMatch = text.match(/^(?:RR-T-|#)?0*(\d{1,5})$/i);
  if (ticketNumMatch) {
    const targetNum = Number(ticketNumMatch[1]);
    const match = (data.tickets || []).find((t) => t.ticketNumber === targetNum);
    if (match) {
      set({
        supportTab: "tickets",
        ticketScope: "all",
        ticketStatus: "",
        ticketPriority: "",
        ticketCategory: "",
        ticketQuery: "",
        selectedTicket: match.id,
      });
      navTo(isOwner() ? "Team & Complaints" : "Support & Customers");
      return;
    }
  }

  // Match Permanent Customer ID (RR-C-0001) directly -> Customer 360°
  const custIdMatch = text.match(/^RR-C-\d+$/i);
  if (custIdMatch) {
    const prof = custIndex.byCustomerId.get(custIdMatch[0].toUpperCase());
    if (prof) {
      set({ selected: prof.id, selectedHistoryTicket: "", supportTab: "customer360" });
      navTo(isEmployee() ? "Support & Customers" : isHr() ? "Lead Management" : "Business Analytics");
      return;
    }
  }

  // Search Customers (Name, Email, Phone, RiskRule Account ID, Ticket ID)
  const customerHits = custIndex.search(text);
  const ticketHit = (data.tickets || []).find((t) =>
    [t.code, permanentTicketId(t), t.subject, t.broker].join(" ").toLowerCase().includes(lower),
  );
  if (isEmployee()) {
    if (ticketHit && !customerHits.length) {
      set({
        supportTab: "tickets",
        ticketScope: "all",
        ticketStatus: "",
        ticketPriority: "",
        ticketCategory: "",
        ticketQuery: text,
        selectedTicket: ticketHit.id,
      });
      navTo("Support & Customers");
      return;
    }
    if (customerHits.length === 1) {
      set({ selected: customerHits[0].id, selectedHistoryTicket: "", supportTab: "customer360" });
      navTo("Support & Customers");
      return;
    }
    set({ query: text, stage: "", assignee: "", pageIndex: 0, supportTab: "customers" });
    navTo("Support & Customers", { preserveSearch: true });
    return;
  }
  if (isHr()) {
    set({ leadSearch: text, query: text, pageIndex: 0 });
    navTo("Lead Management", { preserveSearch: true });
    return;
  }
  set({ query: text, stage: "", assignee: "", pageIndex: 0, ownerAnalyticsTab: "traders" });
  navTo("Business Analytics", { preserveSearch: true });
}

/* ---------- Actions that belong to the shell ---------- */
const sheet = () => (current === "Lead Queue" ? queue() : data.leads);
const visibleClients = () =>
  sortLeads(filterLeads(sheet(), data.plots, query, stage, assignee), sort);

const appActions = {
  skip: () => document.getElementById("main")?.focus(),
  menu: () => setMenu(!root.querySelector(".shell").classList.contains("menu-open")),
  toggleSidebar: () => {
    set({ sidebarCollapsed: !sidebarCollapsed });
    render();
  },
  close: () => dialog.close(),
  retry: () => {
    showSkeleton();
    return start();
  },
  theme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    if (data) {
      render();
    } else {
      const btnNode = root.querySelector(".login-theme-btn");
      if (btnNode) {
        const dark = next === "dark";
        btnNode.innerHTML = icon(dark ? "sun" : "moon");
        btnNode.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
        btnNode.title = dark ? "Light mode" : "Dark mode";
      }
    }
  },
  openLoginForm() {
    signInScreen(setup);
  },
  forgotPassword() {
    showDialog(
      "Reset your password",
      '<p class="subtitle">Enter your CRM account email. If email delivery is configured, a 30-minute reset token will be sent to your inbox.</p>' +
        inputField("Account email", "email", "", "email", 'required autocomplete="email"'),
      async (f) => {
        await api("forgot-password", { email: f.email });
        dialog.close();
        toast("If an active account exists, password reset instructions have been issued.", "info");
        appActions.resetPasswordDialog();
      },
      "Request reset token",
    );
  },
  resetPasswordDialog() {
    showDialog(
      "Enter password reset token",
      inputField("Reset token", "token", "", "text", 'required autocomplete="off"') +
        inputField("New password", "password", "", "password", 'required minlength="12" maxlength="256" autocomplete="new-password"', "Use 12 to 256 characters."),
      async (f) => {
        await api("reset-password", { token: f.token, password: f.password });
        dialog.close();
        toast("Password updated. You can sign in now.");
      },
      "Update password",
    );
  },
  alerts: () => showDialog("Notifications", notifications()),
  shortcuts: () =>
    showDialog(
      "Keyboard shortcuts",
      isEmployee()
        ? '<ul class="shortcuts"><li><span>Search tickets or customers</span><kbd>/</kbd></li><li><span>Raise support ticket</span><kbd>t</kbd></li><li><span>Open Ask RiskRule</span><kbd>a</kbd></li><li><span>Collapse / expand sidebar</span><kbd>[</kbd></li><li><span>Show this list</span><kbd>?</kbd></li><li><span>Close a dialog</span><kbd>Esc</kbd></li></ul>'
        : '<ul class="shortcuts"><li><span>Find a trader</span><kbd>/</kbd></li><li><span>Add a trader</span><kbd>n</kbd></li><li><span>Collapse / expand sidebar</span><kbd>[</kbd></li><li><span>Show this list</span><kbd>?</kbd></li><li><span>Close a dialog</span><kbd>Esc</kbd></li></ul>',
    ),
  async logout() {
    await api("logout", {});
    clearSensitiveStores();
    signInScreen(false);
    toast("You signed out.", "info");
  },
  page(id) {
    if (dialog.open) dialog.close();
    navTo(id);
  },
  rentView(id) {
    operations.setRentalView(id);
    document.getElementById("view").innerHTML = operations.views["Billing & Desks"]();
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
    redraw();
    root.querySelector(".client-register")?.scrollIntoView({ block: "start" });
  },
  sort(key) {
    const next =
      sort.key !== key ? { key, dir: "asc" } : sort.dir === "asc" ? { key, dir: "desc" } : { key: "", dir: "asc" };
    set({ sort: next, pageIndex: 0 });
    redraw();
    root.querySelector(`.sort-btn[data-id="${key}"]`)?.focus({ preventScroll: true });
  },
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
      "riskrule-traders-" + dayKey() + ".csv",
      list.map((l) => ({
        trader: l.name,
        phone: l.phone,
        email: l.email,
        source: l.source,
        stage: l.stage,
        planCode: plot(l.plotId)?.code || "",
        assignedTo: person(l.assigneeId)?.name || "",
        nextAction: l.nextAction,
        due: l.due,
        tradingProfile: l.interest,
        createdAt: l.createdAt,
      })),
    );
    toast(list.length + " traders exported.", "info");
  },
  exportSales() {
    download(
      "riskrule-sales-" + dayKey() + ".csv",
      data.sales.map((s) => ({
        trader: lead(s.leadId)?.name || "",
        planCode: plot(lead(s.leadId)?.plotId)?.code || "",
        plan: labelPlot(lead(s.leadId)?.plotId),
        confirmedOn: s.soldOn,
        amount: s.amount,
        creditedTo: person(s.creditedTo)?.name || "",
      })),
    );
    toast(data.sales.length + " subscriptions exported.", "info");
  },
  async sync() {
    const result = await command("sync", {});
    await refresh();
    toast(result.imported + " enquiries imported · " + result.published + " plans synced to riskrule.in.");
  },
  open(id) {
    set({ query: "", stage: "", assignee: "", selected: id, revealSelected: true });
    if (dialog.open) dialog.close();
    if (isEmployee() || isManager()) {
      set({ supportTab: "customer360", selectedHistoryTicket: "" });
      navTo("Support & Customers");
    } else if (isHr()) {
      navTo("Lead Management");
    } else {
      set({ ownerAnalyticsTab: "traders" });
      navTo("Business Analytics");
    }
    if (compact()) setTimeout(() => root.querySelector(".detail")?.focus(), 50);
  },
  openCustomer(id) {
    set({ query: "", selected: id, selectedHistoryTicket: "", supportTab: "customer360" });
    navTo("Support & Customers");
  },
  openCustomer360(id) {
    set({
      selected: id,
      selectedHistoryTicket: "",
      supportTab: "customer360",
      ownerAnalyticsTab: "customer360",
    });
    navTo(isEmployee() || isManager() ? "Support & Customers" : "Business Analytics");
  },
  previewHistoryTicket(id) {
    set({ selectedHistoryTicket: id });
    redraw();
  },
  closeHistoryTicket() {
    set({ selectedHistoryTicket: "" });
    redraw();
  },
  supportTab(tab) {
    set({ supportTab: tab });
    redraw();
  },
  myWorkTab(tab) {
    set({ myWorkTab: tab });
    redraw();
  },
  openMyWorkTab(tab) {
    set({ myWorkTab: tab });
    navTo("My Work");
  },
  askAiTab(tab) {
    set({ askAiTab: tab });
    redraw();
  },
  hrEmpTab(tab) {
    set({ hrEmpTab: tab });
    redraw();
  },
  hrLeadTab(tab) {
    set({ hrLeadTab: tab });
    redraw();
  },
  hrWorkTab(tab) {
    set({ hrWorkTab: tab });
    redraw();
  },
  ownerAnalyticsTab(tab) {
    set({ ownerAnalyticsTab: tab });
    redraw();
    if (tab === "company") loadCompanyTab(companyTab);
  },
  companyTab(tab) {
    set({ companyTab: tab });
    redraw();
    loadCompanyTab(tab);
  },
  async companyRefresh() {
    await loadCompanyTab(companyTab);
    toast("Refreshed RiskRule company view.", "info");
  },
  async companySyncNow() {
    try {
      const res = await apiRequest("company/sync", { method: "POST", body: {} });
      await refresh();
      await loadCompanyTab(companyTab);
      toast(`Synced ${res.usersSynced} users, ${res.orgsSynced} orgs, ${res.paymentsSynced} payments.`);
    } catch (err) {
      toast(err.message, "error");
    }
  },
  async companyOrgToggle(key) {
    const [orgId, nextStatus] = String(key || "").split("|");
    if (!orgId || !nextStatus) return;
    await apiRequest(`company/organizations/${encodeURIComponent(orgId)}/controls`, {
      method: "PATCH",
      body: { status: nextStatus },
    });
    await loadCompanyTab("orgs");
    toast(`Organization status updated to ${nextStatus}.`);
  },
  async companyPayoutStatus(key) {
    const [payoutId, status] = String(key || "").split("|");
    if (!payoutId || !status) return;
    await apiRequest(`company/affiliates/payouts/${encodeURIComponent(payoutId)}`, {
      method: "PATCH",
      body: { status },
    });
    await loadCompanyTab("affiliates");
    toast(`Affiliate payout marked ${status}.`);
  },
  async companyRuleDelete(ruleId) {
    if (!ruleId) return;
    await apiRequest(`company/platform-rules/${encodeURIComponent(ruleId)}`, {
      method: "DELETE",
    });
    await loadCompanyTab("settings");
    toast("Platform rule deleted.");
  },
  ownerTeamTab(tab) {
    set({ ownerTeamTab: tab });
    redraw();
  },
  ownerSettingsTab(tab) {
    set({ ownerSettingsTab: tab });
    redraw();
  },
  managerWorkTab(tab) {
    set({ managerWorkTab: tab });
    redraw();
  },
  selectPerson(id) {
    set({ selectedPersonId: id });
    redraw();
  },
  personRange(range) {
    set({ personRange: range });
    redraw();
  },
  /* ---------- Personal Quick Notes Actions ---------- */
  toggleNotes() {
    set({ notesOpen: !notesOpen });
    render();
  },
  notesTab(tab) {
    set({ notesTab: tab });
    render();
  },
  newPersonalNote() {
    const n = notesService.create(data.me.id, data.me.name, {
      title: "Quick Note · " + new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
      body: "",
    });
    set({ notesTab: "active", selectedNoteId: n.id });
    render();
    root.querySelector("#personal-note-form textarea")?.focus();
  },
  selectPersonalNote(id) {
    set({ selectedNoteId: id });
    render();
  },
  pinPersonalNote(id) {
    notesService.togglePin(data.me.id, id);
    render();
  },
  deletePersonalNote(id) {
    notesService.softDelete(data.me.id, id);
    render();
    toast("Note moved to Recently Deleted.", "info");
  },
  restorePersonalNote(id) {
    notesService.restore(data.me.id, id);
    set({ notesTab: "active", selectedNoteId: id });
    render();
    toast("Note recovered.");
  },
  purgePersonalNote(id) {
    notesService.purge(data.me.id, id);
    render();
    toast("Note permanently deleted.", "info");
  },
  undoPersonalNote(id) {
    notesService.undo(data.me.id, id);
    render();
    toast("Reverted last edit.", "info");
  },
  redoPersonalNote(id) {
    notesService.redo(data.me.id, id);
    render();
    toast("Redid edit.", "info");
  },
  complaintStatus(key) {
    const [id, status] = key.split("|");
    complaintsService.updateStatus(data.me, id, status);
    redraw();
    toast(`Confidential complaint marked ${status}.`);
  },
  evenSplitQuota() {
    const form = document.getElementById("hr-bulk-quota-form");
    if (!form) return;
    const unassignedCount = queue().length;
    const inputs = [...form.querySelectorAll('input[type="number"]')];
    if (!inputs.length || !unassignedCount) return;
    const base = Math.floor(unassignedCount / inputs.length);
    const rem = unassignedCount % inputs.length;
    inputs.forEach((inp, i) => {
      inp.value = String(base + (i < rem ? 1 : 0));
    });
    updateBulkQuotaReadout(form);
    toast(`Prepared balanced split across ${inputs.length} employees.`, "info");
  },
  select(id) {
    set({ selected: id });
    redraw();
    if (compact()) root.querySelector(".detail")?.focus();
    else root.querySelector("tr.selected .name-button")?.focus({ preventScroll: true });
  },

  /* ---------- Employee Support Ticket Actions ---------- */
  selectTicket(id) {
    set({ selectedTicket: id, ticketDraft: "" });
    redraw();
    if (compact()) root.querySelector(".ticket-detail")?.focus();
  },
  openTicket(id) {
    set({
      supportTab: "tickets",
      selectedTicket: id,
      ticketScope: "all",
      ticketStatus: "",
      ticketPriority: "",
      ticketCategory: "",
      ticketQuery: "",
      ticketDraft: "",
    });
    navTo("Support & Customers");
  },
  filterTicketsScope(scope) {
    set({
      supportTab: "tickets",
      ticketScope: scope,
      ticketStatus: "",
      ticketPriority: "",
      ticketCategory: "",
      ticketQuery: "",
    });
    navTo("Support & Customers");
  },
  ticketScope(scope) {
    set({ ticketScope: scope });
    redraw();
  },
  ticketNoteMode(mode) {
    set({
      ticketNoteMode: ["reply", "internal_note", "customer"].includes(mode)
        ? mode
        : "reply",
    });
    redraw();
  },
  requestFilter(val) {
    set({ requestFilter: val });
    redraw();
  },
  perfPeriod(val) {
    set({ perfPeriod: val });
    redraw();
  },
  async withdrawRequest(key) {
    const [id, version] = key.split("|");
    await command("withdrawRequest", { id, version: Number(version) });
    await refresh();
    toast("Request withdrawn.", "info");
  },
  async clockAttendance(mode) {
    await command("clockAttendance", { mode });
    await refresh();
    toast(mode === "out" ? "Clocked out for today." : "Clocked in — shift started.");
  },
  async completeOnboarding(id) {
    await command("updateOnboardingItem", { id, status: "Completed" });
    await refresh();
    toast("Checklist item completed.");
  },
  async reopenOnboarding(id) {
    await command("updateOnboardingItem", { id, status: "Pending" });
    await refresh();
    toast("Checklist item reopened.", "info");
  },
  async ackDocument(id) {
    await command("acknowledgeDocument", { id });
    await refresh();
    toast("Document acknowledged.");
  },
  exportEmployees() {
    const rows = (data.users || []).map((u) => ({
      name: u.name,
      email: u.email || "",
      role: u.role,
      team: u.team,
      designation: u.designation || u.role,
      shift: u.shiftName || "",
      employmentType: u.employmentType || "",
      availability: u.availability || "Available",
      active: u.active ? "Active" : "Inactive",
      joinDate: u.joinDate || "",
    }));
    download("riskrule-employees-" + dayKey() + ".csv", rows);
    toast(rows.length + " employees exported.", "info");
  },
  exportAttendance() {
    const rows = (data.attendanceLogs || []).map((a) => ({
      date: a.workDate,
      employee: a.userName,
      team: a.userTeam,
      shift: a.shiftName,
      status: a.status,
      clockIn: a.clockIn,
      clockOut: a.clockOut,
      note: a.note,
    }));
    download("riskrule-attendance-" + dayKey() + ".csv", rows);
    toast(rows.length + " attendance logs exported.", "info");
  },
  exportRequests() {
    const rows = (data.employeeRequests || []).map((r) => ({
      employee: r.employeeName,
      type: r.kind,
      leaveType: r.leaveType,
      subject: r.subject,
      startDate: r.startDate,
      endDate: r.endDate,
      days: r.daysCount,
      amount: r.amount,
      status: r.status,
      reviewer: r.reviewerName,
      reviewNote: r.reviewNote,
      createdAt: r.createdAt,
    }));
    download("riskrule-requests-" + dayKey() + ".csv", rows);
    toast(rows.length + " requests exported.", "info");
  },
  exportAudit() {
    const rows = (data.audit || []).map((a) => ({
      action: a.action,
      record: a.subject,
      actor: a.actor,
      from: a.from || "",
      to: a.to || "",
      when: a.at,
    }));
    download("riskrule-audit-" + dayKey() + ".csv", rows);
    toast(rows.length + " audit entries exported.", "info");
  },
  async deleteKbArticle(id) {
    await command("deleteKbArticle", { id });
    await refresh();
    toast("Knowledge base article removed.", "info");
  },
  async retryWebhook(id) {
    await command("retryWebhookDelivery", { id });
    await refresh();
    toast("Webhook delivery retried successfully.");
  },
  async exportTraderData(leadId) {
    const res = await command("exportTraderData", { leadId });
    const blob = new Blob([JSON.stringify(res.exportData, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `riskrule-dpdp-export-${leadId.slice(0, 8)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    toast("Trader DPDP JSON data exported.", "info");
  },
  async revokeSession(sessionId) {
    await command("revokeSession", { sessionId });
    await refresh();
    toast("Session revoked.", "info");
  },
  async revokeOtherSessions() {
    await command("revokeOtherSessions", {});
    await refresh();
    toast("All other sessions signed out.", "info");
  },
  settingsTab(id) {
    set({ settingsTab: id || "profile" });
    redraw();
  },
  clearTicketFilters() {
    set({ ticketScope: "all", ticketQuery: "", ticketStatus: "", ticketPriority: "", ticketCategory: "" });
    redraw();
  },
  clearCustomerSearch() {
    set({ query: "", pageIndex: 0 });
    redraw();
  },
  async claimTicket(id) {
    const t = ticket(id);
    if (!t) return;
    await command("updateTicket", {
      id: t.id,
      version: t.version,
      assigneeId: data.me.id,
      status: t.status === "Open" ? "Assigned" : t.status,
    });
    await refresh();
    toast(`${t.code} assigned to you.`);
  },
  async closeTicket(id) {
    const t = ticket(id);
    if (!t) return;
    await command("updateTicket", {
      id: t.id,
      version: t.version,
      status: "Closed",
      resolutionSummary: t.resolutionSummary || "Confirmed resolved and closed.",
    });
    await refresh();
    toast(`${t.code} closed.`);
  },
  async reopenTicket(id) {
    const t = ticket(id);
    if (!t) return;
    await command("updateTicket", {
      id: t.id,
      version: t.version,
      status: "In Progress",
    });
    await refresh();
    toast(`${t.code} reopened.`);
  },
  insertKbReply(key) {
    const [ticketId, articleId] = key.split("|");
    const t = ticket(ticketId);
    const a = article(articleId);
    if (!t || !a?.replyTemplate) return;
    const text = a.replyTemplate
      .replaceAll("{{customer}}", t.customerName)
      .replaceAll("{{ticket}}", t.code);
    set({ selectedTicket: t.id, ticketNoteMode: "reply", ticketDraft: text });
    redraw();
    const box = document.querySelector("#ticket-reply-form textarea");
    box?.focus();
    toast("Reply template inserted into composer.", "info");
  },

  /* ---------- Team & Messages Actions ---------- */
  teamTab(tab) {
    set({ teamTab: tab });
    redraw();
  },
  openAnnouncements() {
    set({ teamTab: "announcements", ownerTeamTab: "messages" });
    navTo(isOwner() ? "Team & Complaints" : "Team");
  },
  async selectConversation(id) {
    set({ selectedConversation: id });
    const conv = (data.conversations || []).find((c) => c.id === id);
    redraw();
    if (conv?.unreadCount > 0) {
      await command("markConversationRead", { conversationId: id }).catch(() => {});
      await refresh();
    }
  },
  async openConversation(id) {
    set({ teamTab: "messages", ownerTeamTab: "messages", selectedConversation: id });
    navTo(isOwner() ? "Team & Complaints" : "Team");
    const conv = (data.conversations || []).find((c) => c.id === id);
    if (conv?.unreadCount > 0) {
      await command("markConversationRead", { conversationId: id }).catch(() => {});
      await refresh();
    }
  },
  async markConvRead(id) {
    await command("markConversationRead", { conversationId: id });
    await refresh();
    toast("Marked as read.", "info");
  },
  async startDm(peerId) {
    const res = await command("createConversation", { kind: "direct", peerId });
    set({ teamTab: "messages", ownerTeamTab: "messages", selectedConversation: res.id });
    await refresh();
    const target = isOwner() ? "Team & Complaints" : "Team";
    if (current !== target) navTo(target);
  },

  /* ---------- Ask RiskRule & Knowledge Base Actions ---------- */
  askAboutTicket(ticketId) {
    set({ assistantTicketId: ticketId, askAiTab: "ask" });
    navTo("Ask AI");
  },
  async askAboutArticle(articleId) {
    const a = article(articleId);
    if (!a) return;
    set({ askAiTab: "ask" });
    navTo("Ask AI");
    await command("askRiskRule", {
      question: `Summarize key troubleshooting steps for: ${a.title}`,
      ticketId: assistantTicketId || null,
    });
    await refresh();
  },
  async quickAsk(question) {
    await command("askRiskRule", {
      question,
      ticketId: assistantTicketId || null,
    });
    await refresh();
  },
  async clearAssistant() {
    await command("clearAssistant", {});
    await refresh();
    toast("Assistant history cleared.", "info");
  },
  useDraftInTicket(key) {
    const [ticketId, msgId] = key.split("|");
    const msg = (data.assistantHistory || []).find((m) => m.id === msgId);
    if (!msg?.draftReply) return;
    set({
      supportTab: "tickets",
      selectedTicket: ticketId,
      ticketNoteMode: "reply",
      ticketDraft: msg.draftReply,
      ticketScope: "all",
    });
    navTo("Support & Customers");
    toast("Draft inserted into ticket composer.", "info");
  },
  kbCategory(cat) {
    set({ kbCategory: cat });
    redraw();
  },
  selectArticle(id) {
    set({ selectedArticle: id });
    redraw();
  },
  selectKbArticle(id) {
    set({ selectedArticle: id });
    redraw();
  },
  openKbArticle(id) {
    set({ selectedArticle: id, kbCategory: "", kbQuery: "", askAiTab: "kb" });
    navTo(isOwner() ? "Settings" : "Ask AI");
    if (isOwner()) set({ ownerSettingsTab: "kb" });
  },
  async markKbHelpful(id) {
    await command("kbHelpful", { id });
    await refresh();
    toast("Thanks for the feedback.");
  },
  async kbHelpful(id) {
    await command("kbHelpful", { id });
    await refresh();
    toast("Thanks for the feedback.");
  },
  async copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied to clipboard.", "info");
    } catch {
      toast("Copy unavailable in this browser context.", "info");
    }
  },

  /* ---------- Notifications & Tasks Actions ---------- */
  notificationFilter(filter) {
    set({ notificationFilter: filter });
    redraw();
  },
  taskPriorityFilter(prio) {
    set({ taskPriorityFilter: prio });
    redraw();
  },
  async markNotificationRead(key) {
    await command("markNotificationRead", { key });
    await refresh();
  },
  async markAllNotificationsRead() {
    const keys = (data.supportNotifications || [])
      .filter((n) => !n.read)
      .map((n) => n.id);
    if (!keys.length) return;
    await command("markAllNotificationsRead", { keys });
    await refresh();
    toast("All notifications marked as read.", "info");
  },
  async openNotification(key) {
    const n = (data.supportNotifications || []).find((item) => item.id === key);
    if (!n) return;
    if (!n.read) {
      await command("markNotificationRead", { key: n.id }).catch(() => {});
    }
    if (n.kind === "ticket" && n.ticketId) {
      set({ supportTab: "tickets", selectedTicket: n.ticketId, ticketScope: "all" });
      await refresh();
      navTo("Support & Customers");
    } else if (n.kind === "conversation" && n.conversationId) {
      set({ teamTab: "messages", ownerTeamTab: "messages", selectedConversation: n.conversationId });
      await command("markConversationRead", {
        conversationId: n.conversationId,
      }).catch(() => {});
      await refresh();
      navTo(isOwner() ? "Team & Complaints" : "Team");
    } else if (n.kind === "announcement") {
      set({ teamTab: "announcements", ownerTeamTab: "messages" });
      await refresh();
      navTo(isOwner() ? "Team & Complaints" : "Team");
    } else if (n.kind === "page" && n.page) {
      await refresh();
      navTo(n.page);
    }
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

let redrawTimer = null;
function scheduleRedraw(focusId, delay = 120) {
  clearTimeout(redrawTimer);
  redrawTimer = setTimeout(() => {
    redrawTimer = null;
    redraw(focusId);
  }, delay);
}

let notesSearchTimer = null;
root.addEventListener("input", (event) => {
  const id = event.target.id;
  if (id === "search") {
    set({ query: event.target.value, pageIndex: 0 });
    scheduleRedraw("search");
  } else if (id === "ticket-search") {
    set({ ticketQuery: event.target.value });
    scheduleRedraw("ticket-search");
  } else if (id === "team-search") {
    set({ teamSearch: event.target.value });
    scheduleRedraw("team-search");
  } else if (id === "kb-search") {
    set({ kbQuery: event.target.value });
    scheduleRedraw("kb-search");
  } else if (id === "audit-search") {
    set({ auditQuery: event.target.value });
    scheduleRedraw("audit-search");
  } else if (id === "hr-lead-search") {
    set({ leadSearch: event.target.value });
    scheduleRedraw("hr-lead-search");
  } else if (event.target.closest("#hr-bulk-quota-form")) {
    updateBulkQuotaReadout(event.target.closest("#hr-bulk-quota-form"));
  } else if (id === "drawer-notes-search" || id === "profile-notes-search") {
    set({ notesQuery: event.target.value });
    clearTimeout(notesSearchTimer);
    notesSearchTimer = setTimeout(() => {
      notesSearchTimer = null;
      render();
      const el = document.getElementById(id);
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 120);
  }
});

root.addEventListener("change", async (event) => {
  const id = event.target.id;
  if (id === "stage") {
    set({ stage: event.target.value, pageIndex: 0 });
    redraw("stage");
  } else if (id === "assignee") {
    set({ assignee: event.target.value, pageIndex: 0 });
    redraw("assignee");
  } else if (id === "ticket-status-filter") {
    set({ ticketStatus: event.target.value });
    redraw("ticket-status-filter");
  } else if (id === "ticket-priority-filter") {
    set({ ticketPriority: event.target.value });
    redraw("ticket-priority-filter");
  } else if (id === "ticket-category-filter") {
    set({ ticketCategory: event.target.value });
    redraw("ticket-category-filter");
  } else if (id === "assistant-ticket-context") {
    set({ assistantTicketId: event.target.value });
    redraw("assistant-ticket-context");
  } else if (id === "quick-ticket-status") {
    const tId = event.target.dataset.ticketId;
    const tVer = Number(event.target.dataset.ticketVersion || 1);
    const nextStatus = event.target.value;
    try {
      await command("updateTicket", { id: tId, version: tVer, status: nextStatus });
      await refresh();
      toast(`Ticket status updated to ${nextStatus}.`);
    } catch (error) {
      if (error.status === 401) sessionExpired();
      else toast(error.message, "error");
    }
  } else if (id === "hr-lead-stage") {
    set({ leadStageFilter: event.target.value });
    redraw("hr-lead-stage");
  } else if (id === "person-from") {
    set({ personFrom: event.target.value });
    redraw("person-from");
  } else if (id === "person-to") {
    set({ personTo: event.target.value });
    redraw("person-to");
  } else if (event.target.matches("input[data-bulk-lead]")) {
    const leadId = event.target.dataset.bulkLead;
    const next = new Set(bulkLeadIds);
    if (event.target.checked) next.add(leadId);
    else next.delete(leadId);
    set({ bulkLeadIds: [...next] });
    redraw();
  } else if (id === "my-availability") {
    try {
      await command("setAvailability", { availability: event.target.value });
      await refresh();
      toast(`Availability set to ${event.target.value}.`, "info");
    } catch (error) {
      toast(error.message, "error");
    }
  } else if (event.target.matches('select[data-company-user-role]')) {
    const userId = event.target.dataset.companyUserRole;
    const role = event.target.value;
    try {
      await apiRequest(`company/users/${encodeURIComponent(userId)}/role`, {
        method: "PATCH",
        body: { role },
      });
      await loadCompanyTab("users");
      toast(`Company user role updated to ${role}.`);
    } catch (error) {
      toast(error.message, "error");
    }
  } else if (event.target.matches('input[type="file"][data-upload-kind]')) {
    const file = event.target.files?.[0];
    if (!file) return;
    const ownerKind = event.target.dataset.uploadKind;
    const ownerId = event.target.dataset.uploadId;
    try {
      await uploadAttachment(ownerKind, ownerId, file);
      await refresh();
      toast(`Attached ${file.name}.`);
    } catch (error) {
      toast(error.message, "error");
    } finally {
      event.target.value = "";
    }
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
  } else if (event.key === "[") {
    event.preventDefault();
    appActions.toggleSidebar();
  } else if (event.key === "m" && (isEmployee() || isHr())) {
    event.preventDefault();
    appActions.toggleNotes();
  } else if (event.key === "t" && isEmployee()) {
    event.preventDefault();
    operate("newTicket").catch(() => {});
  } else if (event.key === "a" && (isEmployee() || isHr())) {
    event.preventDefault();
    set({ askAiTab: "ask" });
    navTo("Ask AI");
  } else if (event.key === "n" && !isEmployee()) {
    event.preventDefault();
    operate("create").catch(() => {});
  } else if (event.key === "?") {
    event.preventDefault();
    appActions.shortcuts();
  }
});

window.addEventListener("crm:open-buddy-customizer", () => {
  if (!data) return;
  if (isOwner()) set({ ownerSettingsTab: "companion", settingsTab: "buddy" });
  else set({ settingsTab: "buddy" });
  navTo("Settings");
});

window.addEventListener("hashchange", () => {
  if (keepSearchOnNextHash) {
    keepSearchOnNextHash = false;
    set({ shown: {} });
  } else {
    set({ query: "", stage: "", assignee: "", pageIndex: 0, shown: {} });
  }
  if (data) {
    render();
    window.scrollTo(0, 0);
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (form.id === "global-search" || form.id === "dashboard-quick-search") {
    event.preventDefault();
    const text = new FormData(form).get("q")?.toString() || "";
    runSmartSearch(text);
    return;
  }
  if (form.id === "ticket-reply-form") {
    event.preventDefault();
    if (form.dataset.busy === "true") return;
    const f = Object.fromEntries(new FormData(form));
    if (!String(f.body || "").trim()) {
      toast("Write a message before sending.", "error");
      return;
    }
    form.dataset.busy = "true";
    try {
      await command("ticketMessage", {
        ticketId: form.dataset.ticketId,
        kind: ticketNoteMode,
        channel: f.channel,
        nextStatus: f.nextStatus || "",
        body: f.body,
      });
      set({ ticketDraft: "" });
      await refresh();
      toast(
        ticketNoteMode === "internal_note"
          ? "Internal note added."
          : ticketNoteMode === "customer"
            ? "Inbound customer reply logged."
            : "Customer reply sent.",
      );
    } catch (error) {
      if (error.status === 401) sessionExpired();
      else toast(error.message, "error");
    } finally {
      form.dataset.busy = "false";
    }
    return;
  }
  if (form.id === "team-message-form") {
    event.preventDefault();
    if (form.dataset.busy === "true") return;
    const f = Object.fromEntries(new FormData(form));
    if (!String(f.body || "").trim()) return;
    form.dataset.busy = "true";
    try {
      await command("sendTeamMessage", {
        conversationId: form.dataset.convId,
        body: f.body,
      });
      await refresh();
      root.querySelector("#team-message-form input")?.focus();
    } catch (error) {
      if (error.status === 401) sessionExpired();
      else toast(error.message, "error");
    } finally {
      form.dataset.busy = "false";
    }
    return;
  }
  if (form.id === "company-setting-form") {
    event.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    try {
      await apiRequest("company/settings", {
        method: "PATCH",
        body: { key: f.key, value: f.value },
      });
      await loadCompanyTab("settings");
      toast("Company system setting saved.");
    } catch (error) {
      toast(error.message, "error");
    }
    return;
  }
  if (form.id === "company-platform-rule-form") {
    event.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    try {
      await apiRequest("company/platform-rules", {
        method: "POST",
        body: {
          title: f.title,
          category: f.category,
          categoryLabel: f.categoryLabel,
          badge: f.badge,
          description: f.description,
        },
      });
      form.reset();
      await loadCompanyTab("settings");
      toast("Platform rule created.");
    } catch (error) {
      toast(error.message, "error");
    }
    return;
  }
  if (form.id === "workspace-settings-form") {
    event.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    try {
      await command("saveWorkspaceSettings", f);
      await refresh();
      toast("Workspace SLA settings saved.");
    } catch (error) {
      toast(error.message, "error");
    }
    return;
  }
  if (form.id === "notif-prefs-form") {
    event.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    try {
      await command("setNotificationPrefs", {
        tickets: f.tickets === "on",
        messages: f.messages === "on",
        tasks: f.tasks === "on",
        announcements: f.announcements === "on",
        requests: f.requests === "on",
      });
      await refresh();
      toast("Notification preferences saved.");
    } catch (error) {
      toast(error.message, "error");
    }
    return;
  }
  if (form.id === "personal-note-form") {
    event.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const [entityType = "", entityId = "", entityLabel = ""] = String(f.entity || "").split("|");
    notesService.update(data.me.id, form.dataset.noteId, {
      title: String(f.title || "").trim() || "Quick Note",
      body: String(f.body || ""),
      entityType,
      entityId,
      entityLabel,
    });
    render();
    toast("Personal note saved.", "info");
    return;
  }
  if (form.id === "hr-bulk-quota-form") {
    event.preventDefault();
    const unassigned = queue();
    const entries = [...new FormData(form).entries()]
      .filter(([k]) => k.startsWith("emp_"))
      .map(([k, v]) => [k.slice(4), Math.max(0, Math.floor(Number(v) || 0))])
      .filter(([, count]) => count > 0);
    const totalRequested = entries.reduce((s, [, c]) => s + c, 0);
    if (!totalRequested) {
      toast("Enter at least 1 lead to assign.", "error");
      return;
    }
    if (totalRequested > unassigned.length) {
      toast(`Requested ${totalRequested} leads, but only ${unassigned.length} unassigned leads remain.`, "error");
      return;
    }
    try {
      const res = await apiRequest("hr/bulk-assign", {
        method: "POST",
        body: {
          allocations: entries.map(([assigneeId, count]) => ({ assigneeId, count })),
        },
      });
      set({ bulkLeadIds: [] });
      await refresh();
      toast(`Allocated ${res.assignedTotal ?? totalRequested} lead${(res.assignedTotal ?? totalRequested) === 1 ? "" : "s"} across ${entries.length} employee${entries.length === 1 ? "" : "s"}.`);
    } catch (error) {
      if (error.status === 401) sessionExpired();
      else toast(error.message, "error");
    }
    return;
  }
  if (form.id === "hr-selected-assign-form") {
    event.preventDefault();
    const assigneeId = String(new FormData(form).get("assigneeId") || "");
    if (!assigneeId || !bulkLeadIds.length) return;
    const unassignedSet = new Set(queue().map((l) => l.id));
    const leadIds = bulkLeadIds.filter((id) => unassignedSet.has(id));
    if (!leadIds.length) return;
    try {
      const res = await apiRequest("hr/bulk-assign", {
        method: "POST",
        body: {
          allocations: [{ assigneeId, count: leadIds.length }],
          leadIds,
        },
      });
      set({ bulkLeadIds: [] });
      await refresh();
      const count = res.assignedTotal ?? leadIds.length;
      toast(`Assigned ${count} selected lead${count === 1 ? "" : "s"}.`);
    } catch (error) {
      if (error.status === 401) sessionExpired();
      else toast(error.message, "error");
    }
    return;
  }
  if (form.id === "hr-ai-assign-form") {
    event.preventDefault();
    const fd = new FormData(form);
    aiAssignmentContract.saveConfig({
      maxActiveLeadsPerEmployee: Math.max(1, Number(fd.get("maxActiveLeadsPerEmployee") || 8)),
      factors: {
        availability: fd.get("availability") === "on",
        currentWorkload: fd.get("currentWorkload") === "on",
        expertiseMatch: fd.get("expertiseMatch") === "on",
        leadPriority: fd.get("leadPriority") === "on",
        customerContinuity: fd.get("customerContinuity") === "on",
        shiftSchedule: fd.get("shiftSchedule") === "on",
        fairnessCap: fd.get("fairnessCap") === "on",
        humanOverrideAlwaysAllowed: fd.get("humanOverrideAlwaysAllowed") === "on",
      },
    });
    redraw();
    toast("Lead assignment policy saved.");
    return;
  }
  if (form.id === "confidential-complaint-form") {
    event.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    if (!String(f.subject || "").trim() || !String(f.details || "").trim()) {
      toast("Enter a subject and details.", "error");
      return;
    }
    complaintsService.submit(data.me, {
      recipient: f.recipient,
      category: f.category,
      subject: f.subject,
      details: f.details,
      anonymous: f.anonymous === "on",
    });
    redraw();
    toast("Confidential complaint submitted privately.");
    return;
  }
  if (form.id === "ask-riskrule-form" || form.id === "dashboard-ask-form") {
    event.preventDefault();
    if (form.dataset.busy === "true") return;
    const f = Object.fromEntries(new FormData(form));
    const question = String(f.question || "").trim();
    if (!question) return;
    form.dataset.busy = "true";
    try {
      await command("askRiskRule", {
        question,
        ticketId: assistantTicketId || null,
      });
      if (form.id === "dashboard-ask-form") {
        set({ askAiTab: "ask" });
        await refresh();
        navTo("Ask AI");
      } else {
        await refresh();
        root.querySelector("#ask-riskrule-form input")?.focus();
      }
    } catch (error) {
      if (error.status === 401) sessionExpired();
      else toast(error.message, "error");
    } finally {
      form.dataset.busy = "false";
    }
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
      const authRes = await api(setup ? "setup" : "login", setup ? fields : { ...fields, includeState: true });
      if (!authRes?.state) showSkeleton();
      try {
        await refresh(null, authRes?.state ? authRes : null);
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
      if (form.id === "auth" && error.totpRequired) {
        const totpRow = document.getElementById("auth-totp-row");
        if (totpRow) {
          totpRow.hidden = false;
          totpRow.querySelector("input")?.focus();
        }
      }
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
if (
  typeof navigator !== "undefined" &&
  "serviceWorker" in navigator &&
  (location.protocol === "https:" ||
    location.hostname === "127.0.0.1" ||
    location.hostname === "localhost")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
start();
