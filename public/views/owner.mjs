import { safe as h, dayKey } from "../lib/ui-model.mjs";
import {
  auditQuery,
  data,
  perfPeriod,
  personFrom,
  personRange,
  personTo,
  selectedPersonId,
  set,
} from "../core/state.mjs";
import {
  attendanceDurationMinutes,
  barGauge,
  dateRangeBounds,
  inDateRange,
  progressRing,
  trendColumns,
} from "../lib/charts.mjs";
import {
  availabilityDot,
  badge,
  date,
  duration,
  initials,
  moment,
  money,
} from "../lib/format.mjs";
import { btn, empty, inputField, row, summaryStrip, table } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";
import { routeLink } from "./shared.mjs";

function formatHours(totalMinutes) {
  if (!totalMinutes) return "0h 0m";
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hrs}h ${mins}m`;
}

export function ownerExecutiveOverview(notificationsHtml) {
  const bi = data.ownerAnalytics || {};
  const hr = bi.hrSummary || {};
  const users = data.users || [];
  const activeEmployees = users.filter((u) => u.active && u.role !== "Owner");
  const activeHrAccounts = users.filter((u) => u.active && u.role === "HR").length;
  const activeMgrAccounts = users.filter((u) => u.active && u.role === "Manager").length;
  const availableTeam = activeEmployees.filter((u) => (u.availability || "Available") === "Available").length;

  const leads = (data.leads || []).filter((l) => !l.archivedAt);
  const assignedLeads = leads.filter((l) => Boolean(l.assigneeId)).length;
  const pendingLeads = leads.length - assignedLeads;
  const completedLeads = leads.filter((l) => l.stage === "Won").length;

  const tickets = data.tickets || [];
  const resolvedTickets = tickets.filter((t) => ["Resolved", "Closed"].includes(t.status)).length;
  const pendingTickets = tickets.length - resolvedTickets;
  const escalatedTickets = tickets.filter((t) => t.status === "Escalated").length;

  const attLogs = data.attendanceLogs || [];
  const totalRecordedMinutes = attLogs.reduce((s, a) => s + attendanceDurationMinutes(a), 0);
  const workloads = (data.employeeWorkloads || []).filter((w) => w.role !== "Owner");
  const maxWorkload = Math.max(
    1,
    ...workloads.map(
      (w) =>
        w.openCount +
        w.inProgressCount +
        leads.filter((l) => l.assigneeId === w.id && !["Won", "Lost"].includes(l.stage)).length,
    ),
  );

  // Build 7-day operational throughput trend (tickets + activities per day)
  const todayMs = Date.parse(dayKey() + "T00:00:00Z");
  const trendData = Array.from({ length: 7 }, (_, i) => {
    const dayStr = new Date(todayMs - (6 - i) * 86400000).toISOString().slice(0, 10);
    const label = new Date(dayStr + "T00:00:00Z").toLocaleDateString("en-IN", { weekday: "short" });
    const count =
      tickets.filter((t) => String(t.createdAt || "").startsWith(dayStr)).length +
      (data.activities || []).filter((a) => String(a.at || "").startsWith(dayStr)).length;
    return { label, value: count };
  });

  const alertBanner =
    escalatedTickets || bi.breachedCount
      ? `<div class="banner is-burgundy" role="status">${icon("alert")}<div><strong>${escalatedTickets} escalated · ${bi.breachedCount || 0} SLA-breached ticket${bi.breachedCount === 1 ? "" : "s"}</strong><p>Review escalated issues under Team &amp; Complaints to unblock support operations.</p></div><a class="btn" href="#Team%20%26%20Complaints">Review Escalations</a></div>`
      : "";

  const heroRings = `<section class="panel dash-progress-hero">
    <div class="dash-hero-rings">
      ${progressRing({
        value: resolvedTickets,
        max: tickets.length,
        label: "Issue Resolution",
        sublabel: tickets.length ? `${resolvedTickets} resolved · ${pendingTickets} pending · ${escalatedTickets} escalated` : "No support tickets recorded yet",
        emptyText: "No tickets",
        tone: escalatedTickets ? "burgundy" : "sage",
      })}
      ${progressRing({
        value: assignedLeads,
        max: leads.length,
        label: "Lead Coverage",
        sublabel: leads.length ? `${assignedLeads}/${leads.length} assigned · ${completedLeads} won` : "No active leads yet",
        emptyText: "No leads",
        tone: "powder",
      })}
      ${progressRing({
        value: hr.presentToday ?? availableTeam,
        max: activeEmployees.length,
        label: "Team Capacity",
        sublabel: activeEmployees.length ? `${availableTeam} available · ${activeHrAccounts} HR · ${activeMgrAccounts} Manager` : "No staff accounts yet",
        emptyText: "No staff",
        tone: "lavender",
      })}
    </div>
    <div class="dash-hero-meta">
      <div class="shift-info">
        ${icon("clock")}
        <div>
          <strong>${h(formatHours(totalRecordedMinutes))} Recorded Shift Time</strong>
          <small>Calculated strictly from attendance clock-in/out logs · ${hr.pendingRequests ?? 0} HR request(s) pending</small>
        </div>
      </div>
      <div class="actions">
        ${btn("Inspect People", "page", "People", true, "team")}
        ${btn("Business Analytics", "page", "Business Analytics", false, "performance")}
      </div>
    </div>
  </section>`;

  const kpis = `<div class="metrics">
    <a class="metric tone-cobalt" href="#People"><span class="metric-icon">${icon("team", 22)}</span><div><strong>${activeEmployees.length}</strong><span>Staff (${activeHrAccounts} HR · ${activeMgrAccounts} Mgr)</span></div></a>
    <a class="metric tone-lavender" href="#Business%20Analytics"><span class="metric-icon">${icon("queue", 22)}</span><div><strong>${assignedLeads}/${leads.length}</strong><span>Leads (${pendingLeads} Pending · ${completedLeads} Won)</span></div></a>
    <a class="metric tone-sage" href="#Team%20%26%20Complaints"><span class="metric-icon">${icon("ticket", 22)}</span><div><strong>${resolvedTickets}/${tickets.length}</strong><span>Support Issues Resolved</span></div></a>
    <a class="metric tone-amber" href="#Business%20Analytics"><span class="metric-icon">${icon("deal", 22)}</span><div><strong>${money(bi.totalRevenue || 0)}</strong><span>Confirmed Revenue</span></div></a>
  </div>`;

  const trendAndWorkload = `<div class="overview-grid">
    <section class="panel">
      <div class="section-head">
        <div>
          <h2>7-Day Operational Activity</h2>
          <p class="muted">Daily tickets &amp; logged customer interactions</p>
        </div>
        ${routeLink("Business Analytics", "Full analytics")}
      </div>
      ${trendColumns(trendData, "7-day operational activity")}
    </section>
    <section class="panel">
      <div class="section-head">
        <div>
          <h2>Team Workload Distribution</h2>
          <p class="muted">Click any person in People to inspect performance</p>
        </div>
        ${routeLink("People", "Open People")}
      </div>
      ${
        workloads.length
          ? workloads
              .slice(0, 6)
              .map((w) => {
                const empLeads = leads.filter(
                  (l) => l.assigneeId === w.id && !["Won", "Lost"].includes(l.stage),
                ).length;
                const openT = w.openCount + w.inProgressCount;
                return barGauge(
                  `${w.name} (${w.role})`,
                  empLeads + openT,
                  maxWorkload,
                  empLeads + openT >= maxWorkload ? "warn" : "accent",
                  `${openT} tickets · ${empLeads} leads · ${w.slaCompliance}% SLA`,
                );
              })
              .join("")
          : empty("No active employees yet.")
      }
    </section>
  </div>`;

  const notifPanel = `<section class="panel notification-panel">
    <div class="section-head"><h2>Executive Notifications &amp; HR Oversight</h2><small>${data.notifications.length}</small></div>
    ${notificationsHtml}
  </section>`;

  return (
    alertBanner +
    heroRings +
    kpis +
    `<div class="emp-dashboard-grid">
      <div class="emp-col-main">${trendAndWorkload}</div>
      <div class="emp-col-side">${notifPanel}</div>
    </div>`
  );
}

/* ---------- Owner People & Performance Workspace (Phase 04) ---------- */
export function ownerPeopleView() {
  const staffList = (data.users || []).filter((u) => u.role !== "Owner");
  const activeId = staffList.some((u) => u.id === selectedPersonId)
    ? selectedPersonId
    : staffList[0]?.id || "";
  if (activeId !== selectedPersonId) set({ selectedPersonId: activeId });

  const bounds = dateRangeBounds(personRange, personFrom, personTo);
  const allLeads = (data.leads || []).filter((l) => !l.archivedAt);
  const allTickets = data.tickets || [];
  const allAtt = data.attendanceLogs || [];
  const allActs = data.activities || [];
  const allTicketMsgs = data.ticketMessages || [];
  const allRequests = data.employeeRequests || [];

  const listPanel = `<section class="panel">
    <div class="section-head">
      <div>
        <h2>Employees &amp; HR (${staffList.length})</h2>
        <p class="muted">Select any person to review attendance, workload, and performance.</p>
      </div>
      ${btn("Add person", "staff", "", true, "plus")}
    </div>
    <div class="notes-list">${
      staffList.length
        ? staffList
            .map((u) => {
              const active = u.id === activeId;
              const openT = allTickets.filter(
                (t) => t.assigneeId === u.id && !["Resolved", "Closed"].includes(t.status),
              ).length;
              const activeL = allLeads.filter(
                (l) => l.assigneeId === u.id && !["Won", "Lost"].includes(l.stage),
              ).length;
              return `<button type="button" class="person-list-item${active ? " active" : ""}" data-op="selectPerson" data-id="${h(u.id)}">
                <span class="conv-avatar"><span class="avatar">${h(initials(u.name))}</span>${availabilityDot(u.availability)}</span>
                <span class="dash-ticket-main">
                  <strong>${h(u.name)}</strong>
                  <small>${h(u.role)} · ${h(u.team)} · ${openT} tickets · ${activeL} leads</small>
                </span>
                ${badge(u.active ? u.availability || "Active" : "Inactive")}
              </button>`;
            })
            .join("")
        : empty("No employees or HR accounts yet.", "Add team members", btn("Add person", "staff", "", true, "plus"))
    }</div>
  </section>`;

  const target = staffList.find((u) => u.id === activeId) || null;
  let detailPanel = `<section class="panel">${empty("Select an employee or HR member to inspect performance metrics.", "No person selected")}</section>`;

  if (target) {
    const pLeads = allLeads.filter((l) => l.assigneeId === target.id && inDateRange(l.createdAt, bounds));
    const pLeadsWon = pLeads.filter((l) => l.stage === "Won").length;
    const pLeadsHandled = pLeads.filter((l) => l.stage !== "New enquiry").length;

    const pTickets = allTickets.filter((t) => t.assigneeId === target.id && inDateRange(t.createdAt, bounds));
    const pTicketsResolved = pTickets.filter((t) => ["Resolved", "Closed"].includes(t.status)).length;
    const pTicketsPending = pTickets.length - pTicketsResolved;
    const frtMins = pTickets
      .filter((t) => t.firstResponseAt)
      .map((t) => Math.max(1, Math.round((Date.parse(t.firstResponseAt) - Date.parse(t.createdAt)) / 60000)));
    const avgFrt = frtMins.length ? Math.round(frtMins.reduce((s, n) => s + n, 0) / frtMins.length) : 0;
    const resRate = pTickets.length ? Math.round((pTicketsResolved * 100) / pTickets.length) : 100;

    // Legitimate recorded working duration strictly from attendance_logs
    const pAtt = allAtt.filter((a) => a.userId === target.id && inDateRange(a.workDate || a.clockIn, bounds));
    const totalMins = pAtt.reduce((s, a) => s + attendanceDurationMinutes(a), 0);

    // HR-specific operational summary when viewing an HR account
    const hrReviewed = allRequests.filter(
      (r) => r.reviewedBy === target.id && inDateRange(r.reviewedAt || r.updatedAt, bounds),
    );
    const hrSummaryCard =
      target.role === "HR"
        ? `<div class="ticket-alert success">${icon("clipboard")}<div><strong>HR Operations Summary (${h(bounds.label)})</strong><p>${hrReviewed.length} employee request(s) reviewed (${hrReviewed.filter((r) => r.status === "Approved").length} approved · ${hrReviewed.filter((r) => r.status === "Rejected").length} rejected) · ${(data.announcements || []).filter((a) => a.authorId === target.id).length} announcements published.</p></div></div>`
        : "";

    const recentOps = [
      ...allTicketMsgs
        .filter((m) => m.authorId === target.id && inDateRange(m.createdAt, bounds))
        .map((m) => ({ at: m.createdAt, title: `Support ${m.kind === "internal_note" ? "Internal Note" : "Reply"}`, detail: m.body.slice(0, 140) })),
      ...allActs
        .filter((a) => a.actorId === target.id && inDateRange(a.at, bounds))
        .map((a) => ({ at: a.at, title: `Lead ${a.type}`, detail: a.note.slice(0, 140) })),
      ...pAtt.map((a) => ({
        at: a.clockIn,
        title: `Attendance · ${a.status}`,
        detail: `${a.shiftName || "Shift"} · Recorded ${formatHours(attendanceDurationMinutes(a))}`,
      })),
    ]
      .sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")))
      .slice(0, 12);

    const rangeBar = `<div class="date-filter-bar">
      <div class="pill-tabs" role="group" aria-label="Performance date range">${[
        ["today", "Today"],
        ["yesterday", "Yesterday"],
        ["7d", "Last 7 Days"],
        ["30d", "Last 30 Days"],
        ["custom", "Custom Range"],
      ]
        .map(
          ([k, lbl]) =>
            `<button type="button" data-op="personRange" data-id="${k}" aria-pressed="${personRange === k}">${h(lbl)}</button>`,
        )
        .join("")}</div>
      ${
        personRange === "custom"
          ? `<input type="date" id="person-from" value="${h(bounds.from)}" aria-label="Start date"><span>→</span><input type="date" id="person-to" value="${h(bounds.to)}" aria-label="End date">`
          : ""
      }
    </div>`;

    detailPanel = `<section class="panel">
      <div class="c360-header">
        <div>
          <div class="c360-title-row">
            <h2>${h(target.name)}</h2>
            ${badge(target.role)}
            ${badge(target.active ? target.availability || "Available" : "Inactive")}
          </div>
          <p class="muted">${h(target.designation || target.role)} · ${h(target.team)} · ${h(target.email || "")} · Shift: ${h(target.shiftName || "Market Hours")}</p>
        </div>
        <div class="actions">
          ${btn("Message", "startDm", target.id, false, "chat")}
          ${btn("Profile", "editEmployeeProfile", target.id, "ghost", "edit")}
          ${target.active ? btn("Offboard", "offboardEmployee", target.id, "danger") : ""}
        </div>
      </div>
      ${rangeBar}
      ${hrSummaryCard}
      <div class="dash-progress-hero">
        <div class="dash-hero-rings">
          ${progressRing({
            value: pTicketsResolved,
            max: pTickets.length || 1,
            label: "Ticket Resolution",
            sublabel: `${pTicketsResolved}/${pTickets.length} resolved · ${pTicketsPending} pending`,
            tone: resRate >= 80 ? "success" : "warn",
          })}
          ${progressRing({
            value: pLeadsWon,
            max: pLeads.length || 1,
            label: "Leads Converted",
            sublabel: `${pLeadsHandled} handled · ${pLeads.length} assigned`,
            tone: "accent",
          })}
        </div>
        <div class="dash-hero-meta">
          <div class="shift-info">
            ${icon("clock")}
            <div>
              <strong>${h(formatHours(totalMins))} Recorded Working Time</strong>
              <small>${pAtt.length} attendance record(s) in ${h(bounds.label)} · No login-time fabrication</small>
            </div>
          </div>
        </div>
      </div>
      ${summaryStrip([
        ["Leads Assigned", pLeads.length],
        ["Leads Handled", pLeadsHandled],
        ["Leads Completed", pLeadsWon],
        ["Tickets Assigned", pTickets.length],
        ["Tickets Resolved", pTicketsResolved],
        ["Avg First Response", duration(avgFrt)],
      ])}
      <div class="section-head"><h3>Recent Operational Activities (${h(bounds.label)})</h3><small>${recentOps.length}</small></div>
      ${
        recentOps.length
          ? `<ol class="timeline">${recentOps
              .map(
                (ev) =>
                  `<li><div class="timeline-row"><strong>${h(ev.title)}</strong><time>${h(moment(ev.at))}</time></div><p>${h(ev.detail)}</p></li>`,
              )
              .join("")}</ol>`
          : empty("No operational activities recorded in this date window.", "Quiet window")
      }
    </section>`;
  }

  return `<div class="people-layout">${listPanel}${detailPanel}</div>`;
}

export function supportAnalyticsView() {
  const allTickets = data.tickets || [];
  const nowMs = Date.now();
  const monthPrefix = dayKey().slice(0, 7);
  const scoped =
    perfPeriod === "all"
      ? allTickets
      : allTickets.filter((t) =>
          perfPeriod === "month"
            ? String(t.createdAt || "").startsWith(monthPrefix)
            : nowMs - Date.parse(t.createdAt) <=
              (perfPeriod === "7d" ? 7 : 30) * 86400000,
        );

  const resolved = scoped.filter((t) => ["Resolved", "Closed"].includes(t.status));
  const resMins = resolved
    .filter((t) => t.resolvedAt)
    .map((t) => Math.max(1, Math.round((Date.parse(t.resolvedAt) - Date.parse(t.createdAt)) / 60000)));
  const avgRes = resMins.length ? Math.round(resMins.reduce((s, n) => s + n, 0) / resMins.length) : 0;
  const frtMins = scoped
    .filter((t) => t.firstResponseAt)
    .map((t) => Math.max(1, Math.round((Date.parse(t.firstResponseAt) - Date.parse(t.createdAt)) / 60000)));
  const avgFrt = frtMins.length ? Math.round(frtMins.reduce((s, n) => s + n, 0) / frtMins.length) : 0;
  const csatScores = scoped.map((t) => Number(t.csatScore)).filter((n) => n >= 1 && n <= 5);
  const avgCsat = csatScores.length
    ? Math.round((csatScores.reduce((s, n) => s + n, 0) / csatScores.length) * 10) / 10
    : 0;
  const slaMet = resolved.filter((t) => t.resolvedAt && Date.parse(t.resolvedAt) <= Date.parse(t.slaDueAt)).length;
  const slaPct = resolved.length ? Math.round((slaMet * 100) / resolved.length) : 100;

  const catMap = new Map();
  for (const t of scoped) {
    const e = catMap.get(t.category) || { category: t.category, total: 0, resolved: 0, escalated: 0 };
    e.total++;
    if (["Resolved", "Closed"].includes(t.status)) e.resolved++;
    if (t.status === "Escalated") e.escalated++;
    catMap.set(t.category, e);
  }
  const leaderboard = data.ownerAnalytics?.agentLeaderboard || [];

  const periodTabs = `<div class="pill-tabs" role="group" aria-label="Analytics period">${[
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

  return (
    periodTabs +
    summaryStrip([
      ["Total Tickets", scoped.length],
      ["Resolved & Closed", resolved.length],
      ["SLA Compliance", slaPct + "%"],
      ["Avg First Response", duration(avgFrt)],
      ["Avg Resolution", duration(avgRes)],
      ["Avg CSAT", avgCsat ? `${avgCsat}/5` : "—"],
    ]) +
    `<div class="overview-grid">
      <section class="panel">
        <div class="section-head"><h2>Tickets by Issue Category</h2></div>
        ${table(
          ["Category", "Total", "Resolved", "Escalated", "Resolution %"],
          [...catMap.values()]
            .sort((a, b) => b.total - a.total)
            .map((c) => {
              const pct = c.total ? Math.round((c.resolved * 100) / c.total) : 0;
              return row([h(c.category), c.total, c.resolved, c.escalated, `${pct}%`]);
            }),
          "No support tickets in this reporting window.",
        )}
      </section>
      <section class="panel">
        <div class="section-head"><h2>Support Agent Leaderboard</h2></div>
        ${table(
          ["Agent", "Assigned", "Resolved", "SLA %", "Avg FRT", "CSAT"],
          leaderboard.map((a) =>
            row([
              `<strong>${h(a.name)}</strong><small>${h(a.team)}</small>`,
              a.assignedTotal,
              a.resolvedCount,
              `${a.slaCompliance}%`,
              duration(a.avgFirstResponseMinutes),
              a.avgCsat ? `${a.avgCsat}/5` : "—",
            ]),
          ),
          "No agent activity yet.",
        )}
      </section>
    </div>`
  );
}

export function escalationsView() {
  const all = data.tickets || [];
  const escalated = all.filter((t) => t.status === "Escalated");
  const urgentOrBreached = all.filter(
    (t) =>
      !["Resolved", "Closed", "Escalated"].includes(t.status) &&
      (t.slaState === "Breached" || t.priority === "Urgent"),
  );

  return (
    summaryStrip([
      ["Active Escalations", escalated.length],
      ["Urgent / SLA Breached", urgentOrBreached.length],
      ["Open Support Queue", all.filter((t) => !["Resolved", "Closed"].includes(t.status)).length],
      ["Org SLA Compliance", (data.ownerAnalytics?.support?.slaCompliance ?? 100) + "%"],
    ]) +
    `<section class="panel">
      <div class="section-head"><h2>Escalated Support Tickets</h2>${routeLink("Support Tickets", "Full Support Desk")}</div>
      ${table(
        ["Ticket", "Customer & Issue", "Escalated To", "Reason", "Priority", "Actions"],
        escalated.map((t) =>
          row([
            `<button type="button" class="name-button mono-code" data-op="openTicket" data-id="${h(t.id)}">${h(t.code)}</button>`,
            `<strong>${h(t.customerName)}</strong><small>${h(t.subject)}</small>`,
            h(t.escalatedToName || "Management"),
            h(t.escalationReason || "—"),
            badge(t.priority),
            `<div class="actions">${btn("Open", "openTicket", t.id, true)}${btn("Reassign", "assignTicket", t.id)}${btn("Resolve", "resolveTicket", t.id, "ghost")}</div>`,
          ]),
        ),
        "No escalated tickets pending review.",
      )}
    </section>
    <section class="panel">
      <div class="section-head"><h2>Urgent &amp; SLA-Breached Queue</h2></div>
      ${table(
        ["Ticket", "Customer & Issue", "Assigned To", "SLA", "Priority", "Actions"],
        urgentOrBreached.map((t) =>
          row([
            `<button type="button" class="name-button mono-code" data-op="openTicket" data-id="${h(t.id)}">${h(t.code)}</button>`,
            `<strong>${h(t.customerName)}</strong><small>${h(t.subject)}</small>`,
            h(t.assigneeName),
            badge(t.slaState),
            badge(t.priority),
            btn("Inspect", "openTicket", t.id),
          ]),
        ),
        "No urgent or SLA-breached tickets.",
      )}
    </section>`
  );
}

export function affiliatesView() {
  const affiliates = data.affiliates || [];
  const payouts = data.affiliatePayouts || [];
  const expiring = data.ownerAnalytics?.expiringSoon || [];
  const totalPending = affiliates.reduce((s, a) => s + (a.pendingPayoutInr || 0), 0);

  return (
    summaryStrip([
      ["Active Partners", affiliates.filter((a) => a.status === "Active").length],
      ["Referred Signups", affiliates.reduce((s, a) => s + (a.signups || 0), 0)],
      ["Paid Conversions", affiliates.reduce((s, a) => s + (a.conversions || 0), 0)],
      ["Pending Payouts", money(totalPending)],
    ]) +
    `<section class="panel">
      <div class="section-head"><h2>Affiliate Partners (/r/:code)</h2>${btn("Add affiliate", "saveAffiliateDialog", "", true, "plus")}</div>
      ${table(
        ["Partner", "Referral Code", "Commission", "Signups / Paid", "Pending Payout", "Status", "Actions"],
        affiliates.map((a) =>
          row([
            `<strong>${h(a.partnerName)}</strong><small>${h([a.email, a.phone].filter(Boolean).join(" · "))}</small>`,
            `<span class="mono-code">/r/${h(a.code)}</span>`,
            `${a.commissionPct}%`,
            `${a.signups} / ${a.conversions}`,
            `<span class="mono-code">${money(a.pendingPayoutInr)}</span>`,
            badge(a.status),
            `<div class="actions">${btn("Record payout", "recordPayoutDialog", a.id)}${btn("Edit", "saveAffiliateDialog", a.id, "ghost")}</div>`,
          ]),
        ),
        "Add RiskRule /r/:code affiliate partners to track referral conversions and payouts.",
      )}
    </section>
    <section class="panel">
      <div class="section-head"><h2>Expiring Subscriptions (Next 7 Days)</h2></div>
      ${table(
        ["Trader", "Broker", "Plan Status", "Expires On", ""],
        expiring.map((l) =>
          row([
            `<strong>${h(l.name)}</strong><small>${h(l.email || l.phone)}</small>`,
            h(l.primaryBroker || "—"),
            badge(l.planStatus || "Active"),
            date(l.planExpiresAt),
            btn("Open", "open", l.id, "ghost"),
          ]),
        ),
        "No subscriptions expiring in the next 7 days.",
      )}
    </section>
    <section class="panel">
      <div class="section-head"><h2>Affiliate Payout Ledger</h2></div>
      ${table(
        ["Partner", "Period", "Amount", "Reference", "Paid On", "Status"],
        payouts.map((p) =>
          row([
            `<strong>${h(p.partnerName)}</strong><small class="mono-code">/r/${h(p.affiliateCode)}</small>`,
            h(p.period),
            `<span class="mono-code">${money(Math.round(p.amountPaise / 100))}</span>`,
            `<span class="mono-code">${h(p.reference)}</span>`,
            date(p.paidOn),
            badge(p.status),
          ]),
        ),
        "No affiliate payouts recorded yet.",
      )}
    </section>`
  );
}

export function auditExplorerView() {
  const needle = auditQuery.trim().toLowerCase();
  const rows = (data.audit || [])
    .slice()
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .filter((a) => {
      if (!needle) return true;
      return [a.action, a.subject, a.actor, a.from, a.to]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });

  return `<section class="panel">
    <div class="section-head">
      <h2>Audit Log Explorer (${rows.length})</h2>
      ${btn("Export Audit CSV", "exportAudit", "", false, "download")}
    </div>
    <div class="toolbar">
      <label class="search-box">${icon("search")}<input id="audit-search" type="search" placeholder="Filter by actor, action, ticket #001, or record…" aria-label="Search audit log" value="${h(auditQuery)}"></label>
    </div>
    ${table(
      ["Action", "Record", "Changed By", "From", "To", "When"],
      rows.slice(0, 150).map((a) =>
        row([
          `<strong>${h(a.action)}</strong>`,
          h(a.subject),
          h(a.actor),
          h(a.from || "—"),
          h(a.to || "—"),
          h(moment(a.at)),
        ]),
      ),
      "No matching audit records.",
    )}
  </section>`;
}

export function systemSettingsView() {
  const s = data.workspaceSettings || {};
  const caps = data.capabilities || {};
  const deliveries = data.webhookDeliveries || [];

  return `<div class="settings-grid">
    <section class="panel">
      <div class="section-head"><h2>Support SLA &amp; Workspace Policy</h2></div>
      <form id="workspace-settings-form" class="form-grid">
        ${inputField("Urgent SLA (hours)", "slaUrgentHours", String(s.slaUrgentHours ?? 2), "number", 'required min="1" max="72"')}
        ${inputField("High SLA (hours)", "slaHighHours", String(s.slaHighHours ?? 4), "number", 'required min="1" max="96"')}
        ${inputField("Medium SLA (hours)", "slaMediumHours", String(s.slaMediumHours ?? 12), "number", 'required min="1" max="168"')}
        ${inputField("Low SLA (hours)", "slaLowHours", String(s.slaLowHours ?? 24), "number", 'required min="1" max="336"')}
        ${inputField("Business Hours", "businessHours", s.businessHours || "09:00–17:30 IST (Mon–Sat)", "text", 'maxlength="120"')}
        ${inputField("Support Email", "supportEmail", s.supportEmail || "support@riskrule.in", "email")}
        <div class="actions"><button type="submit" class="btn primary">Save SLA settings</button></div>
      </form>
    </section>

    <section class="panel">
      <div class="section-head"><h2>Integrations &amp; Security Health</h2></div>
      <div class="settings-row"><div><strong>RiskRule Company Bridge</strong><small>Control-plane sync &amp; management (/api/admin/*)</small></div>${badge(caps.companyBridgeConfigured ? "Active" : "Pending")}</div>
      <div class="settings-row"><div><strong>RiskRule Core DB Sync</strong><small>Read-only Neon PostgreSQL payment &amp; sync-failure feed</small></div>${badge(caps.companyCoreDbConfigured ? "Active" : "Pending")}</div>
      <div class="settings-row"><div><strong>RiskRule Inbound Webhooks</strong><small>/webhooks/support &amp; /webhooks/riskrule (HMAC-SHA256)</small></div>${badge(caps.webhookConfigured ? "Active" : "Pending")}</div>
      <div class="settings-row"><div><strong>Supabase Private Storage</strong><small>Persistent attachment bucket (crm-attachments)</small></div>${badge(caps.supabaseStorageConfigured ? "Active" : "Pending")}</div>
      <div class="settings-row"><div><strong>Outbound Email (Resend / Webhook)</strong><small>Ticket replies &amp; password recovery emails</small></div>${badge(caps.emailConfigured ? "Active" : "Pending")}</div>
      <div class="settings-row"><div><strong>WhatsApp Business Cloud API</strong><small>Inbound &amp; outbound customer messaging</small></div>${badge(caps.whatsappConfigured ? "Active" : "Pending")}</div>
      <div class="settings-row"><div><strong>Ask RiskRule Engine</strong><small>Knowledge Base retrieval + optional Gemini LLM</small></div>${badge(caps.geminiConfigured ? "Active" : "On track")}</div>
      <div class="settings-row"><div><strong>Oreo AI Companion (Groq)</strong><small>3D workspace assistant &amp; tool runner</small></div>${badge(caps.groqConfigured ? "Active" : "Pending")}</div>
      <div class="settings-row"><div><strong>Account Security &amp; 2FA</strong><small>Change password, TOTP 2FA, and active sessions</small></div>${btn("Security settings", "account", "", true, "shield")}</div>
    </section>
  </div>
  <section class="panel">
    <div class="section-head"><h2>Webhook Delivery Log &amp; Dead-Letter Queue</h2><small>${deliveries.length} recent</small></div>
    ${table(
      ["Source", "Event", "Status", "HTTP", "Retries", "Error", "Received", "Action"],
      deliveries.map((d) =>
        row([
          badge(d.source),
          `<span class="mono-code">${h(d.eventType)}</span>`,
          badge(d.status === "processed" ? "Confirmed" : "Failed"),
          d.httpStatus,
          d.retryCount,
          h(d.errorMessage || "—"),
          moment(d.createdAt),
          d.status === "failed" ? btn("Retry", "retryWebhook", d.id, true) : "",
        ]),
      ),
      "Inbound webhook deliveries from www.riskrule.in appear here.",
    )}
  </section>`;
}
