/* Support domain orchestrator: composes modular tickets, messaging, assistant,
   employee requests, attendance, and notification read-state into state() & act(). */
import { randomUUID } from "node:crypto";
import { now, today, fail, requireAccess, str, required, date, checkVersion } from "./validation.mjs";
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TICKET_CHANNELS,
  ticketCode,
  nextTicketNumber,
  nextCustomerCode,
  createSupportTicketRecord,
  verifySupportWebhook,
  ticketsState,
  changeTickets,
  ticketVisible,
  canEditTicket,
} from "./tickets.mjs";
import {
  AVAILABILITY_STATUSES,
  messagingState,
  changeMessaging,
} from "./messaging.mjs";
import {
  DEFAULT_KB_ARTICLES,
  seedKnowledgeBase,
  assistantState,
  changeAssistant,
} from "./assistant.mjs";
import { commsCapabilities } from "./lib/comms.mjs";
import { deductLeaveBalance } from "./hr.mjs";

export {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TICKET_CHANNELS,
  AVAILABILITY_STATUSES,
  DEFAULT_KB_ARTICLES,
  ticketCode,
  seedKnowledgeBase,
  nextTicketNumber,
  nextCustomerCode,
  createSupportTicketRecord,
  verifySupportWebhook,
  ticketVisible,
  canEditTicket,
};

export const REQUEST_KINDS = [
  "Leave",
  "Shift Swap",
  "Expense",
  "IT & Access",
  "HR Inquiry",
];

function parsePrefs(raw) {
  try {
    const parsed = JSON.parse(raw || "{}");
    return {
      tickets: parsed.tickets !== false,
      messages: parsed.messages !== false,
      tasks: parsed.tasks !== false,
      announcements: parsed.announcements !== false,
      requests: parsed.requests !== false,
    };
  } catch {
    return {
      tickets: true,
      messages: true,
      tasks: true,
      announcements: true,
      requests: true,
    };
  }
}

