/* Unified Customer 360° Workspace.
   Displays a customer's permanent Customer ID (RR-C-XXXX), separate Lead ID (RR-L-XXXX),
   all linked support tickets (RR-T-XXXX), chronological history, internal notes,
   duplicate review flags, and one-click prefilled ticket creation without losing context. */
import { safe as h } from "../lib/ui-model.mjs";
import { data, selected, selectedHistoryTicket, set } from "../core/state.mjs";
import { ticket } from "../core/state-selectors.mjs";
import { buildCustomerIndex, permanentTicketId } from "../lib/identity.mjs";
import { badge, date, moment } from "../lib/format.mjs";
import { btn, empty, row, summaryStrip, table } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";

function inlineTicketPreview(t) {
  if (!t) return "";
  const msgs = (data.ticketMessages || []).filter((m) => m.ticketId === t.id);
  return `<section class="panel c360-inline-ticket" aria-label="Historical ticket preview">
    <div class="section-head">
      <div>
        <span class="ticket-code-pill">${h(permanentTicketId(t))} · ${h(t.code)}</span>
        <h3>${h(t.subject)}</h3>
        <small class="muted">${h(t.category)} · ${h(t.priority)} · ${h(t.status)} · Assigned to ${h(t.assigneeName)}</small>
      </div>
      <div class="actions">
        ${btn("Open in Ticket Desk", "openTicket", t.id, true, "ticket")}
        ${btn("Close preview", "closeHistoryTicket", "", "ghost", "close")}
      </div>
    </div>
    <p class="c360-ticket-desc">${h(t.description || "No description recorded.")}</p>
    ${
      t.resolutionSummary
        ? `<div class="ticket-alert success">${icon("check")}<div><strong>Resolution Summary</strong><p>${h(t.resolutionSummary)}</p></div></div>`
        : ""
    }
    ${
      msgs.length
        ? `<ol class="timeline">${msgs
            .map(
              (m) =>
                `<li><div class="timeline-row"><strong>${h(m.authorName)} ${badge(m.kind === "internal_note" ? "Internal Note" : m.kind === "customer" ? "Customer" : "Support")}</strong><time>${h(moment(m.createdAt))}</time></div><p>${h(m.body)}</p></li>`,
            )
            .join("")}</ol>`
        : '<p class="muted">No messages recorded on this ticket yet.</p>'
    }
  </section>`;
}

