import { safe as h, dayKey } from "../lib/ui-model.mjs";
import { saved, showDialog } from "../core/dialog.mjs";
import { command } from "../core/api.mjs";
import { hooks } from "../core/hooks.mjs";
import { data } from "../core/state.mjs";
import { person } from "../core/state-selectors.mjs";
import { inputField, selectField, textField } from "../lib/html.mjs";

const fields = (...items) => '<div class="form-grid">' + items.join("") + "</div>";

const SHIFTS = [
  "Market Hours (09:00-17:30 IST)",
  "Pre-Market Support (08:00-16:30 IST)",
  "Extended Desk (11:00-19:30 IST)",
  "General Ops (10:00-18:30 IST)",
];

export function editEmployeeProfileDialog(userId) {
  const u = person(userId);
  if (!u) return;
  const managers = (data.users || []).filter(
    (m) => m.active && ["Owner", "Manager", "HR"].includes(m.role) && m.id !== u.id,
  );
  showDialog(
    `Employee profile · ${u.name}`,
    fields(
      inputField("Designation / Title", "designation", u.designation || u.role, "text", 'maxlength="120"'),
      inputField("Phone", "phone", u.phone || "", "tel", 'maxlength="60"'),
      selectField(
        "Shift",
        "shiftName",
        SHIFTS.map((s) => [s, s]),
        u.shiftName || SHIFTS[0],
      ),
      selectField(
        "Employment type",
        "employmentType",
        ["Full-time", "Part-time", "Contract", "Intern"].map((t) => [t, t]),
        u.employmentType || "Full-time",
      ),
      selectField(
        "Reporting manager",
        "managerId",
        managers.map((m) => [m.id, `${m.name} (${m.role})`]),
        u.managerId || "",
        "None",
      ),
      inputField("Join date", "joinDate", u.joinDate || "", "date"),
      inputField("Birthday", "birthday", u.birthday || "", "date"),
    ),
    (f) =>
      saved(
        "updateEmployeeProfile",
        { ...f, userId: u.id },
        `${u.name}'s profile updated.`,
      ),
    "Save profile",
  );
}

export function reviewRequestDialog(requestId) {
  const r = (data.employeeRequests || []).find((x) => x.id === requestId);
  if (!r) return;
  showDialog(
    `Review request · ${r.employeeName}`,
    `<p class="subtitle">${h(r.kind)} · ${h(r.subject)}</p><p>${h(r.details)}</p>` +
      selectField(
        "Decision",
        "decision",
        [
          ["Approved", "Approve request"],
          ["Rejected", "Reject request"],
        ],
        "Approved",
      ) +
      textField("HR review note (optional)", "reviewNote", "", false),
    (f) =>
      saved(
        "reviewRequest",
        {
          id: r.id,
          version: r.version,
          decision: f.decision,
          reviewNote: f.reviewNote,
        },
        `Request ${f.decision.toLowerCase()}.`,
      ),
    "Submit decision",
  );
}

export function adjustLeaveDialog(key) {
  const [userId, leaveType] = String(key || "").split("|");
  const bal = (data.leaveBalances || []).find(
    (b) => b.userId === userId && b.leaveType === leaveType,
  );
  if (!bal) return;
  showDialog(
    `Adjust leave · ${bal.userName}`,
    `<p class="subtitle">${h(bal.leaveType)} (${bal.year})</p>` +
      fields(
        inputField("Allocated days", "allocated", String(bal.allocated), "number", 'required min="0" max="365" step="0.5"'),
        inputField("Used days", "used", String(bal.used), "number", 'required min="0" max="365" step="0.5"'),
      ),
    (f) =>
      saved(
        "adjustLeaveBalance",
        {
          userId: bal.userId,
          leaveType: bal.leaveType,
          allocated: Number(f.allocated),
          used: Number(f.used),
          year: bal.year,
        },
        "Leave balance updated.",
      ),
    "Update balance",
  );
}

export function markAttendanceDialog(userId = "") {
  const active = (data.users || []).filter((u) => u.active);
  showDialog(
    "Log / Update Attendance",
    fields(
      selectField(
        "Employee",
        "userId",
        active.map((u) => [u.id, `${u.name} (${u.team})`]),
        userId || active[0]?.id || "",
      ),
      inputField("Work date", "workDate", dayKey(), "date", "required"),
      selectField(
        "Attendance status",
        "status",
        ["Present", "Late", "Half Day", "Remote", "On Leave", "Absent"].map((s) => [s, s]),
        "Present",
      ),
      selectField(
        "Shift",
        "shiftName",
        SHIFTS.map((s) => [s, s]),
        SHIFTS[0],
      ),
      inputField("Note (optional)", "note", "", "text", 'maxlength="250"'),
    ),
    (f) => saved("markAttendanceAdmin", f, "Attendance updated."),
    "Save attendance",
  );
}

export function seedChecklistDialog() {
  const active = (data.users || []).filter((u) => u.active && u.role !== "Owner");
  showDialog(
    "Start Onboarding / Offboarding Checklist",
    fields(
      selectField(
        "Employee",
        "employeeId",
        active.map((u) => [u.id, `${u.name} (${u.role} · ${u.team})`]),
        active[0]?.id || "",
      ),
      selectField(
        "Workflow",
        "flow",
        [
          ["Onboarding", "Standard 5-step Onboarding"],
          ["Offboarding", "Standard 3-step Offboarding"],
        ],
        "Onboarding",
      ),
    ),
    (f) =>
      saved("seedOnboardingChecklist", f, `${f.flow} checklist created.`),
    "Start checklist",
  );
}

