import { safe as h } from "../lib/ui-model.mjs";
import {
  bulkLeadIds,
  data,
  hrLeadTab,
  leadSearch,
  leadStageFilter,
  permission,
  requestFilter,
  teamSearch,
} from "../core/state.mjs";
import { aiAssignmentContract } from "../core/frontend-services.mjs";
import { person } from "../core/state-selectors.mjs";
import { stages } from "../lib/constants.mjs";
import { buildCustomerIndex, permanentLeadId } from "../lib/identity.mjs";
import { barGauge, progressRing } from "../lib/charts.mjs";
import {
  availabilityDot,
  badge,
  date,
  duration,
  fileSize,
  initials,
  moment,
  money,
} from "../lib/format.mjs";
import { btn, empty, opts, row, summaryStrip, table } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";
import { routeLink } from "./shared.mjs";
import { grantLabels } from "./team.mjs";

export function hrOverview() {
  const stats = data.hrAnalytics || {};
  const users = data.users || [];
  const activeUsers = users.filter((u) => u.active);
  const availableUsers = activeUsers.filter((u) => (u.availability || "Available") === "Available");
  const workloads = data.employeeWorkloads || [];
  const currentlyWorking = workloads.filter((w) => w.clockIn && !w.clockOut).length;

  const leads = (data.leads || []).filter((l) => !l.archivedAt);
  const assignedLeads = leads.filter((l) => Boolean(l.assigneeId));
  const unassignedLeads = leads.filter((l) => !l.assigneeId && !l.private);

  const tickets = data.tickets || [];
  const resolvedTickets = tickets.filter((t) => ["Resolved", "Closed"].includes(t.status));
  const pendingTickets = tickets.length - resolvedTickets.length;

  const pendingReqs = (data.employeeRequests || [])
    .filter((r) => r.status === "Pending")
    .slice(0, 5);
  const recognitions = (data.recognitions || []).slice(0, 3);
  const announcements = (data.announcements || []).slice(0, 2);

  const heroRings = `<section class="panel dash-progress-hero">
    <div class="dash-hero-rings">
      ${progressRing({
        value: resolvedTickets.length,
        max: tickets.length,
        label: "Support Goal Coverage",
        sublabel: tickets.length ? `${resolvedTickets.length} resolved · ${pendingTickets} pending` : "No support tickets logged yet",
        emptyText: "No tickets",
        tone: tickets.length && pendingTickets === 0 ? "sage" : "powder",
      })}
      ${progressRing({
        value: assignedLeads.length,
        max: leads.length,
        label: "Lead Allocation",
        sublabel: leads.length ? `${assignedLeads.length} assigned · ${unassignedLeads.length} unassigned` : "No incoming leads yet",
        emptyText: "No leads",
        tone: leads.length && unassignedLeads.length === 0 ? "sage" : "peach",
      })}
      ${progressRing({
        value: stats.presentToday ?? currentlyWorking,
        max: activeUsers.length,
        label: "Team Presence",
        sublabel: activeUsers.length ? `${availableUsers.length} available · ${currentlyWorking} clocked in` : "No active staff yet",
        emptyText: "No staff",
        tone: "sage",
      })}
    </div>
    <div class="dash-hero-meta">
      <div class="actions">
        ${btn("Allocate Leads", "page", "Lead Management", true, "queue")}
      </div>
    </div>
  </section>`;

  const kpis = `<div class="metrics">
    <a class="metric tone-powder" href="#Employees"><span class="metric-icon">${icon("team", 22)}</span><div><strong>${activeUsers.length}/${users.length}</strong><span>Active Employees</span></div></a>
    <a class="metric tone-amber" href="#Lead%20Management"><span class="metric-icon">${icon("queue", 22)}</span><div><strong>${unassignedLeads.length}</strong><span>Unassigned Leads</span></div></a>
    <a class="metric tone-lavender" href="#Work%20%26%20Requests"><span class="metric-icon">${icon("clipboard", 22)}</span><div><strong>${stats.pendingRequests ?? 0}</strong><span>Pending Requests</span></div></a>
    <a class="metric tone-sage" href="#Work%20%26%20Requests"><span class="metric-icon">${icon("ticket", 22)}</span><div><strong>${resolvedTickets.length}/${tickets.length}</strong><span>Tickets Resolved</span></div></a>
  </div>`;

  const reqPanel = `<section class="panel">
    <div class="section-head"><h2>Pending Leave &amp; Employee Requests</h2>${routeLink("Work & Requests", "Review all")}</div>
    ${
      pendingReqs.length
        ? `<div class="dash-ticket-list">${pendingReqs
            .map(
              (r) => `<div class="dash-task-row">
                <div>
                  <strong>${h(r.employeeName)} · ${h(r.subject)}</strong>
                  <small>${h(r.kind)}${r.leaveType ? " (" + h(r.leaveType) + ")" : ""}${r.startDate ? " · " + h(date(r.startDate)) : ""}</small>
                </div>
                <div class="actions">
                  ${btn("Review", "reviewRequest", r.id, true)}
                </div>
              </div>`,
            )
            .join("")}</div>`
        : empty("No pending employee requests right now.", "Inbox clear")
    }
  </section>`;

  const teamMembers = workloads.filter((w) => w.role !== "Owner");
  const presencePanel = `<section class="panel">
    <div class="section-head"><h2>Live Team Presence &amp; Workload</h2>${routeLink("Work & Requests", "Full workload")}</div>
    ${
      teamMembers.length
        ? table(
            ["Employee", "Presence & Attendance", "Leads", "Open Tickets", "SLA"],
            teamMembers.slice(0, 8).map((w) => {
              const empLeads = assignedLeads.filter((l) => l.assigneeId === w.id).length;
              return row([
                `<strong>${h(w.name)}</strong><small>${h(w.designation)} · ${h(w.team)}</small>`,
                `${availabilityDot(w.availability)} ${h(w.availability)} <small>${h(w.attendanceStatus)}</small>`,
                empLeads,
                w.openCount + w.inProgressCount,
                `${w.slaCompliance}%`,
              ]);
            }),
          )
        : empty("No active team members yet.")
    }
  </section>`;

  const culturePanel = `<section class="panel">
    <div class="section-head"><h2>Announcements &amp; Recognition</h2>${btn("Give kudos", "newRecognition", "", "ghost", "award")}</div>
    ${
      announcements.length
        ? announcements
            .map(
              (a) => `<div class="dash-announcement">${icon("megaphone")}<div><strong>${h(a.title)}</strong><small>${h(a.body.slice(0, 100))}</small></div></div>`,
            )
            .join("")
        : ""
    }
    ${
      recognitions.length
        ? `<div class="dash-task-list">${recognitions
            .map(
              (rec) => `<div class="dash-task-row"><div><strong>${h(rec.recipientName)} · ${h(rec.badgeLabel)}</strong><small>${h(rec.message)}</small></div><small>by ${h(rec.senderName)}</small></div>`,
            )
            .join("")}</div>`
        : empty("Recognize top performers to boost team morale.", "No recognitions yet", btn("Give kudos", "newRecognition", "", false, "award"))
    }
  </section>`;

  return (
    heroRings +
    kpis +
    `<div class="emp-dashboard-grid">
      <div class="emp-col-main">${reqPanel}${presencePanel}</div>
      <div class="emp-col-side">${culturePanel}</div>
    </div>`
  );
}

