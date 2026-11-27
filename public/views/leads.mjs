import { safe as h } from "../lib/ui-model.mjs";
import { canWork, labelPlot, lead, person, queue } from "../core/state-selectors.mjs";
import { assignee, current, data, pageIndex, permission, query, revealSelected, selected, set, sort, stage } from "../core/state.mjs";
import { PAGE_SIZE, pipelineSteps, stages } from "../lib/constants.mjs";
import { badge, date, dueState, initials, moment } from "../lib/format.mjs";
import { btn, empty, opts, row, table } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";
import { dayKey, filterLeads, paginate, possibleDuplicates } from "../lib/ui-model.mjs";
import { pager, personCell, showMore, visibleRows } from "./shared.mjs";

const stageOrder = [...pipelineSteps, "Lost"];
const sorters = {
  name: (l) => l.name.toLowerCase(),
  plot: (l) => labelPlot(l.plotId).toLowerCase(),
  stage: (l) => stageOrder.indexOf(l.stage),
  assignee: (l) => person(l.assigneeId)?.name.toLowerCase() || "~",
  due: (l) => l.due || "9999",
  received: (l) => l.createdAt || "",
};
/* Returns a new array ordered by the active column; the server order is kept when no column is chosen. */
export function sortLeads(list, { key, dir }) {
  const by = sorters[key];
  if (!by) return list;
  const sign = dir === "desc" ? -1 : 1;
  return list.slice().sort((a, b) => {
    const x = by(a),
      y = by(b);
    return (x < y ? -1 : x > y ? 1 : 0) * sign;
  });
}
const head = (label, key) => ({ label, sort: key, dir: sort.key === key ? sort.dir : "" });

export function leadView() {
  const inQueue = current === "Lead Queue";
  const records = inQueue ? queue() : data.leads;
  const list = sortLeads(filterLeads(records, data.plots, query, stage, assignee), sort);
  if (revealSelected) {
    const at = list.findIndex((l) => l.id === selected);
    set({ pageIndex: at >= 0 ? Math.floor(at / PAGE_SIZE) : pageIndex, revealSelected: false });
  }
  const page = paginate(list, pageIndex, PAGE_SIZE);
  set({
    pageIndex: page.index,
    selected: list.some((l) => l.id === selected) ? selected : page.items[0]?.id || "",
  });
  const filters = `<div class="toolbar"><label class="search-box">${icon("search")}<input id="search" type="search" placeholder="Search name, phone, email, source or plot" aria-label="Search clients" value="${h(query)}"></label><select id="stage" aria-label="Filter by stage">${opts(
    [...new Set([...stages, "Won", ...records.map((x) => x.stage)])].map(
      (v) => [v, v],
    ),
    stage,
    "All stages",
  )}</select>${
    inQueue
      ? ""
      : `<select id="assignee" aria-label="Filter by assignee">${opts([["unassigned", "Unassigned"], ...data.users.map((u) => [u.id, u.name])], assignee, "All assignees")}</select>`
  }</div>`;
  const heads = inQueue
    ? [head("Client", "name"), "Source", head("Plot interest", "plot"), head("Received", "received"), ""]
    : [head("Client", "name"), head("Plot interest", "plot"), head("Stage", "stage"), head("Assigned to", "assignee"), head("Next action", "due")];
  const rows = page.items.map((l) =>
    inQueue
      ? `<tr class="${l.id === selected ? "selected" : ""}" data-select="${h(l.id)}"><td><button class="name-button" data-op="select" data-id="${h(l.id)}">${h(l.name)}</button><small>${h([l.phone, l.email].filter(Boolean).join(" · "))}</small></td><td>${badge(l.source)}</td><td>${h(labelPlot(l.plotId))}</td><td>${h(moment(l.createdAt))}</td><td>${btn("Assign", "assign", l.id, true)}</td></tr>`
      : `<tr class="${l.id === selected ? "selected" : ""}" data-select="${h(l.id)}"><td><button class="name-button" data-op="select" data-id="${h(l.id)}">${h(l.name)}</button><small>${h(l.source)}${l.private ? " · Owner lead" : ""}</small></td><td>${h(labelPlot(l.plotId))}</td><td>${badge(l.stage)}</td><td>${personCell(l.assigneeId)}</td><td>${h(l.nextAction || "—")}<small>${date(l.due)}${l.due && dueState(l.due) === "Overdue" && !["Won", "Lost"].includes(l.stage) ? " · overdue" : ""}</small></td></tr>`,
  );
  const filtered = query || stage || assignee;
  const none = filtered
    ? empty("Try a different search or clear the filters.", "No clients match")
    : inQueue
      ? empty(
          "New website, WhatsApp and walk-in enquiries appear here until they are assigned.",
          "The queue is clear",
        )
      : empty(
          "Add your first enquiry to start tracking follow-ups.",
          "No clients yet",
          btn("Add client", "create", "", true, "plus"),
        );
  const start = list.length ? page.index * PAGE_SIZE + 1 : 0;
  const registerBody = rows.length
    ? table(heads, rows)
    : none;
  return `<div class="client-layout"><section class="panel client-register">${filters}${registerBody}<div class="table-footer"><span>${list.length ? `Showing ${start}–${start + page.items.length - 1} of ${list.length} ${list.length === 1 ? "client" : "clients"}` : ""}</span>${pager(list.length)}</div></section>${selected ? detail(lead(selected)) : ""}</div>`;
}

export function stepper(l) {
  const lost = l.stage === "Lost";
  const at = pipelineSteps.indexOf(l.stage);
  return `<ol class="stepper${lost ? " lost" : ""}" aria-label="Deal stage: ${h(l.stage)}">${pipelineSteps
    .map((s, i) => {
      const state = lost
        ? i === 0
          ? "current"
          : ""
        : i < at
          ? "done"
          : i === at
            ? "current"
            : "";
      const label = lost && i === 0 ? "Lost" : s;
      return `<li class="${state}" ${state === "current" ? 'aria-current="step"' : ""}>${h(label)}</li>`;
    })
    .join("")}</ol>`;
}