export function newOnboardingItemDialog(employeeId = "") {
  const active = (data.users || []).filter((u) => u.active && u.role !== "Owner");
  showDialog(
    "Add checklist item",
    fields(
      selectField(
        "Employee",
        "employeeId",
        active.map((u) => [u.id, u.name]),
        employeeId || active[0]?.id || "",
      ),
      selectField(
        "Flow",
        "flow",
        [
          ["Onboarding", "Onboarding"],
          ["Offboarding", "Offboarding"],
        ],
        "Onboarding",
      ),
      inputField("Checklist item", "title", "", "text", 'required maxlength="180"'),
      inputField("Category", "category", "HR & Legal", "text", 'maxlength="80"'),
      inputField("Due date", "dueDate", dayKey(), "date"),
    ),
    (f) => saved("createOnboardingItem", f, "Checklist item added."),
    "Add item",
  );
}

export function newHrDocumentDialog() {
  const active = (data.users || []).filter((u) => u.active);
  showDialog(
    "Add HR document / policy",
    fields(
      inputField("Document title", "title", "", "text", 'required maxlength="180"'),
      selectField(
        "Category",
        "category",
        ["Policy", "Contract", "NDA", "Handbook", "Payroll", "Other"].map((c) => [c, c]),
        "Policy",
      ),
      selectField(
        "Assign to employee",
        "employeeId",
        active.map((u) => [u.id, `${u.name} (${u.team})`]),
        "",
        "All Employees (Company Policy)",
      ),
    ),
    (f) => saved("createEmployeeDocument", f, "HR document added."),
    "Save document",
  );
}

export function newRecognitionDialog() {
  const active = (data.users || []).filter((u) => u.active && u.id !== data.me.id);
  showDialog(
    "Recognize team member",
    fields(
      selectField(
        "Recipient",
        "recipientId",
        active.map((u) => [u.id, `${u.name} (${u.team})`]),
        active[0]?.id || "",
      ),
      selectField(
        "Badge",
        "badgeLabel",
        [
          "SLA Champion",
          "Customer Hero",
          "Team Player",
          "Broker Sync Expert",
          "Work Anniversary",
        ].map((b) => [b, b]),
        "SLA Champion",
      ),
      textField("Recognition message", "message", "", true),
    ),
    (f) => saved("createRecognition", f, "Recognition published."),
    "Publish kudos",
  );
}


export function offboardEmployeeDialog(userId) {
  const u = person(userId);
  if (!u || u.role === "Owner") return;
  const peers = (data.users || []).filter(
    (m) => m.active && m.id !== u.id && m.role !== "Owner",
  );
  const openAssignedLeads = (data.leads || []).filter(
    (l) => l.assigneeId === u.id && !["Won", "Lost"].includes(l.stage) && !l.archivedAt,
  );
  const openAssignedTickets = (data.tickets || []).filter(
    (t) => t.assigneeId === u.id && !["Resolved", "Closed"].includes(t.status),
  );
  showDialog(
    `Authorized Offboarding · ${u.name}`,
    `<div class="ticket-alert danger"><div><strong>Human-Authorized Deactivation (Preserves Historical Records)</strong><p>Historical tickets, leads, attendance, and audit records are permanently preserved. Active sessions are revoked immediately.</p></div></div>` +
      `<p class="subtitle">Current workload to hand over: <strong>${openAssignedLeads.length} open lead(s)</strong> · <strong>${openAssignedTickets.length} active ticket(s)</strong></p>` +
      fields(
        selectField(
          "Offboarding reason",
          "reason",
          [
            ["Resignation", "Resignation"],
            ["Role Transition", "Role Transition"],
            ["Contract Completed", "Contract Completed"],
            ["Performance Separation", "Performance Separation"],
            ["Policy / Authorized Review", "Policy / Authorized Review"],
          ],
          "Resignation",
        ),
        selectField(
          "Reassign active leads & tickets to",
          "reassignTo",
          peers.map((p) => [p.id, `${p.name} (${p.role} · ${p.availability || "Available"})`]),
          peers[0]?.id || "",
          "Return to unassigned queue / Owner",
        ),
        textField("Offboarding & handover notes (logged in audit)", "notes", "", true),
        inputField(
          'Type "OFFBOARD" to confirm authorized deactivation',
          "confirm",
          "",
          "text",
          'required placeholder="OFFBOARD"',
        ),
      ),
    async (f) => {
      if (String(f.confirm || "").trim().toUpperCase() !== "OFFBOARD") {
        throw new Error('Type "OFFBOARD" to confirm account deactivation.');
      }
      if (f.reassignTo) {
        for (const l of openAssignedLeads) {
          await command("assign", { leadId: l.id, version: l.version, assigneeId: f.reassignTo }).catch(() => {});
        }
        for (const t of openAssignedTickets) {
          await command("updateTicket", { id: t.id, version: t.version, assigneeId: f.reassignTo }).catch(() => {});
        }
      }
      await command("staff", {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        team: u.team,
        grants: u.grants || [],
        active: false,
      });
      await hooks.refresh();
      return `${u.name} offboarded and historical records preserved.`;
    },
    "Confirm offboarding",
    "danger",
  );
}
