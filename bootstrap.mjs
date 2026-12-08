import { fail, today } from "./validation.mjs";
import { computePerformanceMetrics } from "./tickets.mjs";

const publicStaff = ({ hash, totpSecret, recoveryCodesHash, ...u }) => ({
  ...u,
  availability: u.availability || "Available",
  totpEnabled: Boolean(u.totpEnabled),
  active: Boolean(u.active),
  grants: JSON.parse(u.grants || "[]"),
});

export async function getBootstrap(q, userId) {
  const [rawMe] = await q(
    "SELECT id,name,email,role,team,grants,active,availability,notification_prefs,shift_name,phone,designation,join_date,employment_type,manager_id,birthday,totp_enabled,employee_code FROM staff WHERE id=? AND active=1",
    userId,
  );
  if (!rawMe) fail("Please sign in.", 401);
  const me = publicStaff(rawMe);
  const day = today();

  const [
    [notifRow],
    [ticketRow],
    [leadRow],
    [attRow],
  ] = await Promise.all([
    q("SELECT COUNT(*) AS cnt FROM notifications WHERE user_id=? AND read_at=''", me.id),
    me.role === "Owner"
      ? q("SELECT COUNT(*) AS cnt FROM support_tickets WHERE status NOT IN ('Resolved','Closed')")
      : q(
          "SELECT COUNT(*) AS cnt FROM support_tickets WHERE (assignee_id=? OR assignee_id IS NULL) AND status NOT IN ('Resolved','Closed')",
          me.id,
        ),
    me.role === "Owner" || me.role === "HR"
      ? q("SELECT COUNT(*) AS cnt FROM leads WHERE archived_at='' AND stage NOT IN ('Won','Lost')")
      : q(
          "SELECT COUNT(*) AS cnt FROM leads WHERE archived_at='' AND assignee_id=? AND stage NOT IN ('Won','Lost')",
          me.id,
        ),
    q(
      "SELECT id,clock_in,clock_out,status FROM attendance_logs WHERE user_id=? AND work_date=? ORDER BY clock_in DESC LIMIT 1",
      me.id,
      day,
    ),
  ]);

  return {
    me,
    today: day,
    counts: {
      unreadNotifications: Number(notifRow?.cnt || 0),
      openTickets: Number(ticketRow?.cnt || 0),
      activeLeads: Number(leadRow?.cnt || 0),
    },
    todayAttendance: attRow || null,
    capabilities: {
      canManageHr: me.role === "Owner" || me.role === "HR",
      canManageTeam: me.role === "Owner" || me.role === "Manager",
      isOwner: me.role === "Owner",
    },
  };
}

