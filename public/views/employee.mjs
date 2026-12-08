/* Employee Panel Views:
   - Dashboard (employeeOverview) with circular daily completion progress ring
   - Consolidated My Work (Assigned Leads, Follow-ups, Daily Tasks, Requests, Performance)
   - Notifications Center
   - Profile, My Notes & Settings */
import { safe as h, dayKey } from "../lib/ui-model.mjs";
import {
  data,
  myWorkTab,
  notificationFilter,
  perfPeriod,
  settingsTab,
  sidebarCollapsed,
  taskPriorityFilter,
} from "../core/state.mjs";
import {
  isEmployee,
  isHr,
  openLeads,
  ticket,
  unreadMessageCount,
} from "../core/state-selectors.mjs";
import { availabilityStatuses } from "../lib/constants.mjs";
import { buildCustomerIndex, permanentLeadId, permanentTicketId } from "../lib/identity.mjs";
import { progressRing } from "../lib/charts.mjs";
import {
  availabilityDot,
  badge,
  date,
  dueState,
  duration,
  initials,
  moment,
} from "../lib/format.mjs";
import { btn, empty, opts, row, summaryStrip, table } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";
import { routeLink } from "./shared.mjs";
import { employeeRequestsView } from "./requests.mjs";
import { myNotesProfileSection } from "./notes-drawer.mjs";

