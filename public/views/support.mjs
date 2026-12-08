/* Consolidated Support & Customers Workspace:
   Tabs: Support Tickets | Customer Directory | Customer 360°
   Integrates Permanent Customer IDs (RR-C-XXXX), Permanent Ticket IDs (RR-T-XXXX),
   New vs Returning customer badges, lifecycle stepper, attachments, and Customer 360° drilldown. */
import { safe as h, paginate } from "../lib/ui-model.mjs";
import {
  data,
  pageIndex,
  selectedTicket,
  supportTab,
  ticketQuery,
  ticketStatus,
  ticketPriority,
  ticketCategory,
  ticketScope,
  ticketNoteMode,
  ticketDraft,
  selected,
  query,
  set,
} from "../core/state.mjs";
import { ticket } from "../core/state-selectors.mjs";
import {
  PAGE_SIZE,
  ticketCategories,
  ticketChannels,
  ticketLifecycleSteps,
  ticketPriorities,
  ticketStatusDisplay,
  ticketStatuses,
} from "../lib/constants.mjs";
import { buildCustomerIndex, permanentTicketId } from "../lib/identity.mjs";
import { badge, fileSize, moment } from "../lib/format.mjs";
import { btn, empty, opts, row, summaryStrip, table } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";
import { pager } from "./shared.mjs";
import { customer360View } from "./customer360.mjs";

