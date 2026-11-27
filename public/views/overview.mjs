import { safe as h } from "../lib/ui-model.mjs";
import { accessiblePages, openLeads, queue } from "../core/state-selectors.mjs";
import { chartMode, data, permission } from "../core/state.mjs";
import { badge, date, dueState, initials, moment } from "../lib/format.mjs";
import { empty, row, table } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";
import { dayKey, leadBreakdown } from "../lib/ui-model.mjs";
import { routeLink } from "./shared.mjs";

export function visibleMetrics() {
  const active = openLeads();
  return [
    ["Active leads", active.length, "clients", "Clients"],
    [
      "Follow-ups due",
      active.filter((l) => l.due && l.due.slice(0, 10) <= dayKey()).length,
      "calendar",
      "Follow-ups",
    ],
    [
      "Site visits",
      active.filter((l) => l.stage === "Visit scheduled").length,
      "pin",
      "Clients",
    ],
    [
      "Pending reservations",
      data.reservations.filter((r) => r.status === "Pending").length,
      "deal",
      "Land Deals",
    ],
  ];
}

export function metrics() {
  return (
    '<div class="metrics">' +
    visibleMetrics()
      .map(
        ([name, n, i, page]) =>
          `<a class="metric" href="#${encodeURIComponent(page)}"><span class="metric-icon">${icon(i)}</span><div><strong>${n}</strong><span>${name}</span></div></a>`,
      )
      .join("") +
    "</div>"
  );
}

export const chartColours = [
  "#94390c",
  "#c9923f",
  "#556117",
  "#d07a4a",
  "#a3a25a",
  "#7a6a5a",
];

export function distribution() {
  const groups = leadBreakdown(data.leads, chartMode);
  const total = data.leads.length;
  let offset = 0;
  const arcs = groups
    .map(([, value], i) => {
      const size = (value / total) * 100,
        start = offset;
      offset += size;
      return (
        '<circle cx="60" cy="60" r="46" pathLength="100" fill="none" stroke="' +
        chartColours[i] +
        '" stroke-width="14" stroke-dasharray="' +
        Math.max(0, size - (groups.length > 1 ? 1 : 0)) +
        ' 100" stroke-dashoffset="' +
        -start +
        '"/>'
      );
    })
    .join("");
  const legend = groups
    .map(
      ([label, value], i) =>
        '<li><span class="swatch tone-' +
        i +
        '"></span><span>' +
        h(label) +
        "</span><b>" +
        value +
        "</b><small>" +
        Math.round((value / total) * 100) +
        "%</small></li>",
    )
    .join("");
  return (
    '<section class="panel distribution"><div class="section-head"><h2>Lead distribution</h2><div class="switcher" role="group" aria-label="Group leads by">' +
    ["source", "stage"]
      .map(
        (field) =>
          '<button type="button" data-op="chartMode" data-id="' +
          field +
          '" aria-pressed="' +
          (chartMode === field) +
          '">' +
          (field === "source" ? "Source" : "Stage") +
          "</button>",
      )
      .join("") +
    '</div></div><div class="chart-body"><div class="donut"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="46" stroke-width="14" stroke="#efe6d8" fill="none"/><g transform="rotate(-90 60 60)">' +
    arcs +
    "</g></svg><div><strong>" +
    total +
    "</strong><small>Total leads</small></div></div>" +
    (total
      ? '<ul class="legend" aria-label="Lead counts by ' +
        chartMode +
        '">' +
        legend +
        "</ul>"
      : empty("Add a client to see the breakdown.")) +
    "</div></section>"
  );
}

export function overview() {
  const due = openLeads()
    .filter((l) => l.nextAction)
    .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"))
    .slice(0, 5);
  const overdue = openLeads().filter(
    (l) => l.due && l.due.slice(0, 10) < dayKey(),
  ).length;
  const banner = overdue
    ? `<div class="banner" role="status">${icon("alert")}<div><strong>${overdue} overdue follow-up${overdue === 1 ? "" : "s"}</strong><p>These clients were due for contact before today.</p></div><a class="btn" href="#Follow-ups">Review</a></div>`
    : "";
  const agenda = due
    .map(
      (l, i) =>
        '<button class="agenda-row" data-op="open" data-id="' +
        h(l.id) +
        '"><span class="initial-chip tone-' +
        (i % 6) +
        '">' +
        h(initials(l.name)) +
        "</span><span><strong>" +
        h(l.name) +
        "</strong><small>" +
        h(l.nextAction) +
        "</small></span>" +
        badge(dueState(l.due) === "Upcoming" ? date(l.due) : dueState(l.due)) +
        "</button>",
    )
    .join("");
  return (
    banner +
    metrics() +
    '<div class="overview-grid">' +
    distribution() +
    '<section class="panel agenda"><div class="section-head"><h2>Upcoming follow-ups</h2>' +
    routeLink("Follow-ups", "View all") +
    "</div>" +
    (agenda || empty("Logged next actions appear here.", "Nothing scheduled")) +
    "</section></div>" +
    dailyWork() +
    '<section class="panel notification-panel"><div class="section-head"><h2>Notifications</h2><small>' +
    data.notifications.length +
    "</small></div>" +
    notifications() +
    "</section>" +
    (permission.owner ? auditView() : "")
  );
}

export function dailyWork() {
  const allowed = accessiblePages();
  const entries = [
    [
      "Tasks",
      data.tasks.filter((t) => t.status !== "Done").length + " open tasks",
      "log",
    ],
    [
      "Lead Queue",
      queue().length + " waiting for assignment",
      "queue",
    ],
    [
      "Land Deals",
      data.reservations.filter((r) => r.status === "Pending").length +
        " requests pending",
      "deal",
    ],
  ];
  if (permission.owner || permission.manager)
    entries.push([
      "Rentals",
      data.dues.filter((d) => d.balance > 0 && d.due <= dayKey()).length +
        " rent instalments due",
      "key",
    ]);
  if (permission.staff && data.users.length === 1)
    entries.push(["Team", "Set up staff access", "team"]);
  if (permission.owner && !data.plots.length)
    entries.push(["Plot Inventory", "Add your first plot", "plot"]);
  return (
    '<section class="panel daily-work"><h2>Daily work</h2><div class="work-links">' +
    entries
      .filter(([page]) => allowed.includes(page))
      .map(
        ([page, status, i]) =>
          '<a href="#' +
          encodeURIComponent(page) +
          '">' +
          icon(i) +
          "<span><strong>" +
          h(page) +
          "</strong><small>" +
          h(status) +
          "</small></span>" +
          icon("arrow") +
          "</a>",
      )
      .join("") +
    "</div></section>"
  );
}

export function notifications() {
  return data.notifications.length
    ? '<div class="list">' +
        data.notifications
          .map((n) => `<div class="row">${icon("bell")}<span>${h(n.message)}</span></div>`)
          .join("") +
        "</div>"
    : empty("New assignments, due work and approvals show up here.", "You’re all caught up");
}

export function auditView() {
  return `<section class="panel"><h2>Workspace activity</h2>${table(
    ["Action", "Record", "Changed by", "From", "To", "When"],
    data.audit
      .slice()
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .slice(0, 50)
      .map((a) =>
        row([
          h(a.action),
          h(a.subject),
          h(a.actor),
          h(a.from || "—"),
          h(a.to || "—"),
          h(moment(a.at)),
        ]),
      ),
    "No changes recorded yet.",
  )}</section>`;
}