export function employeeOverview() {
  const tickets = data.tickets || [];
  const tasks = data.tasks || [];
  const convs = data.conversations || [];
  const announcements = data.announcements || [];
  const today = dayKey();
  const custIndex = buildCustomerIndex(data);

  const myTickets = tickets.filter((t) => t.assigneeId === data.me.id);
  const myResolved = myTickets.filter((t) => ["Resolved", "Closed"].includes(t.status));
  const myRemaining = myTickets.length - myResolved.length;
  const newlyRaised = tickets.filter((t) => ["Open", "Assigned"].includes(t.status));
  const myAssignedLeads = openLeads().filter((l) => l.assigneeId === data.me.id);
  const myDueFollowups = myAssignedLeads.filter((l) => l.due && l.due.slice(0, 10) <= today);
  const breachedOrUrgent = tickets.filter(
    (t) =>
      !["Resolved", "Closed"].includes(t.status) &&
      (t.slaState === "Breached" || t.priority === "Urgent"),
  );

  const myTasksOpen = tasks.filter((t) => t.status !== "Done");
  const myTasksDone = tasks.filter((t) => t.status === "Done");
  const totalDailyAssigned = myTickets.length + tasks.length;
  const totalDailyDone = myResolved.length + myTasksDone.length;

  const banner = breachedOrUrgent.length
    ? `<div class="banner" role="status">${icon("alert")}<div><strong>${breachedOrUrgent.length} urgent or SLA-critical support ticket${breachedOrUrgent.length === 1 ? "" : "s"}</strong><p>Immediate response required to stay within RiskRule SLA targets.</p></div>${btn("Review urgent queue", "filterTicketsScope", "high", false)}</div>`
    : "";

  const att = data.todayAttendance;
  const issueSub = myTickets.length
    ? `${myResolved.length} resolved · ${myRemaining} remaining`
    : "No support tickets assigned yet";
  const dailySub = totalDailyAssigned
    ? `${totalDailyDone} of ${totalDailyAssigned} completed · ${myTasksOpen.length} task${myTasksOpen.length === 1 ? "" : "s"} open`
    : "No tickets or tasks assigned today";

  const heroProgress = `<section class="panel dash-progress-hero">
    <div class="dash-hero-rings">
      ${progressRing({
        value: myResolved.length,
        max: myTickets.length,
        label: "Support Tickets",
        sublabel: issueSub,
        emptyText: "No tickets",
        tone: myTickets.length && myRemaining === 0 ? "sage" : "powder",
      })}
      ${progressRing({
        value: totalDailyDone,
        max: totalDailyAssigned,
        label: "Daily Completion",
        sublabel: dailySub,
        emptyText: "All clear",
        tone: totalDailyAssigned && totalDailyDone === totalDailyAssigned ? "sage" : "lavender",
      })}
    </div>
    <div class="dash-hero-meta">
      <div class="shift-info">
        ${icon("clock")}
        <div>
          <strong>${h(data.me.shiftName || "Market Hours (09:00–17:30 IST)")}</strong>
          <small>${
            att
              ? att.clockOut
                ? `Shift completed · In ${h(moment(att.clockIn))} · Out ${h(moment(att.clockOut))}`
                : `Clocked in at ${h(moment(att.clockIn))} · ${h(att.status)}`
              : "Not clocked in yet today"
          }</small>
        </div>
      </div>
      <div class="actions">
        ${
          !att
            ? btn("Clock In", "clockAttendance", "in", true, "clock")
            : !att.clockOut
              ? btn("Clock Out", "clockAttendance", "out", false, "clock")
              : badge("Shift Done")
        }
        ${btn("Submit Request", "newRequest", "", "ghost", "clipboard")}
      </div>
    </div>
  </section>`;

  const kpiCards = `<div class="metrics">
    <button type="button" class="metric metric-btn tone-sage" data-op="filterTicketsScope" data-id="all">
      <span class="metric-icon">${icon("ticket", 22)}</span>
      <div><strong>${newlyRaised.length}</strong><span>Open Support Queue</span></div>
    </button>
    <button type="button" class="metric metric-btn tone-cobalt" data-op="filterTicketsScope" data-id="mine">
      <span class="metric-icon">${icon("user", 22)}</span>
      <div><strong>${myRemaining}</strong><span>My Active Tickets</span></div>
    </button>
    <button type="button" class="metric metric-btn tone-lavender" data-op="openMyWorkTab" data-id="leads">
      <span class="metric-icon">${icon("briefcase", 22)}</span>
      <div><strong>${myAssignedLeads.length}</strong><span>Assigned Leads</span></div>
    </button>
    <button type="button" class="metric metric-btn tone-peach" data-op="openMyWorkTab" data-id="followups">
      <span class="metric-icon">${icon("calendar", 22)}</span>
      <div><strong>${myDueFollowups.length}</strong><span>Due Follow-ups</span></div>
    </button>
  </div>`;

  const priorityQueue = tickets
    .filter((t) => !["Resolved", "Closed"].includes(t.status))
    .slice(0, 6);

  const queuePanel = `<section class="panel">
    <div class="section-head">
      <h2>Active &amp; Urgent Support Tickets</h2>
      ${routeLink("Support & Customers", "Open Support Desk")}
    </div>
    ${
      priorityQueue.length
        ? `<div class="dash-ticket-list">${priorityQueue
            .map((t) => {
              const cust = custIndex.getTicketCustomer(t);
              const cid = custIndex.ticketIdentity.get(t.id)?.customerId || "";
              return `<button type="button" class="dash-ticket-row" data-op="openTicket" data-id="${h(t.id)}">
                <span class="ticket-code-pill">${h(permanentTicketId(t))}</span>
                <span class="dash-ticket-main">
                  <strong>${h(t.customerName)} · ${h(t.subject)}</strong>
                  <small>${cid ? h(cid) + " · " : ""}${cust?.isReturning ? "Returning Customer" : "New Customer"} · ${h(t.category)} · ${h(t.assigneeName)}</small>
                </span>
                <span class="dash-ticket-badges">${badge(t.priority)}${badge(t.status)}</span>
              </button>`;
            })
            .join("")}</div>`
        : empty(
            tickets.length
              ? "All active customer support tickets have been resolved."
              : "Customer tickets from riskrule.in or raised by your team appear here.",
            tickets.length ? "Queue clear" : "No support tickets yet",
            tickets.length ? "" : btn("Raise first ticket", "newTicket", "", false, "plus"),
            "ticket",
          )
    }
  </section>`;

  const leadsPreview = `<section class="panel">
    <div class="section-head">
      <div>
        <h2>My Assigned Leads &amp; Follow-ups</h2>
        <p class="muted">Sales lead lifecycle (kept separate from support tickets).</p>
      </div>
      ${btn("Open My Work", "openMyWorkTab", "leads", "ghost", "arrow")}
    </div>
    ${
      myAssignedLeads.length
        ? `<div class="dash-task-list">${myAssignedLeads
            .slice(0, 5)
            .map((l) => {
              const overdue = l.due && l.due.slice(0, 10) < today;
              return `<div class="dash-task-row${overdue ? " is-overdue" : ""}">
                <div>
                  <strong>${h(l.name)} <span class="mono-code">${h(permanentLeadId(l))}</span></strong>
                  <small>${h(l.stage)}${l.nextAction ? " · Next: " + h(l.nextAction) : ""}${l.due ? " · Due " + h(date(l.due)) : ""}</small>
                </div>
                <div class="actions">
                  ${btn("Customer 360°", "openCustomer360", l.id, false)}
                  ${btn("Log", "activity", l.id, "ghost", "log")}
                </div>
              </div>`;
            })
            .join("")}</div>`
        : empty("Leads assigned to you by HR or leadership appear here.", "No open leads")
    }
  </section>`;

  const tasksPanel = `<section class="panel">
    <div class="section-head">
      <h2>Today’s Tasks</h2>
      ${btn("All tasks", "openMyWorkTab", "tasks", "ghost", "arrow")}
    </div>
    ${
      myTasksOpen.length
        ? `<div class="dash-task-list">${myTasksOpen
            .slice(0, 5)
            .map((t) => {
              const overdue = t.due < today;
              const next = t.status === "Open" ? "In progress" : "Done";
              return `<div class="dash-task-row${overdue ? " is-overdue" : ""}">
                <div>
                  <strong>${h(t.title)}</strong>
                  <small>${t.ticketNumber ? "RR-T-" + String(t.ticketNumber).padStart(4, "0") + " · " : ""}${h(date(t.due))} · ${h(t.priority || "Medium")}</small>
                </div>
                <div class="actions">
                  ${btn(next === "Done" ? "Done" : "Start", "quickStatus", t.id + "|" + next, next === "Done")}
                </div>
              </div>`;
            })
            .join("")}</div>`
        : empty(
            tasks.length
              ? "You have completed all assigned tasks for today."
              : "Create a daily task or add one directly from any support ticket.",
            tasks.length ? "All tasks done" : "No tasks yet",
            btn("Add task", "task", "", false, "plus"),
            "log",
          )
    }
  </section>`;

  const unreadConvs = convs.filter((c) => c.unreadCount > 0).slice(0, 3);
  const topAnnouncement = announcements[0] || null;
  const commsPanel = `<section class="panel">
    <div class="section-head">
      <h2>Team Updates</h2>
      ${routeLink("Team", unreadMessageCount() ? unreadMessageCount() + " unread" : "Open Team")}
    </div>
    ${
      topAnnouncement
        ? `<button type="button" class="dash-announcement" data-op="openAnnouncements">
            ${icon("megaphone")}
            <div>
              <strong>${h(topAnnouncement.title)}</strong>
              <small>${h(topAnnouncement.authorName)} (${h(topAnnouncement.authorRole)}) · ${h(topAnnouncement.body.slice(0, 95))}</small>
            </div>
          </button>`
        : ""
    }
    ${
      unreadConvs.length
        ? `<div class="dash-conv-list">${unreadConvs
            .map(
              (c) => `<button type="button" class="dash-conv-row" data-op="openConversation" data-id="${h(c.id)}">
                <span class="initial-chip">${c.kind === "group" ? "#" : h(initials(c.displayName))}</span>
                <span><strong>${c.kind === "group" ? "#" + h(c.displayName) : h(c.displayName)}</strong><small>${h(c.lastMessage?.body.slice(0, 72) || "")}</small></span>
                <span class="unread-pill">${c.unreadCount}</span>
              </button>`,
            )
            .join("")}</div>`
        : `<p class="muted empty-inline">No unread team messages right now.</p>`
    }
  </section>`;

  const askWidget = `<section class="panel ask-mini-panel">
    <div class="section-head">
      <h2>${icon("sparkle")}Ask AI</h2>
      ${routeLink("Ask AI", "Open workspace")}
    </div>
    <p class="muted">Troubleshoot broker sync, billing, or platform rules using verified RiskRule docs.</p>
    <form class="ask-mini-form" id="dashboard-ask-form">
      <input type="text" name="question" required maxlength="400" placeholder="Ask about Dhan sync, Razorpay, or SLA…" aria-label="Ask RiskRule AI">
      <button type="submit" class="btn primary">Ask</button>
    </form>
  </section>`;

  return (
    banner +
    heroProgress +
    kpiCards +
    `<div class="emp-dashboard-grid">
      <div class="emp-col-main">${queuePanel}${leadsPreview}</div>
      <div class="emp-col-side">${tasksPanel}${commsPanel}${askWidget}</div>
    </div>`
  );
}