export async function getDashboard(q, userId) {
  const boot = await getBootstrap(q, userId);
  const { me } = boot;
  const day = boot.today;

  if (me.role === "Employee") {
    const [myTickets, myLeads, myTasks, myRequests] = await Promise.all([
      q(
        "SELECT id,ticket_number,customer_code,customer_name,subject,priority,status,sla_due_at,updated_at FROM support_tickets WHERE assignee_id=? ORDER BY updated_at DESC LIMIT 20",
        me.id,
      ),
      q(
        "SELECT id,name,customer_code,stage,due,next_action FROM leads WHERE archived_at='' AND assignee_id=? ORDER BY due ASC LIMIT 20",
        me.id,
      ),
      q(
        "SELECT id,title,status,priority,due FROM tasks WHERE assignee_id=? ORDER BY status,due LIMIT 20",
        me.id,
      ),
      q(
        "SELECT id,kind,subject,status,created_at FROM employee_requests WHERE employee_id=? ORDER BY created_at DESC LIMIT 10",
        me.id,
      ),
    ]);
    return { ...boot, tickets: myTickets, leads: myLeads, tasks: myTasks, requests: myRequests };
  }

  if (me.role === "HR") {
    const [staffList, unassignedLeads, pendingRequests, attendanceToday] = await Promise.all([
      q("SELECT id,name,role,team,availability,active FROM staff WHERE active=1 ORDER BY name"),
      q("SELECT id,name,email,phone,source,created_at FROM leads WHERE archived_at='' AND private=0 AND assignee_id IS NULL ORDER BY created_at ASC LIMIT 50"),
      q("SELECT * FROM employee_requests WHERE status='Pending' ORDER BY created_at DESC LIMIT 30"),
      q("SELECT user_id,clock_in,clock_out,status FROM attendance_logs WHERE work_date=?", day),
    ]);
    return {
      ...boot,
      staff: staffList,
      unassignedLeads,
      pendingRequests,
      attendanceToday,
    };
  }

  if (me.role === "Manager") {
    const teamStaff = await q(
      "SELECT id,name,role,team,availability,active FROM staff WHERE active=1 AND team=? ORDER BY name",
      me.team,
    );
    const teamIds = teamStaff.map((s) => s.id);
    let teamTickets = [];
    if (teamIds.length) {
      const ph = teamIds.map(() => "?").join(",");
      teamTickets = await q(
        `SELECT id,ticket_number,customer_code,customer_name,subject,priority,status,assignee_id,escalated_to,updated_at FROM support_tickets WHERE assignee_id IN (${ph}) OR escalated_to=? OR assignee_id IS NULL ORDER BY updated_at DESC LIMIT 50`,
        ...teamIds,
        me.id,
      );
    }
    return { ...boot, teamStaff, tickets: teamTickets };
  }

  // Owner
  const [staffRows, ticketSummary, leadSummary, attSummary] = await Promise.all([
    q("SELECT id,name,role,team,availability,active FROM staff"),
    q("SELECT status, COUNT(*) AS cnt FROM support_tickets GROUP BY status"),
    q("SELECT stage, assignee_id IS NOT NULL AS assigned, COUNT(*) AS cnt FROM leads WHERE archived_at='' GROUP BY stage, assigned"),
    q("SELECT clock_in, clock_out FROM attendance_logs WHERE clock_out<>''"),
  ]);
  const recordedMinutesTotal = attSummary.reduce((sum, a) => {
    const mins = (Date.parse(a.clockOut) - Date.parse(a.clockIn)) / 60000;
    return sum + (Number.isFinite(mins) && mins > 0 ? Math.round(mins) : 0);
  }, 0);
  return {
    ...boot,
    staffSummary: {
      totalActive: staffRows.filter((s) => s.active).length,
      available: staffRows.filter((s) => s.active && s.availability === "Available").length,
      employees: staffRows.filter((s) => s.active && s.role === "Employee").length,
      hr: staffRows.filter((s) => s.active && s.role === "HR").length,
      managers: staffRows.filter((s) => s.active && s.role === "Manager").length,
    },
    ticketSummary,
    leadSummary,
    recordedMinutesTotal,
  };
}

export async function getPeoplePerformance(q, me, targetId, { from = "", to = "" } = {}) {
  const [target] = await q(
    "SELECT id,name,role,team,active,availability,shift_name,designation,employee_code FROM staff WHERE id=?",
    targetId,
  );
  if (!target) fail("Staff member not found.", 404);
  const allowed =
    me.role === "Owner" ||
    me.role === "HR" ||
    me.id === target.id ||
    (me.role === "Manager" && target.team === me.team);
  if (!allowed) fail("You do not have permission to view this performance record.", 403);

  const [tickets, leads, tasks, attendance] = await Promise.all([
    q("SELECT * FROM support_tickets WHERE assignee_id=?", target.id),
    q("SELECT * FROM leads WHERE archived_at='' AND assignee_id=?", target.id),
    q("SELECT * FROM tasks WHERE assignee_id=?", target.id),
    q("SELECT * FROM attendance_logs WHERE user_id=? ORDER BY work_date DESC", target.id),
  ]);

  const inRange = (iso) => {
    const d = String(iso || "").slice(0, 10);
    if (!d) return false;
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  };

  const filteredTickets = from || to ? tickets.filter((t) => inRange(t.createdAt) || inRange(t.updatedAt)) : tickets;
  const filteredLeads = from || to ? leads.filter((l) => inRange(l.createdAt)) : leads;
  const filteredTasks = from || to ? tasks.filter((t) => inRange(t.due) || inRange(t.createdAt)) : tasks;
  const filteredAtt = from || to ? attendance.filter((a) => inRange(a.workDate)) : attendance;

  const perf = computePerformanceMetrics(filteredTickets, filteredTasks, target.id);
  const completedLeads = filteredLeads.filter((l) => l.stage === "Won").length;
  const recordedMinutes = filteredAtt.reduce((s, a) => {
    if (!a.clockOut || !a.clockIn) return s;
    const mins = (Date.parse(a.clockOut) - Date.parse(a.clockIn)) / 60000;
    return s + (Number.isFinite(mins) && mins > 0 ? Math.round(mins) : 0);
  }, 0);

  return {
    staff: { ...target, active: Boolean(target.active) },
    range: { from: from || null, to: to || null },
    performance: {
      ...perf,
      recordedMinutes,
      recordedHours: Math.round((recordedMinutes / 60) * 10) / 10,
      shiftCount: filteredAtt.length,
    },
  };
}