export async function supportState(q, me, users, leads, plots, tasks, { cache = null } = {}) {
  const [ticketPart, msgPart, aiPart, readRows, requestRows, attendanceRows] =
    await Promise.all([
      ticketsState(q, me, users, tasks),
      messagingState(q, me, users, { cache }),
      assistantState(q, me, { cache }),
      q(
        "SELECT notification_key FROM notification_reads WHERE user_id=?",
        me.id,
      ),
      me.role === "Owner" || me.role === "HR"
        ? q("SELECT * FROM employee_requests ORDER BY CASE status WHEN 'Pending' THEN 0 ELSE 1 END, updated_at DESC")
        : me.role === "Manager"
          ? q(
              "SELECT r.* FROM employee_requests r JOIN staff s ON s.id=r.employee_id WHERE s.team=? OR r.employee_id=? ORDER BY CASE r.status WHEN 'Pending' THEN 0 ELSE 1 END, r.updated_at DESC",
              me.team,
              me.id,
            )
          : q(
              "SELECT * FROM employee_requests WHERE employee_id=? ORDER BY updated_at DESC",
              me.id,
            ),
      me.role === "Owner" || me.role === "HR"
        ? q("SELECT a.*, s.name AS user_name, s.role AS user_role, s.team AS user_team FROM attendance_logs a JOIN staff s ON s.id=a.user_id ORDER BY a.work_date DESC, a.clock_in DESC LIMIT 200")
        : me.role === "Manager"
          ? q(
              "SELECT a.*, s.name AS user_name, s.role AS user_role, s.team AS user_team FROM attendance_logs a JOIN staff s ON s.id=a.user_id WHERE s.team=? ORDER BY a.work_date DESC, a.clock_in DESC LIMIT 100",
              me.team,
            )
          : q(
              "SELECT a.*, s.name AS user_name, s.role AS user_role, s.team AS user_team FROM attendance_logs a JOIN staff s ON s.id=a.user_id WHERE a.user_id=? ORDER BY a.work_date DESC LIMIT 30",
              me.id,
            ),
    ]);

  const readSet = new Set(readRows.map((r) => r.notificationKey));
  const prefs = parsePrefs(me.notificationPrefs);
  const supportNotifications = [];

  if (prefs.tickets) {
    for (const t of ticketPart.tickets) {
      if (
        !["Resolved", "Closed"].includes(t.status) &&
        t.lastEditedBy !== me.id &&
        (t.assigneeId === me.id ||
          t.escalatedTo === me.id ||
          (!t.assigneeId && ["Urgent", "High"].includes(t.priority)))
      ) {
        const key = `ticket:${t.id}:v${t.version}`;
        supportNotifications.push({
          id: key,
          category: "Tickets",
          priority: t.priority,
          title: `${t.code} · ${t.customerName}`,
          message: `${t.subject} (${t.status} · ${t.priority})`,
          kind: "ticket",
          ticketId: t.id,
          createdAt: t.updatedAt,
          read: readSet.has(key),
        });
      }
    }
  }

  if (prefs.messages) {
    for (const c of msgPart.conversations) {
      if (c.unreadCount > 0 && c.lastMessage) {
        const key = `msg:${c.id}:${c.lastMessage.createdAt}`;
        supportNotifications.push({
          id: key,
          category: "Messages",
          priority:
            c.peerRole === "Owner" || c.peerRole === "HR" ? "High" : "Medium",
          title:
            c.kind === "direct"
              ? `${c.displayName} (${c.peerRole})`
              : `#${c.displayName}`,
          message: `${c.unreadCount} unread — ${c.lastMessage.body.slice(0, 90)}`,
          kind: "conversation",
          conversationId: c.id,
          createdAt: c.lastMessage.createdAt,
          read: readSet.has(key),
        });
      }
    }
  }

  if (prefs.announcements) {
    for (const a of msgPart.announcements.slice(0, 6)) {
      const key = `announcement:${a.id}`;
      supportNotifications.push({
        id: key,
        category: "Announcements",
        priority:
          a.priority === "Urgent"
            ? "Urgent"
            : a.priority === "Important"
              ? "High"
              : "Low",
        title: a.title,
        message: `${a.authorName} (${a.authorRole}) · ${a.body.slice(0, 90)}`,
        kind: "announcement",
        announcementId: a.id,
        createdAt: a.createdAt,
        read: readSet.has(key),
      });
    }
  }

  if (prefs.requests) {
    for (const req of requestRows.slice(0, 12)) {
      if (
        (me.role === "HR" || me.role === "Owner") &&
        req.status === "Pending"
      ) {
        const key = `req:${req.id}:v${req.version}`;
        supportNotifications.push({
          id: key,
          category: "Requests",
          priority: req.kind === "Leave" ? "High" : "Medium",
          title: `${req.kind} Request · ${req.employeeName}`,
          message: req.subject,
          kind: "page",
          page: me.role === "HR" ? "Leave & Requests" : "HR Operations",
          createdAt: req.updatedAt,
          read: readSet.has(key),
        });
      } else if (
        req.employeeId === me.id &&
        ["Approved", "Rejected"].includes(req.status)
      ) {
        const key = `req:${req.id}:v${req.version}`;
        supportNotifications.push({
          id: key,
          category: "Requests",
          priority: req.status === "Rejected" ? "High" : "Low",
          title: `Request ${req.status} · ${req.kind}`,
          message: `${req.subject}${req.reviewNote ? " — " + req.reviewNote : ""}`,
          kind: "page",
          page: "Requests",
          createdAt: req.updatedAt,
          read: readSet.has(key),
        });
      }
    }
  }

  const todayKey = today();
  if (prefs.tasks) {
    for (const task of tasks) {
      if (task.status !== "Done" && task.due <= todayKey) {
        const key = `task:${task.id}:${task.due}`;
        supportNotifications.push({
          id: key,
          category: "Tasks",
          priority: task.due < todayKey ? "High" : "Medium",
          title: task.title,
          message: `Task due ${task.due} (${task.status})`,
          kind: "page",
          page: me.role === "Employee" ? "My Tasks" : "Tasks",
          createdAt: task.due + "T09:00:00.000Z",
          read: readSet.has(key),
        });
      }
    }
  }

  supportNotifications.sort((a, b) => {
    if (a.read !== b.read) return a.read ? 1 : -1;
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });

  const todayAttendance =
    attendanceRows.find(
      (a) => a.userId === me.id && a.workDate === todayKey,
    ) || null;

  return {
    ...ticketPart,
    ...msgPart,
    ...aiPart,
    employeeRequests: requestRows,
    attendanceLogs: attendanceRows,
    todayAttendance,
    notificationPrefs: prefs,
    supportNotifications,
    capabilities: commsCapabilities(),
  };
}

