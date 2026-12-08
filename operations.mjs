import { randomUUID } from "node:crypto";
import {
  now,
  today,
  fail,
  requireAccess,
  str,
  required,
  date,
  checkVersion,
} from "./validation.mjs";

const metrics = ["Call", "Follow-up", "Product demo", "Closed sale"];
const taskStatuses = ["Open", "In progress", "Done"];
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const managesProperties = (me) => ["Owner", "Manager"].includes(me.role);
const managesTargets = (me) =>
  managesProperties(me) || (me.role === "HR" && me.grants.includes("staff"));
const sameTeam = (me, person) => me.role === "Owner" || me.team === person.team;
const fullDate = (value, label) => date(required(value, label));

function amountInPaise(input) {
  const value = String(input ?? "").trim();
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value))
    fail("Enter an amount in rupees with at most two decimal places.");
  const [rupees, fraction = ""] = value.split(".");
  const amount = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  if (amount <= 0 || amount > 2147483647)
    fail("Amount is outside the supported range.");
  return amount;
}
function monthIndex(value) {
  return Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7)) - 1;
}
function installment(lease, period) {
  if (!monthPattern.test(period)) fail("Choose a valid billing month.");
  const [year, month] = period.split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const due =
    period +
    "-" +
    String(Math.min(Number(lease.startDate.slice(-2)), last)).padStart(2, "0");
  return due >= lease.startDate && due <= lease.endDate ? due : null;
}
function rentSchedule(leases, payments) {
  const balances = new Map();
  for (const p of payments) {
    if (p.reversalReason) continue;
    const key = p.leaseId + p.period;
    balances.set(key, (balances.get(key) || 0) + p.amount);
  }
  const items = [];
  for (const lease of leases) {
    const last = Math.min(
      monthIndex(lease.endDate),
      Math.max(monthIndex(lease.startDate), monthIndex(today()) + 1),
    );
    for (let i = monthIndex(lease.startDate); i <= last; i++) {
      const period =
        Math.floor(i / 12) + "-" + String((i % 12) + 1).padStart(2, "0");
      const due = installment(lease, period);
      if (!due) continue;
      const paid = balances.get(lease.id + period) || 0;
      items.push({
        leaseId: lease.id,
        period,
        due,
        paid,
        balance: lease.rent - paid,
      });
    }
  }
  return items.sort((a, b) => a.due.localeCompare(b.due));
}
export async function operationsState(q, me) {
  const owner = me.role === "Owner",
    manager = me.role === "Manager";
  const workplace = owner ? "" : " WHERE p.team=?";
  const args = owner ? [] : [me.team];
  let properties = [],
    leases = [],
    payments = [];
  if (managesProperties(me)) {
    properties = await q(
      "SELECT p.* FROM properties p" + workplace + " ORDER BY p.name",
      ...args,
    );
    leases = await q(
      "SELECT l.* FROM leases l JOIN properties p ON p.id=l.property_id" +
        workplace +
        " ORDER BY l.start_date DESC",
      ...args,
    );
    payments = await q(
      "SELECT r.*,v.reason AS reversal_reason FROM payments r JOIN leases l ON l.id=r.lease_id JOIN properties p ON p.id=l.property_id LEFT JOIN receipt_reversals v ON v.payment_id=r.id" +
        workplace +
        " ORDER BY r.paid_on DESC,r.created_at DESC",
      ...args,
    );
  }
  const peopleFilter = (teamWide) =>
    owner || me.role === "HR"
      ? ["", []]
      : teamWide
        ? [" WHERE s.team=?", [me.team]]
        : [" WHERE s.id=?", [me.id]];
  const [taskScope, taskArgs] = peopleFilter(manager);
  const tasks = await q(
    "SELECT t.*, s.name AS assignee_name, c.name AS creator_name, p.name AS property_name, st.ticket_number AS ticket_number, l.name AS lead_name FROM tasks t JOIN staff s ON s.id=t.assignee_id JOIN staff c ON c.id=t.creator_id LEFT JOIN properties p ON p.id=t.property_id LEFT JOIN support_tickets st ON st.id=t.ticket_id LEFT JOIN leads l ON l.id=t.lead_id" +
      taskScope +
      " ORDER BY t.due,t.title",
    ...taskArgs,
  );
  const [targetScope, targetArgs] = peopleFilter(managesTargets(me));
  const targets = await q(
    "SELECT t.*,s.name AS assignee_name FROM targets t JOIN staff s ON s.id=t.assignee_id" +
      targetScope +
      " ORDER BY t.month DESC,s.name",
    ...targetArgs,
  );
  if (targets.length) {
    const periods = new Set(targets.map((t) => t.month));
    const months = [...periods].sort();
    const first = new Date(months[0] + "-01T00:00:00Z");
    first.setUTCDate(0);
    const last = new Date(months.at(-1) + "-01T00:00:00Z");
    last.setUTCMonth(last.getUTCMonth() + 1, 2);
    const records = await q(
      "SELECT a.actor_id,a.type,a.at FROM activities a JOIN staff s ON s.id=a.actor_id" +
        targetScope +
        (targetScope ? " AND" : " WHERE") +
        " a.at>=? AND a.at<?",
      ...targetArgs,
      first.toISOString(),
      last.toISOString(),
    );
    const counts = new Map(),
      formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone: process.env.CRM_TIMEZONE || "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
    for (const a of records) {
      const key = [
        a.actorId,
        formatter.format(new Date(a.at)).slice(0, 7),
        a.type,
      ].join("|");
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const sales = await q(
      "SELECT d.credited_to,d.sold_on FROM sales d JOIN staff s ON s.id=d.credited_to" +
        targetScope +
        (targetScope ? " AND" : " WHERE") +
        " d.sold_on>=? AND d.sold_on<?",
      ...targetArgs,
      months[0] + "-01",
      last.toISOString().slice(0, 10),
    );
    for (const sale of sales) {
      const key = [
        sale.creditedTo,
        sale.soldOn.slice(0, 7),
        "Closed sale",
      ].join("|");
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    for (const target of targets)
      target.actual =
        counts.get(
          [target.assigneeId, target.month, target.metric].join("|"),
        ) || 0;
  }
  return {
    properties,
    leases,
    payments,
    dues: rentSchedule(leases, payments),
    tasks,
    targets,
  };
}

export async function changeOperation(q, me, users, x, log) {
  const owner = me.role === "Owner",
    manager = me.role === "Manager";
  const person = (id) => users.find((u) => u.id === id);
  async function property(id) {
    requireAccess(managesProperties(me));
    const [p] = await q("SELECT * FROM properties WHERE id=?", id || "");
    if (!p) fail("Account unavailable.", 404);
    requireAccess(sameTeam(me, p));
    return p;
  }
  async function getLease(id) {
    requireAccess(managesProperties(me));
    const [l] = await q("SELECT * FROM leases WHERE id=?", id || "");
    if (!l) fail("Subscription unavailable.", 404);
    await property(l.propertyId);
    return l;
  }
  const employee = (id) => {
    const u = person(id);
    if (!u?.active) fail("Select an active team member.");
    requireAccess(sameTeam(me, u));
    return u;
  };
  switch (x.action) {
    case "property": {
      requireAccess(managesProperties(me));
      const name = required(x.name, "Account name"),
        address = required(x.address, "Desk notes"),
        team = owner ? required(x.team, "Managing team") : me.team;
      const id = x.id || randomUUID();
      if (x.id) {
        const p = await property(id);
        checkVersion(p, x.version);
        if (p.team !== team) fail("Keep the existing managing team.");
        await q(
          "UPDATE properties SET name=?,address=?,version=version+1 WHERE id=?",
          name,
          address,
          id,
        );
      } else
        await q(
          "INSERT INTO properties(id,name,address,team) VALUES(?,?,?,?)",
          id,
          name,
          address,
          team,
        );
      await log(q, me, "Saved managed account", name);
      return { id };
    }
    case "lease": {
      const p = await property(x.propertyId),
        tenant = required(x.tenant, "Subscriber"),
        contact = required(x.contact, "Subscriber contact");
      const start = fullDate(x.start, "Subscription start"),
        end = fullDate(x.end, "Subscription end"),
        rent = amountInPaise(x.rent);
      if (start > end || monthIndex(end) - monthIndex(start) > 600)
        fail("Choose a valid subscription term of up to 50 years.");
      if (
        (
          await q(
            "SELECT id FROM leases WHERE property_id=? AND start_date<=? AND end_date>=?",
            p.id,
            end,
            start,
          )
        ).length
      )
        fail("This account already has a subscription covering these dates.", 409);
      const id = randomUUID();
      await q(
        "INSERT INTO leases(id,property_id,tenant,contact,start_date,end_date,rent) VALUES(?,?,?,?,?,?,?)",
        id,
        p.id,
        tenant,
        contact,
        start,
        end,
        rent,
      );
      await log(q, me, "Created lease", p.name);
      return { id };
    }
    case "renewLease": {
      const l = await getLease(x.id);
      checkVersion(l, x.version);
      const end = fullDate(x.end, "New end date");
      if (end <= l.endDate || monthIndex(end) - monthIndex(l.startDate) > 600)
        fail("Choose a later lease end date within the 50-year term.");
      if (
        (
          await q(
            "SELECT id FROM leases WHERE property_id=? AND id<>? AND start_date<=? AND end_date>=?",
            l.propertyId,
            l.id,
            end,
            l.startDate,
          )
        ).length
      )
        fail("Another lease overlaps these dates.", 409);
      await q(
        "UPDATE leases SET end_date=?,version=version+1 WHERE id=?",
        end,
        l.id,
      );
      await log(q, me, "Renewed lease", l.tenant, l.endDate, end);
      return {};
    }
    case "endLease": {
      const l = await getLease(x.id);
      checkVersion(l, x.version);
      const end = fullDate(x.end, "Last occupied date");
      if (end < l.startDate || end >= l.endDate)
        fail("Select an earlier end date within the lease term.");
      const receipts = await q(
        "SELECT period FROM payments WHERE lease_id=? AND id NOT IN (SELECT payment_id FROM receipt_reversals)",
        l.id,
      );
      if (receipts.some((r) => !installment({ ...l, endDate: end }, r.period)))
        fail("The new end date would exclude a paid period.", 409);
      await q(
        "UPDATE leases SET end_date=?,version=version+1 WHERE id=?",
        end,
        l.id,
      );
      await log(q, me, "Shortened lease", l.tenant, l.endDate, end);
      return {};
    }
    case "rentPayment": {
      const l = await getLease(x.leaseId),
        period = required(x.period, "Rent period"),
        amount = amountInPaise(x.amount),
        paidOn = fullDate(x.paidOn, "Payment date"),
        ref = required(x.reference, "Receipt reference"),
        key = required(x.requestId, "Receipt request ID");
      if (!installment(l, period) || paidOn > today())
        fail("Check the rent period and payment date.");
      const [duplicate] = await q(
        "SELECT * FROM payments WHERE request_id=?",
        key,
      );
      if (duplicate) {
        if (
          duplicate.leaseId !== l.id ||
          duplicate.period !== period ||
          duplicate.amount !== amount ||
          duplicate.reference !== ref ||
          duplicate.paidOn !== paidOn
        )
          fail("Receipt request already used.", 409);
        return { id: duplicate.id };
      }
      const [row] = await q(
        "SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE lease_id=? AND period=? AND id NOT IN (SELECT payment_id FROM receipt_reversals)",
        l.id,
        period,
      );
      if (Number(row.paid) + amount > l.rent)
        fail("Payment exceeds the remaining rent for this period.", 409);
      const id = randomUUID();
      await q(
        "INSERT INTO payments(id,lease_id,period,paid_on,amount,reference,request_id,actor_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
        id,
        l.id,
        period,
        paidOn,
        amount,
        ref,
        key,
        me.id,
        now(),
      );
      await log(q, me, "Recorded rent receipt", l.tenant, "", period);
      return { id };
    }
    case "reverseReceipt": {
      const [p] = await q("SELECT * FROM payments WHERE id=?", x.id || "");
      if (!p) fail("Receipt unavailable.", 404);
      await getLease(p.leaseId);
      const reason = required(x.reason, "Reason");
      if (
        (
          await q(
            "SELECT payment_id FROM receipt_reversals WHERE payment_id=?",
            p.id,
          )
        ).length
      )
        fail("Receipt already reversed.", 409);
      await q(
        "INSERT INTO receipt_reversals VALUES(?,?,?,?)",
        p.id,
        reason,
        me.id,
        now(),
      );
      await log(q, me, "Reversed rent receipt", p.reference, "", reason);
      return {};
    }
    case "task": {
      const member = employee(x.assigneeId);
      requireAccess(owner || manager || member.id === me.id);
      const title = required(x.title, "Task"),
        description = str(x.description, 2500),
        due = fullDate(x.due, "Due date");
      const priority = ["Low", "Medium", "High"].includes(x.priority)
        ? x.priority
        : "Medium";
      const ticketId = x.ticketId || null;
      const leadId = x.leadId || null;
      let propertyId = x.propertyId || null;
      if (propertyId) {
        const p = await property(propertyId);
        if (p.team !== member.team)
          fail("Assign property work to its managing team.");
      }
      const id = x.id || randomUUID();
      if (x.id) {
        const [t] = await q("SELECT * FROM tasks WHERE id=?", id);
        if (!t) fail("Task unavailable.", 404);
        requireAccess(
          owner ||
            (manager && sameTeam(me, person(t.assigneeId))) ||
            (t.creatorId === me.id && t.assigneeId === me.id),
        );
        checkVersion(t, x.version);
        await q(
          "UPDATE tasks SET title=?,description=?,due=?,assignee_id=?,property_id=?,priority=?,ticket_id=?,lead_id=?,version=version+1 WHERE id=?",
          title,
          description,
          due,
          member.id,
          propertyId,
          priority,
          ticketId,
          leadId,
          id,
        );
        await log(
          q,
          me,
          "Updated task",
          title,
          person(t.assigneeId).name,
          member.name,
        );
      } else {
        await q(
          "INSERT INTO tasks(id,title,description,due,assignee_id,creator_id,property_id,priority,ticket_id,lead_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
          id,
          title,
          description,
          due,
          member.id,
          me.id,
          propertyId,
          priority,
          ticketId,
          leadId,
        );
        await log(q, me, "Assigned task", title, me.name, member.name);
      }
      return { id };
    }
    case "taskStatus": {
      const [t] = await q("SELECT * FROM tasks WHERE id=?", x.id || "");
      if (!t) fail("Task unavailable.", 404);
      requireAccess(
        owner ||
          me.id === t.assigneeId ||
          (manager && sameTeam(me, person(t.assigneeId))),
      );
      checkVersion(t, x.version);
      if (!taskStatuses.includes(x.status)) fail("Choose a valid task status.");
      await q(
        "UPDATE tasks SET status=?,version=version+1 WHERE id=?",
        x.status,
        t.id,
      );
      await log(q, me, "Changed task status", t.title, t.status, x.status);
      return {taskCompleted:t.status!=='Done'&&x.status==='Done'};
    }
    case "target": {
      requireAccess(managesTargets(me));
      const member = employee(x.assigneeId),
        month = required(x.month, "Month"),
        metric = required(x.metric, "Activity"),
        goal = Number(x.goal);
      if (
        !monthPattern.test(month) ||
        Number(month.slice(0, 4)) < 1900 ||
        !metrics.includes(metric) ||
        !Number.isInteger(goal) ||
        goal < 1 ||
        goal > 100000
      )
        fail("Choose a valid month, activity and positive target.");
      const [old] = await q(
        "SELECT * FROM targets WHERE assignee_id=? AND month=? AND metric=?",
        member.id,
        month,
        metric,
      );
      if (old) {
        checkVersion(old, x.version);
        await q(
          "UPDATE targets SET goal=?,version=version+1 WHERE id=?",
          goal,
          old.id,
        );
      } else
        await q(
          "INSERT INTO targets(id,assignee_id,month,metric,goal) VALUES(?,?,?,?,?)",
          randomUUID(),
          member.id,
          month,
          metric,
          goal,
        );
      await log(
        q,
        me,
        "Set monthly target",
        member.name,
        metric,
        month + " · " + goal,
      );
      return {};
    }
    default:
      fail("Unknown action.");
  }
}