export function detail(l) {
  const events = data.activities
    .filter((e) => e.leadId === l.id)
    .slice()
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const dial = (l.phone || "").replace(/[\s().-]/g, "");
  const phoneActions = /^\+?\d{6,15}$/.test(dial)
    ? `<a class="btn secondary" href="tel:${h(dial)}">${icon("phone")}Call</a>`
    : "";
  const whatsapp = /^\+[1-9]\d{6,14}$/.test(dial)
    ? `<a class="btn secondary" href="https://wa.me/${h(dial.slice(1))}" target="_blank" rel="noopener noreferrer">${icon("chat")}WhatsApp</a>`
    : "";
  const actor = (id) => person(id)?.name || "Team member";
  const held = data.reservations.find(
    (r) => r.leadId === l.id && ["Pending", "Approved"].includes(r.status),
  );
  const timeline = events.length
    ? '<ol class="timeline">' +
      events
        .slice(0, 4)
        .map(
          (e) =>
            `<li><strong>${h(e.type)}</strong> <small>· ${h(actor(e.actorId))} · ${h(moment(e.at))}</small>${e.note ? "<p>" + h(e.note) + "</p>" : ""}</li>`,
        )
        .join("") +
      "</ol>"
    : '<p class="muted">No activity logged yet.</p>';
  const actions = [
    canWork(l) && l.stage !== "Won"
      ? btn("Log activity", "activity", l.id, true, "log")
      : "",
    permission.assign && (!l.private || !permission.hr)
      ? btn(l.assigneeId ? "Reassign" : "Assign", "assign", l.id, false, "user")
      : "",
    canWork(l) && !["Lost", "Won"].includes(l.stage) && !held
      ? btn("Request reservation", "reserve", l.id, false, "deal")
      : "",
    held ? `<a class="btn ghost" href="#Land%20Deals">${icon("deal")}Reservation ${h(held.status.toLowerCase())}</a>` : "",
    canWork(l) ? btn("Edit", "editContact", l.id, false, "edit") : "",
    phoneActions,
    whatsapp,
    btn("History", "history", l.id, "ghost", "history"),
  ].join("");
  const twins = possibleDuplicates(l, data.leads);
  const twinNote = twins.length
    ? `<div class="match-note" role="note">${icon("alert")}<div><strong>Possible duplicate</strong><p>${twins.length === 1 ? "Another client has" : twins.length + " other clients have"} the same phone number or email.</p><ul>${twins
        .slice(0, 3)
        .map(
          (t) =>
            `<li><div><strong>${h(t.name)}</strong><small>${h(t.stage)} · ${h(person(t.assigneeId)?.name || (t.private ? "Owner (private)" : "Unassigned"))} · ${h(t.source)}</small></div>${btn("Open", "open", t.id, "ghost")}</li>`,
        )
        .join("")}</ul></div></div>`
    : "";
  return `<section class="detail panel" tabindex="-1" aria-label="Client details"><div class="detail-head"><span class="avatar">${h(initials(l.name))}</span><div><h2>${h(l.name)}</h2><p class="muted">${h([l.phone, l.email].filter(Boolean).join(" · ") || l.source)}</p></div></div>${twinNote}${stepper(l)}<div class="detail-actions">${actions}</div><div class="detail-meta"><span><small>Plot interest</small>${h(labelPlot(l.plotId))}</span><span><small>Assigned to</small>${h(person(l.assigneeId)?.name || (l.private ? "Owner (private)" : "Unassigned"))}</span><span><small>Next step</small>${h(l.nextAction || "—")}</span><span><small>Due</small>${l.due ? badge(dueState(l.due) === "Upcoming" ? date(l.due) : dueState(l.due)) : "—"}</span><span><small>Source</small>${h(l.source)}</span>${l.interest ? `<span><small>Preferences</small>${h(l.interest)}</span>` : ""}</div><div><h3>Recent activity</h3><br>${timeline}</div></section>`;
}

export function followups() {
  const today = dayKey();
  const records = data.leads
    .filter((l) => l.nextAction && !["Lost", "Won"].includes(l.stage))
    .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  if (!records.length)
    return (
      '<section class="panel">' +
      empty("Logged next actions with a due date appear here.", "No open follow-ups") +
      "</section>"
    );
  const groups = new Map([
    ["Overdue", []],
    ["Today", []],
    ["Upcoming", []],
    ["Unscheduled", []],
  ]);
  for (const l of records)
    groups
      .get(
        !l.due
          ? "Unscheduled"
          : l.due < today
            ? "Overdue"
            : l.due === today
              ? "Today"
              : "Upcoming",
      )
      .push(l);
  return [...groups]
    .filter(([, items]) => items.length)
    .map(
      ([label, items]) =>
        '<section class="panel"><div class="section-head"><h2>' +
        label +
        "</h2><small>" +
        items.length +
        (items.length === 1 ? " follow-up" : " follow-ups") +
        "</small></div>" +
        table(
          ["Client", "Next action", "Due date", "Assigned to", ""],
          items.slice(0, visibleRows(label)).map((l) =>
            row([
              `<button class="name-button" data-op="open" data-id="${h(l.id)}">${h(l.name)}</button><small>${h(l.stage)}</small>`,
              h(l.nextAction),
              date(l.due),
              personCell(l.assigneeId),
              canWork(l) ? btn("Log update", "activity", l.id) : "",
            ]),
          ),
        ) +
        showMore(label, items.length) +
        "</section>",
    )
    .join("");
}