export async function changeSupport(q, me, users, x, log, ctx = {}) {
  switch (x.action) {
    case "createTicket":
    case "updateTicket":
    case "ticketMessage":
    case "escalateTicket":
    case "recordCsat":
      return changeTickets(q, me, users, x, log, ctx.env);

    case "createConversation":
    case "sendTeamMessage":
    case "markConversationRead":
    case "createAnnouncement":
    case "deleteAnnouncement":
    case "setAvailability":
      return changeMessaging(q, me, users, x, log);

    case "askRiskRule":
    case "clearAssistant":
    case "kbHelpful":
    case "saveKbArticle":
    case "deleteKbArticle":
      return changeAssistant(q, me, users, x, log);

    case "createRequest": {
      const kind = REQUEST_KINDS.includes(x.kind) ? x.kind : "HR Inquiry";
      const subject = required(x.subject, "Subject");
      const details = required(x.details, "Details");
      const startDate = x.startDate ? date(x.startDate) : "";
      const endDate = x.endDate ? date(x.endDate) : "";
      if (startDate && endDate && endDate < startDate)
        fail("End date cannot be earlier than start date.");
      let daysCount = Number(x.daysCount || 0);
      if (kind === "Leave" && startDate && endDate && !daysCount) {
        daysCount =
          Math.floor(
            (Date.parse(endDate + "T00:00:00Z") -
              Date.parse(startDate + "T00:00:00Z")) /
              86400000,
          ) + 1;
      }
      const amount = Math.max(0, Number(x.amount || 0));
      const leaveType = str(x.leaveType, 40);
      const ts = now();
      const id = randomUUID();
      await q(
        "INSERT INTO employee_requests(id,employee_id,employee_name,kind,subject,details,start_date,end_date,days_count,amount,leave_type,status,reviewer_id,reviewer_name,review_note,version,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        id,
        me.id,
        me.name,
        kind,
        subject,
        details,
        startDate,
        endDate,
        daysCount,
        amount,
        leaveType,
        "Pending",
        null,
        "",
        "",
        1,
        ts,
        ts,
      );
      await log(q, me, "Submitted employee request", `${kind} · ${subject}`);
      return { id };
    }

    case "withdrawRequest": {
      const [req] = await q(
        "SELECT * FROM employee_requests WHERE id=?",
        x.id || "",
      );
      if (!req) fail("Request unavailable.", 404);
      requireAccess(req.employeeId === me.id || me.role === "Owner");
      if (req.status !== "Pending")
        fail("Only pending requests can be withdrawn.", 409);
      checkVersion(req, x.version);
      await q(
        "UPDATE employee_requests SET status='Withdrawn',version=version+1,updated_at=? WHERE id=?",
        now(),
        req.id,
      );
      await log(q, me, "Withdrew request", req.subject);
      return {};
    }

    case "reviewRequest": {
      requireAccess(["Owner", "HR", "Manager"].includes(me.role));
      const [req] = await q(
        "SELECT * FROM employee_requests WHERE id=?",
        x.id || "",
      );
      if (!req) fail("Request unavailable.", 404);
      if (req.status !== "Pending")
        fail("This request has already been reviewed.", 409);
      checkVersion(req, x.version);
      const decision = x.decision === "Approved" ? "Approved" : x.decision === "Rejected" ? "Rejected" : "";
      if (!decision) fail("Choose Approved or Rejected.");
      const reviewNote = str(x.reviewNote, 500);
      const ts = now();
      await q(
        "UPDATE employee_requests SET status=?,reviewer_id=?,reviewer_name=?,review_note=?,version=version+1,updated_at=? WHERE id=?",
        decision,
        me.id,
        me.name,
        reviewNote,
        ts,
        req.id,
      );
      if (decision === "Approved" && req.kind === "Leave") {
        await deductLeaveBalance(
          q,
          req.employeeId,
          req.leaveType || "Casual Leave",
          req.daysCount || 1,
        );
      }
      await log(
        q,
        me,
        `${decision} employee request`,
        `${req.employeeName} · ${req.subject}`,
        "Pending",
        decision,
      );
      return {};
    }

    case "clockAttendance": {
      const mode = x.mode === "out" ? "out" : "in";
      const workDate = today();
      const ts = now();
      const [existing] = await q(
        "SELECT * FROM attendance_logs WHERE user_id=? AND work_date=?",
        me.id,
        workDate,
      );
      if (mode === "in") {
        if (existing) fail("You have already clocked in today.", 409);
        const status = ["Present", "Late", "Remote"].includes(x.status)
          ? x.status
          : "Present";
        const id = randomUUID();
        await q(
          "INSERT INTO attendance_logs(id,user_id,work_date,shift_name,clock_in,clock_out,status,note) VALUES(?,?,?,?,?,?,?,?)",
          id,
          me.id,
          workDate,
          me.shiftName || "Market Hours (09:00-17:30 IST)",
          ts,
          "",
          status,
          str(x.note, 250),
        );
        await q("UPDATE staff SET availability='Available' WHERE id=?", me.id);
        await log(q, me, "Clocked in", me.name, "", status);
        return { id };
      } else {
        if (!existing) fail("Clock in first before clocking out.", 409);
        if (existing.clockOut) fail("You have already clocked out today.", 409);
        await q(
          "UPDATE attendance_logs SET clock_out=?,note=? WHERE id=?",
          ts,
          str(x.note, 250) || existing.note,
          existing.id,
        );
        await q("UPDATE staff SET availability='Away' WHERE id=?", me.id);
        await log(q, me, "Clocked out", me.name);
        return { id: existing.id };
      }
    }

    case "uploadAttachment": {
      if (!ctx.uploads) fail("File uploads are unavailable.", 503);
      const ownerKind = ["ticket", "message", "document", "request"].includes(
        x.ownerKind,
      )
        ? x.ownerKind
        : "";
      if (!ownerKind) fail("Invalid attachment target.");
      const ownerId = required(x.ownerId, "Target record");
      if (ownerKind === "ticket") {
        const [t] = await q(
          "SELECT * FROM support_tickets WHERE id=?",
          ownerId,
        );
        if (!t || !ticketVisible(me, t, users))
          fail("Support ticket unavailable.", 404);
        requireAccess(canEditTicket(me, t, users));
      } else if (ownerKind === "message") {
        const [member] = await q(
          "SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id=?",
          ownerId,
          me.id,
        );
        requireAccess(Boolean(member));
      } else if (ownerKind === "request") {
        const [req] = await q(
          "SELECT employee_id FROM employee_requests WHERE id=?",
          ownerId,
        );
        if (!req) fail("Request unavailable.", 404);
        requireAccess(
          req.employeeId === me.id || ["Owner", "HR"].includes(me.role),
        );
      } else if (ownerKind === "document") {
        requireAccess(["Owner", "HR"].includes(me.role));
      }
      const savedFile = await ctx.uploads.save({
        filename: x.filename,
        mimeType: x.mimeType,
        base64: x.base64,
      });
      const id = randomUUID();
      await q(
        "INSERT INTO attachments(id,owner_kind,owner_id,filename,mime_type,size_bytes,storage_key,uploaded_by,uploader_name,created_at,storage_provider) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        id,
        ownerKind,
        ownerId,
        savedFile.filename,
        savedFile.mimeType,
        savedFile.sizeBytes,
        savedFile.storageKey,
        me.id,
        me.name,
        now(),
        savedFile.storageProvider || "local",
      );
      await log(q, me, "Uploaded attachment", savedFile.filename, ownerKind, ownerId);
      return { id, filename: savedFile.filename, sizeBytes: savedFile.sizeBytes };
    }

    case "setNotificationPrefs": {
      const next = {
        tickets: x.tickets !== false,
        messages: x.messages !== false,
        tasks: x.tasks !== false,
        announcements: x.announcements !== false,
        requests: x.requests !== false,
      };
      await q(
        "UPDATE staff SET notification_prefs=? WHERE id=?",
        JSON.stringify(next),
        me.id,
      );
      return { prefs: next };
    }

    case "markNotificationRead": {
      const key = required(x.key, "Notification");
      const exists = await q(
        "SELECT notification_key FROM notification_reads WHERE user_id=? AND notification_key=?",
        me.id,
        key,
      );
      if (!exists.length) {
        await q(
          "INSERT INTO notification_reads(user_id,notification_key,read_at) VALUES(?,?,?)",
          me.id,
          key,
          now(),
        );
      }
      return {};
    }

    case "markAllNotificationsRead": {
      const keys = Array.isArray(x.keys) ? x.keys.slice(0, 200) : [];
      const ts = now();
      for (const rawKey of keys) {
        const key = str(rawKey, 200);
        if (!key) continue;
        const exists = await q(
          "SELECT notification_key FROM notification_reads WHERE user_id=? AND notification_key=?",
          me.id,
          key,
        );
        if (!exists.length) {
          await q(
            "INSERT INTO notification_reads(user_id,notification_key,read_at) VALUES(?,?,?)",
            me.id,
            key,
            ts,
          );
        }
      }
      return {};
    }

    default:
      fail("Unknown action.");
  }
}
