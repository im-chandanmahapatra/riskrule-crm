import { randomUUID } from "node:crypto";
import { now, today, fail, requireAccess, str, required, date } from "./validation.mjs";
import { computePerformanceMetrics } from "./tickets.mjs";
import { pushNotification } from "./notes.mjs";

export const DEFAULT_LEAVE_ALLOCATIONS = [
  ["Casual Leave", 12],
  ["Sick Leave", 8],
  ["Earned Leave", 15],
];

export const DEFAULT_ONBOARDING_STEPS = [
  ["Complete KYC & employment agreement signing", "HR & Legal"],
  ["Provision RiskRule CRM & support email access", "IT & Access"],
  ["Walkthrough Dhan, Angel One & Zerodha sync playbooks", "Product Training"],
  ["Shadow 5 live customer support tickets with senior agent", "Support Desk"],
  ["Complete 30-day SLA & Escalation Matrix review", "Probation"],
];

export const DEFAULT_OFFBOARDING_STEPS = [
  ["Reassign all open customer support tickets & leads", "Support Desk"],
  ["Revoke RiskRule CRM, Broker Sandbox & Razorpay access", "IT & Access"],
  ["Collect company devices & finalize exit documentation", "HR & Legal"],
];

export const SHIFT_OPTIONS = [
  "Market Hours (09:00-17:30 IST)",
  "Pre-Market Support (08:00-16:30 IST)",
  "Extended Desk (11:00-19:30 IST)",
  "General Ops (10:00-18:30 IST)",
];

const canManageHr = (me) => me.role === "Owner" || me.role === "HR";

export async function deductLeaveBalance(q, userId, leaveType, days) {
  if (!leaveType || !days || days <= 0) return;
  const year = Number(today().slice(0, 4));
  const [existing] = await q(
    "SELECT * FROM leave_balances WHERE user_id=? AND leave_type=? AND year=?",
    userId,
    leaveType,
    year,
  );
  if (existing) {
    await q(
      "UPDATE leave_balances SET used=? WHERE id=?",
      Number(existing.used || 0) + Number(days),
      existing.id,
    );
  } else {
    const defAlloc =
      DEFAULT_LEAVE_ALLOCATIONS.find(([t]) => t === leaveType)?.[1] ?? 12;
    await q(
      "INSERT INTO leave_balances(id,user_id,leave_type,allocated,used,year) VALUES(?,?,?,?,?,?)",
      randomUUID(),
      userId,
      leaveType,
      defAlloc,
      Number(days),
      year,
    );
  }
}