export function hrEmployeesView() {
  const needle = teamSearch.trim().toLowerCase();
  const list = (data.users || []).filter((u) => {
    if (!needle) return true;
    return [u.name, u.email, u.role, u.team, u.designation, u.shiftName]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  const toolbar = `<div class="toolbar">
    <label class="search-box">${icon("search")}<input id="team-search" type="search" placeholder="Search employees by name, email, role, team, or shift…" aria-label="Search employees" value="${h(teamSearch)}"></label>
  </div>`;

  const cards = list.length
    ? `<div class="member-grid">${list
        .map((u, i) => {
          const canManageAccess =
            permission.staff &&
            u.role !== "Owner" &&
            (permission.owner || (u.role === "Employee" && !u.grants?.length));
          const canEditProfile = permission.owner || u.role !== "Owner";
          const grants = (u.grants || [])
            .map((g) => badge(grantLabels[g] || g))
            .join("");
          return `<article class="member">
            <div class="member-head">
              <span class="conv-avatar"><span class="initial-chip tone-${i % 6}">${h(initials(u.name))}</span>${availabilityDot(u.availability)}</span>
              <div>
                <h3>${h(u.name)}</h3>
                <small>${h(u.designation || u.role)} · ${h(u.team)}</small>
              </div>
            </div>
            <p>${h([u.email, u.phone].filter(Boolean).join(" · "))}</p>
            <p><small>Shift: ${h(u.shiftName || "Market Hours")} · ${h(u.employmentType || "Full-time")}${u.joinDate ? " · Joined " + h(date(u.joinDate)) : ""}</small></p>
            ${grants ? `<div class="grants">${grants}</div>` : ""}
            <footer>
              ${badge(u.active ? u.availability || "Active" : "Inactive")}
              <div class="actions">
                ${canEditProfile ? btn("Profile", "editEmployeeProfile", u.id) : ""}
                ${canManageAccess ? btn("Access", "staff", u.id, "ghost") : ""}
                ${canManageAccess && u.active ? btn("Offboard", "offboardEmployee", u.id, "danger") : ""}
                ${u.id !== data.me.id ? btn("Message", "startDm", u.id, "ghost", "chat") : ""}
              </div>
            </footer>
          </article>`;
        })
        .join("")}</div>`
    : empty("No employees match your search.", "No employees found");

  return `<section class="panel">${toolbar}${cards}</section>`;
}

export function hrOnboardingView() {
  const items = data.onboardingItems || [];
  const employees = (data.users || []).filter((u) => u.active && u.role !== "Owner");
  const open = items.filter((i) => i.status !== "Completed").length;
  const done = items.filter((i) => i.status === "Completed").length;

  const grouped = Map.groupBy(items, (i) => i.employeeId);
  const sections = [...grouped]
    .map(([empId, list]) => {
      const empName = list[0]?.employeeName || "Employee";
      const pct = Math.round(
        (list.filter((x) => x.status === "Completed").length * 100) / list.length,
      );
      return `<section class="panel">
        <div class="section-head">
          <div>
            <h2>${h(empName)} · ${h(list[0]?.flow || "Onboarding")}</h2>
            <small>${pct}% complete (${list.filter((x) => x.status === "Completed").length}/${list.length})</small>
          </div>
          <div class="actions">
            ${btn("Add item", "newOnboardingItem", empId, false, "plus")}
          </div>
        </div>
        ${table(
          ["Checklist Item", "Category", "Due", "Status", "Action"],
          list.map((it) =>
            row([
              `<strong>${h(it.title)}</strong>`,
              badge(it.category),
              date(it.dueDate),
              badge(it.status === "Completed" ? "Done" : it.status),
              it.status !== "Completed"
                ? btn("Mark complete", "completeOnboarding", it.id, true, "check")
                : btn("Reopen", "reopenOnboarding", it.id, "ghost"),
            ]),
          ),
        )}
      </section>`;
    })
    .join("");

  return (
    summaryStrip([
      ["Active Employees", employees.length],
      ["Open Checklist Items", open],
      ["Completed Items", done],
      ["Total Tracked", items.length],
    ]) +
    (sections ||
      `<section class="panel">${empty(
        "Start a standard 5-step onboarding or offboarding checklist for any team member.",
        "No checklists started yet",
        btn("Start checklist", "seedChecklistDialog", "", true, "plus"),
      )}</section>`)
  );
}

export function hrAttendanceView() {
  const logs = data.attendanceLogs || [];
  const workloads = data.employeeWorkloads || [];
  const stats = data.hrAnalytics || {};

  const shiftTable = table(
    ["Employee", "Team", "Assigned Shift", "Today Status", "Clock In", "Clock Out", ""],
    workloads.map((w) =>
      row([
        `<strong>${h(w.name)}</strong><small>${h(w.designation)}</small>`,
        h(w.team),
        h(w.shiftName),
        badge(w.attendanceStatus),
        w.clockIn ? moment(w.clockIn) : "—",
        w.clockOut ? moment(w.clockOut) : "—",
        btn("Update", "markAttendance", w.id),
      ]),
    ),
    "No active employees.",
  );

  const historyTable = table(
    ["Date", "Employee", "Shift", "Status", "Clock In", "Clock Out", "Notes"],
    logs.slice(0, 50).map((a) =>
      row([
        date(a.workDate),
        `<strong>${h(a.userName)}</strong><small>${h(a.userTeam)}</small>`,
        h(a.shiftName),
        badge(a.status),
        moment(a.clockIn),
        a.clockOut ? moment(a.clockOut) : "—",
        h(a.note || "—"),
      ]),
    ),
    "Attendance logs appear here as employees clock in or HR records attendance.",
  );

  return (
    summaryStrip([
      ["Active Staff", stats.activeStaff ?? 0],
      ["Present Today", stats.presentToday ?? 0],
      ["On Leave Today", stats.onLeaveToday ?? 0],
      ["Available Now", stats.availableNow ?? 0],
    ]) +
    `<section class="panel"><div class="section-head"><h2>Today’s Shift Roster &amp; Attendance</h2>${btn("Log attendance", "markAttendance", "", true, "clock")}</div>${shiftTable}</section>
     <section class="panel"><div class="section-head"><h2>Recent Attendance Log</h2>${btn("Export CSV", "exportAttendance", "", false, "download")}</div>${historyTable}</section>`
  );
}

export function hrLeaveRequestsView() {
  const all = data.employeeRequests || [];
  const balances = data.leaveBalances || [];
  const pending = all.filter((r) => r.status === "Pending");
  const filtered =
    requestFilter === "All"
      ? all
      : all.filter((r) => r.status === requestFilter);

  const tabs = `<div class="pill-tabs" role="group" aria-label="Filter requests">${[
    ["All", `All (${all.length})`],
    ["Pending", `Pending (${pending.length})`],
    ["Approved", `Approved (${all.filter((r) => r.status === "Approved").length})`],
    ["Rejected", `Rejected (${all.filter((r) => r.status === "Rejected").length})`],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" data-op="requestFilter" data-id="${id}" aria-pressed="${requestFilter === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;

  const reqRows = filtered.map((r) =>
    row([
      `<strong>${h(r.employeeName)}</strong><small>${h(r.subject)}</small>`,
      badge(r.kind) + (r.leaveType ? `<small>${h(r.leaveType)}</small>` : ""),
      r.startDate
        ? `${date(r.startDate)}${r.endDate && r.endDate !== r.startDate ? " – " + date(r.endDate) : ""}${r.daysCount ? ` (${r.daysCount}d)` : ""}`
        : r.amount
          ? money(r.amount)
          : "—",
      h(r.details.slice(0, 90)),
      badge(r.status) +
        (r.reviewerName ? `<small>${h(r.reviewerName)}</small>` : ""),
      r.status === "Pending"
        ? btn("Review", "reviewRequest", r.id, true)
        : "",
    ]),
  );

  const balRows = balances.map((b) =>
    row([
      `<strong>${h(b.userName)}</strong><small>${h(b.userTeam)}</small>`,
      h(b.leaveType),
      b.allocated,
      b.used,
      `<strong>${b.remaining}</strong>`,
      btn("Adjust", "adjustLeave", b.userId + "|" + b.leaveType),
    ]),
  );

  return (
    summaryStrip([
      ["Pending Requests", pending.length],
      ["Approved", all.filter((r) => r.status === "Approved").length],
      ["Rejected", all.filter((r) => r.status === "Rejected").length],
      ["Leave Accounts", balances.length],
    ]) +
    `<section class="panel"><div class="section-head"><h2>Employee Requests Approval Center</h2></div>${tabs}${table(
      ["Employee & Subject", "Type", "Dates / Amount", "Details", "Status", "Action"],
      reqRows,
      "No employee requests in this view.",
    )}</section>
    <section class="panel"><div class="section-head"><h2>Leave Balances (${new Date().getFullYear()})</h2></div>${table(
      ["Employee", "Leave Type", "Allocated", "Used", "Remaining", ""],
      balRows,
      "No leave balances configured.",
    )}</section>`
  );
}

export function hrPerformanceWorkloadView() {
  const workloads = data.employeeWorkloads || [];
  const targets = data.targets || [];
  const manageTargets =
    permission.owner || permission.manager || (permission.hr && permission.staff);

  return (
    `<section class="panel">
      <div class="section-head"><h2>Support Performance &amp; Team Workload</h2></div>
      ${table(
        ["Employee", "Role / Team", "Open Tickets", "Resolved", "Resolution %", "SLA %", "Avg FRT", "CSAT", "Open Tasks"],
        workloads.map((w) =>
          row([
            `<strong>${h(w.name)}</strong><small>${h(w.designation)}</small>`,
            `${h(w.role)} · ${h(w.team)}`,
            w.openCount + w.inProgressCount,
            w.resolvedCount,
            w.resolutionRate + "%",
            badge(w.slaCompliance >= 90 ? "On track" : w.slaCompliance >= 75 ? "At risk" : "Breached") + `<small>${w.slaCompliance}%</small>`,
            duration(w.avgFirstResponseMinutes),
            w.avgCsat ? `${w.avgCsat}/5` : "—",
            `${w.tasksOpen} open / ${w.tasksCompleted} done`,
          ]),
        ),
        "No active employees to monitor.",
      )}
    </section>
    <section class="panel">
      <div class="section-head"><h2>Monthly Activity Targets</h2>${manageTargets ? btn("Set target", "target", "", true, "plus") : ""}</div>
      ${table(
        ["Month", "Team Member", "Activity", "Completed", "Goal", "Progress", ...(manageTargets ? [""] : [])],
        targets.map((t) =>
          row([
            h(t.month),
            h(t.assigneeName),
            h(t.metric),
            t.actual,
            t.goal,
            `<div class="goal-progress"><progress class="${t.actual >= t.goal ? "complete" : ""}" value="${Math.min(t.actual, t.goal)}" max="${t.goal}"></progress><span>${Math.round((t.actual / t.goal) * 100)}%</span></div>`,
            ...(manageTargets ? [btn("Edit", "target", t.id)] : []),
          ]),
        ),
        "No monthly targets set yet.",
      )}
    </section>`
  );
}

export function hrDocumentsView() {
  const docs = data.employeeDocuments || [];
  return `<section class="panel">
    <div class="section-head"><h2>Employee Documents &amp; HR Policies</h2>${btn("Add document", "newHrDocument", "", true, "plus")}</div>
    ${table(
      ["Document", "Category", "Assigned To", "File", "Acknowledgment", "Added"],
      docs.map((d) =>
        row([
          `<strong>${h(d.title)}</strong>`,
          badge(d.category),
          h(d.employeeName),
          d.attachmentId
            ? `<a class="attachment-chip" href="/api/attachments/${encodeURIComponent(d.attachmentId)}" download="${h(d.attachmentName || "document")}">${icon("file")}<span>${h(d.attachmentName || "Download")}</span>${d.attachmentSize ? `<small>${h(fileSize(d.attachmentSize))}</small>` : ""}</a>`
            : '<span class="muted">Policy record</span>',
          d.acknowledged
            ? badge("Confirmed") + `<small>${h(date(d.acknowledgedAt))}</small>`
            : btn("Mark acknowledged", "ackDocument", d.id, "ghost", "check"),
          date(d.createdAt),
        ]),
      ),
      "Add HR policies, handbooks, or employment contracts to track acknowledgments.",
    )}
  </section>`;
}

export function hrMilestonesView() {
  const recognitions = data.recognitions || [];
  const milestones = data.milestones || [];

  return `<div class="overview-grid">
    <section class="panel">
      <div class="section-head"><h2>Team Recognition &amp; Kudos</h2>${btn("Give recognition", "newRecognition", "", true, "award")}</div>
      ${
        recognitions.length
          ? `<div class="announcement-list">${recognitions
              .map(
                (r) => `<article class="announcement-card is-pinned">
                  <div class="announcement-head">
                    <strong>${h(r.recipientName)}</strong>
                    ${badge(r.badgeLabel)}
                  </div>
                  <p>${h(r.message)}</p>
                  <small>Recognized by ${h(r.senderName)} · ${h(moment(r.createdAt))}</small>
                </article>`,
              )
              .join("")}</div>`
          : empty("Celebrate SLA champions and team milestones here.", "No recognitions yet")
      }
    </section>
    <section class="panel">
      <div class="section-head"><h2>Employee Milestones</h2></div>
      ${table(
        ["Employee", "Team", "Milestone", "Date"],
        milestones.map((m) =>
          row([h(m.name), h(m.team), badge(m.kind), date(m.date)]),
        ),
        "Add join dates and birthdays on employee profiles to track milestones.",
      )}
    </section>
  </div>`;
}

export function hrReportsView() {
  const stats = data.hrAnalytics || {};
  const workloads = data.employeeWorkloads || [];
  const teams = Map.groupBy(data.users || [], (u) => u.team || "Unassigned");

  return (
    summaryStrip([
      ["Total Staff", stats.totalStaff ?? 0],
      ["Active Staff", stats.activeStaff ?? 0],
      ["Present Today", stats.presentToday ?? 0],
      ["Pending Requests", stats.pendingRequests ?? 0],
    ]) +
    `<section class="panel">
      <div class="section-head">
        <h2>HR Exports</h2>
        <div class="actions">
          ${btn("Export Employees CSV", "exportEmployees", "", false, "download")}
          ${btn("Export Attendance CSV", "exportAttendance", "", false, "download")}
          ${btn("Export Requests CSV", "exportRequests", "", false, "download")}
        </div>
      </div>
      ${table(
        ["Team", "Total Members", "Active", "Available Now"],
        [...teams].map(([team, members]) =>
          row([
            `<strong>${h(team)}</strong>`,
            members.length,
            members.filter((m) => m.active).length,
            members.filter((m) => m.active && m.availability === "Available").length,
          ]),
        ),
      )}
    </section>
    <section class="panel">
      <div class="section-head"><h2>Support Productivity Summary</h2></div>
      ${table(
        ["Employee", "Assigned Tickets", "Resolved", "SLA Compliance", "Tasks Done"],
        workloads.map((w) =>
          row([
            h(w.name),
            w.assignedTotal,
            w.resolvedCount,
            w.slaCompliance + "%",
            w.tasksCompleted,
          ]),
        ),
        "No employee productivity data yet.",
      )}
    </section>`
  );
}


/* ---------- HR Lead Management & Workload Distribution (Phase 03) ---------- */
export function hrLeadManagementView() {
  const allLeads = (data.leads || []).filter((l) => !l.archivedAt);
  const unassigned = allLeads.filter((l) => !l.assigneeId && !l.private);
  const assigned = allLeads.filter((l) => Boolean(l.assigneeId));
  const custIndex = buildCustomerIndex(data);
  const activeEmployees = (data.users || []).filter(
    (u) => u.active && u.role === "Employee",
  );
  const workloads = data.employeeWorkloads || [];
  const assignments = (data.assignments || []).slice(0, 20);

  const tabs = `<div class="workspace-tabs" role="tablist" aria-label="HR Lead Management sections">${[
    ["queue", `Incoming Queue (${allLeads.length})`],
    ["unassigned", `Unassigned (${unassigned.length})`],
    ["assigned", `Assigned (${assigned.length})`],
    ["allocate", `Bulk Allocate (${unassigned.length})`],
    ["ai_rules", "AI Assignment (Future Contract)"],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" role="tab" data-op="hrLeadTab" data-id="${id}" aria-selected="${hrLeadTab === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;

  const strip = summaryStrip([
    ["Total Incoming Leads", allLeads.length],
    ["Unassigned Queue", unassigned.length],
    ["Assigned Leads", assigned.length],
    ["Available Employees", activeEmployees.filter((e) => (e.availability || "Available") === "Available").length],
  ]);

  if (hrLeadTab === "allocate") {
    const selectedSet = new Set(bulkLeadIds);
    const maxLoad = Math.max(
      1,
      ...activeEmployees.map(
        (e) =>
          assigned.filter((l) => l.assigneeId === e.id).length +
          (workloads.find((w) => w.id === e.id)?.openCount || 0),
      ),
    );

    const quotaForm = `<section class="panel alloc-card">
      <div class="section-head">
        <div>
          <h2>Manual Bulk Lead Distribution</h2>
          <p class="muted">Enter how many unassigned leads to assign to each employee (e.g., 4 / 5 / 6 out of ${unassigned.length}) or select leads below and batch assign.</p>
        </div>
        <span class="badge info">${unassigned.length} remaining</span>
      </div>
      ${
        activeEmployees.length && unassigned.length
          ? `<form id="hr-bulk-quota-form" class="alloc-card">
              ${activeEmployees
                .map((emp) => {
                  const empLeads = assigned.filter((l) => l.assigneeId === emp.id).length;
                  const empTickets = workloads.find((w) => w.id === emp.id)?.openCount || 0;
                  return `<div class="alloc-emp-row">
                    <div>
                      <strong>${h(emp.name)}</strong>
                      <small>${availabilityDot(emp.availability)} ${h(emp.availability || "Available")} · ${empLeads} leads · ${empTickets} open tickets</small>
                    </div>
                    <label class="inline-field">
                      <span>Assign</span>
                      <input type="number" class="alloc-count-input" name="emp_${h(emp.id)}" min="0" max="${unassigned.length}" value="0" aria-label="Lead count for ${h(emp.name)}">
                    </label>
                  </div>`;
                })
                .join("")}
              <div class="bulk-quota-summary" id="bulk-quota-summary" data-available="${unassigned.length}">
                <span>Allocated: <strong>0</strong> / ${unassigned.length}</span>
                <span>Remaining unassigned: <strong>${unassigned.length}</strong></span>
              </div>
              <div class="actions">
                <button type="submit" class="btn primary">${icon("check")}Confirm Bulk Distribution</button>
                ${btn("Even split preview", "evenSplitQuota", "", false)}
              </div>
            </form>`
          : empty(
              unassigned.length
                ? "Add active Employee accounts to allocate incoming leads."
                : "Every incoming lead is currently assigned.",
              unassigned.length ? "No employees available" : "Unassigned queue clear",
            )
      }
      <hr>
      <h3>Employee Workload Overview</h3>
      ${activeEmployees
        .map((emp) => {
          const empLeads = assigned.filter((l) => l.assigneeId === emp.id).length;
          const empTickets = workloads.find((w) => w.id === emp.id)?.openCount || 0;
          return barGauge(
            `${emp.name} (${emp.availability || "Available"})`,
            empLeads + empTickets,
            maxLoad,
            empLeads + empTickets >= maxLoad ? "warn" : "accent",
            `${empLeads} leads · ${empTickets} tickets`,
          );
        })
        .join("")}
    </section>`;

    const checkboxList = `<section class="panel">
      <div class="section-head">
        <div>
          <h2>Select Specific Unassigned Leads (${selectedSet.size} selected)</h2>
          <p class="muted">Pick individual leads and assign them directly to one employee.</p>
        </div>
        ${
          selectedSet.size && activeEmployees.length
            ? `<form id="hr-selected-assign-form" class="actions">
                <select name="assigneeId" aria-label="Target employee">${opts(
                  activeEmployees.map((e) => [e.id, `${e.name} (${e.availability || "Available"})`]),
                  activeEmployees[0]?.id || "",
                )}</select>
                <button type="submit" class="btn primary">Assign ${selectedSet.size} selected</button>
              </form>`
            : ""
        }
      </div>
      ${
        unassigned.length
          ? table(
              ["Pick", "Lead ID & Customer", "Stage", "Source", "Received"],
              unassigned.map((l) => {
                const prof = custIndex.byLeadId.get(l.id);
                const checked = selectedSet.has(l.id);
                return row([
                  `<input type="checkbox" data-bulk-lead="${h(l.id)}" ${checked ? "checked" : ""} aria-label="Select ${h(l.name)}">`,
                  `<strong>${h(l.name)}</strong><small class="mono-code">${h(prof?.leadId || permanentLeadId(l))} · ${h(l.phone || l.email || "")}</small>`,
                  badge(l.stage),
                  h(l.source || "Direct"),
                  date(l.createdAt),
                ]);
              }),
            )
          : empty("All leads have an owner right now.", "Nothing unassigned")
      }
      ${
        assignments.length
          ? `<hr><h3>Recent Assignment History</h3>${table(
              ["Lead", "Changed By", "From", "To", "When"],
              assignments.slice(0, 8).map((a) =>
                row([
                  h(allLeads.find((l) => l.id === a.leadId)?.name || "Lead"),
                  h(a.actorName),
                  h(a.previousName || "Queue"),
                  h(a.recipientName || "Queue"),
                  moment(a.at),
                ]),
              ),
            )}`
          : ""
      }
    </section>`;

    return tabs + strip + `<div class="bulk-alloc-grid">${checkboxList}${quotaForm}</div>`;
  }

  if (hrLeadTab === "ai_rules") {
    const cfg = aiAssignmentContract.getConfig();
    const preview = aiAssignmentContract.previewDistribution(unassigned, activeEmployees);
    return (
      tabs +
      strip +
      `<div class="banner" role="status">${icon("sparkle")}<div><strong>Intelligent Lead Assignment Policy</strong><p>Manual assignment is live today. This workspace persists allocation rules to the backend and shows a dry-run preview (human override is always preserved).</p></div><span class="contract-pill">${h(aiAssignmentContract.contractName)}</span></div>
      <div class="overview-grid">
        <section class="panel">
          <div class="section-head"><h2>Future Assignment Criteria</h2></div>
          <form id="hr-ai-assign-form" class="prefs-form">
            <label class="settings-row">
              <span><strong>Max Active Leads per Employee</strong><small>Fairness cap before routing to overflow queue</small></span>
              <input type="number" name="maxActiveLeadsPerEmployee" class="alloc-count-input" min="1" max="100" value="${cfg.maxActiveLeadsPerEmployee}">
            </label>
            ${[
              ["availability", "Employee Availability", "Prioritize Available staff; skip Busy/Away"],
              ["currentWorkload", "Current Workload", "Balance active leads + open support tickets"],
              ["expertiseMatch", "Employee Expertise", "Match broker/segment skills to trader query"],
              ["leadPriority", "Lead Priority", "Route high-intent/urgent enquiries first"],
              ["customerContinuity", "Customer Continuity", "Prefer previous owner for returning customers"],
              ["shiftSchedule", "Shift Availability", "Assign only within active market-hour shifts"],
              ["fairnessCap", "Assignment Fairness", "Distribute evenly and queue remainder"],
              ["humanOverrideAlwaysAllowed", "Human Override", "HR and Owner can always reassign manually"],
            ]
              .map(
                ([k, lbl, hint]) => `<label class="settings-row pref-toggle">
                  <span><strong>${h(lbl)}</strong><small>${h(hint)}</small></span>
                  <input type="checkbox" name="${k}" ${cfg.factors[k] ? "checked" : ""}>
                </label>`,
              )
              .join("")}
            <div class="actions"><button type="submit" class="btn primary">Save Future Policy Contract</button></div>
          </form>
        </section>
        <section class="panel">
          <div class="section-head"><h2>Dry-Run Distribution Preview</h2><span class="badge info">Simulation Only</span></div>
          <p class="muted">Previewing <strong>${unassigned.length} unassigned lead(s)</strong> across <strong>${preview.eligibleCount} available employee(s)</strong>:</p>
          ${
            preview.allocations.length
              ? table(
                  ["Available Employee", "Team", "Proposed Allocation"],
                  preview.allocations.map((a) =>
                    row([
                      `<strong>${h(a.name)}</strong>`,
                      h(a.team),
                      `<strong class="mono-code">${a.proposedCount} lead${a.proposedCount === 1 ? "" : "s"}</strong>`,
                    ]),
                  ),
                ) +
                `<p class="muted"><strong>Unallocated overflow queue:</strong> ${preview.remainder} lead(s) — auto-assigned in future backend once an employee completes a lead and becomes available.</p>`
              : empty("Add unassigned leads and available employees to preview balanced distribution.", "No preview rows")
          }
        </section>
      </div>`
    );
  }

  // Incoming Queue | Unassigned | Assigned table
  const baseList =
    hrLeadTab === "unassigned"
      ? unassigned
      : hrLeadTab === "assigned"
        ? assigned
        : allLeads;
  const needle = leadSearch.trim().toLowerCase();
  const filtered = baseList.filter((l) => {
    if (leadStageFilter && l.stage !== leadStageFilter) return false;
    if (!needle) return true;
    const prof = custIndex.byLeadId.get(l.id);
    return [l.name, l.email, l.phone, l.source, l.stage, prof?.customerId, prof?.leadId]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  const toolbar = `<div class="toolbar">
    <label class="search-box">${icon("search")}<input id="hr-lead-search" type="search" placeholder="Search lead by name, RR-L-0001, RR-C-0001, phone, email, source…" aria-label="Search leads" value="${h(leadSearch)}"></label>
    <select id="hr-lead-stage" aria-label="Filter by stage">${opts(
      [...stages, "Won"].map((s) => [s, s]),
      leadStageFilter,
      "All stages",
    )}</select>
    ${btn("Export CSV", "exportLeads", "", false, "download")}
  </div>`;

  return (
    tabs +
    strip +
    `<section class="panel">
      ${toolbar}
      ${
        filtered.length
          ? table(
              ["Lead & Customer ID", "Contact", "Source", "Stage", "Assigned To", "Actions"],
              filtered.slice(0, 60).map((l) => {
                const prof = custIndex.byLeadId.get(l.id);
                const dup = prof?.duplicateCandidates?.length ? ` ${badge("Review Duplicate")}` : "";
                return row([
                  `<strong>${h(l.name)}</strong>${dup}<small class="mono-code">${h(prof?.leadId || permanentLeadId(l))} · ${h(prof?.customerId || "")}</small>`,
                  `<small>${h([l.email, l.phone].filter(Boolean).join(" · ") || "—")}</small>`,
                  h(l.source || "Direct"),
                  badge(l.stage),
                  l.assigneeId ? h(person(l.assigneeId)?.name || "Assigned") : badge("Unassigned"),
                  `<div class="actions">${btn(l.assigneeId ? "Reassign" : "Assign", "assign", l.id, !l.assigneeId)}${btn("History", "history", l.id, "ghost")}</div>`,
                ]);
              }),
            )
          : empty("No leads match the current filter.", "No leads found", btn("Add lead", "create", "", true, "plus"))
      }
    </section>`
  );
}
