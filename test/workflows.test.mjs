import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../store.mjs";
import { bootstrap, act, state } from "../crm.mjs";

async function fixture(t) {
  const db = await openStore(":memory:");
  t.after(() => db.close());
  const owner = await db.tx((q) =>
    bootstrap(q, {
      name: "Owner",
      email: "owner@example.test",
      password: "fixture-password-123",
      demo: false,
    }),
  );
  const run = (who, action, fields = {}) =>
    db.tx((q) => act(q, who, { action, ...fields }));
  const view = (who) => db.tx((q) => state(q, who));
  async function staff(name, role, team, grants = []) {
    return (
      await run(owner, "staff", {
        name,
        email: name + "@example.test",
        role,
        team,
        grants,
        password: "fixture-password-123",
        active: true,
      })
    ).id;
  }
  return { owner, run, view, staff, db };
}
test("rental occupancy, collection and release share one ledger", async (t) => {
  const { owner, staff, run, view } = await fixture(t);
  const manager = await staff("rentalmgr", "Manager", "A"),
    outsider = await staff("othermgr", "Manager", "B");
  const propertyId = (
    await run(manager, "property", {
      name: "Garden flat",
      address: "5 Park Road",
      team: "A",
    })
  ).id;
  const fields = {
    propertyId,
    tenant: "Sample tenant",
    contact: "55555555",
    start: "2026-01-31",
    end: "2026-04-30",
    rent: "12000.50",
  };
  const { id: leaseId } = await run(manager, "lease", fields);
  await assert.rejects(run(owner, "lease", fields), { status: 409 });
  await assert.rejects(run(outsider, "lease", fields), { status: 403 });
  const payment = {
    leaseId,
    period: "2026-02",
    amount: "8000.25",
    paidOn: "2026-02-28",
    reference: "Transfer 01",
    requestId: "receipt-test-12345678",
  };
  await run(manager, "rentPayment", payment);
  await run(manager, "rentPayment", payment);
  const s = await view(owner);
  assert.equal(s.payments.length, 1);
  const feb = s.dues.find((d) => d.period === "2026-02");
  assert.equal(feb.due, "2026-02-28");
  assert.equal(feb.balance, 400025);
  await assert.rejects(
    run(owner, "rentPayment", {
      ...payment,
      amount: "5000",
      requestId: "receipt-test-87654321",
    }),
    { status: 409 },
  );
  assert.equal((await view(outsider)).leases.length, 0);
  await assert.rejects(
    run(owner, "endLease", { id: leaseId, end: "2026-01-31", version: 1 }),
    { status: 409 },
  );
  await run(manager, "endLease", {
    id: leaseId,
    end: "2026-02-28",
    version: 1,
  });
  await run(manager, "lease", { ...fields, start: "2026-03-01" });
  await assert.rejects(
    run(manager, "renewLease", { id: leaseId, end: "2026-06-30", version: 2 }),
    { status: 409 },
  );
  const receipt = s.payments[0];
  await assert.rejects(
    run(outsider, "reverseReceipt", { id: receipt.id, reason: "Correction" }),
    { status: 403 },
  );
  await run(manager, "reverseReceipt", {
    id: receipt.id,
    reason: "Incorrect bank reference",
  });
  const corrected = await view(owner);
  assert.equal(
    corrected.dues.find((d) => d.period === "2026-02").balance,
    1200050,
  );
  assert.equal(
    corrected.payments[0].reversalReason,
    "Incorrect bank reference",
  );
});
test("tasks, maintenance and monthly targets respect team scope", async (t) => {
  const { owner, staff, run, view } = await fixture(t);
  const manager = await staff("supervisor", "Manager", "A"),
    employee = await staff("worker", "Employee", "A"),
    other = await staff("elsewhere", "Employee", "B");
  const { id: propertyId } = await run(owner, "property", {
    name: "Birch house",
    address: "Park",
    team: "A",
  });
  const { id } = await run(manager, "task", {
    title: "Repair kitchen tap",
    assigneeId: employee,
    due: "2026-11-28",
    propertyId,
  });
  assert.equal((await view(employee)).tasks[0].propertyName, "Birch house");
  assert.equal((await view(other)).tasks.length, 0);
  await assert.rejects(
    run(other, "taskStatus", { id, status: "Done", version: 1 }),
    { status: 403 },
  );
  await run(employee, "taskStatus", { id, status: "Done", version: 1 });
  await assert.rejects(
    run(manager, "taskStatus", { id, status: "In progress", version: 1 }),
    { status: 409 },
  );
  const month = new Date()
    .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
    .slice(0, 7);
  await run(manager, "target", {
    assigneeId: employee,
    month,
    metric: "Call",
    goal: 10,
  });
  await assert.rejects(
    run(manager, "target", {
      assigneeId: other,
      month,
      metric: "Call",
      goal: 10,
    }),
    { status: 403 },
  );
  const { id: leadId } = await run(employee, "createLead", {
    name: "Walk-in",
    phone: "12345678",
  });
  await run(employee, "activity", {
    leadId,
    version: 1,
    type: "Call",
    stage: "Contacted",
    note: "Spoke to buyer",
  });
  assert.equal((await view(employee)).targets[0].actual, 1);
  assert.equal((await view(other)).targets.length, 0);
  assert.equal((await view(owner)).tasks[0].status, "Done");
});
test("private lead transfers revoke prior team access and retain assignment trail", async (t) => {
  const { owner, staff, run, view } = await fixture(t);
  const manager = await staff("manager", "Manager", "A"),
    emp = await staff("emp", "Employee", "A"),
    other = await staff("other", "Employee", "B"),
    hr = await staff("human", "HR", "A", ["assign"]);
  const { id } = await run(owner, "createLead", {
    name: "Sensitive enquiry",
    phone: "12345678",
    private: true,
  });
  assert.equal((await view(hr)).leads.length, 0);
  assert.equal((await view(manager)).leads.length, 0);
  await run(owner, "assign", { leadId: id, assigneeId: emp, version: 1 });
  assert.equal((await view(manager)).leads.length, 1);
  await run(manager, "assign", { leadId: id, assigneeId: other, version: 2 });
  assert.equal((await view(manager)).leads.length, 0);
  assert.equal((await view(emp)).leads.length, 0);
  assert.equal((await view(other)).leads.length, 1);
  assert.equal(
    (await view(owner)).audit.filter((e) => e.action === "Assigned lead")
      .length,
    2,
  );
});
test("one pending request blocks others, review is required, publication is explicit", async (t) => {
  const { owner, run, view } = await fixture(t);
  const plot = (
    await run(owner, "savePlot", {
      code: "A1",
      name: "Single seat desk",
      price: 100,
      planType: "limited",
      seatLimit: 1,
    })
  ).id;
  const lead = (
    await run(owner, "createLead", {
      name: "Buyer",
      phone: "12345678",
      plotId: plot,
    })
  ).id;
  await run(owner, "publish", { plotId: plot, version: 1 });
  const result = await Promise.allSettled(
    [1, 2].map(() => run(owner, "reserve", { leadId: lead, plotId: plot })),
  );
  assert.equal(result.filter((r) => r.status === "fulfilled").length, 1);
  const { id } = (await view(owner)).reservations[0];
  await assert.rejects(run(owner, "reservation", { id, decision: "approve" }));
  await run(owner, "reservation", {
    id,
    decision: "approve",
    reviewDate: "2099-10-01",
  });
  const { plots } = await view(owner);
  assert.equal(plots[0].status, "Reserved");
  assert.equal(plots[0].publishedStatus, "Available");
  const month = new Date()
    .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
    .slice(0, 7);
  await run(owner, "target", {
    assigneeId: owner,
    month,
    metric: "Closed sale",
    goal: 2,
  });
  await run(owner, "reservation", { id, decision: "sell", amount: 95 });
  assert.equal((await view(owner)).sales[0].amount, 95);
  assert.equal((await view(owner)).targets[0].actual, 1);
  assert.equal((await view(owner)).plots[0].status, "Sold");
});
test("review, extend, release, withdraw and decline preserve plot availability", async (t) => {
  const { owner, run, view } = await fixture(t);
  const plotId = (
    await run(owner, "savePlot", { code: "H-1", name: "Hill", price: 11000 })
  ).id;
  const leadId = (
    await run(owner, "createLead", {
      name: "Buyer",
      email: "buyer@example.test",
      plotId,
    })
  ).id;
  const request = () => run(owner, "reserve", { leadId, plotId });
  const decision = (id, decision, reviewDate) =>
    run(owner, "reservation", { id, decision, reviewDate });
  const { id } = await request();
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  });
  await decision(id, "approve", today);
  const reviewNotice = (await view(owner)).notifications.find((n) =>
    n.message.includes("review due"),
  );
  assert.ok(reviewNotice);
  assert.equal(reviewNotice.kind, "page");
  assert.equal(reviewNotice.page, "Subscriptions");
  await decision(id, "extend", "2099-12-31");
  assert.equal((await view(owner)).reservations[0].reviewDate, "2099-12-31");
  await decision(id, "release");
  await assert.rejects(decision(id, "sell"));
  for (const action of ["withdraw", "decline"])
    await decision((await request()).id, action);
  assert.equal((await view(owner)).plots[0].status, "Available");
});
test("unlimited SaaS plans allow multiple concurrent buyers and remain Available", async (t) => {
  const { owner, run, view } = await fixture(t);
  const planId = (
    await run(owner, "savePlot", {
      code: "RR-PRO-Y",
      name: "RiskRule Pro Annual",
      price: 8999,
      planType: "unlimited",
    })
  ).id;
  const t1 = (
    await run(owner, "createLead", { name: "Trader One", phone: "+919800000001" })
  ).id;
  const t2 = (
    await run(owner, "createLead", { name: "Trader Two", phone: "+919800000002" })
  ).id;
  const r1 = (await run(owner, "reserve", { leadId: t1, plotId: planId })).id;
  const r2 = (await run(owner, "reserve", { leadId: t2, plotId: planId })).id;
  await run(owner, "reservation", { id: r1, decision: "approve", reviewDate: "2099-10-01" });
  await run(owner, "reservation", { id: r2, decision: "approve", reviewDate: "2099-10-01" });
  await run(owner, "reservation", { id: r1, decision: "sell", amount: 8999 });
  await run(owner, "reservation", { id: r2, decision: "sell", amount: 8499 });
  const snap = await view(owner);
  const plan = snap.plots.find((p) => p.id === planId);
  assert.equal(plan.status, "Available");
  assert.equal(plan.seatsUsed, 2);
  assert.equal(snap.sales.length, 2);
});
test("limited multi-seat plans enforce seat caps and reopen on release", async (t) => {
  const { owner, run, view } = await fixture(t);
  const planId = (
    await run(owner, "savePlot", {
      code: "RR-COHORT-2",
      name: "Prop Cohort · 2 Seats",
      price: 24999,
      planType: "limited",
      seatLimit: 2,
    })
  ).id;
  const ids = [];
  for (let i = 1; i <= 3; i++) {
    ids.push(
      (await run(owner, "createLead", { name: "Desk " + i, phone: "+91970000000" + i })).id,
    );
  }
  const r1 = (await run(owner, "reserve", { leadId: ids[0], plotId: planId })).id;
  const r2 = (await run(owner, "reserve", { leadId: ids[1], plotId: planId })).id;
  await assert.rejects(
    run(owner, "reserve", { leadId: ids[2], plotId: planId }),
    /no remaining seat allocations/i,
  );
  await run(owner, "reservation", { id: r1, decision: "approve", reviewDate: "2099-10-01" });
  await run(owner, "reservation", { id: r2, decision: "approve", reviewDate: "2099-10-01" });
  assert.equal((await view(owner)).plots[0].status, "Reserved");
  await run(owner, "reservation", { id: r2, decision: "release" });
  assert.equal((await view(owner)).plots[0].status, "Available");
  const r3 = (await run(owner, "reserve", { leadId: ids[2], plotId: planId })).id;
  await run(owner, "reservation", { id: r1, decision: "sell", amount: 24999 });
  await run(owner, "reservation", { id: r3, decision: "approve", reviewDate: "2099-10-01" });
  await run(owner, "reservation", { id: r3, decision: "sell", amount: 24999 });
  const finalPlan = (await view(owner)).plots[0];
  assert.equal(finalPlan.status, "Sold");
  assert.equal(finalPlan.seatsUsed, 2);
});
test("import preview leaves data untouched and invalid import rolls back earlier rows", async (t) => {
  const { owner, run, view } = await fixture(t);
  const rows = [{ name: "A", email: "a@example.test", sourceId: "123" }];
  const load = (input, preview) =>
    run(owner, "import", { kind: "leads", rows: input, preview });
  assert.deepEqual(await load(rows, true), { added: 1, skipped: 0 });
  assert.equal((await view(owner)).leads.length, 0);
  await assert.rejects(load([...rows, { name: "B" }], false));
  assert.equal((await view(owner)).leads.length, 0);
  await load(rows, false);
  assert.deepEqual(await load(rows, false), { added: 0, skipped: 1 });
});
test("offboarding removes access and returns private leads to the owner", async (t) => {
  const { owner, staff, run, view } = await fixture(t);
  const id = await staff("employee", "Employee", "A"),
    manager = await staff("manager", "Manager", "A");
  const { id: leadId } = await run(owner, "createLead", {
    name: "Private buyer",
    phone: "12345678",
    private: true,
  });
  await run(owner, "assign", { leadId, assigneeId: id, version: 1 });
  await assert.rejects(
    run(id, "staff", { id: manager, name: "Manager", role: "Employee" }),
  );
  await run(owner, "staff", {
    id,
    name: "Employee",
    email: "employee@example.test",
    role: "Employee",
    team: "A",
    active: false,
  });
  await assert.rejects(view(id));
  assert.equal((await view(manager)).leads.length, 0);
  assert.equal((await view(owner)).leads[0].assigneeId, null);
});
test("closing a reservation without a sale returns the deal to Qualified", async (t) => {
  const { owner, run, view } = await fixture(t);
  const { id: plotId } = await run(owner, "savePlot", {
    code: "Q-1",
    name: "Quiet corner",
    price: 1000,
  });
  const { id: leadId } = await run(owner, "createLead", {
    name: "Buyer",
    phone: "12345",
  });
  const { id } = await run(owner, "reserve", { leadId, plotId });
  const stageOf = async () =>
    (await view(owner)).leads.find((l) => l.id === leadId).stage;
  assert.equal(await stageOf(), "Proposal");
  await run(owner, "reservation", { id, decision: "decline" });
  assert.equal(await stageOf(), "Qualified");
  const second = await run(owner, "reserve", { leadId, plotId });
  await run(owner, "reservation", { id: second.id, decision: "withdraw" });
  assert.equal(await stageOf(), "Qualified");
});
test("lead import resolves plot codes and rejects unknown codes", async (t) => {
  const { owner, run, view } = await fixture(t);
  const { id: plotId } = await run(owner, "savePlot", {
    code: "IMP-7",
    name: "Import plot",
    price: 500,
  });
  const result = await run(owner, "import", {
    kind: "leads",
    rows: [{ name: "Coded buyer", phone: "999", plotCode: "IMP-7" }],
  });
  assert.equal(result.added, 1);
  const lead = (await view(owner)).leads.find((l) => l.name === "Coded buyer");
  assert.equal(lead.plotId, plotId);
  await assert.rejects(
    run(owner, "import", {
      kind: "leads",
      rows: [{ name: "Lost buyer", phone: "998", plotCode: "NOPE" }],
    }),
    { status: 400 },
  );
});
test("people change their own password with the current one", async (t) => {
  const { owner, run, staff, db } = await fixture(t);
  const employee = await staff("worker", "Employee", "Sales");
  await assert.rejects(
    run(employee, "changePassword", {
      current: "wrong-password-000",
      password: "another-password-456",
    }),
    { status: 400 },
  );
  await run(employee, "changePassword", {
    current: "fixture-password-123",
    password: "another-password-456",
  });
  const [row] = await db.tx((q) =>
    q("SELECT count(*) AS n FROM sessions WHERE user_id=?", employee),
  );
  assert.equal(Number(row.n), 0);
  await assert.rejects(
    run(owner, "changePassword", {
      current: "fixture-password-123",
      password: "short",
    }),
    { status: 400 },
  );
});
test("duplicate contacts are shown before saving without revealing other teams' clients", async (t) => {
  const { owner, staff, run, view } = await fixture(t);
  const emp = await staff("dupemp", "Employee", "A");
  const { id: first } = await run(owner, "createLead", {
    name: "Original buyer",
    phone: "+91 98765 43210",
    email: "Buyer@Example.test",
  });
  // Same number written differently: the employee cannot see the unassigned lead, so only its existence is reported.
  const blind = await run(emp, "createLead", { name: "Same buyer", phone: "098765-43210" });
  assert.deepEqual(blind, { duplicates: [{ visible: false }] });
  // Matching email for someone who can see the record: name, stage and assignee are returned.
  const seen = await run(owner, "createLead", { name: "Again", email: "buyer@example.TEST" });
  assert.equal(seen.duplicates.length, 1);
  assert.equal(seen.duplicates[0].id, first);
  assert.equal(seen.duplicates[0].name, "Original buyer");
  assert.equal(seen.duplicates[0].assignee, "Unassigned");
  assert.equal((await view(owner)).leads.length, 1, "nothing is saved while matches are pending");
  // Confirming adds the client anyway.
  const { id } = await run(emp, "createLead", {
    name: "Same buyer",
    phone: "098765-43210",
    confirmDuplicate: true,
  });
  assert.ok(id);
  assert.equal((await view(owner)).leads.length, 2);
  // Numbers too short to compare never match.
  await run(owner, "createLead", { name: "Short one", phone: "12345" });
  assert.ok((await run(owner, "createLead", { name: "Short two", phone: "12345" })).id);
  // A missing name is still reported as a validation error, not as a match.
  await assert.rejects(run(owner, "createLead", { phone: "+919876543210" }), { status: 400 });
});