export async function hrState(
  q,
  me,
  users,
  tickets,
  tasks,
  employeeRequests,
  attendanceLogs,
) {
  const year = Number(today().slice(0, 4));
  const todayKey = today();
  const isHrOrOwner = canManageHr(me);

  const [rawBalances, onboardingItems, rawDocs, recognitions] =
    await Promise.all([
      isHrOrOwner
        ? q("SELECT * FROM leave_balances WHERE year=? ORDER BY user_id,leave_type", year)
        : q(
            "SELECT * FROM leave_balances WHERE user_id=? AND year=? ORDER BY leave_type",
            me.id,
            year,
          ),
      isHrOrOwner
        ? q("SELECT * FROM onboarding_items ORDER BY CASE status WHEN 'Pending' THEN 0 WHEN 'In Progress' THEN 1 ELSE 2 END, due_date ASC, created_at DESC")
        : q(
            "SELECT * FROM onboarding_items WHERE employee_id=? ORDER BY created_at DESC",
            me.id,
          ),
      isHrOrOwner
        ? q("SELECT d.*, a.filename AS attachment_name, a.size_bytes AS attachment_size FROM employee_documents d LEFT JOIN attachments a ON a.id=d.attachment_id ORDER BY d.created_at DESC")
        : q(
            "SELECT d.*, a.filename AS attachment_name, a.size_bytes AS attachment_size FROM employee_documents d LEFT JOIN attachments a ON a.id=d.attachment_id WHERE d.employee_id IS NULL OR d.employee_id=? ORDER BY d.created_at DESC",
            me.id,
          ),
      q("SELECT * FROM recognitions ORDER BY created_at DESC LIMIT 40"),
    ]);

  // Synthesize default leave balances cleanly (read-only safe) for active staff without DB rows yet
  const targetUsers = isHrOrOwner
    ? users.filter((u) => u.active)
    : users.filter((u) => u.id === me.id);
  const balMap = new Map(
    rawBalances.map((b) => [`${b.userId}|${b.leaveType}`, b]),
  );
  const leaveBalances = [];
  for (const u of targetUsers) {
    for (const [leaveType, defAlloc] of DEFAULT_LEAVE_ALLOCATIONS) {
      const row = balMap.get(`${u.id}|${leaveType}`);
      const allocated = row ? Number(row.allocated) : defAlloc;
      const used = row ? Number(row.used) : 0;
      leaveBalances.push({
        id: row?.id || `${u.id}|${leaveType}`,
        userId: u.id,
        userName: u.name,
        userRole: u.role,
        userTeam: u.team,
        leaveType,
        allocated,
        used,
        remaining: Math.max(0, allocated - used),
        year,
      });
    }
  }

  const userById = new Map(users.map((u) => [u.id, u]));
  const employeeDocuments = rawDocs.map((d) => ({
    ...d,
    acknowledged: Boolean(d.acknowledged),
    employeeName: d.employeeId
      ? userById.get(d.employeeId)?.name || "Employee"
      : "All Employees",
  }));

  const onboarding = onboardingItems.map((item) => ({
    ...item,
    employeeName: userById.get(item.employeeId)?.name || "Employee",
    employeeRole: userById.get(item.employeeId)?.role || "Employee",
    employeeTeam: userById.get(item.employeeId)?.team || "",
  }));

  // Per-employee workload & support performance (for HR & Owner)
  let employeeWorkloads = [];
  if (isHrOrOwner || me.role === "Manager") {
    const ticketsByAssignee = new Map();
    for (const t of tickets) {
      if (!t.assigneeId) continue;
      let list = ticketsByAssignee.get(t.assigneeId);
      if (!list) {
        list = [];
        ticketsByAssignee.set(t.assigneeId, list);
      }
      list.push(t);
    }
    const todayAttByUser = new Map();
    for (const a of attendanceLogs) {
      if (a.workDate === todayKey && !todayAttByUser.has(a.userId)) {
        todayAttByUser.set(a.userId, a);
      }
    }
    employeeWorkloads = users
      .filter((u) => u.active && (isHrOrOwner || u.team === me.team))
      .map((u) => {
        const empTickets = ticketsByAssignee.get(u.id) || [];
        const perf = computePerformanceMetrics(empTickets, tasks, u.id);
        const todayAtt = todayAttByUser.get(u.id);
        return {
          id: u.id,
          name: u.name,
          email: u.email || "",
          role: u.role,
          team: u.team,
          designation: u.designation || u.role,
          shiftName: u.shiftName || SHIFT_OPTIONS[0],
          availability: u.availability || "Available",
          joinDate: u.joinDate || "",
          attendanceStatus: todayAtt?.status || "Not clocked in",
          clockIn: todayAtt?.clockIn || "",
          clockOut: todayAtt?.clockOut || "",
          ...perf,
        };
      });
  }

  // Milestones (upcoming birthdays / work anniversaries)
  const milestones = users
    .filter((u) => u.active && (u.birthday || u.joinDate))
    .flatMap((u) => {
      const list = [];
      if (u.birthday) {
        list.push({
          userId: u.id,
          name: u.name,
          team: u.team,
          kind: "Birthday",
          date: u.birthday,
        });
      }
      if (u.joinDate) {
        list.push({
          userId: u.id,
          name: u.name,
          team: u.team,
          kind: "Work Anniversary",
          date: u.joinDate,
        });
      }
      return list;
    });

  const activeStaff = users.filter((u) => u.active);
  const todayLogs = attendanceLogs.filter((a) => a.workDate === todayKey);
  const hrAnalytics = {
    totalStaff: users.length,
    activeStaff: activeStaff.length,
    presentToday: todayLogs.filter((a) =>
      ["Present", "Remote", "Late", "Half Day"].includes(a.status),
    ).length,
    onLeaveToday: todayLogs.filter((a) => a.status === "On Leave").length,
    availableNow: activeStaff.filter((u) => u.availability === "Available").length,
    pendingRequests: employeeRequests.filter((r) => r.status === "Pending").length,
    openOnboarding: onboarding.filter((o) => o.status !== "Completed").length,
    unacknowledgedDocs: employeeDocuments.filter((d) => !d.acknowledged).length,
    recognitionCount: recognitions.length,
  };

  return {
    leaveBalances,
    onboardingItems: onboarding,
    employeeDocuments,
    recognitions,
    milestones,
    employeeWorkloads,
    hrAnalytics,
  };
}