/* ---------- Consolidated My Work Workspace (Employee) ---------- */
function assignedLeadsTab() {
  const index = buildCustomerIndex(data);
  const myLeads = data.leads.filter((l) => !l.archivedAt && l.assigneeId === data.me.id);
  const active = myLeads.filter((l) => !["Won", "Lost"].includes(l.stage));
  const won = myLeads.filter((l) => l.stage === "Won");
  return (
    summaryStrip([
      ["Assigned Leads", myLeads.length],
      ["Active Pipeline", active.length],
      ["Converted (Won)", won.length],
    ]) +
    `<section class="panel">
      <div class="section-head">
        <div>
          <h2>Assigned Leads</h2>
          <p class="muted">Sales &amp; onboarding leads assigned to you. Lead IDs remain distinct from Customer IDs and Support Ticket IDs.</p>
        </div>
        ${btn("Add lead", "create", "", true, "plus")}
      </div>
      ${
        myLeads.length
          ? table(
              ["Lead & Customer ID", "Trader", "Stage", "Next Action", "Due", ""],
              myLeads.map((l) => {
                const profile = index.byLeadId.get(l.id);
                return row([
                  `<span class="mono-code">${h(profile?.leadId || permanentLeadId(l))}</span><small class="mono-code">${h(profile?.customerId || "")}</small>`,
                  `<strong>${h(l.name)}</strong><small>${h([l.email, l.phone].filter(Boolean).join(" · "))}</small>`,
                  badge(l.stage),
                  h(l.nextAction || "—"),
                  l.due ? badge(dueState(l.due)) + ` <small>${h(date(l.due))}</small>` : "—",
                  `<div class="actions">${btn("Customer 360°", "openCustomer360", l.id, false)}${btn("Log", "activity", l.id, "ghost", "log")}${btn("Edit", "edit", l.id, "ghost", "edit")}</div>`,
                ]);
              }),
            )
          : empty("Leads assigned to you by HR appear here.", "No assigned leads yet")
      }
    </section>`
  );
}

