import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../store.mjs";
import { act, state } from "../crm.mjs";
import { seedDemo } from "../lib/demo.mjs";

/* The UI modules are plain string builders over shared state, so they can run in Node
   with a tiny DOM stand-in. Any missing import or undefined name throws here instead of in a browser. */
const element = () => ({
  innerHTML: "",
  className: "",
  open: false,
  value: "",
  hidden: false,
  showModal() {
    this.open = true;
  },
  close() {
    this.open = false;
  },
  focus() {},
  setAttribute() {},
  replaceChildren() {},
  addEventListener() {},
  closest: () => ({ hidden: false }),
  querySelector: () => element(),
  querySelectorAll: () => [],
});
const modal = element();
globalThis.document = {
  getElementById: (id) => (id === "modal" ? modal : element()),
  createElement: element,
};
globalThis.window = { matchMedia: () => ({ matches: false }) };

const { set } = await import("../public/core/state.mjs");
const { permissions } = await import("../public/lib/ui-model.mjs");
const { views } = await import("../public/views/registry.mjs");
const { dialogActions } = await import("../public/dialogs/registry.mjs");
const { accessiblePages } = await import("../public/core/state-selectors.mjs");
const { sortLeads } = await import("../public/views/leads.mjs");

async function world(t) {
  const db = await openStore(":memory:");
  t.after(() => db.close());
  const ownerId = await seedDemo(db);
  const id = async (email) =>
    (await db.tx((q) => q("SELECT id FROM staff WHERE email=?", email)))[0].id;
  const mint = (fields) =>
    db.tx((q) =>
      act(q, ownerId, {
        action: "staff",
        password: "fixture-password-123",
        team: "Sales",
        ...fields,
      }),
    );
  await mint({ name: "Mary Manager", email: "mary@example.test", role: "Manager", grants: ["approve"] });
  await mint({ name: "Harry HR", email: "harry@example.test", role: "HR", grants: ["assign", "staff"] });
  const view = async (who) => {
    const data = await db.tx((q) => state(q, who), { readOnly: true });
    set({ data: { ...data, portalEnabled: false }, permission: permissions(data.me), selected: data.leads[0]?.id || "" });
    return data;
  };
  return {
    owner: ownerId,
    employee: await id("Priya@example.test".toLowerCase()),
    manager: await id("mary@example.test"),
    hr: await id("harry@example.test"),
    view,
  };
}
const clean = (html, label) => {
  assert.equal(typeof html, "string", label);
  assert.ok(html.length > 20, label + " rendered nothing");
  for (const bad of ["undefined", "[object Object]", "NaN", "null</"])
    assert.ok(!html.includes(bad), label + " leaked '" + bad + "'");
};

for (const role of ["owner", "manager", "hr", "employee"]) {
  test(`every ${role} page renders without errors or leaked values`, async (t) => {
    const w = await world(t);
    await w.view(w[role]);
    const pages = accessiblePages();
    assert.ok(pages.includes("Overview") && pages.includes("Clients"));
    for (const page of pages) {
      set({ current: page });
      clean(views[page](), role + " " + page);
    }
  });
}

test("role-based navigation matches the permission model", async (t) => {
  const w = await world(t);
  const pagesFor = async (who) => {
    await w.view(who);
    return accessiblePages();
  };
  assert.ok((await pagesFor(w.owner)).includes("Rentals"));
  assert.ok((await pagesFor(w.owner)).includes("Team"));
  assert.ok(!(await pagesFor(w.employee)).includes("Rentals"));
  assert.ok(!(await pagesFor(w.employee)).includes("Team"));
  assert.ok(!(await pagesFor(w.employee)).includes("Lead Queue"));
  assert.ok((await pagesFor(w.hr)).includes("Team"));
  assert.ok((await pagesFor(w.manager)).includes("Rentals"));
});

test("every dialog opens with a heading and a working form", async (t) => {
  const w = await world(t);
  const data = await w.view(w.owner);
  const lead = data.leads[0];
  const plot = data.plots[0];
  const reservation = data.reservations[0];
  const task = data.tasks[0];
  const property = data.properties[0];
  const cases = {
    create: "",
    activity: lead.id,
    assign: lead.id,
    history: lead.id,
    editContact: lead.id,
    reserve: lead.id,
    reservation: reservation.id + "|approve",
    plot: plot.id,
    publish: plot.id,
    staff: "",
    account: "",
    import: "",
    task: "",
    taskStatus: task.id,
    target: "",
    property: property.id,
    lease: property.id,
    maintenance: property.id,
  };
  for (const [op, id] of Object.entries(cases)) {
    assert.ok(Object.hasOwn(dialogActions, op), "missing action " + op);
    modal.innerHTML = "";
    await dialogActions[op](id);
    assert.match(modal.innerHTML, /<h2 id="dialog-title">[^<]+<\/h2>/, op + " has no title");
    assert.ok(modal.open, op + " did not open");
    for (const bad of ["undefined", "[object Object]", "NaN"])
      assert.ok(!modal.innerHTML.includes(bad), op + " leaked '" + bad + "'");
    modal.close();
  }
});

test("client sorting orders by column, handles gaps and never mutates its input", async (t) => {
  const w = await world(t);
  const { leads } = await w.view(w.owner);
  const before = leads.map((l) => l.id);
  const byName = sortLeads(leads, { key: "name", dir: "asc" });
  assert.deepEqual(
    byName.map((l) => l.name),
    [...leads.map((l) => l.name)].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())),
  );
  assert.deepEqual(
    sortLeads(leads, { key: "name", dir: "desc" }).map((l) => l.name),
    byName.map((l) => l.name).reverse(),
  );
  const byAssignee = sortLeads(leads, { key: "assignee", dir: "asc" });
  assert.equal(byAssignee.at(-1).assigneeId, null, "unassigned sorts last");
  assert.equal(sortLeads(leads, { key: "", dir: "asc" }), leads, "no key keeps the server order");
  assert.deepEqual(leads.map((l) => l.id), before);
});

test("long lists render a window of rows and reveal more on request", async (t) => {
  const w = await world(t);
  const data = await w.view(w.owner);
  const day = new Date().toISOString().slice(0, 10);
  const many = Array.from({ length: 130 }, (_, i) => ({
    ...data.leads[0],
    id: "bulk" + i,
    name: "Bulk " + i,
    nextAction: "Call",
    due: day,
    stage: "Contacted",
  }));
  set({ data: { ...data, leads: many, portalEnabled: false }, current: "Follow-ups", shown: {} });
  const rows = (html) => (html.match(/<tr/g) || []).length;
  let html = views["Follow-ups"]();
  assert.equal(rows(html), 51, "header plus 50 rows");
  assert.match(html, /Showing 50 of 130/);
  assert.match(html, /data-op="showMore" data-id="Today\|50"/);
  assert.match(html, /130 follow-ups/);
  set({ shown: { Today: 100 } });
  html = views["Follow-ups"]();
  assert.equal(rows(html), 101);
  assert.match(html, /Showing 100 of 130/);
  assert.match(html, /Show 30 more/);
  set({ shown: { Today: 150 } });
  html = views["Follow-ups"]();
  assert.equal(rows(html), 131);
  assert.ok(!html.includes("showMore"), "no button once everything is visible");
  set({ shown: {} });
});
