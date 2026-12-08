/* Permanent Customer Identity, Ticket Identity & Customer 360° helpers.
   Pure module (lib layer): preserves existing database IDs without destructive renumbering
   while presenting consistent RR-C-XXXX (Customer), RR-T-XXXX (Ticket), and RR-L-XXXX (Lead) IDs. */

const pad4 = (n) => String(Math.max(1, Number(n) || 1)).padStart(4, "0");

function stableHashNumber(input) {
  const s = String(input || "");
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) % 9000;
  return hash + 1000;
}

export function permanentCustomerId(leadObj, indexHint = 0) {
  if (!leadObj) return "RR-C-0000";
  const raw = String(leadObj.customerCode || "").trim();
  const rrMatch = raw.match(/^RR-C-(\d+)$/i);
  if (rrMatch) return `RR-C-${pad4(rrMatch[1])}`;
  const digits = raw.match(/(\d+)/);
  if (digits) return `RR-C-${pad4(digits[1])}`;
  if (indexHint > 0) return `RR-C-${pad4(indexHint)}`;
  return `RR-C-${pad4(stableHashNumber(leadObj.id || leadObj.email || leadObj.phone || leadObj.name))}`;
}

export function permanentTicketId(ticketObj) {
  if (!ticketObj) return "RR-T-0000";
  if (ticketObj.ticketNumber) return `RR-T-${pad4(ticketObj.ticketNumber)}`;
  const digits = String(ticketObj.code || "").match(/(\d+)/);
  if (digits) return `RR-T-${pad4(digits[1])}`;
  return `RR-T-${pad4(stableHashNumber(ticketObj.id))}`;
}

export function permanentLeadId(leadObj, indexHint = 0) {
  if (!leadObj) return "RR-L-0000";
  const digits = String(leadObj.customerCode || "").match(/(\d+)/);
  if (digits) return `RR-L-${pad4(digits[1])}`;
  if (indexHint > 0) return `RR-L-${pad4(indexHint)}`;
  return `RR-L-${pad4(stableHashNumber("L:" + (leadObj.id || leadObj.name)))}`;
}

/* Build an indexed lookup of customers from leads + tickets without auto-merging solely by name.
   Matching priority: explicit leadId -> customerCode -> verified email -> normalized phone. */
const normEmail = (v) => String(v || "").trim().toLowerCase();
const normPhone = (v) => String(v || "").replace(/\D+/g, "").slice(-10);