export function customer360View(customerLeadId = "") {
  const index = buildCustomerIndex(data);
  const targetId = customerLeadId || selected || index.profiles[0]?.id || "";
  const profile = index.byLeadId.get(targetId) || index.profiles[0] || null;

  if (!profile) {
    return `<section class="panel">${empty(
      "Search by Customer ID (RR-C-0001), Ticket ID (RR-T-0001), name, email, or phone to inspect a Customer 360° profile.",
      "No customer selected",
      btn("Add customer", "create", "", true, "plus"),
    )}</section>`;
  }

  if (profile.id !== selected) set({ selected: profile.id });

  const duplicateBanner = profile.duplicateCandidates.length
    ? `<div class="banner" role="status">${icon("alert")}<div><strong>Potential duplicate customer record${profile.duplicateCandidates.length === 1 ? "" : "s"} flagged for review (${profile.duplicateCandidates.length})</strong><p>RiskRule never auto-merges customers by name alone. Verify email/phone or RiskRule User ID before consolidating: ${h(profile.duplicateCandidates.map((d) => `${d.name} (${d.email || d.phone || "no contact"})`).join(", "))}.</p></div></div>`
    : "";

  const previewTicket = selectedHistoryTicket ? ticket(selectedHistoryTicket) : null;
  const validPreview =
    previewTicket && profile.tickets.some((t) => t.id === previewTicket.id)
      ? previewTicket
      : null;

  const headerCard = `<section class="panel c360-header">
    <div class="c360-identity">
      <div class="c360-title-row">
        <h2>${h(profile.name)}</h2>
        <span class="mono-pill">${h(profile.customerId)}</span>
        ${badge(profile.isReturning ? "Returning Customer" : "New Customer")}
        ${badge(profile.stage)}
      </div>
      <p class="muted">Lead ID: <strong class="mono-code">${h(profile.leadId)}</strong> · RiskRule Account: <strong class="mono-code">${h(profile.riskRuleAccountId)}</strong> · Plan: <strong>${h(profile.planName)}</strong> · Broker: <strong>${h(profile.broker)}</strong></p>
      <div class="c360-meta-grid">
        <div><small>Email</small><strong>${h(profile.email || "—")}</strong></div>
        <div><small>Phone</small><strong>${h(profile.phone || "—")}</strong></div>
        <div><small>First Interaction</small><strong>${h(date(profile.firstInteraction) || "—")}</strong></div>
        <div><small>Most Recent</small><strong>${h(moment(profile.lastInteraction) || "—")}</strong></div>
        <div><small>Assigned Staff</small><strong>${h(profile.assignedStaff.map((s) => s.name).join(", ") || "Unassigned")}</strong></div>
      </div>
    </div>
    <div class="actions">
      ${btn("Back to Tickets", "supportTab", "tickets", "ghost", "arrow")}
      ${btn("New Ticket (Prefilled)", "newTicketForLead", profile.id, true, "ticket")}
      ${btn("Log Activity", "activity", profile.id, false, "log")}
      ${btn("Edit Profile", "edit", profile.id, "ghost", "edit")}
    </div>
  </section>`;

  const statsStrip = summaryStrip([
    ["Total Support Tickets", profile.totalTickets],
    ["Active Tickets", profile.activeTickets.length],
    ["Resolved Tickets", profile.resolvedTickets.length],
    ["Internal Notes", profile.internalNotes.length],
    ["Timeline Events", profile.timeline.length],
  ]);

  const ticketsPanel = `<section class="panel">
    <div class="section-head">
      <div>
        <h3>Support Tickets for ${h(profile.customerId)}</h3>
        <p class="muted">Click "Inspect" to preview any historical ticket inline without leaving this customer's 360° view.</p>
      </div>
      ${btn("Raise Ticket", "newTicketForLead", profile.id, false, "plus")}
    </div>
    ${
      profile.tickets.length
        ? table(
            ["Ticket ID", "Issue & Category", "Priority", "Status", "Assigned", "Created", ""],
            profile.tickets.map((t) =>
              row([
                `<span class="mono-code">${h(permanentTicketId(t))}</span><small>${h(t.code)}</small>`,
                `<strong>${h(t.subject)}</strong><small>${h(t.category)}${t.broker ? " · " + h(t.broker) : ""}</small>`,
                badge(t.priority),
                badge(t.status),
                h(t.assigneeName),
                h(date(t.createdAt)),
                `<div class="actions">${btn("Inspect", "previewHistoryTicket", t.id, false)}${btn("Desk", "openTicket", t.id, "ghost")}</div>`,
              ]),
            ),
          )
        : empty(
            "No support tickets raised for this customer yet.",
            "Clean support record",
            btn("Create First Ticket", "newTicketForLead", profile.id, true, "ticket"),
          )
    }
  </section>`;

  const timelinePanel = `<section class="panel">
    <div class="section-head">
      <h3>Chronological Customer History</h3>
      <small class="muted">${profile.timeline.length} recorded interactions</small>
    </div>
    ${
      profile.timeline.length
        ? `<ol class="timeline">${profile.timeline
            .slice(0, 30)
            .map(
              (ev) => `<li>
                <div class="timeline-row">
                  <strong>${badge(ev.kind === "ticket" ? "Ticket" : ev.kind === "note" ? "Internal Note" : ev.kind === "message" ? "Message" : "Activity")} ${h(ev.title)}</strong>
                  <time>${h(moment(ev.at))}</time>
                </div>
                ${ev.meta ? `<small class="muted">${h(ev.meta)}</small>` : ""}
                <p>${h(ev.detail.slice(0, 260))}</p>
              </li>`,
            )
            .join("")}</ol>`
        : empty("No interactions recorded yet.")
    }
  </section>`;

  const notesPanel = `<section class="panel">
    <div class="section-head"><h3>Shared Internal Support Notes</h3><small>${profile.internalNotes.length}</small></div>
    ${
      profile.internalNotes.length
        ? `<ol class="timeline">${profile.internalNotes
            .map(
              (n) =>
                `<li><div class="timeline-row"><strong>${h(n.authorName)}</strong><time>${h(moment(n.createdAt))}</time></div><p>${h(n.body)}</p></li>`,
            )
            .join("")}</ol>`
        : empty("Internal ticket notes shared with the support team appear here.", "No internal notes")
    }
  </section>`;

  return (
    duplicateBanner +
    headerCard +
    statsStrip +
    (validPreview ? inlineTicketPreview(validPreview) : "") +
    ticketsPanel +
    `<div class="emp-dashboard-grid">
      <div class="emp-col-main">${timelinePanel}</div>
      <div class="emp-col-side">${notesPanel}</div>
    </div>`
  );
}