function followupsTab() {
  const today = dayKey();
  const list = openLeads()
    .filter((l) => l.assigneeId === data.me.id && l.due)
    .sort((a, b) => String(a.due).localeCompare(String(b.due)));
  const overdue = list.filter((l) => l.due.slice(0, 10) < today).length;
  const dueToday = list.filter((l) => l.due.slice(0, 10) === today).length;
  return (
    summaryStrip([
      ["Scheduled Follow-ups", list.length],
      ["Due Today", dueToday],
      ["Overdue", overdue],
    ]) +
    `<section class="panel">
      <div class="section-head"><h2>Scheduled Follow-ups</h2></div>
      ${
        list.length
          ? table(
              ["Customer", "Stage", "Next Action", "Due Status", ""],
              list.map((l) =>
                row([
                  `<strong>${h(l.name)}</strong><small>${h(l.phone || l.email || "")}</small>`,
                  badge(l.stage),
                  h(l.nextAction || "Follow up"),
                  `${badge(dueState(l.due))} <small>${h(date(l.due))}</small>`,
                  `<div class="actions">${btn("Log Follow-up", "activity", l.id, true, "log")}${btn("Customer 360°", "openCustomer360", l.id, "ghost")}</div>`,
                ]),
              ),
            )
          : empty("No pending follow-ups right now.", "All follow-ups cleared")
      }
    </section>`
  );
}