export function buildCustomerIndex(data) {
  const leads = data?.leads || [];
  const tickets = data?.tickets || [];
  const activities = data?.activities || [];
  const ticketMessages = data?.ticketMessages || [];
  const plots = data?.plots || [];
  const users = data?.teamDirectory || data?.users || [];

  const sortedLeads = leads
    .slice()
    .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));

  const codeByLeadId = new Map();
  const leadIdByEmail = new Map();
  const leadIdByPhone = new Map();
  const nameGroups = new Map();

  sortedLeads.forEach((l, i) => {
    const cid = permanentCustomerId(l, i + 1);
    codeByLeadId.set(l.id, cid);
    const em = normEmail(l.email);
    const ph = normPhone(l.phone);
    if (em && !leadIdByEmail.has(em)) leadIdByEmail.set(em, l.id);
    if (ph && ph.length >= 7 && !leadIdByPhone.has(ph)) leadIdByPhone.set(ph, l.id);
    const nm = String(l.name || "").trim().toLowerCase();
    if (nm) {
      const list = nameGroups.get(nm) || [];
      list.push(l.id);
      nameGroups.set(nm, list);
    }
  });

  const resolveLeadForTicket = (t) => {
    if (t.leadId && codeByLeadId.has(t.leadId)) return t.leadId;
    const em = normEmail(t.customerEmail);
    if (em && leadIdByEmail.has(em)) return leadIdByEmail.get(em);
    const ph = normPhone(t.customerPhone);
    if (ph && leadIdByPhone.has(ph)) return leadIdByPhone.get(ph);
    return "";
  };

  const ticketsByLead = new Map();
  const ticketIdentity = new Map();
  for (const t of tickets) {
    const lid = resolveLeadForTicket(t);
    const cid = lid
      ? codeByLeadId.get(lid)
      : t.customerCode
        ? permanentCustomerId({ customerCode: t.customerCode, id: t.id })
        : `RR-C-${pad4(stableHashNumber(t.customerEmail || t.customerPhone || t.id))}`;
    ticketIdentity.set(t.id, {
      customerId: cid,
      ticketId: permanentTicketId(t),
      leadId: lid,
    });
    if (lid) {
      const arr = ticketsByLead.get(lid) || [];
      arr.push(t);
      ticketsByLead.set(lid, arr);
    }
  }

  const profiles = sortedLeads.map((l, idx) => {
    const cid = codeByLeadId.get(l.id);
    const lid = permanentLeadId(l, idx + 1);
    const custTickets = (ticketsByLead.get(l.id) || [])
      .slice()
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    const custActs = activities
      .filter((a) => a.leadId === l.id)
      .slice()
      .sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
    const ticketIds = new Set(custTickets.map((t) => t.id));
    const custMsgs = ticketMessages
      .filter((m) => ticketIds.has(m.ticketId))
      .slice()
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

    const activeTickets = custTickets.filter((t) => !["Resolved", "Closed"].includes(t.status));
    const resolvedTickets = custTickets.filter((t) => ["Resolved", "Closed"].includes(t.status));
    const plan = plots.find((p) => p.id === l.plotId);

    const assigneeIds = new Set(
      [l.assigneeId, ...custTickets.map((t) => t.assigneeId)].filter(Boolean),
    );
    const assignedStaff = [...assigneeIds]
      .map((id) => users.find((u) => u.id === id))
      .filter(Boolean);

    const timestamps = [
      l.createdAt,
      ...custTickets.map((t) => t.createdAt),
      ...custTickets.map((t) => t.updatedAt),
      ...custActs.map((a) => a.at),
      ...custMsgs.map((m) => m.createdAt),
    ]
      .filter(Boolean)
      .sort();

    // Potential duplicate detection: same verified email, same phone, or same name (flagged only, never merged)
    const em = normEmail(l.email);
    const ph = normPhone(l.phone);
    const nm = String(l.name || "").trim().toLowerCase();
    const duplicateCandidates = sortedLeads.filter((other) => {
      if (other.id === l.id || other.archivedAt) return false;
      if (em && normEmail(other.email) === em) return true;
      if (ph && ph.length >= 7 && normPhone(other.phone) === ph) return true;
      if (nm && String(other.name || "").trim().toLowerCase() === nm) return true;
      return false;
    });

    const timeline = [
      ...custTickets.map((t) => ({
        at: t.createdAt,
        kind: "ticket",
        title: `${permanentTicketId(t)} (${t.code}) · ${t.subject}`,
        meta: `${t.category} · ${t.status} · ${t.priority}`,
        detail: t.description || "",
        ticketId: t.id,
      })),
      ...custMsgs.map((m) => ({
        at: m.createdAt,
        kind: m.kind === "internal_note" ? "note" : "message",
        title: `${m.authorName} (${m.kind === "internal_note" ? "Internal Note" : m.kind === "customer" ? "Customer Reply" : "Support Reply"})`,
        meta: m.channel || "",
        detail: m.body || "",
        ticketId: m.ticketId,
      })),
      ...custActs.map((a) => ({
        at: a.at,
        kind: "activity",
        title: a.type || "Activity",
        meta: users.find((u) => u.id === a.actorId)?.name || "",
        detail: a.note || "",
        ticketId: "",
      })),
    ].sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));

    const broker =
      l.broker ||
      custTickets.find((t) => t.broker)?.broker ||
      (l.interest && /dhan|angel|zerodha|fyers|delta|upstox|icici/i.test(l.interest)
        ? l.interest.match(/dhan|angel one|zerodha|fyers|delta exchange|upstox|icici/i)?.[0]
        : "") ||
      "Not linked";

    return {
      lead: l,
      id: l.id,
      customerId: cid,
      leadId: lid,
      riskRuleAccountId: l.sourceId || l.customerCode || cid,
      name: l.name,
      email: l.email || "",
      phone: l.phone || "",
      broker,
      segment: l.segment || l.interest || "General Trader",
      planName: plan?.name || "Free / Trial",
      planCode: plan?.code || "",
      stage: l.stage,
      isReturning: custTickets.length > 1 || custActs.length > 0,
      firstInteraction: timestamps[0] || l.createdAt || "",
      lastInteraction: timestamps[timestamps.length - 1] || l.createdAt || "",
      totalTickets: custTickets.length,
      activeTickets,
      resolvedTickets,
      tickets: custTickets,
      activities: custActs,
      messages: custMsgs,
      internalNotes: custMsgs.filter((m) => m.kind === "internal_note"),
      assignedStaff,
      duplicateCandidates,
      timeline,
    };
  });

  const byLeadId = new Map(profiles.map((p) => [p.id, p]));
  const byCustomerId = new Map(profiles.map((p) => [p.customerId.toUpperCase(), p]));

  return {
    profiles,
    byLeadId,
    byCustomerId,
    ticketIdentity,
    getTicketCustomer(t) {
      const info = ticketIdentity.get(t?.id);
      if (info?.leadId && byLeadId.has(info.leadId)) return byLeadId.get(info.leadId);
      return null;
    },
    search(rawQuery) {
      const q = String(rawQuery || "").trim().toLowerCase();
      if (!q) return profiles;
      return profiles.filter((p) => {
        const hay = [
          p.customerId,
          p.leadId,
          p.riskRuleAccountId,
          p.name,
          p.email,
          p.phone,
          p.broker,
          p.planName,
          ...p.tickets.flatMap((t) => [t.code, permanentTicketId(t), t.subject]),
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    },
  };
}
