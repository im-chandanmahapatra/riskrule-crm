import { randomUUID, createHmac, timingSafeEqual } from "node:crypto";
import {
  now,
  today,
  fail,
  requireAccess,
  str,
  required,
  email,
  checkVersion,
} from "./validation.mjs";
import { dispatchCustomerReply } from "./lib/comms.mjs";
import { ensureCustomer } from "./customers.mjs";

export const TICKET_CATEGORIES = [
  "Broker Synchronization",
  "Billing & Subscriptions",
  "Order & Trade Import",
  "Risk Rules & Alerts",
  "Lunar AI & Flow",
  "Account & Login",
  "General Support",
];

export const TICKET_PRIORITIES = ["Low", "Medium", "High", "Urgent"];

export const TICKET_STATUSES = [
  "Open",
  "Assigned",
  "In Progress",
  "Waiting on Customer",
  "Escalated",
  "Resolved",
  "Closed",
];

export const TICKET_CHANNELS = [
  "In-App Support",
  "Email",
  "WhatsApp",
  "Phone",
];

export const DEFAULT_SLA_HOURS = {
  Urgent: 2,
  High: 4,
  Medium: 12,
  Low: 24,
};

export function ticketCode(num) {
  return "#" + String(num).padStart(3, "0");
}

export function slaDueFrom(isoStart, priority, customHours = null) {
  const hours =
    (customHours && Number(customHours[priority])) ||
    DEFAULT_SLA_HOURS[priority] ||
    12;
  return new Date(Date.parse(isoStart) + hours * 3600 * 1000).toISOString();
}

export async function nextTicketNumber(q) {
  const [row] = await q(
    "SELECT COALESCE(MAX(ticket_number), 0) AS max_num FROM support_tickets",
  );
  return Number(row?.maxNum || 0) + 1;
}

