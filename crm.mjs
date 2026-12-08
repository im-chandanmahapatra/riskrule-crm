import {
  randomUUID,
  scryptSync,
  randomBytes,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import {
  now,
  today,
  fail,
  requireAccess,
  str,
  required,
  date,
  email,
  price,
  checkVersion,
  phoneKey,
} from "./validation.mjs";
import { operationsState, changeOperation } from "./operations.mjs";
import {
  supportState,
  changeSupport,
  seedKnowledgeBase,
  nextCustomerCode,
} from "./support.mjs";
import { hrState, changeHr } from "./hr.mjs";
import { ownerState, changeOwner } from "./owner.mjs";
import {
  generateTotpSecret,
  verifyTotp,
  otpauthUri,
  generateRecoveryCodes,
  hashRecoveryCode,
} from "./lib/totp.mjs";
export { now, fail };
function passwordHash(value) {
  if (typeof value !== "string" || value.length < 12 || value.length > 256)
    fail("Use a password between 12 and 256 characters.");
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(value, salt, 64).toString("hex");
}
export function verifyPassword(value, hash) {
  if (typeof value !== "string" || value.length > 256) return false;
  const [salt, key] = hash.split(":");
  return timingSafeEqual(scryptSync(value, salt, 64), Buffer.from(key, "hex"));
}
const publicUser = ({ hash, totpSecret, recoveryCodesHash, ...u }) => ({
  ...u,
  availability: u.availability || "Available",
  totpEnabled: Boolean(u.totpEnabled),
  active: Boolean(u.active),
  grants: JSON.parse(u.grants),
});
function allowedGrant(u, g) {
  return u.role === "Owner" || u.grants.includes(g);
}
const canAssign = (u) =>
  ["Owner", "Manager"].includes(u.role) ||
  (u.role === "HR" && allowedGrant(u, "assign"));
const canApprove = (u) =>
  u.role === "Owner" || (u.role === "Manager" && allowedGrant(u, "approve"));
function visible(u, l, staff) {
  if (u.role === "Owner" || u.id === l.assigneeId) return true;
  if (!l.assigneeId) return !l.private && canAssign(u);
  return (
    u.role === "Manager" &&
    staff.some((s) => s.id === l.assigneeId && s.team === u.team)
  );
}
async function ctx(q, id) {
  const users = (
    await q("SELECT id,name,email,role,team,grants,active,availability,notification_prefs,shift_name,phone,designation,join_date,employment_type,manager_id,birthday,totp_enabled FROM staff")
  ).map(publicUser);
  const me = users.find((u) => u.id === id && u.active);
  if (!me) fail("Please sign in.", 401);
  return { users, me };
}
async function log(q, me, action, subject, from = "", to = "") {
  await q(
    "INSERT INTO audit VALUES(?,?,?,?,?,?,?)",
    randomUUID(),
    action,
    me.name,
    from,
    to,
    subject,
    now(),
  );
}
async function recordAssignment(q, me, lead, previous, recipientId, recipient) {
  await q(
    "INSERT INTO assignments VALUES(?,?,?,?,?,?,?,?)",
    randomUUID(),
    lead.id,
    me.id,
    recipientId,
    me.name,
    previous,
    recipient,
    now(),
  );
  await log(q, me, "Assigned lead", lead.name, previous, recipient);
}
const MAX_MATCHES = 5;
/* Existing leads with the same phone number or email. Leads the person may open are described;
   the rest are reported only as hidden, so the check never reveals another team's client. */
async function contactMatches(q, me, users, phone, mail) {
  const key = phoneKey(phone);
  if (!key && !mail) return [];
  const rows = await q(
    "SELECT id,name,phone,email,stage,private,assignee_id,created_at FROM leads ORDER BY created_at DESC",
  );
  return rows
    .filter(
      (l) =>
        (key && phoneKey(l.phone) === key) ||
        (mail && l.email.toLowerCase() === mail),
    )
    .slice(0, MAX_MATCHES)
    .map((l) =>
      visible(me, l, users)
        ? {
            id: l.id,
            name: l.name,
            stage: l.stage,
            assignee:
              users.find((u) => u.id === l.assigneeId)?.name ||
              (l.private ? "Owner (private)" : "Unassigned"),
            visible: true,
          }
        : { visible: false },
    );
}
export async function insertLead(q, x) {
  const name = required(x.name, "Name"),
    phone = str(x.phone, 60),
    mail = email(x.email);
  if (!phone && !mail) fail("Add a phone number or email.");
  const id = randomUUID();
  const customerCode = str(x.customerCode, 40) || (await nextCustomerCode(q));
  await q(
    "INSERT INTO leads(id,name,email,phone,source,source_id,private,assignee_id,plot_id,stage,next_action,due,interest,message,created_at,customer_code) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,
    name,
    mail,
    phone,
    str(x.source) || "Direct",
    x.sourceId || null,
    x.private ? 1 : 0,
    x.assigneeId || null,
    x.plotId || null,
    "New enquiry",
    str(x.nextAction) || "First contact",
    date(x.due) || today(),
    str(x.interest),
    str(x.message, 4000),
    now(),
    customerCode,
  );
  return id;
}
export async function bootstrap(q, x) {
  if ((await q("SELECT id FROM staff LIMIT 1")).length)
    fail("The workspace is already configured.", 409);
  const id = randomUUID();
  await q(
    "INSERT INTO staff(id,name,email,hash,role,team,grants,active) VALUES(?,?,?,?,?,?,?,?)",
    id,
    required(x.name, "Name"),
    required(email(x.email), "Email"),
    passwordHash(x.password),
    "Owner",
    "Sales",
    "[]",
    1,
  );
  await seedKnowledgeBase(q);
  if (x.demo === true) {
    const plans = [
      ["RR-PRO-M", "RiskRule Pro Monthly", 999, "unlimited", null],
      ["RR-PRO-Y", "RiskRule Pro Annual", 8999, "unlimited", null],
      ["RR-FLOW-Y", "Flow Intelligence + Lunar AI Annual", 14999, "unlimited", null],
      ["RR-PROP-10", "Prop Firm Desk · 10 Seats", 49999, "limited", 10],
    ];
    const sampleTraders = [
      [
        "Aarav Mehta",
        "aarav.mehta@example.test",
        "riskrule.in",
        "Intraday NIFTY & BANKNIFTY options · Dhan",
        false,
      ],
      [
        "Naina Rao",
        "naina.rao@example.test",
        "Referral (/r/)",
        "Swing & positional equities · Angel One",
        false,
      ],
      [
        "Kabir Das",
        "kabir.das@example.test",
        "WhatsApp",
        "Funded prop desk evaluation · Delta Exchange & Dhan",
        false,
      ],
      [
        "Mira Kapoor",
        "mira.kapoor@example.test",
        "Direct",
        "High-volume options desk · Lunar AI & Flow Intelligence",
        true,
      ],
    ];
    for (const [i, [code, name, amount, planType, seatLimit]] of plans.entries()) {
      const plotId = randomUUID();
      await q(
        "INSERT INTO plots(id,code,name,price,plan_type,seat_limit) VALUES(?,?,?,?,?,?)",
        plotId,
        code,
        name,
        amount,
        planType,
        seatLimit,
      );
      const [traderName, traderEmail, source, interest, isPrivate] =
        sampleTraders[i];
      await insertLead(q, {
        name: traderName,
        email: traderEmail,
        plotId,
        source,
        interest,
        private: isPrivate,
      });
    }
  }
  return id;
}
const MAX_DUE_NOTIFICATIONS = 25;
export async function state(q, id, currentTokenDigest = "") {
  const { me, users } = await ctx(q, id);
  const filters = ["assignee_id=?"],
    args = [me.id];
  if (canAssign(me)) filters.push("(assignee_id IS NULL AND private=0)");
  if (me.role === "Manager") {
    filters.push("assignee_id IN (SELECT id FROM staff WHERE team=?)");
    args.push(me.team);
  }
  const scope = me.role === "Owner" ? "" : " WHERE " + filters.join(" OR ");
  const params = me.role === "Owner" ? [] : args;
  const leads = (
    await q(
      "SELECT * FROM leads" + scope + " ORDER BY created_at DESC",
      ...params,
    )
  ).map((l) => ({ ...l, private: Boolean(l.private) }));
  const linked = scope
    ? " WHERE lead_id IN (SELECT id FROM leads" + scope + ")"
    : "";
  const activities = await q(
    "SELECT * FROM activities" + linked + " ORDER BY at DESC LIMIT 1000",
    ...params,
  );
  const sessionRows = await q(
    "SELECT token,expires,created_at,last_seen_at,user_agent,ip_address FROM sessions WHERE user_id=? AND expires>? ORDER BY created_at DESC",
    me.id,
    now(),
  );
  const activeSessions = sessionRows.map((s) => ({
    id: s.token.slice(0, 12),
    expires: s.expires,
    createdAt: s.createdAt || "",
    lastSeenAt: s.lastSeenAt || s.createdAt || "",
    userAgent: s.userAgent || "Browser session",
    ipAddress: s.ipAddress || "",
    current: Boolean(currentTokenDigest && s.token === currentTokenDigest),
  }));
  const assignments = await q(
    "SELECT * FROM assignments" + linked + " ORDER BY at DESC",
    ...params,
  );
  const reservations = await q(
    "SELECT * FROM reservations" + linked + " ORDER BY created_at DESC",
    ...params,
  );
  const plots = await q("SELECT * FROM plots ORDER BY code");
  const sales = await q(
    "SELECT * FROM sales" + linked + " ORDER BY sold_on DESC",
    ...params,
  );
  const audit =
    me.role === "Owner"
      ? (await q("SELECT * FROM audit ORDER BY at DESC LIMIT 500")).map(
          (a) => ({ ...a, from: a.previous, to: a.recipient }),
        )
      : [];
  let hrTotals = null;
  if (me.role === "HR") {
    const [counts] = await q(
      `SELECT count(DISTINCT leads.id) AS leads,
   count(CASE WHEN activities.type='Follow-up' THEN 1 END) AS follow_ups,
   count(CASE WHEN activities.type='Product demo' THEN 1 END) AS visits
   FROM leads JOIN staff ON staff.id=leads.assignee_id LEFT JOIN activities ON activities.lead_id=leads.id WHERE staff.team=?`,
      me.team,
    );
    hrTotals = Object.fromEntries(
      Object.entries(counts).map(([key, value]) => [key, Number(value)]),
    );
  }
  const todayKey = today();
  const dueLeads = leads.filter(
    (l) => l.due && l.due <= todayKey && !["Won", "Lost"].includes(l.stage),
  );
  // A busy workspace can have thousands of follow-ups due; show a few and summarise the rest.
  const notifications = dueLeads
    .slice(0, MAX_DUE_NOTIFICATIONS)
    .map((l) => ({
      message: l.name + " · " + l.nextAction + " · " + l.due,
      kind: "lead",
      leadId: l.id,
    }));
  if (dueLeads.length > MAX_DUE_NOTIFICATIONS)
    notifications.push({
      message:
        dueLeads.length -
        MAX_DUE_NOTIFICATIONS +
        " more follow-ups are due. Open Follow-ups to see them all.",
      kind: "page",
      page: "Follow-ups",
    });
  const latest = new Map();
  for (const event of assignments)
    if (!latest.has(event.leadId)) latest.set(event.leadId, event);
  for (const lead of leads) {
    const event = latest.get(lead.id);
    if (
      lead.assigneeId === me.id &&
      event?.recipientId === me.id &&
      Date.parse(event.at) >= Date.now() - 86400000
    )
      notifications.unshift({
        message: event.actorName + " assigned " + lead.name + " to you.",
        kind: "lead",
        leadId: lead.id,
      });
  }
  if (canApprove(me))
    for (const r of reservations) {
      if (
        r.status === "Pending" ||
        (r.status === "Approved" && r.reviewDate <= todayKey)
      )
        notifications.unshift({
          message:
            (r.status === "Pending"
              ? "Deal awaiting approval"
              : "Deal hold review due") +
            " · " +
            plots.find((p) => p.id === r.plotId)?.code,
          kind: "page",
          page: "Subscriptions",
        });
    }
  const directory =
    me.role === "Owner" || (me.role === "HR" && allowedGrant(me, "staff"))
      ? users
      : users
          .filter((u) =>
            canAssign(me) ? u.active : u.team === me.team || u.id === me.id,
          )
          .map(({ id, name, role, team, active }) => ({
            id,
            name,
            role,
            team,
            active,
          }));
  const operations = await operationsState(q, me);
  const support = await supportState(q, me, users, leads, plots, operations.tasks);
  const hr = await hrState(
    q,
    me,
    users,
    support.tickets,
    operations.tasks,
    support.employeeRequests,
    support.attendanceLogs,
  );
  const ownerData = await ownerState(
    q,
    me,
    users,
    leads,
    sales,
    support.tickets,
    operations.tasks,
    support.employeeRequests,
    support.attendanceLogs,
  );
  for (const task of operations.tasks) {
    if (task.status !== "Done" && task.due <= todayKey)
      notifications.push({
        message: task.title + " · " + task.assigneeName + " · " + task.due,
        kind: "page",
        page: me.role === "Employee" ? "My Tasks" : "Tasks",
      });
  }
  return {
    ...operations,
    ...support,
    ...hr,
    ...ownerData,
    me,
    activeSessions,
    users: directory,
    leads,
    plots,
    sales,
    reservations,
    activities,
    assignments,
    audit,
    notifications,
    hrTotals,
  };
}
const stages = [
  "New enquiry",
  "Contacted",
  "Qualified",
  "Demo scheduled",
  "Proposal",
  "Lost",
];
export async function act(q, id, x, options = {}) {
  const { me, users } = await ctx(q, id);
  const owner = me.role === "Owner";
  const getPlot = async (key) => {
    const [p] = await q("SELECT * FROM plots WHERE id=?", key || "");
    if (!p) fail("Plan unavailable.", 404);
    return p;
  };
  const getLead = async (key) => {
    const [l] = await q("SELECT * FROM leads WHERE id=?", key || "");
    if (!l || !visible(me, l, users)) fail("Lead unavailable.", 404);
    return l;
  };
  const work = (l) =>
    requireAccess(
      owner ||
        l.assigneeId === id ||
        (me.role === "Manager" && Boolean(l.assigneeId)),
    );
  switch (x.action) {
    case "createLead": {
      if (x.private) requireAccess(owner);
      if (x.plotId) await getPlot(x.plotId);
      /* A buyer often reaches us twice (website, then WhatsApp or a walk-in). Unless the person
         has already seen the matches and chosen to continue, return them instead of saving. */
      if (x.confirmDuplicate !== true) {
        required(x.name, "Name");
        const matches = await contactMatches(q, me, users, str(x.phone, 60), email(x.email));
        if (matches.length) return { duplicates: matches };
      }
      const leadId = await insertLead(q, {
        ...x,
        sourceId: null,
        assigneeId: me.role === "Employee" ? id : null,
      });
      await log(q, me, "Created lead", str(x.name));
      return { id: leadId };
    }
    case "editContact": {
      const l = await getLead(x.leadId);
      work(l);
      checkVersion(l, x.version);
      const name = required(x.name, "Trader name"),
        mail = email(x.email),
        phone = str(x.phone, 60);
      if (!mail && !phone) fail("Add a phone number or email.");
      await q(
        "UPDATE leads SET name=?,email=?,phone=?,interest=?,version=version+1 WHERE id=?",
        name,
        mail,
        phone,
        str(x.interest),
        l.id,
      );
      await log(q, me, "Edited contact", name);
      return {};
    }
    case "assign": {
      const l = await getLead(x.leadId);
      requireAccess(canAssign(me) && (!l.private || me.role !== "HR"));
      checkVersion(l, x.version);
      const target = users.find(
        (u) => u.id === x.assigneeId && u.active && u.role === "Employee",
      );
      if (!target) fail("Select an active employee.");
      await q(
        "UPDATE leads SET assignee_id=?,version=version+1 WHERE id=?",
        target.id,
        l.id,
      );
      await recordAssignment(
        q,
        me,
        l,
        users.find((u) => u.id === l.assigneeId)?.name || "Unassigned",
        target.id,
        target.name,
      );
      return {};
    }
    case "activity": {
      const l = await getLead(x.leadId);
      work(l);
      checkVersion(l, x.version);
      if (
        ![
          "Call",
          "Follow-up",
          "WhatsApp",
          "Email",
          "Product demo",
          "Onboarding",
          "Note",
        ].includes(x.type)
      )
        fail("Choose a valid activity type.");
      if (l.stage === "Won" || !stages.includes(x.stage || l.stage))
        fail("Invalid deal stage.");
      const plot = x.plotId || l.plotId;
      if (plot) await getPlot(plot);
      const held = (
        await q(
          "SELECT id FROM reservations WHERE lead_id=? AND status IN ('Pending','Approved')",
          l.id,
        )
      ).length;
      if (held && (plot !== l.plotId || x.stage === "Lost"))
        fail("Resolve the open deal request first.", 409);
      const stage = x.stage || l.stage;
      if (["Proposal", "Demo scheduled"].includes(stage) && !plot)
        fail("Select a plan first.");
      await q(
        "INSERT INTO activities VALUES(?,?,?,?,?,?)",
        randomUUID(),
        l.id,
        id,
        required(x.type, "Activity type"),
        str(x.note, 4000),
        now(),
      );
      await q(
        "UPDATE leads SET next_action=?,due=?,stage=?,plot_id=?,version=version+1 WHERE id=?",
        str(x.nextAction) || l.nextAction,
        date(x.due) || l.due,
        stage,
        plot,
        l.id,
      );
      return {};
    }
    case "reserve": {
      const l = await getLead(x.leadId);
      work(l);
      const p = await getPlot(x.plotId);
      const leadHasOpen = (
        await q(
          "SELECT id FROM reservations WHERE lead_id=? AND status IN ('Pending','Approved')",
          l.id,
        )
      ).length;
      if (["Won", "Lost"].includes(l.stage) || p.status !== "Available" || leadHasOpen)
        fail(
          "This plan or trader deal already has an open request or is closed.",
          409,
        );
      if (p.planType === "limited") {
        const activeHolds = (
          await q(
            "SELECT id FROM reservations WHERE plot_id=? AND status IN ('Pending','Approved')",
            p.id,
          )
        ).length;
        const limit = p.seatLimit ?? 1;
        if ((p.seatsUsed || 0) + activeHolds >= limit)
          fail("This plan has no remaining seat allocations.", 409);
      }
      const rid = randomUUID();
      await q(
        "INSERT INTO reservations(id,lead_id,plot_id,requester,status,created_at) VALUES(?,?,?,?,?,?)",
        rid,
        l.id,
        p.id,
        id,
        "Pending",
        now(),
      );
      await q(
        "UPDATE leads SET plot_id=?,stage='Proposal',version=version+1 WHERE id=?",
        p.id,
        l.id,
      );
      await log(q, me, "Requested deal approval", p.code);
      return { id: rid };
    }
    case "reservation": {
      const [r] = await q("SELECT * FROM reservations WHERE id=?", x.id || "");
      if (!r) fail("Request unavailable.", 404);
      const l = await getLead(r.leadId),
        p = await getPlot(r.plotId);
      const trans = {
        approve: ["Pending", "Approved"],
        decline: ["Pending", "Declined"],
        withdraw: ["Pending", "Withdrawn"],
        extend: ["Approved", "Approved"],
        release: ["Approved", "Released"],
        sell: ["Approved", "Sold"],
      };
      if (!Object.hasOwn(trans, x.decision)) fail("Unknown decision.");
      const [before, after] = trans[x.decision];
      requireAccess(
        x.decision === "withdraw"
          ? owner || l.assigneeId === id || r.requester === id
          : canApprove(me),
      );
      if (r.status !== before) fail("The request has changed.", 409);
      if (
        x.previousReviewDate !== undefined &&
        x.previousReviewDate !== r.reviewDate
      )
        fail(
          "The reservation review date changed. Refresh before continuing.",
          409,
        );
      const review = ["approve", "extend"].includes(x.decision)
        ? date(required(x.reviewDate, "Review date"))
        : r.reviewDate;
      if (["approve", "extend"].includes(x.decision) && review < today())
        fail("Choose today or a future review date.");
      await q(
        "UPDATE reservations SET status=?,review_date=?,approver=? WHERE id=?",
        after,
        review,
        id,
        r.id,
      );
      if (x.decision === "approve" && p.planType === "limited") {
        const limit = p.seatLimit ?? 1;
        const approvedHolds = (
          await q(
            "SELECT id FROM reservations WHERE plot_id=? AND status='Approved'",
            p.id,
          )
        ).length;
        if ((p.seatsUsed || 0) + approvedHolds >= limit)
          await q(
            "UPDATE plots SET status='Reserved',version=version+1 WHERE id=?",
            p.id,
          );
      } else if (x.decision === "release" && p.planType === "limited" && p.status === "Reserved") {
        const limit = p.seatLimit ?? 1;
        const approvedHolds = (
          await q(
            "SELECT id FROM reservations WHERE plot_id=? AND status='Approved'",
            p.id,
          )
        ).length;
        if ((p.seatsUsed || 0) + approvedHolds < limit)
          await q(
            "UPDATE plots SET status='Available',version=version+1 WHERE id=?",
            p.id,
          );
      } else if (x.decision === "sell") {
        const nextUsed = (p.seatsUsed || 0) + 1;
        if (p.planType === "limited") {
          const limit = p.seatLimit ?? 1;
          const approvedHolds = (
            await q(
              "SELECT id FROM reservations WHERE plot_id=? AND status='Approved'",
              p.id,
            )
          ).length;
          const nextStatus =
            nextUsed >= limit
              ? "Sold"
              : nextUsed + approvedHolds >= limit
                ? "Reserved"
                : "Available";
          await q(
            "UPDATE plots SET seats_used=?,status=?,version=version+1 WHERE id=?",
            nextUsed,
            nextStatus,
            p.id,
          );
        } else {
          await q(
            "UPDATE plots SET seats_used=?,version=version+1 WHERE id=?",
            nextUsed,
            p.id,
          );
        }
      }
      if (
        ["decline", "withdraw", "release"].includes(x.decision) &&
        l.stage === "Proposal"
      )
        await q(
          "UPDATE leads SET stage='Qualified',version=version+1 WHERE id=?",
          l.id,
        );
      if (x.decision === "sell") {
        const soldOn = date(x.soldOn) || today();
        if (soldOn > today()) fail("Enter today or an earlier confirmation date.");
        const amount = price(x.amount ?? p.price);
        await q(
          "INSERT INTO sales(reservation_id,lead_id,credited_to,confirmed_by,amount,sold_on) VALUES(?,?,?,?,?,?)",
          r.id,
          l.id,
          l.assigneeId || id,
          id,
          amount,
          soldOn,
        );
        await q(
          "UPDATE leads SET stage='Won',next_action='',due='',version=version+1 WHERE id=?",
          l.id,
        );
      }
      await log(q, me, "Deal " + x.decision, p.code, before, after);
      return {};
    }
    case "savePlot": {
      requireAccess(owner);
      const code = required(x.code, "Plan code"),
        name = required(x.name, "Plan name"),
        amount = price(x.price),
        pid = x.id || randomUUID();
      const parseSeatLimit = (raw, fallback) => {
        if (raw === undefined || raw === null || raw === "") return fallback;
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 1 || n > 100000)
          fail("Enter a whole seat limit between 1 and 100,000.");
        return n;
      };
      if (x.id) {
        const p = await getPlot(pid);
        checkVersion(p, x.version);
        const planType = x.planType || p.planType || "unlimited";
        if (!["unlimited", "limited"].includes(planType))
          fail("Invalid plan type.");
        const seatLimit =
          planType === "limited"
            ? parseSeatLimit(x.seatLimit, p.seatLimit ?? 1)
            : null;
        if (planType === "limited" && seatLimit < (p.seatsUsed || 0))
          fail("Seat limit cannot be lower than confirmed allocations.");
        let nextStatus = p.status;
        if (planType === "unlimited") nextStatus = "Available";
        else if (p.status !== "Available") {
          const approvedHolds = (
            await q(
              "SELECT id FROM reservations WHERE plot_id=? AND status='Approved'",
              pid,
            )
          ).length;
          if ((p.seatsUsed || 0) + approvedHolds < seatLimit)
            nextStatus = "Available";
        }
        const mapping = str(x.externalId ?? p.externalId) || null;
        if (mapping !== p.externalId)
          await q(
            "UPDATE plots SET published_status=NULL,published_price=NULL,published_version=NULL,delivered_version=NULL WHERE id=?",
            pid,
          );
        await q(
          "UPDATE plots SET name=?,code=?,price=?,external_id=?,plan_type=?,seat_limit=?,status=?,version=version+1 WHERE id=?",
          name,
          code,
          amount,
          mapping,
          planType,
          seatLimit,
          nextStatus,
          pid,
        );
      } else {
        const planType = x.planType || "unlimited";
        if (!["unlimited", "limited"].includes(planType))
          fail("Invalid plan type.");
        const seatLimit =
          planType === "limited" ? parseSeatLimit(x.seatLimit, 1) : null;
        await q(
          "INSERT INTO plots(id,name,code,price,external_id,plan_type,seat_limit) VALUES(?,?,?,?,?,?,?)",
          pid,
          name,
          code,
          amount,
          str(x.externalId) || null,
          planType,
          seatLimit,
        );
      }
      await log(q, me, "Saved plan", code);
      return { id: pid };
    }
    case "publish": {
      requireAccess(allowedGrant(me, "publish"));
      const p = await getPlot(x.plotId);
      checkVersion(p, x.version);
      await q(
        "UPDATE plots SET published_status=status,published_price=price,published_version=version WHERE id=?",
        p.id,
      );
      await log(q, me, "Approved publication", p.code);
      return {};
    }
    case "staff": {
      requireAccess(owner || (me.role === "HR" && allowedGrant(me, "staff")));
      const old = users.find((u) => u.id === x.id);
      if (x.id && !old) fail("Account unavailable.", 404);
      requireAccess(
        old?.role !== "Owner" &&
          (owner ||
            ((!old || old.role === "Employee") && x.role === "Employee")),
      );
      if (!["Employee", "HR", "Manager"].includes(x.role))
        fail("Invalid role.");
      const grants = owner ? x.grants || [] : old?.grants || [];
      const roleGrants = {
        Employee: ["publish"],
        HR: ["assign", "staff", "publish"],
        Manager: ["approve", "publish"],
      };
      if (
        !Array.isArray(grants) ||
        grants.some((g) => !roleGrants[x.role].includes(g))
      )
        fail("Invalid grant for this role.");
      const name = required(x.name, "Name"),
        mail = required(email(x.email), "Email"),
        team = required(x.team, "Team"),
        uid = old?.id || randomUUID();
      if (!owner && old?.grants.length)
        fail("The Owner manages delegated accounts.", 403);
      if (old) {
        await q(
          "UPDATE staff SET name=?,email=?,team=?,role=?,grants=?,active=? WHERE id=?",
          name,
          mail,
          team,
          x.role,
          JSON.stringify(grants),
          x.active === false ? 0 : 1,
          uid,
        );
        if (x.password)
          await q(
            "UPDATE staff SET hash=? WHERE id=?",
            passwordHash(x.password),
            uid,
          );
        if (x.active === false || x.password)
          await q("DELETE FROM sessions WHERE user_id=?", uid);
        if (x.active === false || x.role !== "Employee") {
          for (const l of await q(
            "SELECT * FROM leads WHERE assignee_id=?",
            uid,
          )) {
            await q(
              "UPDATE leads SET assignee_id=NULL,version=version+1 WHERE id=?",
              l.id,
            );
            await recordAssignment(
              q,
              me,
              l,
              old.name,
              null,
              l.private ? "Owner" : "Shared queue",
            );
          }
        }
      } else
        await q(
          "INSERT INTO staff(id,name,email,hash,role,team,grants,active) VALUES(?,?,?,?,?,?,?,?)",
          uid,
          name,
          mail,
          passwordHash(x.password),
          x.role,
          team,
          JSON.stringify(grants),
          1,
        );
      await log(q, me, old ? "Updated staff" : "Created staff", name);
      return { id: uid };
    }
    case "changePassword": {
      const [account] = await q("SELECT hash FROM staff WHERE id=?", id);
      if (!verifyPassword(x.current, account.hash))
        fail("Your current password is incorrect.");
      if (x.current === x.password)
        fail("Choose a new password that differs from the current one.");
      await q(
        "UPDATE staff SET hash=? WHERE id=?",
        passwordHash(x.password),
        id,
      );
      await q("DELETE FROM sessions WHERE user_id=?", id);
      await log(q, me, "Changed password", me.name);
      return {};
    }
    case "setupTotp": {
      const secret = generateTotpSecret();
      const codes = generateRecoveryCodes(6);
      await q(
        "UPDATE staff SET totp_secret=?,recovery_codes_hash=? WHERE id=?",
        secret,
        JSON.stringify(codes.map(hashRecoveryCode)),
        id,
      );
      return {
        secret,
        otpauthUri: otpauthUri({
          issuer: process.env.CRM_TOTP_ISSUER || "RiskRule CRM",
          account: me.email,
          secret,
        }),
        recoveryCodes: codes,
      };
    }
    case "enableTotp": {
      const [row] = await q("SELECT totp_secret FROM staff WHERE id=?", id);
      if (!row?.totpSecret) fail("Initialize 2FA setup first.");
      if (!verifyTotp(row.totpSecret, x.code))
        fail("Invalid 6-digit authenticator code.");
      await q("UPDATE staff SET totp_enabled=1 WHERE id=?", id);
      await log(q, me, "Enabled TOTP 2FA", me.name);
      return { totpEnabled: true };
    }
    case "disableTotp": {
      const [row] = await q("SELECT hash FROM staff WHERE id=?", id);
      if (!verifyPassword(x.password, row.hash))
        fail("Current password is incorrect.");
      await q(
        "UPDATE staff SET totp_enabled=0,totp_secret='',recovery_codes_hash='[]' WHERE id=?",
        id,
      );
      await log(q, me, "Disabled TOTP 2FA", me.name);
      return { totpEnabled: false };
    }
    case "revokeSession": {
      const prefix = required(x.sessionId, "Session");
      await q(
        "DELETE FROM sessions WHERE user_id=? AND token LIKE ?",
        id,
        prefix + "%",
      );
      return {};
    }
    case "revokeOtherSessions": {
      if (options.tokenDigest) {
        await q(
          "DELETE FROM sessions WHERE user_id=? AND token<>?",
          id,
          options.tokenDigest,
        );
      }
      return {};
    }
    case "import": {
      requireAccess(owner);
      if (
        !["plots", "leads"].includes(x.kind) ||
        !Array.isArray(x.rows) ||
        !x.rows.length ||
        x.rows.length > 1000
      )
        fail("Import 1 to 1000 rows.");
      const seen = new Set();
      let added = 0,
        skipped = 0;
      for (const row of x.rows) {
        const name = required(row.name, "Name");
        if (x.kind === "plots") {
          const code = required(row.code, "Code"),
            amount = price(row.price);
          if (
            seen.has(code) ||
            (await q("SELECT id FROM plots WHERE code=?", code)).length
          ) {
            skipped++;
            continue;
          }
          seen.add(code);
          if (!x.preview)
            await q(
              "INSERT INTO plots(id,code,name,price,external_id) VALUES(?,?,?,?,?)",
              randomUUID(),
              code,
              name,
              amount,
              str(row.externalId) || null,
            );
        } else {
          const mail = email(row.email),
            phone = str(row.phone);
          if (!phone && !mail) fail("Missing contact details for " + name);
          let plotId = str(row.plotId);
          const plotCode = str(row.planCode || row.plotCode || row.plot);
          if (!plotId && plotCode) {
            const [match] = await q(
              "SELECT id FROM plots WHERE code=?",
              plotCode,
            );
            if (!match) fail("Unknown plan code " + plotCode + " for " + name);
            plotId = match.id;
          }
          const key =
            "import:" +
            (str(row.sourceId) ||
              createHash("sha256")
                .update(JSON.stringify([name, mail, phone, plotId]))
                .digest("hex"));
          if (
            seen.has(key) ||
            (await q("SELECT id FROM leads WHERE source_id=?", key)).length
          ) {
            skipped++;
            continue;
          }
          seen.add(key);
          if (plotId) await getPlot(plotId);
          date(row.due);
          if (!x.preview)
            await insertLead(q, {
              ...row,
              plotId: plotId || null,
              private: false,
              assigneeId: null,
              name,
              sourceId: key,
              source: row.source || "Spreadsheet",
            });
        }
        added++;
      }
      if (!x.preview)
        await log(q, me, "Imported " + x.kind, String(added) + " records");
      return { added, skipped };
    }
    case "createTicket":
    case "updateTicket":
    case "ticketMessage":
    case "escalateTicket":
    case "recordCsat":
    case "createConversation":
    case "sendTeamMessage":
    case "markConversationRead":
    case "createAnnouncement":
    case "deleteAnnouncement":
    case "setAvailability":
    case "askRiskRule":
    case "clearAssistant":
    case "kbHelpful":
    case "saveKbArticle":
    case "deleteKbArticle":
    case "createRequest":
    case "withdrawRequest":
    case "reviewRequest":
    case "clockAttendance":
    case "uploadAttachment":
    case "setNotificationPrefs":
    case "markNotificationRead":
    case "markAllNotificationsRead":
      return changeSupport(q, me, users, x, log, options);
    case "updateEmployeeProfile":
    case "adjustLeaveBalance":
    case "markAttendanceAdmin":
    case "seedOnboardingChecklist":
    case "createOnboardingItem":
    case "updateOnboardingItem":
    case "createEmployeeDocument":
    case "acknowledgeDocument":
    case "createRecognition":
      return changeHr(q, me, users, x, log, options);
    case "saveAffiliate":
    case "recordAffiliatePayout":
    case "saveWorkspaceSettings":
    case "retryWebhookDelivery":
    case "mergeLeads":
    case "archiveLead":
    case "exportTraderData":
    case "eraseTraderPii":
      return changeOwner(q, me, users, x, log, options);
    default:
      return changeOperation(q, me, users, x, log);
  }
}
