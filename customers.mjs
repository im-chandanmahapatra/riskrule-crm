import { randomUUID } from "node:crypto";
import { now, fail, str, required, email, phoneKey, checkVersion } from "./validation.mjs";

export async function nextCustomerCodeFromDb(q) {
  const custRows = await q("SELECT customer_code FROM customers WHERE customer_code IS NOT NULL");
  const leadRows = await q("SELECT customer_code FROM leads WHERE customer_code IS NOT NULL");
  const ticketRows = await q("SELECT customer_code FROM support_tickets WHERE customer_code <> ''");
  let max = 1000;
  for (const r of [...custRows, ...leadRows, ...ticketRows]) {
    const match = String(r.customerCode || "").match(/(\d+)$/);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return "RR-C-" + (max + 1);
}

async function resolveMerged(q, cust) {
  let cur = cust;
  const seen = new Set();
  while (cur && cur.mergedIntoId && !seen.has(cur.id)) {
    seen.add(cur.id);
    const [next] = await q("SELECT * FROM customers WHERE id=?", cur.mergedIntoId);
    if (!next) break;
    cur = next;
  }
  return cur;
}

/**
 * Deterministic permanent RR-C-XXXX customer identity resolver.
 * Matches only on: riskrule_user_id -> customer_code -> email -> phone_e164.
 * Never auto-merges on name alone.
 */
export async function ensureCustomer(q, input = {}) {
  const ts = now();
  const rrUserId = str(input.riskruleUserId || "", 120) || null;
  const code = str(input.customerCode || "", 40);
  const mail = email(input.email || "");
  const rawPhone = str(input.phone || "", 60);
  const pKey = phoneKey(rawPhone);
  const broker = str(input.broker || "", 120);
  const name = str(input.name || "", 120) || "Customer";

  let existing = null;
  if (rrUserId) {
    const [row] = await q("SELECT * FROM customers WHERE riskrule_user_id=?", rrUserId);
    if (row) existing = row;
  }
  if (!existing && code) {
    const [row] = await q("SELECT * FROM customers WHERE customer_code=?", code);
    if (row) existing = row;
  }
  if (!existing && mail) {
    const [row] = await q(
      "SELECT * FROM customers WHERE email=? AND merged_into_id IS NULL LIMIT 1",
      mail,
    );
    if (row && (!rrUserId || !row.riskruleUserId || row.riskruleUserId === rrUserId)) {
      existing = row;
    }
  }
  if (!existing && pKey) {
    const [row] = await q(
      "SELECT * FROM customers WHERE phone_e164=? AND merged_into_id IS NULL LIMIT 1",
      pKey,
    );
    if (row && (!rrUserId || !row.riskruleUserId || row.riskruleUserId === rrUserId)) {
      existing = row;
    }
  }

  if (existing) {
    existing = await resolveMerged(q, existing);
    let nextEmail = existing.email || mail;
    if (nextEmail && nextEmail !== existing.email) {
      const [emailHolder] = await q(
        "SELECT id FROM customers WHERE email=? AND merged_into_id IS NULL AND id<>? LIMIT 1",
        nextEmail,
        existing.id,
      );
      if (emailHolder) nextEmail = existing.email;
    }
    const nextPhone = existing.phone || rawPhone;
    let nextPKey = existing.phoneE164 || pKey;
    if (nextPKey && nextPKey !== existing.phoneE164) {
      const [phoneHolder] = await q(
        "SELECT id FROM customers WHERE phone_e164=? AND merged_into_id IS NULL AND id<>? LIMIT 1",
        nextPKey,
        existing.id,
      );
      if (phoneHolder) nextPKey = existing.phoneE164;
    }
    const nextBroker = existing.broker || broker;
    let nextRr = existing.riskruleUserId || rrUserId;
    if (nextRr && nextRr !== existing.riskruleUserId) {
      const [rrHolder] = await q(
        "SELECT id FROM customers WHERE riskrule_user_id=? AND id<>? LIMIT 1",
        nextRr,
        existing.id,
      );
      if (rrHolder) nextRr = existing.riskruleUserId;
    }
    if (
      nextEmail !== existing.email ||
      nextPhone !== existing.phone ||
      nextPKey !== existing.phoneE164 ||
      nextBroker !== existing.broker ||
      nextRr !== existing.riskruleUserId
    ) {
      await q(
        "UPDATE customers SET email=?, phone=?, phone_e164=?, broker=?, riskrule_user_id=?, updated_at=? WHERE id=?",
        nextEmail,
        nextPhone,
        nextPKey,
        nextBroker,
        nextRr,
        ts,
        existing.id,
      );
      const [updated] = await q("SELECT * FROM customers WHERE id=?", existing.id);
      return updated;
    }
    return existing;
  }

  let effectiveEmail = mail;
  if (effectiveEmail) {
    const [emailHolder] = await q(
      "SELECT id FROM customers WHERE email=? AND merged_into_id IS NULL LIMIT 1",
      effectiveEmail,
    );
    if (emailHolder) effectiveEmail = "";
  }
  let effectivePKey = pKey;
  if (effectivePKey) {
    const [phoneHolder] = await q(
      "SELECT id FROM customers WHERE phone_e164=? AND merged_into_id IS NULL LIMIT 1",
      effectivePKey,
    );
    if (phoneHolder) effectivePKey = "";
  }
  const id = randomUUID();
  const customerCode = code || (await nextCustomerCodeFromDb(q));
  await q(
    "INSERT INTO customers(id,customer_code,riskrule_user_id,name,email,phone,phone_e164,broker,merged_into_id,version,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,NULL,1,?,?)",
    id,
    customerCode,
    rrUserId,
    name,
    effectiveEmail,
    rawPhone,
    effectivePKey,
    broker,
    ts,
    ts,
  );
  const [created] = await q("SELECT * FROM customers WHERE id=?", id);
  return created;
}

export async function backfillCustomers(q) {
  const leads = await q("SELECT * FROM leads WHERE customer_id IS NULL ORDER BY created_at ASC");
  for (const l of leads) {
    const c = await ensureCustomer(q, {
      name: l.name,
      email: l.email,
      phone: l.phone,
      customerCode: l.customerCode,
    });
    await q(
      "UPDATE leads SET customer_id=?, customer_code=COALESCE(customer_code, ?) WHERE id=?",
      c.id,
      c.customerCode,
      l.id,
    );
  }
  const tickets = await q(
    "SELECT * FROM support_tickets WHERE customer_id IS NULL ORDER BY created_at ASC",
  );
  for (const t of tickets) {
    const c = await ensureCustomer(q, {
      name: t.customerName,
      email: t.customerEmail,
      phone: t.customerPhone,
      broker: t.broker,
      customerCode: t.customerCode,
    });
    await q(
      "UPDATE support_tickets SET customer_id=?, customer_code=? WHERE id=?",
      c.id,
      c.customerCode,
      t.id,
    );
  }
}

function visibleCustomerIds(me, users, leads, tickets) {
  if (me.role === "Owner" || me.role === "HR") return null; // full access
  const teamIds = new Set(users.filter((u) => u.team === me.team).map((u) => u.id));
  const ids = new Set();
  for (const l of leads) {
    if (l.customerId && (l.assigneeId === me.id || (!l.private && !l.assigneeId) || (me.role === "Manager" && teamIds.has(l.assigneeId)))) {
      ids.add(l.customerId);
    }
  }
  for (const t of tickets) {
    if (
      t.customerId &&
      (t.assigneeId === me.id ||
        t.createdBy === me.id ||
        t.escalatedTo === me.id ||
        !t.assigneeId ||
        teamIds.has(t.assigneeId))
    ) {
      ids.add(t.customerId);
    }
  }
  return ids;
}

export async function listCustomers(q, me, users, { query = "", page = 1, limit = 25 } = {}) {
  const all = await q("SELECT * FROM customers WHERE merged_into_id IS NULL ORDER BY updated_at DESC");
  const leads = await q("SELECT id,customer_id,assignee_id,private,stage FROM leads WHERE archived_at=''");
  const tickets = await q("SELECT id,customer_id,assignee_id,created_by,escalated_to,status FROM support_tickets");
  const allowed = visibleCustomerIds(me, users, leads, tickets);
  const qStr = String(query || "").trim().toLowerCase();

  const filtered = all.filter((c) => {
    if (allowed && !allowed.has(c.id)) return false;
    if (qStr) {
      return [c.customerCode, c.name, c.email, c.phone, c.broker, c.riskruleUserId]
        .join(" ")
        .toLowerCase()
        .includes(qStr);
    }
    return true;
  });

  const ticketCounts = new Map();
  for (const t of tickets) {
    if (!t.customerId) continue;
    const cur = ticketCounts.get(t.customerId) || { total: 0, open: 0 };
    cur.total++;
    if (!["Resolved", "Closed"].includes(t.status)) cur.open++;
    ticketCounts.set(t.customerId, cur);
  }
  const leadCounts = new Map();
  for (const l of leads) {
    if (!l.customerId) continue;
    leadCounts.set(l.customerId, (leadCounts.get(l.customerId) || 0) + 1);
  }

  const offset = (page - 1) * limit;
  const items = filtered.slice(offset, offset + limit).map((c) => ({
    ...c,
    ticketCount: ticketCounts.get(c.id)?.total || 0,
    openTickets: ticketCounts.get(c.id)?.open || 0,
    leadCount: leadCounts.get(c.id) || 0,
  }));

  return {
    items,
    total: filtered.length,
    page,
    limit,
    pages: Math.max(1, Math.ceil(filtered.length / limit)),
  };
}

export async function getCustomer360(q, me, users, idOrCode) {
  const key = required(idOrCode, "Customer ID");
  let [cust] = await q(
    "SELECT * FROM customers WHERE id=? OR customer_code=?",
    key,
    key,
  );
  if (!cust) fail("Customer not found.", 404);
  cust = await resolveMerged(q, cust);

  const leads = await q(
    "SELECT * FROM leads WHERE customer_id=? AND archived_at='' ORDER BY created_at DESC",
    cust.id,
  );
  const tickets = await q(
    "SELECT * FROM support_tickets WHERE customer_id=? ORDER BY updated_at DESC",
    cust.id,
  );

  const allowed = visibleCustomerIds(me, users, leads, tickets);
  if (allowed && !allowed.has(cust.id))
    fail("You do not have permission to view this customer.", 403);

  const leadIds = leads.map((l) => l.id);
  let activities = [];
  if (leadIds.length) {
    const placeholders = leadIds.map(() => "?").join(",");
    activities = await q(
      `SELECT * FROM activities WHERE lead_id IN (${placeholders}) ORDER BY at DESC LIMIT 100`,
      ...leadIds,
    );
  }

  const merges = await q(
    "SELECT * FROM customer_merges WHERE target_customer_id=? ORDER BY merged_at DESC",
    cust.id,
  );

  let duplicateCandidates = [];
  if (["Owner", "HR", "Manager"].includes(me.role)) {
    duplicateCandidates = (
      await q(
        "SELECT id,customer_code,name,email,phone,broker FROM customers WHERE id<>? AND merged_into_id IS NULL AND LOWER(name)=LOWER(?) LIMIT 10",
        cust.id,
        cust.name,
      )
    );
  }

  return {
    customer: cust,
    tickets,
    leads,
    activities,
    merges,
    duplicateCandidates,
  };
}

export async function mergeCustomers(q, me, input) {
  if (!["Owner", "HR"].includes(me.role))
    fail("Only Owner or HR can merge customer identities.", 403);
  const sourceId = required(input.sourceId, "Source customer");
  const targetId = required(input.targetId, "Target customer");
  if (sourceId === targetId) fail("Cannot merge a customer into itself.");

  const [source] = await q("SELECT * FROM customers WHERE id=?", sourceId);
  const [target] = await q("SELECT * FROM customers WHERE id=?", targetId);
  if (!source || !target) fail("Customer record not found.", 404);
  if (source.mergedIntoId) fail("Source customer has already been merged.", 409);
  if (target.mergedIntoId) fail("Target customer has been merged into another record.", 409);
  if (input.targetVersion !== undefined) checkVersion(target, input.targetVersion);

  const ts = now();
  await q(
    "UPDATE support_tickets SET customer_id=?, customer_code=?, updated_at=? WHERE customer_id=?",
    target.id,
    target.customerCode,
    ts,
    source.id,
  );
  await q(
    "UPDATE leads SET customer_id=?, customer_code=NULL WHERE customer_id=?",
    target.id,
    source.id,
  );
  await q(
    "UPDATE customers SET merged_into_id=?, updated_at=? WHERE id=?",
    target.id,
    ts,
    source.id,
  );
  await q(
    "UPDATE customers SET email=COALESCE(NULLIF(email,''), ?), phone=COALESCE(NULLIF(phone,''), ?), phone_e164=COALESCE(NULLIF(phone_e164,''), ?), broker=COALESCE(NULLIF(broker,''), ?), riskrule_user_id=COALESCE(riskrule_user_id, ?), version=version+1, updated_at=? WHERE id=?",
    source.email,
    source.phone,
    source.phoneE164,
    source.broker,
    source.riskruleUserId,
    ts,
    target.id,
  );
  await q(
    "INSERT INTO customer_merges(id,source_customer_id,target_customer_id,merged_by,reason,snapshot_json,merged_at) VALUES(?,?,?,?,?,?,?)",
    randomUUID(),
    source.id,
    target.id,
    me.id,
    str(input.reason || "Duplicate merge", 300),
    JSON.stringify({ sourceCode: source.customerCode, sourceName: source.name, sourceEmail: source.email, sourcePhone: source.phone }),
    ts,
  );
  await q(
    "INSERT INTO audit VALUES(?,?,?,?,?,?,?)",
    randomUUID(),
    "Merged customer",
    me.name,
    source.customerCode,
    target.customerCode,
    target.name,
    ts,
  );
  const [updatedTarget] = await q("SELECT * FROM customers WHERE id=?", target.id);
  return { merged: source.id, target: updatedTarget };
}