export function filterTickets(list) {
  const needle = ticketQuery.trim().toLowerCase();
  const meId = data.me.id;
  const custIndex = buildCustomerIndex(data);
  return list.filter((t) => {
    if (ticketScope === "mine" && t.assigneeId !== meId) return false;
    if (ticketScope === "unassigned" && t.assigneeId) return false;
    if (
      ticketScope === "high" &&
      (!["High", "Urgent"].includes(t.priority) ||
        ["Resolved", "Closed"].includes(t.status))
    )
      return false;
    if (ticketScope === "resolved" && !["Resolved", "Closed"].includes(t.status))
      return false;
    if (ticketStatus && t.status !== ticketStatus) return false;
    if (ticketPriority && t.priority !== ticketPriority) return false;
    if (ticketCategory && t.category !== ticketCategory) return false;
    if (needle) {
      const cid = custIndex.ticketIdentity.get(t.id)?.customerId || "";
      const hay = [
        t.code,
        permanentTicketId(t),
        cid,
        String(t.ticketNumber),
        t.customerName,
        t.customerEmail,
        t.customerPhone,
        t.customerCode,
        t.subject,
        t.category,
        t.broker,
        t.assigneeName,
        t.description,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}

function ticketStepper(t) {
  const escalated = t.status === "Escalated";
  const idx = ticketLifecycleSteps.indexOf(t.status);
  return `<ol class="stepper${escalated ? " lost" : ""}" aria-label="Ticket lifecycle: ${h(ticketStatusDisplay[t.status] || t.status)}">${ticketLifecycleSteps
    .map((step, i) => {
      const cls = escalated
        ? i === 0 || i === 1
          ? "done"
          : i === 2
            ? "current"
            : ""
        : i < idx
          ? "done"
          : i === idx
            ? "current"
            : "";
      const label = escalated && i === 2 ? "Escalated" : ticketStatusDisplay[step] || step;
      return `<li class="${cls}" ${cls === "current" ? 'aria-current="step"' : ""}>${h(label)}</li>`;
    })
    .join("")}</ol>`;
}

function matchedKbForTicket(t) {
  const articles = data.kbArticles || [];
  const words = `${t.category} ${t.subject} ${t.broker} ${t.description}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  return articles
    .map((a) => {
      let score = a.category === t.category ? 12 : 0;
      const hay = `${a.title} ${a.tags} ${a.summary}`.toLowerCase();
      for (const w of words) if (hay.includes(w)) score += 2;
      return { article: a, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((x) => x.article);
}

function ticketDetailPanel(t, custIndex) {
  const messages = (data.ticketMessages || []).filter((m) => m.ticketId === t.id);
  const attachments = (data.ticketAttachments || []).filter((a) => a.ownerId === t.id);
  const relatedKb = matchedKbForTicket(t);
  const closed = t.status === "Closed";
  const resolved = t.status === "Resolved";
  const editable = t.canEdit !== false;
  const custProfile = custIndex.getTicketCustomer(t);
  const identity = custIndex.ticketIdentity.get(t.id) || {
    customerId: t.customerCode || "RR-C-0000",
    ticketId: permanentTicketId(t),
    leadId: t.leadId || "",
  };
  const pastTickets = (custProfile?.tickets || []).filter((pt) => pt.id !== t.id);

  const escalationBanner =
    t.status === "Escalated"
      ? `<div class="ticket-alert danger">${icon("escalate")}<div><strong>Escalated to ${h(t.escalatedToName || "Management")}</strong><p>${h(t.escalationReason || "Escalated for specialist review.")}</p></div></div>`
      : "";

  const resolutionBanner =
    t.resolutionSummary && ["Resolved", "Closed"].includes(t.status)
      ? `<div class="ticket-alert success">${icon("check")}<div><strong>Resolution summary${t.csatScore ? ` · CSAT ${t.csatScore}/5 ★` : ""}</strong><p>${h(t.resolutionSummary)}</p>${t.csatComment ? `<small>Customer feedback: ${h(t.csatComment)}</small>` : ""}</div></div>`
      : "";

  const actionButtons = [
    !t.assigneeId
      ? btn("Claim ticket", "claimTicket", t.id, true, "user")
      : editable
        ? btn("Reassign", "assignTicket", t.id, false, "user")
        : "",
    editable && !closed
      ? `<select id="quick-ticket-status" class="quick-status-select" data-ticket-id="${h(t.id)}" data-ticket-version="${t.version}" aria-label="Quick ticket status">${opts(
          ticketStatuses.map((s) => [s, ticketStatusDisplay[s] || s]),
          t.status,
        )}</select>`
      : "",
    editable && !closed
      ? btn("Update details", "editTicket", t.id, false, "edit")
      : editable && closed
        ? btn("Reopen", "reopenTicket", t.id, false, "history")
        : "",
    editable && !closed && !resolved
      ? btn("Resolve", "resolveTicket", t.id, true, "check")
      : editable && resolved
        ? btn("Close ticket", "closeTicket", t.id, true, "check")
        : "",
    editable && !closed && !resolved
      ? btn("Escalate", "escalateTicket", t.id, "danger", "escalate")
      : "",
    editable && (resolved || closed)
      ? btn(t.csatScore ? `CSAT ${t.csatScore}/5` : "Record CSAT", "csatTicket", t.id, false, "star")
      : "",
    btn("Ask AI", "askAboutTicket", t.id, "ghost", "sparkle"),
    identity.leadId ? btn("Customer 360°", "openCustomer360", identity.leadId, "ghost", "user") : "",
    btn("Create task", "taskForTicket", t.id, "ghost", "log"),
  ].join("");

  const historyStrip = pastTickets.length
    ? `<div class="past-tickets-strip">
        <strong>Previous Issues for ${h(identity.customerId)} (${pastTickets.length}):</strong>
        <div class="past-tickets-chips">${pastTickets
          .slice(0, 4)
          .map(
            (pt) =>
              `<button type="button" class="source-chip" data-op="selectTicket" data-id="${h(pt.id)}">${h(permanentTicketId(pt))} · ${h(pt.category)} (${h(pt.status)})</button>`,
          )
          .join("")}</div>
      </div>`
    : "";

  const attachmentsMarkup = `<div class="attachments-bar">
    <div class="attachments-head">
      <strong>${icon("paperclip")}Attachments (${attachments.length})</strong>
      ${
        editable
          ? `<label class="btn ghost file-upload-btn">${icon("plus")}Attach file<input type="file" accept=".png,.jpg,.jpeg,.webp,.pdf,.csv,.txt" data-upload-kind="ticket" data-upload-id="${h(t.id)}"></label>`
          : ""
      }
    </div>
    ${
      attachments.length
        ? `<div class="attachment-chips">${attachments
            .map(
              (a) =>
                `<a class="attachment-chip" href="/api/attachments/${encodeURIComponent(a.id)}" download="${h(a.filename)}">${icon("file")}<span>${h(a.filename)}</span><small>${h(fileSize(a.sizeBytes))}</small></a>`,
            )
            .join("")}</div>`
        : '<p class="muted">No screenshots or files attached yet (PNG, JPG, PDF, CSV up to 5 MB).</p>'
    }
  </div>`;

  const threadMarkup = messages.length
    ? `<ol class="ticket-thread">${messages
        .map((m) => {
          const isInternal = m.kind === "internal_note";
          const isSystem = m.kind === "system";
          const isCustomer = m.kind === "customer";
          if (isSystem) {
            return `<li class="thread-system">${icon("history")}<span><strong>${h(m.authorName)}</strong> · ${h(m.body)}</span><time>${h(moment(m.createdAt))}</time></li>`;
          }
          const deliveryPill =
            m.kind === "reply"
              ? m.deliveryStatus === "sent"
                ? badge("Sent")
                : m.deliveryStatus === "failed"
                  ? badge("Failed")
                  : '<span class="role-tag">Local log</span>'
              : "";
          return `<li class="thread-item ${isInternal ? "is-internal" : isCustomer ? "is-customer" : "is-reply"}"><div class="thread-head"><span class="thread-author">${isInternal ? icon("lock") : isCustomer ? icon("user") : icon("chat")}<strong>${h(m.authorName)}</strong><small>${h(m.authorRole)}${isInternal ? " · Private internal note" : " · " + m.channel}</small>${deliveryPill}</span><time>${h(moment(m.createdAt))}</time></div><p>${h(m.body)}</p></li>`;
        })
        .join("")}</ol>`
    : '<p class="muted">No communication recorded on this ticket yet.</p>';

  const kbMarkup = relatedKb.length
    ? `<div class="ticket-kb"><div class="section-head"><h3>Verified Company Knowledge Base</h3></div><div class="kb-mini-list">${relatedKb
        .map(
          (a) =>
            `<div class="kb-mini-card"><div><strong>${h(a.title)}</strong><small>${h(a.summary)}</small></div><div class="actions">${a.replyTemplate && editable ? btn("Insert reply", "insertKbReply", t.id + "|" + a.id, false, "copy") : ""}${btn("Read", "openKbArticle", a.id, "ghost", "book")}</div></div>`,
        )
        .join("")}</div></div>`
    : "";

  const composer =
    !closed && editable
      ? `<form class="ticket-composer" id="ticket-reply-form" data-ticket-id="${h(t.id)}"><div class="composer-tabs" role="group" aria-label="Reply type"><button type="button" data-op="ticketNoteMode" data-id="reply" aria-pressed="${ticketNoteMode === "reply"}">${icon("send")}Customer Reply</button><button type="button" data-op="ticketNoteMode" data-id="internal_note" aria-pressed="${ticketNoteMode === "internal_note"}">${icon("lock")}Internal Note</button><button type="button" data-op="ticketNoteMode" data-id="customer" aria-pressed="${ticketNoteMode === "customer"}">${icon("user")}Log Customer Reply</button></div><div class="composer-controls">${
          ticketNoteMode === "reply"
            ? `<label class="inline-field"><span>Channel</span><select name="channel">${opts(
                ticketChannels.map((c) => [c, c]),
                t.channel,
              )}</select></label><label class="inline-field"><span>After sending</span><select name="nextStatus">${opts(
                [
                  ["", "Keep / Move to In Progress"],
                  ["Waiting on Customer", "Set Waiting for Customer"],
                  ["In Progress", "Keep In Progress"],
                ],
                "",
              )}</select></label>`
            : ticketNoteMode === "customer"
              ? `<label class="inline-field"><span>Received via</span><select name="channel">${opts(
                  ticketChannels.map((c) => [c, c]),
                  t.channel,
                )}</select></label><span class="muted">Record an inbound phone, WhatsApp, or email update from ${h(t.customerName)}.</span>`
              : '<p class="internal-hint">' +
                icon("lock") +
                " Shared with RiskRule support staff only. Customers never see internal notes.</p>"
        }</div><textarea name="body" rows="3" required maxlength="4000" placeholder="${
          ticketNoteMode === "internal_note"
            ? "Add debugging notes, broker Client ID, or handoff context…"
            : ticketNoteMode === "customer"
              ? "Paste or summarize the inbound message received from " + t.customerName + "…"
              : "Write a clear, helpful reply to " + t.customerName + "…"
        }">${h(ticketDraft)}</textarea><div class="composer-foot"><span class="muted">${
          ticketNoteMode === "internal_note"
            ? "Logged privately to ticket activity history"
            : ticketNoteMode === "customer"
              ? "Logged as inbound customer message"
              : "Dispatches via " + h(t.channel) + " when configured and updates first-response SLA"
        }</span><button type="submit" class="btn primary">${icon("send")}${
          ticketNoteMode === "internal_note"
            ? "Save internal note"
            : ticketNoteMode === "customer"
              ? "Log customer reply"
              : "Send reply"
        }</button></div></form>`
      : !editable
        ? `<div class="ticket-closed-note">Assigned to ${h(t.assigneeName)}. Only the assigned agent, manager, or Owner can modify this ticket.</div>`
        : `<div class="ticket-closed-note">This ticket is closed. Reopen it to send additional replies or notes.</div>`;

  return `<section class="panel ticket-detail" tabindex="-1" aria-label="Ticket details">
    <div class="ticket-detail-head">
      <div>
        <div class="ticket-title-row">
          <span class="ticket-code-pill">${h(identity.ticketId)}</span>
          <span class="mono-code muted">${h(t.code)}</span>
          ${badge(custProfile?.isReturning ? "Returning Customer" : "New Customer")}
          ${badge(t.priority)}
          ${badge(ticketStatusDisplay[t.status] || t.status)}
          ${badge(t.slaState)}
        </div>
        <h2>${h(t.subject)}</h2>
        <p class="muted">${h(t.category)}${t.broker ? " · Broker: " + h(t.broker) : ""} · Raised ${h(moment(t.createdAt))}</p>
      </div>
    </div>
    ${escalationBanner}
    ${resolutionBanner}
    ${ticketStepper(t)}
    <div class="detail-actions">${actionButtons}</div>
    <div class="detail-meta ticket-meta">
      <span><small>Customer · Permanent ID</small>${
        identity.leadId
          ? `<button type="button" class="name-button" data-op="openCustomer360" data-id="${h(identity.leadId)}">${h(t.customerName)}</button>`
          : h(t.customerName)
      } <em class="mono-code">${h(identity.customerId)}</em></span>
      <span><small>Contact</small>${h([t.customerEmail, t.customerPhone].filter(Boolean).join(" · ") || "—")}</span>
      <span><small>Assigned to</small>${h(t.assigneeName)}</span>
      <span><small>Channel</small>${h(t.channel)}</span>
      <span><small>SLA Target</small>${h(moment(t.slaDueAt))}</span>
      <span><small>First Response</small>${h(t.firstResponseAt ? moment(t.firstResponseAt) : "Awaiting reply")}</span>
    </div>
    ${historyStrip}
    ${attachmentsMarkup}
    ${kbMarkup}
    <div class="ticket-thread-section">
      <div class="section-head"><h3>Activity &amp; Communication History</h3><small>${messages.length} ${messages.length === 1 ? "entry" : "entries"}</small></div>
      ${threadMarkup}
    </div>
    ${composer}
  </section>`;
}

export function supportTicketsView() {
  const all = data.tickets || [];
  const custIndex = buildCustomerIndex(data);
  const openCount = all.filter((t) => ["Open", "Assigned"].includes(t.status)).length;
  const mineCount = all.filter(
    (t) => t.assigneeId === data.me.id && !["Resolved", "Closed"].includes(t.status),
  ).length;
  const highCount = all.filter(
    (t) => ["High", "Urgent"].includes(t.priority) && !["Resolved", "Closed"].includes(t.status),
  ).length;
  const resolvedCount = all.filter((t) => ["Resolved", "Closed"].includes(t.status)).length;

  const filtered = filterTickets(all);
  const activeId = filtered.some((t) => t.id === selectedTicket)
    ? selectedTicket
    : filtered[0]?.id || "";
  if (activeId !== selectedTicket) set({ selectedTicket: activeId });

  const scopes = [
    ["all", `All (${all.length})`],
    ["mine", `Assigned to me (${mineCount})`],
    ["unassigned", `Unassigned (${all.filter((t) => !t.assigneeId && !["Resolved", "Closed"].includes(t.status)).length})`],
    ["high", `High & Urgent (${highCount})`],
    ["resolved", `Resolved & Closed (${resolvedCount})`],
  ];

  const scopeTabs = `<div class="pill-tabs" role="group" aria-label="Ticket queue filter">${scopes
    .map(
      ([id, label]) =>
        `<button type="button" data-op="ticketScope" data-id="${id}" aria-pressed="${ticketScope === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;

  const toolbar = `<div class="toolbar">
    <label class="search-box">${icon("search")}<input id="ticket-search" type="search" placeholder="Search RR-T-0001, RR-C-0001, #001, customer, email, broker…" aria-label="Search support tickets" value="${h(ticketQuery)}"></label>
    <select id="ticket-status-filter" aria-label="Filter by status">${opts(
      ticketStatuses.map((s) => [s, ticketStatusDisplay[s] || s]),
      ticketStatus,
      "All statuses",
    )}</select>
    <select id="ticket-priority-filter" aria-label="Filter by priority">${opts(
      ticketPriorities.map((p) => [p, p]),
      ticketPriority,
      "All priorities",
    )}</select>
    <select id="ticket-category-filter" aria-label="Filter by category">${opts(
      ticketCategories.map((c) => [c, c]),
      ticketCategory,
      "All categories",
    )}</select>
  </div>`;

  const rows = filtered.map((t) => {
    const cust = custIndex.getTicketCustomer(t);
    const cid = custIndex.ticketIdentity.get(t.id)?.customerId || "";
    const ownerLabel = t.assigneeId ? h(t.assigneeName) : "Unassigned";
    return `<tr class="${t.id === activeId ? "selected" : ""}" data-op="selectTicket" data-id="${h(t.id)}">
      <td class="nowrap-cell"><button type="button" class="name-button mono-code" data-op="selectTicket" data-id="${h(t.id)}">${h(permanentTicketId(t))}</button><small>${h(t.code)} · ${h(t.category)}</small></td>
      <td><strong>${h(t.customerName)}</strong> <span class="mono-code muted">${h(cid)}</span><small>${h(t.subject)} · ${cust?.isReturning ? "Returning" : "New"}</small></td>
      <td>${badge(t.priority)}</td>
      <td>${badge(ticketStatusDisplay[t.status] || t.status)}<small>${ownerLabel} · ${h(t.slaState)}</small></td>
    </tr>`;
  });

  const hasActiveFilter = Boolean(
    ticketScope !== "all" || ticketQuery.trim() || ticketStatus || ticketPriority || ticketCategory,
  );

  const listPanel = `<section class="panel ticket-list-panel">
    ${all.length ? scopeTabs + toolbar : ""}
    ${
      rows.length
        ? table(["Ticket", "Customer & Issue", "Priority", "Status & Owner"], rows)
        : !all.length
          ? empty(
              "Customer support tickets submitted from riskrule.in or raised by your team appear here.",
              "No support tickets yet",
              btn("Raise first ticket", "newTicket", "", true, "plus"),
              "ticket",
            )
          : empty(
              hasActiveFilter
                ? "No tickets match the current search or filter criteria."
                : "There are no tickets in this view.",
              "No matching tickets",
              hasActiveFilter
                ? `<div class="actions">${btn("Clear filters", "clearTicketFilters", "", false)}${btn("Raise ticket", "newTicket", "", true, "plus")}</div>`
                : btn("Raise ticket", "newTicket", "", true, "plus"),
              "search",
            )
    }
  </section>`;

  const activeTicket = activeId ? ticket(activeId) : null;

  return (
    summaryStrip([
      ["New / Open", openCount],
      ["Assigned to me", mineCount],
      ["High & Urgent active", highCount],
      ["Resolved & Closed", resolvedCount],
    ]) +
    `<div class="support-layout">${listPanel}${activeTicket ? ticketDetailPanel(activeTicket, custIndex) : ""}</div>`
  );
}

export function customersView() {
  const index = buildCustomerIndex(data);
  const list = index.search(query);
  const page = paginate(list, pageIndex, PAGE_SIZE);
  const activeId = list.some((p) => p.id === selected)
    ? selected
    : page.items[0]?.id || "";
  if (activeId !== selected || page.index !== pageIndex) {
    set({ selected: activeId, pageIndex: page.index });
  }

  const toolbar = `<div class="toolbar">
    <label class="search-box">${icon("search")}<input id="search" type="search" placeholder="Search Customer ID (RR-C-0001), Ticket ID (RR-T-0001), name, email, phone…" aria-label="Search customers" value="${h(query)}"></label>
  </div>`;

  const rows = page.items.map((p) => {
    const dupBadge = p.duplicateCandidates.length ? ` ${badge("Review Duplicate")}` : "";
    return `<tr class="${p.id === activeId ? "selected" : ""}">
      <td><button type="button" class="name-button" data-op="openCustomer360" data-id="${h(p.id)}">${h(p.name)}</button><small class="mono-code">${h(p.customerId)} · ${h(p.leadId)}${p.email ? " · " + h(p.email) : ""}</small>${dupBadge}</td>
      <td>${h(p.planName)}<small>${h(p.broker)}</small></td>
      <td>${p.activeTickets.length ? badge(p.activeTickets.length + " active") : ""} <small>${p.totalTickets} total (${p.resolvedTickets.length} resolved)</small></td>
      <td>${badge(p.isReturning ? "Returning" : "New")}</td>
      <td><div class="actions">${btn("Customer 360°", "openCustomer360", p.id, true)}${btn("New Ticket", "newTicketForLead", p.id, "ghost", "ticket")}</div></td>
    </tr>`;
  });

  const totalProfiles = index.profiles.length;
  const start = list.length ? page.index * PAGE_SIZE + 1 : 0;
  return `<section class="panel client-register">${totalProfiles ? toolbar : ""}${
    rows.length
      ? table(["Customer & Permanent ID", "Plan & Broker", "Support Tickets", "Type", ""], rows)
      : !totalProfiles
        ? empty(
            "Add your first customer record or wait for riskrule.in enquiries to populate the directory.",
            "No customers recorded yet",
            btn("Add customer", "create", "", true, "plus"),
            "clients",
          )
        : empty(
            "Try searching by Customer ID (RR-C-0001), Ticket ID, name, email, or phone.",
            "No customers match your search",
            `<div class="actions">${btn("Clear search", "clearCustomerSearch", "", false)}${btn("Add customer", "create", "", true, "plus")}</div>`,
            "search",
          )
  }<div class="table-footer"><span>${list.length ? `Showing ${start}–${start + page.items.length - 1} of ${list.length} customers` : ""}</span>${pager(list.length)}</div></section>`;
}

export function supportWorkspaceView() {
  const openCount = (data.tickets || []).filter((t) => !["Resolved", "Closed"].includes(t.status)).length;
  const custCount = (data.leads || []).filter((l) => !l.archivedAt).length;
  const tabs = `<div class="workspace-tabs" role="tablist" aria-label="Support and Customers sections">${[
    ["tickets", `Support Tickets (${openCount} open)`],
    ["customers", `Customer Directory (${custCount})`],
    ["customer360", "Customer 360° Profile"],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" role="tab" data-op="supportTab" data-id="${id}" aria-selected="${supportTab === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;

  const body =
    supportTab === "customers"
      ? customersView()
      : supportTab === "customer360"
        ? customer360View()
        : supportTicketsView();

  return tabs + body;
}