export async function changeHr(q, me, users, x, log) {
  const userById = new Map(users.map((u) => [u.id, u]));

  switch (x.action) {
    case "updateEmployeeProfile": {
      requireAccess(
        me.role === "Owner" ||
          (me.role === "HR" && (me.grants || []).includes("staff")) ||
          me.role === "HR",
      );
      const target = userById.get(x.userId);
      if (!target) fail("Employee unavailable.", 404);
      if (me.role === "HR" && target.role === "Owner")
        fail("HR cannot edit the Owner profile.", 403);
      const phone = str(x.phone, 60);
      const designation = str(x.designation, 120);
      const shiftName = str(x.shiftName, 120) || SHIFT_OPTIONS[0];
      const joinDate = x.joinDate ? date(x.joinDate) : "";
      const employmentType = ["Full-time", "Part-time", "Contract", "Intern"].includes(
        x.employmentType,
      )
        ? x.employmentType
        : "Full-time";
      const managerId = x.managerId || null;
      const birthday = x.birthday ? date(x.birthday) : "";
      await q(
        "UPDATE staff SET phone=?,designation=?,shift_name=?,join_date=?,employment_type=?,manager_id=?,birthday=? WHERE id=?",
        phone,
        designation,
        shiftName,
        joinDate,
        employmentType,
        managerId,
        birthday,
        target.id,
      );
      await log(q, me, "Updated employee profile", target.name);
      return {};
    }

    case "adjustLeaveBalance": {
      requireAccess(canManageHr(me));
      const target = userById.get(x.userId);
      if (!target) fail("Employee unavailable.", 404);
      const leaveType = required(x.leaveType, "Leave type");
      const allocated = Number(x.allocated);
      const used = Number(x.used || 0);
      if (!Number.isFinite(allocated) || allocated < 0 || allocated > 365)
        fail("Enter a valid allocated leave count (0–365).");
      if (!Number.isFinite(used) || used < 0 || used > 365)
        fail("Enter a valid used leave count.");
      const year = Number(x.year || today().slice(0, 4));
      const [existing] = await q(
        "SELECT id FROM leave_balances WHERE user_id=? AND leave_type=? AND year=?",
        target.id,
        leaveType,
        year,
      );
      if (existing) {
        await q(
          "UPDATE leave_balances SET allocated=?,used=? WHERE id=?",
          allocated,
          used,
          existing.id,
        );
      } else {
        await q(
          "INSERT INTO leave_balances(id,user_id,leave_type,allocated,used,year) VALUES(?,?,?,?,?,?)",
          randomUUID(),
          target.id,
          leaveType,
          allocated,
          used,
          year,
        );
      }
      await log(
        q,
        me,
        "Adjusted leave balance",
        `${target.name} · ${leaveType}`,
        "",
        `${allocated - used} remaining`,
      );
      return {};
    }

    case "markAttendanceAdmin": {
      requireAccess(canManageHr(me));
      const target = userById.get(x.userId);
      if (!target) fail("Employee unavailable.", 404);
      const workDate = x.workDate ? date(x.workDate) : today();
      const status = [
        "Present",
        "Late",
        "Half Day",
        "Remote",
        "On Leave",
        "Absent",
      ].includes(x.status)
        ? x.status
        : "Present";
      const shiftName =
        str(x.shiftName, 120) || target.shiftName || SHIFT_OPTIONS[0];
      const note = str(x.note, 250);
      const [existing] = await q(
        "SELECT id FROM attendance_logs WHERE user_id=? AND work_date=?",
        target.id,
        workDate,
      );
      if (existing) {
        await q(
          "UPDATE attendance_logs SET status=?,shift_name=?,note=? WHERE id=?",
          status,
          shiftName,
          note,
          existing.id,
        );
      } else {
        await q(
          "INSERT INTO attendance_logs(id,user_id,work_date,shift_name,clock_in,clock_out,status,note) VALUES(?,?,?,?,?,?,?,?)",
          randomUUID(),
          target.id,
          workDate,
          shiftName,
          now(),
          "",
          status,
          note,
        );
      }
      await log(q, me, "Updated attendance", `${target.name} · ${workDate}`, "", status);
      return {};
    }

    case "seedOnboardingChecklist": {
      requireAccess(canManageHr(me));
      const target = userById.get(x.employeeId);
      if (!target) fail("Employee unavailable.", 404);
      const flow = x.flow === "Offboarding" ? "Offboarding" : "Onboarding";
      const steps =
        flow === "Offboarding"
          ? DEFAULT_OFFBOARDING_STEPS
          : DEFAULT_ONBOARDING_STEPS;
      const ts = now();
      const due = today();
      let added = 0;
      for (const [title, category] of steps) {
        const exists = await q(
          "SELECT id FROM onboarding_items WHERE employee_id=? AND flow=? AND title=?",
          target.id,
          flow,
          title,
        );
        if (exists.length) continue;
        await q(
          "INSERT INTO onboarding_items(id,employee_id,flow,title,category,due_date,status,assignee_name,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
          randomUUID(),
          target.id,
          flow,
          title,
          category,
          due,
          "Pending",
          me.name,
          ts,
          ts,
        );
        added++;
      }
      await log(q, me, `Started ${flow.toLowerCase()} checklist`, target.name);
      return { added };
    }

    case "createOnboardingItem": {
      requireAccess(canManageHr(me));
      const target = userById.get(x.employeeId);
      if (!target) fail("Employee unavailable.", 404);
      const flow = x.flow === "Offboarding" ? "Offboarding" : "Onboarding";
      const title = required(x.title, "Checklist item");
      const category = str(x.category, 80) || "General";
      const dueDate = x.dueDate ? date(x.dueDate) : today();
      const ts = now();
      const id = randomUUID();
      await q(
        "INSERT INTO onboarding_items(id,employee_id,flow,title,category,due_date,status,assignee_name,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
        id,
        target.id,
        flow,
        title,
        category,
        dueDate,
        "Pending",
        me.name,
        ts,
        ts,
      );
      await log(q, me, "Added onboarding task", `${target.name} · ${title}`);
      return { id };
    }

    case "updateOnboardingItem": {
      const [item] = await q(
        "SELECT * FROM onboarding_items WHERE id=?",
        x.id || "",
      );
      if (!item) fail("Checklist item unavailable.", 404);
      requireAccess(canManageHr(me) || item.employeeId === me.id);
      const status = ["Pending", "In Progress", "Completed"].includes(x.status)
        ? x.status
        : "Completed";
      await q(
        "UPDATE onboarding_items SET status=?,updated_at=? WHERE id=?",
        status,
        now(),
        item.id,
      );
      await log(q, me, "Updated onboarding item", item.title, item.status, status);
      return {};
    }

    case "createEmployeeDocument": {
      requireAccess(canManageHr(me));
      const title = required(x.title, "Document title");
      const category = str(x.category, 60) || "Policy";
      const employeeId = x.employeeId || null;
      if (employeeId && !userById.get(employeeId))
        fail("Employee unavailable.", 404);
      const attachmentId = x.attachmentId || null;
      const id = randomUUID();
      await q(
        "INSERT INTO employee_documents(id,employee_id,title,category,attachment_id,acknowledged,acknowledged_at,uploaded_by,uploader_name,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
        id,
        employeeId,
        title,
        category,
        attachmentId,
        0,
        "",
        me.id,
        me.name,
        now(),
      );
      await log(q, me, "Added HR document", title);
      return { id };
    }

    case "acknowledgeDocument": {
      const [doc] = await q(
        "SELECT * FROM employee_documents WHERE id=?",
        x.id || "",
      );
      if (!doc) fail("Document unavailable.", 404);
      requireAccess(
        canManageHr(me) || !doc.employeeId || doc.employeeId === me.id,
      );
      await q(
        "UPDATE employee_documents SET acknowledged=1,acknowledged_at=? WHERE id=?",
        now(),
        doc.id,
      );
      await log(q, me, "Acknowledged HR document", doc.title);
      return {};
    }

    case "createRecognition": {
      requireAccess(["Owner", "HR", "Manager"].includes(me.role));
      const recipient = userById.get(x.recipientId);
      if (!recipient || !recipient.active) fail("Select an active employee.");
      const badgeLabel = required(x.badgeLabel, "Recognition badge");
      const message = required(x.message, "Recognition message");
      const id = randomUUID();
      await q(
        "INSERT INTO recognitions(id,recipient_id,recipient_name,sender_id,sender_name,badge_label,message,created_at) VALUES(?,?,?,?,?,?,?,?)",
        id,
        recipient.id,
        recipient.name,
        me.id,
        me.name,
        badgeLabel,
        message,
        now(),
      );
      await log(q, me, "Recognized employee", recipient.name, "", badgeLabel);
      return { id };
    }

    default:
      fail("Unknown HR action.");
  }
}

