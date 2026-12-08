import { safe as h } from "../lib/ui-model.mjs";
import { isEmployee, isHr, isOwner, openLeads } from "../core/state-selectors.mjs";
import { employeeOverview } from "./employee.mjs";
import { hrOverview } from "./hr.mjs";
import { managerOverview } from "./manager.mjs";
import { ownerExecutiveOverview } from "./owner.mjs";
import { chartMode, data } from "../core/state.mjs";
import { empty } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";
import { dayKey, leadBreakdown } from "../lib/ui-model.mjs";

export function visibleMetrics() {
  const active = openLeads();
  return [
    ["Active traders", active.length, "clients", "Traders"],
    [
      "Follow-ups due",
      active.filter((l) => l.due && l.due.slice(0, 10) <= dayKey()).length,
      "calendar",
      "Follow-ups",
    ],
    [
      "Demos scheduled",
      active.filter((l) => l.stage === "Demo scheduled").length,
      "pin",
      "Traders",
    ],
    [
      "Pending approvals",
      data.reservations.filter((r) => r.status === "Pending").length,
      "deal",
      "Subscriptions",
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
  "#059669",
  "#0284c7",
  "#6366f1",
  "#d97706",
  "#0d9488",
  "#64748b",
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
    '<section class="panel distribution"><div class="section-head"><h2>Trader distribution</h2><div class="switcher" role="group" aria-label="Group traders by">' +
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
    '</div></div><div class="chart-body"><div class="donut"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="46" stroke-width="14" stroke="var(--line)" fill="none"/><g transform="rotate(-90 60 60)">' +
    arcs +
    "</g></svg><div><strong>" +
    total +
    "</strong><small>Total traders</small></div></div>" +
    (total
      ? '<ul class="legend" aria-label="Trader counts by ' +
        chartMode +
        '">' +
        legend +
        "</ul>"
      : empty("Add a trader to see the breakdown.")) +
    "</div></section>"
  );
}

export function overview() {
  if (isEmployee()) return employeeOverview();
  if (isHr()) return hrOverview();
  if (isOwner()) return ownerExecutiveOverview(notifications());
  return managerOverview(notifications());
}

export function notifications() {
  return data.notifications.length
    ? '<div class="list">' +
        data.notifications
          .map((n) => {
            if (n.kind === "lead" && n.leadId)
              return `<button type="button" class="row notification-link" data-op="open" data-id="${h(n.leadId)}">${icon("bell")}<span>${h(n.message)}</span>${icon("arrow")}</button>`;
            if (n.kind === "page" && n.page)
              return `<button type="button" class="row notification-link" data-op="page" data-id="${h(n.page)}">${icon("bell")}<span>${h(n.message)}</span>${icon("arrow")}</button>`;
            return `<div class="row">${icon("bell")}<span>${h(n.message)}</span></div>`;
          })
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