export function myWorkView() {
  const myLeadsCount = openLeads().filter((l) => l.assigneeId === data.me.id).length;
  const myFollowupsCount = openLeads().filter((l) => l.assigneeId === data.me.id && l.due).length;
  const openTasksCount = (data.tasks || []).filter((t) => t.status !== "Done").length;
  const myPendingReqs = (data.employeeRequests || []).filter(
    (r) => r.employeeId === data.me.id && r.status === "Pending",
  ).length;

  const tabs = `<div class="workspace-tabs" role="tablist" aria-label="My Work sections">${[
    ["leads", `Assigned Leads (${myLeadsCount})`],
    ["followups", `Follow-ups (${myFollowupsCount})`],
    ["tasks", `Daily Tasks (${openTasksCount})`],
    ["requests", `Requests (${myPendingReqs})`],
    ["performance", "Performance & Completed"],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" role="tab" data-op="myWorkTab" data-id="${id}" aria-selected="${myWorkTab === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;

  const body =
    myWorkTab === "followups"
      ? followupsTab()
      : myWorkTab === "tasks"
        ? myTasksView()
        : myWorkTab === "requests"
          ? employeeRequestsView()
          : myWorkTab === "performance"
            ? myPerformanceView()
            : assignedLeadsTab();

  return tabs + body;
}

export function myTasksView() {
  const all = data.tasks || [];
  const today = dayKey();
  const filtered = taskPriorityFilter
    ? all.filter((t) => (t.priority || "Medium") === taskPriorityFilter)
    : all;

  const filterBar = `<div class="pill-tabs" role="group" aria-label="Filter tasks by priority">${[
    ["", `All (${all.length})`],
    ["High", `High (${all.filter((t) => t.priority === "High").length})`],
    ["Medium", `Medium (${all.filter((t) => (t.priority || "Medium") === "Medium").length})`],
    ["Low", `Low (${all.filter((t) => t.priority === "Low").length})`],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" data-op="taskPriorityFilter" data-id="${id}" aria-pressed="${taskPriorityFilter === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;

  if (!all.length) {
    return empty(
      "Create a daily task or link a follow-up directly from any support ticket.",
      "No tasks yet",
      btn("Add task", "task", "", true, "plus"),
    );
  }

  return (
    filterBar +
    `<div class="task-board">${["Open", "In progress", "Done"]
      .map((status, index) => {
        const records = filtered.filter((t) => t.status === status);
        const cards = records
          .map((t) => {
            const overdue = t.status !== "Done" && t.due < today;
            const next =
              status === "Open"
                ? "In progress"
                : status === "In progress"
                  ? "Done"
                  : "";
            const ticketBadge =
              t.ticketId && t.ticketNumber
                ? `<button type="button" class="source-chip mono-code" data-op="openTicket" data-id="${h(t.ticketId)}">RR-T-${String(t.ticketNumber).padStart(4, "0")}</button>`
                : "";
            return `<article class="task-card${overdue ? " overdue" : ""}">
              <div class="task-meta">
                <span>${badge(t.priority || "Medium")} ${ticketBadge}</span>
                ${overdue ? badge("Overdue") : `<time>${h(date(t.due))}</time>`}
              </div>
              <h3>${h(t.title)}</h3>
              ${t.description ? `<p>${h(t.description)}</p>` : ""}
              <dl>
                <div><dt>Due</dt><dd>${h(date(t.due))}</dd></div>
                ${t.leadName ? `<div><dt>Customer</dt><dd>${t.leadId ? `<button type="button" class="name-button" data-op="openCustomer360" data-id="${h(t.leadId)}">${h(t.leadName)}</button>` : h(t.leadName)}</dd></div>` : ""}
                <div><dt>Assigned by</dt><dd>${h(t.creatorName)}</dd></div>
              </dl>
              <div class="actions">
                ${next ? btn(next === "Done" ? "Mark done" : "Start", "quickStatus", t.id + "|" + next, next === "Done") : ""}
                ${btn("Status", "taskStatus", t.id)}
                ${t.creatorId === data.me.id && t.assigneeId === data.me.id ? btn("Edit", "task", t.id, "ghost") : ""}
              </div>
            </article>`;
          })
          .join("");
        return `<section class="task-column"><header><span class="swatch tone-${index}"></span><h2>${status}</h2><small>${records.length}</small></header>${cards || '<p class="lane-empty">No tasks in this lane</p>'}</section>`;
      })
      .join("")}</div>`
  );
}

export function notificationsView() {
  const all = data.supportNotifications || [];
  const unread = all.filter((n) => !n.read);
  const categories = ["All", "Unread", "Tickets", "Messages", "Tasks", "Requests", "Announcements"];

  const filtered = all.filter((n) => {
    if (notificationFilter === "Unread") return !n.read;
    if (notificationFilter !== "All") return n.category === notificationFilter;
    return true;
  });

  const tabs = `<div class="notif-toolbar">
    <div class="pill-tabs" role="group" aria-label="Filter notifications">${categories
      .map((c) => {
        const count =
          c === "All"
            ? all.length
            : c === "Unread"
              ? unread.length
              : all.filter((n) => n.category === c).length;
        return `<button type="button" data-op="notificationFilter" data-id="${c}" aria-pressed="${notificationFilter === c}">${h(c)} (${count})</button>`;
      })
      .join("")}</div>
    ${unread.length ? btn("Mark all read", "markAllNotificationsRead", "", false, "check") : ""}
  </div>`;

  const list = filtered.length
    ? `<div class="notif-center-list">${filtered
        .map((n) => {
          const ico =
            n.category === "Tickets"
              ? "ticket"
              : n.category === "Messages"
                ? "chat"
                : n.category === "Announcements"
                  ? "megaphone"
                  : n.category === "Requests"
                    ? "clipboard"
                    : "log";
          return `<div class="notif-card${n.read ? " is-read" : " is-unread"}">
            <button type="button" class="notif-card-main" data-op="openNotification" data-id="${h(n.id)}">
              <span class="notif-icon">${icon(ico)}</span>
              <span class="notif-copy">
                <span class="notif-title-row">
                  <strong>${h(n.title)}</strong>
                  ${badge(n.category)}
                  ${n.priority ? badge(n.priority) : ""}
                  ${!n.read ? '<span class="unread-dot" aria-label="Unread"></span>' : ""}
                </span>
                <p>${h(n.message)}</p>
                <small>${h(moment(n.createdAt))}</small>
              </span>
              ${icon("arrow")}
            </button>
            ${!n.read ? btn("Read", "markNotificationRead", n.id, "ghost", "check") : ""}
          </div>`;
        })
        .join("")}</div>`
    : empty("Ticket updates, team messages, tasks, and internal announcements appear here.", "All caught up");

  return `<section class="panel">${tabs}${list}</section>`;
}

function filterByPeriod(tickets, period) {
  if (period === "all") return tickets;
  const nowMs = Date.now();
  const monthPrefix = dayKey().slice(0, 7);
  return tickets.filter((t) => {
    if (period === "month") return String(t.createdAt || "").startsWith(monthPrefix);
    const days = period === "7d" ? 7 : 30;
    return nowMs - Date.parse(t.createdAt) <= days * 86400000;
  });
}

export function myPerformanceView() {
  const myTickets = filterByPeriod(
    (data.tickets || []).filter((t) => t.assigneeId === data.me.id),
    perfPeriod,
  );
  const resolved = myTickets.filter((t) => ["Resolved", "Closed"].includes(t.status));
  const resMins = resolved
    .filter((t) => t.resolvedAt)
    .map((t) => Math.max(1, Math.round((Date.parse(t.resolvedAt) - Date.parse(t.createdAt)) / 60000)));
  const avgResolutionMinutes = resMins.length
    ? Math.round(resMins.reduce((s, n) => s + n, 0) / resMins.length)
    : 0;
  const frtMins = myTickets
    .filter((t) => t.firstResponseAt)
    .map((t) => Math.max(1, Math.round((Date.parse(t.firstResponseAt) - Date.parse(t.createdAt)) / 60000)));
  const avgFirstResponseMinutes = frtMins.length
    ? Math.round(frtMins.reduce((s, n) => s + n, 0) / frtMins.length)
    : 0;
  const csatScores = myTickets
    .map((t) => Number(t.csatScore))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
  const avgCsat = csatScores.length
    ? Math.round((csatScores.reduce((s, n) => s + n, 0) / csatScores.length) * 10) / 10
    : 0;
  const slaMet = resolved.filter(
    (t) => t.resolvedAt && Date.parse(t.resolvedAt) <= Date.parse(t.slaDueAt),
  ).length;
  const slaCompliance = resolved.length ? `${Math.round((slaMet * 100) / resolved.length)}%` : "—";
  const resolutionRate = myTickets.length ? `${Math.round((resolved.length * 100) / myTickets.length)}%` : "—";

  const catMap = new Map();
  for (const t of myTickets) {
    const entry = catMap.get(t.category) || { category: t.category, total: 0, resolved: 0 };
    entry.total++;
    if (["Resolved", "Closed"].includes(t.status)) entry.resolved++;
    catMap.set(t.category, entry);
  }
  const categories = [...catMap.values()].sort((a, b) => b.total - a.total);
  const targets = data.targets || [];

  const periodTabs = `<div class="pill-tabs" role="group" aria-label="Performance period">${[
    ["7d", "Last 7 days"],
    ["30d", "Last 30 days"],
    ["month", "This month"],
    ["all", "All time"],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" data-op="perfPeriod" data-id="${id}" aria-pressed="${perfPeriod === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;

  const categoryBreakdown = categories.length
    ? `<div class="category-bars">${categories
        .map((c) => {
          const pct = c.total ? Math.round((c.resolved * 100) / c.total) : 0;
          return `<div class="cat-bar-row">
            <div class="cat-bar-head"><strong>${h(c.category)}</strong><span>${c.resolved} / ${c.total} resolved (${pct}%)</span></div>
            <progress class="${pct >= 80 ? "complete" : ""}" value="${pct}" max="100" aria-label="${h(c.category)} resolution progress"></progress>
          </div>`;
        })
        .join("")}</div>`
    : empty("Assigned tickets grouped by issue category will appear here.", "No ticket data in this period");

  const resolvedTable = table(
    ["Ticket ID", "Customer", "Category", "Priority", "SLA", "CSAT", "Resolved"],
    resolved.slice(0, 10).map((t) =>
      row([
        `<button type="button" class="name-button mono-code" data-op="openTicket" data-id="${h(t.id)}">${h(permanentTicketId(t))}</button>`,
        h(t.customerName),
        h(t.category),
        badge(t.priority),
        badge(t.slaState),
        t.csatScore ? `${t.csatScore}/5 ★` : "—",
        h(moment(t.resolvedAt || t.updatedAt)),
      ]),
    ),
    "Resolve tickets in Support & Customers to build your resolution track record.",
  );

  const targetTable = table(
    ["Month", "Activity", "Completed", "Goal", "Progress"],
    targets.map((t) => {
      const pct = Math.min(100, Math.round((t.actual / t.goal) * 100));
      return row([
        h(t.month),
        h(t.metric),
        t.actual,
        t.goal,
        `<div class="goal-progress"><progress class="${t.actual >= t.goal ? "complete" : ""}" aria-label="Target progress" value="${Math.min(t.actual, t.goal)}" max="${t.goal}"></progress><span>${pct}%</span></div>`,
      ]);
    }),
    "Monthly outreach and support targets set by leadership appear here.",
  );

  return (
    periodTabs +
    summaryStrip([
      ["Assigned Tickets", myTickets.length],
      ["Resolved & Closed", resolved.length],
      ["Resolution Rate", resolutionRate],
      ["SLA Compliance", slaCompliance],
      ["Avg First Response", duration(avgFirstResponseMinutes)],
      ["Avg Resolution Time", duration(avgResolutionMinutes)],
      ["Avg CSAT", avgCsat ? `${avgCsat}/5 (${csatScores.length})` : "—"],
    ]) +
    `<div class="overview-grid">
      <section class="panel"><div class="section-head"><h2>Resolution by Issue Category</h2></div>${categoryBreakdown}</section>
      <section class="panel"><div class="section-head"><h2>Monthly Activity Targets</h2></div>${targetTable}</section>
    </div>
    <section class="panel"><div class="section-head"><h2>Recently Resolved Tickets</h2>${routeLink("Support & Customers", "View all")}</div>${resolvedTable}</section>`
  );
}

export function settingsView() {
  const u = data.me;
  const dark =
    typeof document !== "undefined" &&
    document.documentElement?.dataset?.theme === "dark";
  const prefs = data.notificationPrefs || {
    tickets: true,
    messages: true,
    tasks: true,
    announcements: true,
    requests: true,
  };
  const caps = data.capabilities || {};
  const showNotes = isEmployee() || isHr();

  const sections = [
    ["profile", "My Profile", "user"],
    ["buddy", "Customize Your Buddy", "sparkle"],
    ["availability", "Availability & Shift", "clock"],
    ["appearance", "Appearance", "sun"],
    ["notifications", "Notifications", "bell"],
    ...(showNotes ? [["notes", "My Notes", "note"]] : []),
    ["security", "Account Security", "shield"],
    ["shortcuts", "Keyboard Shortcuts", "help"],
  ];
  const activeTab = sections.some(([id]) => id === settingsTab) ? settingsTab : "profile";

  const nav = `<nav class="settings-nav" role="tablist" aria-label="Settings sections">${sections
    .map(
      ([id, label, ico]) =>
        `<button type="button" role="tab" data-op="settingsTab" data-id="${id}" aria-selected="${activeTab === id}">${icon(ico, 16)}<span>${h(label)}</span></button>`,
    )
    .join("")}</nav>`;

  let panelHtml = "";
  if (activeTab === "buddy") {
    panelHtml = `<section class="panel oreo-buddy-panel" id="oreo-buddy-mount"></section>`;
  } else if (activeTab === "availability") {
    panelHtml = `<section class="panel">
      <div class="section-head"><div><h2>Availability &amp; Shift</h2><p class="muted">Control your live presence across Team chat and record daily shift hours.</p></div></div>
      <div class="settings-row">
        <div>
          <strong>Assigned Shift</strong>
          <small>${h(u.shiftName || "Market Hours (09:00–17:30 IST)")}</small>
        </div>
        ${
          !data.todayAttendance
            ? btn("Clock In", "clockAttendance", "in", true, "clock")
            : !data.todayAttendance.clockOut
              ? btn("Clock Out", "clockAttendance", "out", false, "clock")
              : badge("Completed")
        }
      </div>
      <div class="settings-row">
        <div>
          <strong>Live Availability Status</strong>
          <small>Displayed next to your avatar for colleagues, HR, and leadership.</small>
        </div>
        <div class="availability-bar">
          ${availabilityDot(u.availability)}
          <select id="my-availability" aria-label="Availability status">${opts(
            availabilityStatuses.map((s) => [s, s]),
            u.availability || "Available",
          )}</select>
        </div>
      </div>
    </section>`;
  } else if (activeTab === "appearance") {
    panelHtml = `<section class="panel">
      <div class="section-head"><div><h2>Appearance</h2><p class="muted">Choose a comfortable visual mode and navigation density.</p></div></div>
      <div class="settings-row">
        <div>
          <strong>Color Theme</strong>
          <small>Switch between Soft Editorial Light Mode and Deep Ink Dark Mode.</small>
        </div>
        ${btn(dark ? "Switch to Light Mode" : "Switch to Dark Mode", "theme", "", false, dark ? "sun" : "moon")}
      </div>
      <div class="settings-row">
        <div>
          <strong>Sidebar Density</strong>
          <small>Collapse the navigation sidebar into an icon rail for wider tables.</small>
        </div>
        ${btn(sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar", "toggleSidebar", "", false, sidebarCollapsed ? "expand" : "collapse")}
      </div>
      <div class="settings-row">
        <div>
          <strong>Connected Channels</strong>
          <small>Email: ${caps.emailConfigured ? "Live" : "Local log"} · WhatsApp: ${caps.whatsappConfigured ? "Live" : "Local log"} · Ask AI: ${caps.geminiConfigured ? "Gemini + KB" : "KB Engine"}</small>
        </div>
        ${btn("View Notifications", "page", "Notifications", "ghost", "bell")}
      </div>
    </section>`;
  } else if (activeTab === "notifications") {
    panelHtml = `<section class="panel">
      <div class="section-head"><div><h2>Notifications</h2><p class="muted">Choose which operational updates highlight in your workspace.</p></div></div>
      <form id="notif-prefs-form" class="prefs-form">
        ${[
          ["tickets", "Support Tickets", "Assignments, escalations, and urgent queue alerts"],
          ["messages", "Team Messages", "Unread direct messages and group channels"],
          ["tasks", "Daily Tasks", "Due today and overdue task reminders"],
          ["requests", "HR Requests", "Approvals and updates on submitted requests"],
          ["announcements", "Announcements", "Company and HR broadcast notices"],
        ]
          .map(
            ([key, label, hint]) => `<label class="settings-row pref-toggle">
              <span><strong>${h(label)}</strong><small>${h(hint)}</small></span>
              <input type="checkbox" name="${key}" ${prefs[key] !== false ? "checked" : ""}>
            </label>`,
          )
          .join("")}
        <div class="actions"><button type="submit" class="btn primary">Save preferences</button></div>
      </form>
    </section>`;
  } else if (activeTab === "notes" && showNotes) {
    panelHtml = myNotesProfileSection();
  } else if (activeTab === "security") {
    panelHtml = `<section class="panel">
      <div class="section-head"><div><h2>Account Security</h2><p class="muted">Manage your password, two-factor authentication, and active browser sessions.</p></div></div>
      <div class="settings-row">
        <div>
          <strong>Password, 2FA &amp; Active Sessions</strong>
          <small>Update your password, enable TOTP 2FA, or revoke other signed-in devices.</small>
        </div>
        ${btn("Manage security", "account", "", true, "key")}
      </div>
    </section>`;
  } else if (activeTab === "shortcuts") {
    panelHtml = `<section class="panel">
      <div class="section-head"><div><h2>Keyboard Shortcuts</h2><p class="muted">Navigate RiskRule CRM quickly without leaving the keyboard.</p></div></div>
      <ul class="shortcuts">
        <li><span>Global search (Customer ID, Ticket ID, Name)</span><kbd>/</kbd></li>
        <li><span>Open Personal Quick Notes</span><kbd>m</kbd></li>
        <li><span>Raise new support ticket</span><kbd>t</kbd></li>
        <li><span>Open Ask AI</span><kbd>a</kbd></li>
        <li><span>Toggle collapsible sidebar</span><kbd>[</kbd></li>
        <li><span>Show shortcuts help</span><kbd>?</kbd></li>
      </ul>
    </section>`;
  } else {
    panelHtml = `<section class="panel">
      <div class="section-head"><div><h2>My Profile</h2><p class="muted">Your RiskRule workspace identity and quick links.</p></div></div>
      <div class="settings-profile">
        <span class="avatar">${h(initials(u.name))}</span>
        <div>
          <h3>${h(u.name)}</h3>
          <p class="muted">${h(u.email || "")} · ${h(u.designation || u.role)} · ${h(u.team)} Team</p>
        </div>
      </div>
      <div class="settings-row">
        <div>
          <strong>Current Shift &amp; Presence</strong>
          <small>${h(u.shiftName || "Market Hours (09:00–17:30 IST)")} · ${h(u.availability || "Available")}</small>
        </div>
        ${btn("Manage shift", "settingsTab", "availability", false, "clock")}
      </div>
      <div class="settings-row">
        <div>
          <strong>Account Security</strong>
          <small>Password, TOTP two-factor authentication, and signed-in sessions.</small>
        </div>
        ${btn("Open security", "account", "", false, "key")}
      </div>
      ${
        showNotes
          ? `<div class="settings-row">
              <div>
                <strong>Personal Quick Notes</strong>
                <small>Review, search, pin, or recover private notes from Trash.</small>
              </div>
              ${btn("Open My Notes", "settingsTab", "notes", "ghost", "note")}
            </div>`
          : ""
      }
    </section>`;
  }

  return `<div class="settings-layout">${nav}<div class="settings-content">${panelHtml}</div></div>`;
}