export async function bulkAssignLeads(q, me, input) {
  requireAccess(canManageHr(me));
  const allocations = Array.isArray(input.allocations) ? input.allocations : [];
  if (!allocations.length) fail("Provide at least one employee allocation.");
  const requested = allocations.map((a) => ({
    assigneeId: required(a.assigneeId, "Assignee"),
    count: Math.floor(Number(a.count || 0)),
  }));
  const totalNeeded = requested.reduce((s, a) => s + Math.max(0, a.count), 0);
  if (totalNeeded <= 0) fail("Total allocation count must be greater than zero.");

  const staffRows = await q("SELECT id,name,role,active FROM staff WHERE active=1");
  const staffMap = new Map(staffRows.map((s) => [s.id, s]));
  for (const r of requested) {
    const target = staffMap.get(r.assigneeId);
    if (!target || r.count < 0) fail("Select valid active employees for allocation.");
  }

  let pool = [];
  if (Array.isArray(input.leadIds) && input.leadIds.length) {
    const cleanIds = input.leadIds.map((id) => str(id, 80)).filter(Boolean);
    if (!cleanIds.length) fail("No valid lead IDs provided.");
    const placeholders = cleanIds.map(() => "?").join(",");
    pool = await q(
      `SELECT * FROM leads WHERE id IN (${placeholders}) AND archived_at='' AND private=0 AND assignee_id IS NULL ORDER BY created_at ASC`,
      ...cleanIds,
    );
  } else {
    pool = await q(
      "SELECT * FROM leads WHERE archived_at='' AND private=0 AND assignee_id IS NULL ORDER BY created_at ASC LIMIT ?",
      totalNeeded,
    );
  }
  if (pool.length < totalNeeded) {
    fail(
      `Only ${pool.length} unassigned public leads available, but ${totalNeeded} requested.`,
      409,
    );
  }

  const ts = now();
  let cursor = 0;
  const summary = [];
  for (const r of requested) {
    if (r.count === 0) continue;
    const target = staffMap.get(r.assigneeId);
    const slice = pool.slice(cursor, cursor + r.count);
    cursor += r.count;
    for (const lead of slice) {
      await q(
        "UPDATE leads SET assignee_id=?, version=version+1 WHERE id=? AND assignee_id IS NULL AND version=?",
        target.id,
        lead.id,
        lead.version,
      );
      await q(
        "INSERT INTO assignments VALUES(?,?,?,?,?,?,?,?)",
        randomUUID(),
        lead.id,
        me.id,
        target.id,
        me.name,
        "Unassigned",
        target.name,
        ts,
      );
    }
    await q(
      "INSERT INTO audit VALUES(?,?,?,?,?,?,?)",
      randomUUID(),
      "Bulk assigned leads",
      me.name,
      "Unassigned",
      target.name,
      `${slice.length} lead(s)`,
      ts,
    );
    await pushNotification(q, {
      userId: target.id,
      category: "lead",
      title: "New Leads Assigned",
      message: `${me.name} assigned ${slice.length} lead(s) to you.`,
      entityType: "lead",
      entityId: slice[0]?.id || "",
      priority: "Normal",
    });
    summary.push({ assigneeId: target.id, assigneeName: target.name, assigned: slice.length });
  }
  return { assignedTotal: cursor, summary };
}