export async function nextCustomerCode(q) {
  const rows = await q(
    "SELECT customer_code FROM leads WHERE customer_code LIKE 'RR-C-%' ORDER BY LENGTH(customer_code) DESC, customer_code DESC LIMIT 20",
  );
  let max = 1000;
  for (const r of rows) {
    const match = String(r.customerCode || "").match(/(\d+)$/);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return "RR-C-" + (max + 1);
}

export function ticketVisible(me, t, users) {
  if (me.role === "Owner") return true;
  if (
    t.assigneeId === me.id ||
    t.createdBy === me.id ||
    t.escalatedTo === me.id
  )
    return true;
  if (!t.assigneeId) return true;
  if (me.role === "Manager") {
    return users.some((u) => u.id === t.assigneeId && u.team === me.team);
  }
  if (me.role === "Employee") {
    return users.some((u) => u.id === t.assigneeId && u.team === me.team);
  }
  return me.role === "HR";
}

/* Hardened RBAC (P1-04):
   - Owner can always edit.
   - Manager can edit tickets in their team, unassigned tickets, or escalated to them.
   - Employee can edit tickets assigned to them, escalated to them, or claim unassigned tickets.
   - Non-assignee employees CANNOT mutate another employee's assigned ticket (403). */
export function canEditTicket(me, t, users) {
  if (me.role === "Owner") return true;
  if (t.assigneeId === me.id || t.escalatedTo === me.id) return true;
  if (!t.assigneeId && ["Employee", "Manager"].includes(me.role)) return true;
  if (me.role === "Manager") {
    return users.some((u) => u.id === t.assigneeId && u.team === me.team);
  }
  return false;
}

export function verifySupportWebhook(bytes, signature, secret) {
  if (!secret) fail("Support webhook is not configured.", 404);
  const sig = String(signature || "");
  if (!sig.startsWith("sha256=")) fail("Invalid webhook signature.", 401);
  const expected =
    "sha256=" + createHmac("sha256", secret).update(bytes).digest("hex");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    fail("Invalid webhook signature.", 401);
}

export async function createSupportTicketRecord(q, input, actor = null) {
  const customerName = required(input.customerName, "Customer name");
  const subject = required(input.subject, "Subject");
  const description = required(input.description, "Description");
  const category = TICKET_CATEGORIES.includes(input.category)
    ? input.category
    : "General Support";
  const priority = TICKET_PRIORITIES.includes(input.priority)
    ? input.priority
    : "Medium";
  const channel = TICKET_CHANNELS.includes(input.channel)
    ? input.channel
    : "In-App Support";
  const broker = str(input.broker, 120);
  const ts = now();
  let leadId = input.leadId || null;
  let customerEmail = email(input.customerEmail || "");
  let customerPhone = str(input.customerPhone || "", 60);
  let customerCode = str(input.customerCode || "", 40);

  if (leadId) {
    const [lead] = await q("SELECT * FROM leads WHERE id=?", leadId);
    if (!lead) fail("Selected customer record was not found.", 404);
    customerEmail = customerEmail || lead.email || "";
    customerPhone = customerPhone || lead.phone || "";
    customerCode = customerCode || lead.customerCode || "";
    if (!customerCode) {
      customerCode = await nextCustomerCode(q);
      await q(
        "UPDATE leads SET customer_code=? WHERE id=?",
        customerCode,
        lead.id,
      );
    }
  } else if (customerEmail || customerPhone) {
    const matches = await q(
      "SELECT * FROM leads WHERE (email<>'' AND LOWER(email)=LOWER(?)) OR (phone<>'' AND phone=?) LIMIT 1",
      customerEmail,
      customerPhone,
    );
    if (matches.length) {
      leadId = matches[0].id;
      customerCode = matches[0].customerCode || "";
      if (!customerCode) {
        customerCode = await nextCustomerCode(q);
        await q(
          "UPDATE leads SET customer_code=? WHERE id=?",
          customerCode,
          leadId,
        );
      }
    } else {
      leadId = randomUUID();
      customerCode = await nextCustomerCode(q);
      await q(
        "INSERT INTO leads(id,name,email,phone,source,source_id,private,assignee_id,plot_id,stage,next_action,due,interest,message,created_at,customer_code) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        leadId,
        customerName,
        customerEmail,
        customerPhone,
        channel === "WhatsApp" ? "WhatsApp" : "riskrule.in",
        null,
        0,
        input.assigneeId || null,
        null,
        "Contacted",
        "Resolve ticket: " + subject.slice(0, 140),
        today(),
        broker ? "Broker: " + broker : "",
        description.slice(0, 4000),
        ts,
        customerCode,
      );
    }
  }

  const customer = await ensureCustomer(q, {
    name: customerName,
    email: customerEmail,
    phone: customerPhone,
    broker,
    customerCode,
    riskruleUserId: input.riskruleUserId || "",
  });
  customerCode = customer.customerCode;
  if (leadId) {
    await q(
      "UPDATE leads SET customer_id=?, customer_code=COALESCE(customer_code, ?) WHERE id=?",
      customer.id,
      customerCode,
      leadId,
    );
  }

  const num = await nextTicketNumber(q);
  const id = randomUUID();
  const assigneeId = input.assigneeId || null;
  const initialStatus = TICKET_STATUSES.includes(input.status)
    ? input.status
    : "Open";
  const slaDueAt = slaDueFrom(ts, priority);

  await q(
    "INSERT INTO support_tickets(id,ticket_number,lead_id,customer_id,customer_name,customer_email,customer_phone,customer_code,subject,category,description,priority,status,channel,broker,assignee_id,created_by,escalated_to,escalation_reason,resolution_summary,sla_due_at,first_response_at,resolved_at,closed_at,version,created_at,updated_at,last_edited_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,
    num,
    leadId,
    customer.id,
    customerName,
    customerEmail,
    customerPhone,
    customerCode,
    subject,
    category,
    description,
    priority,
    initialStatus,
    channel,
    broker,
    assigneeId,
    actor?.id || null,
    null,
    "",
    "",
    slaDueAt,
    null,
    initialStatus === "Resolved" || initialStatus === "Closed" ? ts : null,
    initialStatus === "Closed" ? ts : null,
    1,
    ts,
    ts,
    actor?.id || null,
  );

  await q(
    "INSERT INTO ticket_messages(id,ticket_id,author_id,author_name,author_role,kind,channel,body,created_at,delivery_status,delivery_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    randomUUID(),
    id,
    null,
    customerName,
    "Customer",
    "customer",
    channel,
    description,
    ts,
    "received",
    "",
  );

  await q(
    "INSERT INTO ticket_messages(id,ticket_id,author_id,author_name,author_role,kind,channel,body,created_at,delivery_status,delivery_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    randomUUID(),
    id,
    actor?.id || null,
    actor?.name || "RiskRule Support Intake",
    actor?.role || "System",
    "system",
    channel,
    `Ticket ${ticketCode(num)} raised (${category} · ${priority} priority)${assigneeId ? " and assigned" : ""}.`,
    ts,
    "logged_local",
    "",
  );

  return { id, ticketNumber: num, code: ticketCode(num), leadId };
}

export async function ticketsState(q, me, users, tasks) {
  const userById = new Map(users.map((u) => [u.id, u]));
  const rawTickets = await q(
    "SELECT * FROM support_tickets ORDER BY CASE status WHEN 'Open' THEN 0 WHEN 'Assigned' THEN 1 WHEN 'Escalated' THEN 2 WHEN 'In Progress' THEN 3 WHEN 'Waiting on Customer' THEN 4 WHEN 'Resolved' THEN 5 ELSE 6 END, CASE priority WHEN 'Urgent' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END, updated_at DESC",
  );
  const visibleTickets = rawTickets.filter((t) => ticketVisible(me, t, users));
  const ticketIds = new Set(visibleTickets.map((t) => t.id));

  let allTicketMessages = [];
  let ticketAttachments = [];
  if (visibleTickets.length) {
    const scopedList = me.role !== "Owner" && visibleTickets.length <= 200 ? visibleTickets.map((t) => t.id) : null;
    const ph = scopedList ? scopedList.map(() => "?").join(",") : "";
    const [rawMessages, rawAttachments] = await Promise.all([
      scopedList
        ? q(`SELECT * FROM ticket_messages WHERE ticket_id IN (${ph}) ORDER BY created_at ASC`, ...scopedList)
        : q("SELECT * FROM ticket_messages ORDER BY created_at ASC"),
      scopedList
        ? q(`SELECT * FROM attachments WHERE owner_kind='ticket' AND owner_id IN (${ph}) ORDER BY created_at DESC`, ...scopedList)
        : q("SELECT * FROM attachments WHERE owner_kind='ticket' ORDER BY created_at DESC"),
    ]);
    allTicketMessages = scopedList ? rawMessages : rawMessages.filter((m) => ticketIds.has(m.ticketId));
    ticketAttachments = scopedList ? rawAttachments : rawAttachments.filter((a) => ticketIds.has(a.ownerId));
  }

  const msgCountByTicket = new Map();
  for (const m of allTicketMessages) {
    msgCountByTicket.set(m.ticketId, (msgCountByTicket.get(m.ticketId) || 0) + 1);
  }
  const attCountByTicket = new Map();
  for (const a of ticketAttachments) {
    attCountByTicket.set(a.ownerId, (attCountByTicket.get(a.ownerId) || 0) + 1);
  }

  const nowMs = Date.now();
  const tickets = visibleTickets.map((t) => {
    const active = !["Resolved", "Closed"].includes(t.status);
    const dueMs = Date.parse(t.slaDueAt);
    const slaState = !active
      ? t.resolvedAt && Date.parse(t.resolvedAt) <= dueMs
        ? "Met"
        : "Completed"
      : nowMs > dueMs
        ? "Breached"
        : dueMs - nowMs <= 60 * 60 * 1000
          ? "At risk"
          : "On track";
    return {
      ...t,
      code: ticketCode(t.ticketNumber),
      assigneeName: userById.get(t.assigneeId)?.name || "Unassigned",
      escalatedToName: userById.get(t.escalatedTo)?.name || "",
      createdByName: userById.get(t.createdBy)?.name || "Customer Portal",
      messageCount: msgCountByTicket.get(t.id) || 0,
      attachmentCount: attCountByTicket.get(t.id) || 0,
      canEdit: canEditTicket(me, t, users),
      slaState,
    };
  });

  // Compute rich Employee Performance (including FRT & CSAT)
  const myTickets = tickets.filter((t) => t.assigneeId === me.id);
  const performance = computePerformanceMetrics(myTickets, tasks, me.id);

  return {
    tickets,
    ticketMessages: allTicketMessages,
    ticketAttachments,
    performance,
  };
}

export function computePerformanceMetrics(scopedTickets, tasks, userId) {
  const resolved = scopedTickets.filter((t) =>
    ["Resolved", "Closed"].includes(t.status),
  );
  const resolutionMinutes = resolved
    .filter((t) => t.resolvedAt)
    .map((t) =>
      Math.max(
        1,
        Math.round((Date.parse(t.resolvedAt) - Date.parse(t.createdAt)) / 60000),
      ),
    );
  const avgResolutionMinutes = resolutionMinutes.length
    ? Math.round(
        resolutionMinutes.reduce((s, n) => s + n, 0) / resolutionMinutes.length,
      )
    : 0;
  const frtMinutes = scopedTickets
    .filter((t) => t.firstResponseAt)
    .map((t) =>
      Math.max(
        1,
        Math.round(
          (Date.parse(t.firstResponseAt) - Date.parse(t.createdAt)) / 60000,
        ),
      ),
    );
  const avgFirstResponseMinutes = frtMinutes.length
    ? Math.round(frtMinutes.reduce((s, n) => s + n, 0) / frtMinutes.length)
    : 0;
  const csatScores = scopedTickets
    .map((t) => Number(t.csatScore))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
  const avgCsat = csatScores.length
    ? Math.round((csatScores.reduce((s, n) => s + n, 0) / csatScores.length) * 10) /
      10
    : 0;
  const slaMetCount = resolved.filter(
    (t) => t.resolvedAt && Date.parse(t.resolvedAt) <= Date.parse(t.slaDueAt),
  ).length;
  const slaCompliance = resolved.length
    ? Math.round((slaMetCount * 100) / resolved.length)
    : 100;
  const byCategoryMap = new Map();
  for (const t of scopedTickets) {
    const entry = byCategoryMap.get(t.category) || {
      category: t.category,
      total: 0,
      resolved: 0,
    };
    entry.total++;
    if (["Resolved", "Closed"].includes(t.status)) entry.resolved++;
    byCategoryMap.set(t.category, entry);
  }
  return {
    assignedTotal: scopedTickets.length,
    openCount: scopedTickets.filter((t) =>
      ["Open", "Assigned"].includes(t.status),
    ).length,
    inProgressCount: scopedTickets.filter((t) =>
      ["In Progress", "Waiting on Customer"].includes(t.status),
    ).length,
    escalatedCount: scopedTickets.filter((t) => t.status === "Escalated").length,
    resolvedCount: resolved.length,
    highPriorityResolved: resolved.filter((t) =>
      ["High", "Urgent"].includes(t.priority),
    ).length,
    resolutionRate: scopedTickets.length
      ? Math.round((resolved.length * 100) / scopedTickets.length)
      : 0,
    slaCompliance,
    avgResolutionMinutes,
    avgFirstResponseMinutes,
    avgCsat,
    csatCount: csatScores.length,
    tasksCompleted: tasks.filter(
      (t) => (!userId || t.assigneeId === userId) && t.status === "Done",
    ).length,
    tasksOpen: tasks.filter(
      (t) => (!userId || t.assigneeId === userId) && t.status !== "Done",
    ).length,
    byCategory: [...byCategoryMap.values()].sort((a, b) => b.total - a.total),
    recentResolved: resolved.slice(0, 8),
  };
}

export async function changeTickets(q, me, users, x, log, env = process.env) {
  const userById = new Map(users.map((u) => [u.id, u]));

  const getTicket = async (ticketId) => {
    const [t] = await q(
      "SELECT * FROM support_tickets WHERE id=?",
      ticketId || "",
    );
    if (!t || !ticketVisible(me, t, users))
      fail("Support ticket unavailable.", 404);
    return t;
  };

  switch (x.action) {
    case "createTicket": {
      let assigneeId = x.assigneeId || null;
      if (assigneeId) {
        const target = userById.get(assigneeId);
        if (!target || !target.active) fail("Select an active team member.");
      } else if (me.role === "Employee" && x.assignToMe !== false) {
        assigneeId = me.id;
      }
      const created = await createSupportTicketRecord(
        q,
        { ...x, assigneeId },
        me,
      );
      await log(
        q,
        me,
        "Raised support ticket",
        `${created.code} · ${str(x.customerName)}`,
        "",
        str(x.category) || "General Support",
      );
      return created;
    }

    case "updateTicket": {
      const t = await getTicket(x.id);
      requireAccess(canEditTicket(me, t, users));
      checkVersion(t, x.version);
      const nextStatus = x.status || t.status;
      if (!TICKET_STATUSES.includes(nextStatus))
        fail("Choose a valid ticket status.");
      const nextPriority = x.priority || t.priority;
      if (!TICKET_PRIORITIES.includes(nextPriority))
        fail("Choose a valid priority.");
      const nextCategory = x.category || t.category;
      if (!TICKET_CATEGORIES.includes(nextCategory))
        fail("Choose a valid issue category.");
      let nextAssigneeId =
        x.assigneeId !== undefined ? x.assigneeId || null : t.assigneeId;
      if (nextAssigneeId) {
        const target = userById.get(nextAssigneeId);
        if (!target || !target.active) fail("Select an active team member.");
      }
      const nextBroker =
        x.broker !== undefined ? str(x.broker, 120) : t.broker;
      const resolutionSummary =
        x.resolutionSummary !== undefined
          ? str(x.resolutionSummary, 2000)
          : t.resolutionSummary;

      if (
        ["Resolved", "Closed"].includes(nextStatus) &&
        !resolutionSummary.trim()
      ) {
        fail("Add a resolution summary before resolving or closing the ticket.");
      }
      const effectiveStatus =
        x.status === undefined &&
        !t.assigneeId &&
        nextAssigneeId &&
        t.status === "Open"
          ? "Assigned"
          : nextStatus;

      const ts = now();
      const slaDueAt =
        nextPriority !== t.priority
          ? slaDueFrom(t.createdAt, nextPriority)
          : t.slaDueAt;
      const resolvedAt =
        ["Resolved", "Closed"].includes(effectiveStatus) && !t.resolvedAt
          ? ts
          : [
                "Open",
                "Assigned",
                "In Progress",
                "Waiting on Customer",
                "Escalated",
              ].includes(effectiveStatus)
            ? null
            : t.resolvedAt;
      const closedAt =
        effectiveStatus === "Closed"
          ? t.closedAt || ts
          : effectiveStatus !== "Closed"
            ? null
            : t.closedAt;

      await q(
        "UPDATE support_tickets SET status=?,priority=?,category=?,broker=?,assignee_id=?,resolution_summary=?,sla_due_at=?,resolved_at=?,closed_at=?,version=version+1,updated_at=?,last_edited_by=? WHERE id=?",
        effectiveStatus,
        nextPriority,
        nextCategory,
        nextBroker,
        nextAssigneeId,
        resolutionSummary,
        slaDueAt,
        resolvedAt,
        closedAt,
        ts,
        me.id,
        t.id,
      );

      const changes = [];
      if (effectiveStatus !== t.status)
        changes.push(`status: ${t.status} → ${effectiveStatus}`);
      if (nextPriority !== t.priority)
        changes.push(`priority: ${t.priority} → ${nextPriority}`);
      if (nextAssigneeId !== t.assigneeId)
        changes.push(
          `assignee: ${userById.get(t.assigneeId)?.name || "Unassigned"} → ${userById.get(nextAssigneeId)?.name || "Unassigned"}`,
        );
      if (nextCategory !== t.category)
        changes.push(`category: ${nextCategory}`);
      if (resolutionSummary && resolutionSummary !== t.resolutionSummary)
        changes.push(`resolution: ${resolutionSummary}`);

      if (changes.length) {
        await q(
          "INSERT INTO ticket_messages(id,ticket_id,author_id,author_name,author_role,kind,channel,body,created_at,delivery_status,delivery_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
          randomUUID(),
          t.id,
          me.id,
          me.name,
          me.role,
          "system",
          t.channel,
          "Updated " + changes.join(" · "),
          ts,
          "logged_local",
          "",
        );
      }
      await log(
        q,
        me,
        "Updated ticket",
        ticketCode(t.ticketNumber),
        t.status,
        effectiveStatus,
      );
      return {};
    }

    case "recordCsat": {
      const t = await getTicket(x.ticketId);
      requireAccess(canEditTicket(me, t, users));
      const score = Number(x.score);
      if (!Number.isInteger(score) || score < 1 || score > 5)
        fail("Select a CSAT rating between 1 and 5.");
      const comment = str(x.comment, 500);
      const ts = now();
      await q(
        "UPDATE support_tickets SET csat_score=?,csat_comment=?,version=version+1,updated_at=?,last_edited_by=? WHERE id=?",
        score,
        comment,
        ts,
        me.id,
        t.id,
      );
      await q(
        "INSERT INTO ticket_messages(id,ticket_id,author_id,author_name,author_role,kind,channel,body,created_at,delivery_status,delivery_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        randomUUID(),
        t.id,
        me.id,
        me.name,
        me.role,
        "system",
        t.channel,
        `Customer satisfaction recorded: ${score}/5${comment ? " — " + comment : ""}`,
        ts,
        "logged_local",
        "",
      );
      await log(
        q,
        me,
        "Recorded CSAT",
        ticketCode(t.ticketNumber),
        "",
        score + "/5",
      );
      return {};
    }

    case "ticketMessage": {
      const t = await getTicket(x.ticketId);
      requireAccess(canEditTicket(me, t, users));
      const kind = ["reply", "internal_note", "customer"].includes(x.kind)
        ? x.kind
        : "reply";
      const body = required(x.body, "Message");
      const channel = TICKET_CHANNELS.includes(x.channel)
        ? x.channel
        : t.channel;
      const ts = now();

      let deliveryStatus = kind === "customer" ? "received" : "logged_local";
      let deliveryRef = "";
      if (kind === "reply") {
        const dispatch = await dispatchCustomerReply(
          {
            channel,
            toEmail: t.customerEmail,
            toPhone: t.customerPhone,
            subject: t.subject,
            body,
            ticketCode: ticketCode(t.ticketNumber),
          },
          env,
        );
        deliveryStatus = dispatch.deliveryStatus;
        deliveryRef = dispatch.deliveryRef;
      }

      await q(
        "INSERT INTO ticket_messages(id,ticket_id,author_id,author_name,author_role,kind,channel,body,created_at,delivery_status,delivery_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        randomUUID(),
        t.id,
        kind === "customer" ? null : me.id,
        kind === "customer" ? t.customerName : me.name,
        kind === "customer" ? "Customer" : me.role,
        kind,
        channel,
        body,
        ts,
        deliveryStatus,
        deliveryRef,
      );

      let nextStatus = t.status;
      if (x.nextStatus && TICKET_STATUSES.includes(x.nextStatus)) {
        nextStatus = x.nextStatus;
      } else if (kind === "reply" && ["Open", "Assigned"].includes(t.status)) {
        nextStatus = "In Progress";
      } else if (kind === "customer" && t.status === "Waiting on Customer") {
        nextStatus = "In Progress";
      }

      const firstResponseAt =
        kind === "reply" && !t.firstResponseAt ? ts : t.firstResponseAt;

      await q(
        "UPDATE support_tickets SET status=?,first_response_at=?,version=version+1,updated_at=?,last_edited_by=? WHERE id=?",
        nextStatus,
        firstResponseAt,
        ts,
        kind === "customer" ? null : me.id,
        t.id,
      );
      await log(
        q,
        me,
        kind === "internal_note"
          ? "Added internal note"
          : kind === "customer"
            ? "Logged customer message"
            : "Replied on ticket",
        ticketCode(t.ticketNumber),
        channel,
        nextStatus,
      );
      return { deliveryStatus, deliveryRef };
    }

    case "escalateTicket": {
      const t = await getTicket(x.ticketId);
      requireAccess(canEditTicket(me, t, users));
      checkVersion(t, x.version);
      const reason = required(x.reason, "Escalation reason");
      const target = userById.get(x.escalatedTo);
      if (
        !target ||
        !target.active ||
        !["Owner", "Manager", "HR"].includes(target.role)
      ) {
        fail("Select an active Manager, HR, or Owner to escalate to.");
      }
      const nextPriority =
        x.priority && TICKET_PRIORITIES.includes(x.priority)
          ? x.priority
          : t.priority === "Low" || t.priority === "Medium"
            ? "High"
            : t.priority;
      const ts = now();
      await q(
        "UPDATE support_tickets SET status='Escalated',priority=?,escalated_to=?,escalation_reason=?,version=version+1,updated_at=?,last_edited_by=? WHERE id=?",
        nextPriority,
        target.id,
        reason,
        ts,
        me.id,
        t.id,
      );
      await q(
        "INSERT INTO ticket_messages(id,ticket_id,author_id,author_name,author_role,kind,channel,body,created_at,delivery_status,delivery_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        randomUUID(),
        t.id,
        me.id,
        me.name,
        me.role,
        "internal_note",
        t.channel,
        `Escalated to ${target.name} (${target.role}) — Reason: ${reason}`,
        ts,
        "logged_local",
        "",
      );
      await q(
        "INSERT INTO ticket_messages(id,ticket_id,author_id,author_name,author_role,kind,channel,body,created_at,delivery_status,delivery_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        randomUUID(),
        t.id,
        me.id,
        me.name,
        me.role,
        "system",
        t.channel,
        `Ticket escalated to ${target.name} (${target.role}) · Priority: ${nextPriority}`,
        ts,
        "logged_local",
        "",
      );
      await log(
        q,
        me,
        "Escalated ticket",
        ticketCode(t.ticketNumber),
        t.status,
        target.name,
      );
      return {};
    }

    default:
      fail("Unknown ticket action.");
  }
}
