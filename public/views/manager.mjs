/* Dedicated Manager Workspace:
   Focused on Team Supervision, Support Escalations, Workload & Task Distribution,
   Employee Performance Visibility, and Team Communication — without duplicating HR or Owner Admin settings. */
import { safe as h } from "../lib/ui-model.mjs";
import { data, managerWorkTab } from "../core/state.mjs";
import { openLeads } from "../core/state-selectors.mjs";
import { progressRing } from "../lib/charts.mjs";
import { permanentTicketId } from "../lib/identity.mjs";
import { availabilityDot, badge, duration } from "../lib/format.mjs";
import { btn, empty, row, table } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";
import { routeLink } from "./shared.mjs";
import { leadView } from "./leads.mjs";
import { deals } from "./deals.mjs";
import { reports } from "./reports.mjs";

export function managerOverview(notificationsHtml = "") {
  const myTeam = data.me.team || "Sales";
  const workloads = (data.employeeWorkloads || []).filter(
    (w) => w.team === myTeam || w.role === "Employee",
  );
  const teamTickets = data.tickets || [];
  const escalated = teamTickets.filter(
    (t) => t.status === "Escalated" || t.slaState === "Breached" || t.priority === "Urgent",
  );
  const resolvedTickets = teamTickets.filter((t) =>
    ["Resolved", "Closed"].includes(t.status),
  ).length;

  const teamLeads = (data.leads || []).filter((l) => !l.archivedAt && Boolean(l.assigneeId));
  const wonLeads = teamLeads.filter((l) => l.stage === "Won").length;
  const openTeamLeads = openLeads().filter((l) => Boolean(l.assigneeId)).length;
  const teamTasksOpen = (data.tasks || []).filter((t) => t.status !== "Done").length;
  const activeAgents = workloads.filter((w) => w.role === "Employee");

  const alertBanner = escalated.length
    ? `<div class="banner is-burgundy" role="status">${icon("alert")}<div><strong>${escalated.length} escalated or urgent team ticket${escalated.length === 1 ? "" : "s"}</strong><p>Review escalated customer issues and balance workload to protect ${h(myTeam)} SLA.</p></div>${btn("Review Queue", "page", "Support & Customers", false)}</div>`
    : "";

  const heroRings = `<section class="panel dash-progress-hero">
    <div class="dash-hero-rings">
      ${progressRing({
        value: resolvedTickets,
        max: teamTickets.length,
        label: `${myTeam} Ticket Resolution`,
        sublabel: teamTickets.length ? `${resolvedTickets} resolved · ${teamTickets.length - resolvedTickets} active` : "No team tickets yet",
        emptyText: "No tickets",
        tone: escalated.length ? "burgundy" : "sage",
      })}
      ${progressRing({
        value: wonLeads,
        max: teamLeads.length,
        label: `${myTeam} Lead Conversion`,
        sublabel: teamLeads.length ? `${wonLeads} converted · ${openTeamLeads} active` : "No assigned leads yet",
        emptyText: "No leads",
        tone: "powder",
      })}
    </div>
    <div class="dash-hero-meta">
      <div class="shift-info">
        ${icon("team")}
        <div>
          <strong>${h(myTeam)} Team · ${activeAgents.filter((a) => a.availability === "Available").length}/${activeAgents.length} Available</strong>
          <small>Supervising customer support SLA, follow-ups, and daily task execution</small>
        </div>
      </div>
    </div>
  </section>`;

  const kpis = `<div class="metrics">
    <a class="metric tone-cobalt" href="#Team%20Workload"><span class="metric-icon">${icon("team", 22)}</span><div><strong>${activeAgents.length}</strong><span>Supervised Members</span></div></a>
    <a class="metric ${escalated.length ? "tone-burgundy" : "tone-sage"}" href="#Support%20%26%20Customers"><span class="metric-icon">${icon("escalate", 22)}</span><div><strong>${escalated.length}</strong><span>Escalated / Urgent</span></div></a>
    <a class="metric tone-lavender" href="#Team%20Workload"><span class="metric-icon">${icon("briefcase", 22)}</span><div><strong>${openTeamLeads}</strong><span>Open Assigned Leads</span></div></a>
    <a class="metric tone-peach" href="#Team%20Workload"><span class="metric-icon">${icon("log", 22)}</span><div><strong>${teamTasksOpen}</strong><span>Open Team Tasks</span></div></a>
  </div>`;

  const supervisionPanel = `<section class="panel">
    <div class="section-head">
      <div>
        <h2>Team Supervision &amp; Performance</h2>
        <p class="muted">Live employee availability, ticket load, SLA compliance, and direct coordination.</p>
      </div>
      ${routeLink("Team Workload", "Tasks & Targets")}
    </div>
    ${table(
      ["Team Member", "Presence", "Tickets", "SLA / FRT", ""],
      activeAgents.map((w) =>
        row([
          `<strong>${h(w.name)}</strong><small>${h(w.designation || w.role)}</small>`,
          `${availabilityDot(w.availability)} ${h(w.availability)}<small>${h(w.attendanceStatus)}</small>`,
          `<strong>${w.openCount + w.inProgressCount} open</strong><small>${w.resolvedCount} resolved</small>`,
          `<strong>${w.slaCompliance}%</strong><small>${duration(w.avgFirstResponseMinutes)}</small>`,
          btn("Chat", "startDm", w.id, "ghost", "chat"),
        ]),
      ),
      "No active team members assigned yet.",
    )}
  </section>`;

  const escalationPanel = `<section class="panel">
    <div class="section-head">
      <h2>Escalations &amp; High-Priority Queue</h2>
      ${routeLink("Support & Customers", "Open Support Desk")}
    </div>
    ${
      escalated.length
        ? `<div class="dash-ticket-list">${escalated
            .slice(0, 5)
            .map(
              (t) => `<button type="button" class="dash-ticket-row" data-op="openTicket" data-id="${h(t.id)}">
                <span class="ticket-code-pill">${h(permanentTicketId(t))}</span>
                <span class="dash-ticket-main"><strong>${h(t.customerName)} · ${h(t.subject)}</strong><small>${h(t.category)} · ${h(t.assigneeName)}</small></span>
                <span class="dash-ticket-badges">${badge(t.priority)}${badge(t.status)}</span>
              </button>`,
            )
            .join("")}</div>`
        : empty("No escalated or SLA-breached team tickets.", "Queue healthy")
    }
  </section>`;

  const notifPanel = `<section class="panel notification-panel">
    <div class="section-head"><h2>Team Notifications</h2><small>${(data.notifications || []).length}</small></div>
    ${notificationsHtml}
  </section>`;

  return (
    alertBanner +
    heroRings +
    kpis +
    `<div class="emp-dashboard-grid">
      <div class="emp-col-main">${supervisionPanel}${escalationPanel}</div>
      <div class="emp-col-side">${notifPanel}</div>
    </div>`
  );
}

export function managerWorkloadView({ tasksView, targetsView, billingView }) {
  const openTasks = (data.tasks || []).filter((t) => t.status !== "Done").length;
  const tabs = `<div class="workspace-tabs" role="tablist" aria-label="Manager Team Workload sections">${[
    ["tasks", `Team Tasks (${openTasks})`],
    ["traders", "Assigned Traders & Leads"],
    ["targets", "Monthly Targets"],
    ["subscriptions", "Deal Approvals"],
    ["billing", "Billing & Desks"],
    ["reports", "Team Reports"],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" role="tab" data-op="managerWorkTab" data-id="${id}" aria-selected="${managerWorkTab === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;

  const body =
    managerWorkTab === "traders"
      ? leadView()
      : managerWorkTab === "targets"
        ? targetsView()
        : managerWorkTab === "subscriptions"
          ? deals()
          : managerWorkTab === "billing"
            ? billingView()
            : managerWorkTab === "reports"
              ? reports()
              : tasksView();

  return tabs + body;
}