export async function getLeadAssignmentRules(q) {
  const [row] = await q("SELECT * FROM lead_assignment_rules WHERE id='default'");
  return row
    ? {
        ...row,
        enabled: Boolean(row.enabled),
        respectAvailability: Boolean(row.respectAvailability),
        preferCustomerContinuity: Boolean(row.preferCustomerContinuity),
      }
    : {
        id: "default",
        enabled: false,
        mode: "balanced",
        respectAvailability: true,
        preferCustomerContinuity: true,
        maxActivePerEmployee: 15,
      };
}

export async function saveLeadAssignmentRules(q, me, input) {
  requireAccess(canManageHr(me));
  const enabled = input.enabled ? 1 : 0;
  const mode = input.mode === "round_robin" ? "round_robin" : "balanced";
  const respectAvailability = input.respectAvailability === false ? 0 : 1;
  const preferCustomerContinuity = input.preferCustomerContinuity === false ? 0 : 1;
  const maxActive = Math.min(200, Math.max(1, Math.floor(Number(input.maxActivePerEmployee || 15))));
  const ts = now();
  await q(
    "INSERT INTO lead_assignment_rules(id,enabled,mode,respect_availability,prefer_customer_continuity,max_active_per_employee,updated_by,updated_at) VALUES('default',?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled, mode=excluded.mode, respect_availability=excluded.respect_availability, prefer_customer_continuity=excluded.prefer_customer_continuity, max_active_per_employee=excluded.max_active_per_employee, updated_by=excluded.updated_by, updated_at=excluded.updated_at",
    enabled,
    mode,
    respectAvailability,
    preferCustomerContinuity,
    maxActive,
    me.name,
    ts,
  );
  await q(
    "INSERT INTO audit VALUES(?,?,?,?,?,?,?)",
    randomUUID(),
    "Updated lead assignment rules",
    me.name,
    "",
    `${mode} (max ${maxActive})`,
    enabled ? "Enabled" : "Disabled",
    ts,
  );
  return getLeadAssignmentRules(q);
}
