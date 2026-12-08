import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../store.mjs";
import { act, state } from "../crm.mjs";
import { seedTestWorkspace } from "./helpers/fixtures.mjs";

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
const { sortLeads, followups } = await import("../public/views/leads.mjs");
const { buildCustomerIndex, permanentTicketId } = await import("../public/lib/identity.mjs");
const { progressRing } = await import("../public/lib/charts.mjs");
const { notesService, complaintsService, aiAssignmentContract } = await import("../public/core/frontend-services.mjs");
const { personalNotesDrawer } = await import("../public/views/notes-drawer.mjs");

async function world(t) {
  const db = await openStore(":memory:");
  t.after(() => db.close());
  const ownerId = await seedTestWorkspace(db);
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
    employee: await id("priya@riskrule.test"),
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
    assert.ok(
      role === "employee"
        ? pages.includes("Dashboard") && pages.includes("Support & Customers") && pages.includes("My Work") && pages.includes("Ask AI")
        : role === "hr"
          ? pages.includes("Dashboard") && pages.includes("Employees") && pages.includes("Lead Management") && pages.includes("Work & Requests")
          : role === "manager"
            ? pages.includes("Overview") && pages.includes("Team Workload")
            : pages.includes("Overview") && pages.includes("Business Analytics"),
    );
    for (const page of pages) {
      set({ current: page });
      const html = views[page]();
      clean(html, role + " " + page);
      assert.ok(!/3veni|real estate/i.test(html), role + " " + page + " leaked legacy branding");
      if (page === "Overview" && role === "owner") {
        assert.match(html, /notification-link/);
      }
      if (page === "Support & Customers" && role === "employee") {
        assert.match(html, /RR-T-0001/);
        assert.match(html, /#001/);
        assert.match(html, /Chandan/);
        assert.match(html, /Broker Synchronization/);
        // Verify Customer Directory and Customer 360° tabs render cleanly too
        set({ supportTab: "customers" });
        clean(views[page](), "employee Support & Customers (customers)");
        set({ supportTab: "customer360" });
        const c360 = views[page]();
        clean(c360, "employee Support & Customers (customer360)");
        assert.match(c360, /RR-C-/);
        set({ supportTab: "tickets" });
      }
      if (page === "My Work" && role === "employee") {
        for (const tab of ["leads", "followups", "tasks", "requests", "performance"]) {
          set({ myWorkTab: tab });
          clean(views[page](), `employee My Work (${tab})`);
        }
        set({ myWorkTab: "leads" });
      }
      if (page === "Ask AI") {
        for (const tab of ["ask", "kb"]) {
          set({ askAiTab: tab });
          clean(views[page](), `${role} Ask AI (${tab})`);
        }
        set({ askAiTab: "ask" });
      }
      if (page === "Employees" && role === "hr") {
        for (const tab of ["directory", "onboarding", "attendance", "documents", "milestones"]) {
          set({ hrEmpTab: tab });
          clean(views[page](), `hr Employees (${tab})`);
        }
        set({ hrEmpTab: "directory" });
      }
      if (page === "Lead Management" && role === "hr") {
        for (const tab of ["queue", "unassigned", "assigned", "allocate", "ai_rules"]) {
          set({ hrLeadTab: tab });
          clean(views[page](), `hr Lead Management (${tab})`);
        }
        set({ hrLeadTab: "queue" });
      }
      if (page === "Work & Requests" && role === "hr") {
        for (const tab of ["requests", "workload", "reports"]) {
          set({ hrWorkTab: tab });
          clean(views[page](), `hr Work & Requests (${tab})`);
        }
        set({ hrWorkTab: "requests" });
      }
      if (page === "People" && role === "owner") {
        for (const range of ["today", "yesterday", "7d", "30d", "custom"]) {
          set({ personRange: range });
          clean(views[page](), `owner People (${range})`);
        }
        set({ personRange: "7d" });
      }
      if (page === "Team & Complaints" && role === "owner") {
        for (const tab of ["messages", "complaints", "escalations"]) {
          set({ ownerTeamTab: tab });
          clean(views[page](), `owner Team & Complaints (${tab})`);
        }
        set({ ownerTeamTab: "messages" });
      }
      if (page === "Settings" && role === "owner") {
        for (const tab of ["workspace", "roles", "kb", "audit", "security"]) {
          set({ ownerSettingsTab: tab });
          clean(views[page](), `owner Settings (${tab})`);
        }
        set({ ownerSettingsTab: "workspace" });
      }
      if (page === "Settings" && role === "employee") {
        for (const tab of ["profile", "availability", "appearance", "notifications", "notes", "security", "shortcuts"]) {
          set({ settingsTab: tab });
          clean(views[page](), `employee Settings (${tab})`);
        }
        set({ settingsTab: "profile" });
      }
      if (page === "Team Workload" && role === "manager") {
        for (const tab of ["tasks", "traders", "targets", "subscriptions", "billing", "reports"]) {
          set({ managerWorkTab: tab });
          clean(views[page](), `manager Team Workload (${tab})`);
        }
        set({ managerWorkTab: "tasks" });
      }
      if (page === "Business Analytics" && role === "owner") {
        for (const tab of ["support", "revenue", "traders", "customer360", "subscriptions", "plans", "billing", "affiliates", "company"]) {
          set({ ownerAnalyticsTab: tab });
          if (tab === "company") {
            for (const cTab of ["overview", "users", "orgs", "affiliates", "brokers", "settings"]) {
              set({ companyTab: cTab });
              clean(views[page](), `owner Business Analytics (company:${cTab})`);
            }
            set({ companyTab: "overview" });
          } else {
            const htmlTab = views[page]();
            clean(htmlTab, `owner Business Analytics (${tab})`);
            if (tab === "plans") {
              assert.match(htmlTab, /Unlimited/);
              assert.match(htmlTab, /0 \/ 10 seats/);
            }
          }
        }
        set({ ownerAnalyticsTab: "support" });
      }
    }
  });
}

test("role-based navigation matches the simplified permission model", async (t) => {
  const w = await world(t);
  const pagesFor = async (who) => {
    await w.view(who);
    return accessiblePages();
  };
  assert.deepEqual(await pagesFor(w.employee), [
    "Dashboard",
    "Support & Customers",
    "My Work",
    "Team",
    "Ask AI",
    "Notifications",
    "Settings",
  ]);
  assert.deepEqual(await pagesFor(w.hr), [
    "Dashboard",
    "Employees",
    "Lead Management",
    "Work & Requests",
    "Team",
    "Ask AI",
    "Notifications",
    "Settings",
  ]);
  assert.deepEqual(await pagesFor(w.owner), [
    "Overview",
    "People",
    "Business Analytics",
    "Team & Complaints",
    "Settings",
    "Notifications",
  ]);
  assert.deepEqual(await pagesFor(w.manager), [
    "Overview",
    "Support & Customers",
    "Team Workload",
    "Team",
    "Settings",
    "Notifications",
  ]);
});

test("permanent customer identity, personal notes undo/redo/trash, and confidential complaint isolation work", async (t) => {
  const w = await world(t);
  const d = await w.view(w.employee);
  const idx = buildCustomerIndex(d);
  assert.ok(idx.profiles.length > 0);
  const chandan = idx.profiles.find((p) => /chandan/i.test(p.name));
  assert.ok(chandan, "Chandan profile exists");
  assert.match(chandan.customerId, /^RR-C-\d{4}$/);
  assert.match(chandan.leadId, /^RR-L-\d{4}$/);
  assert.ok(chandan.tickets.length >= 1);
  assert.match(permanentTicketId(chandan.tickets[0]), /^RR-T-\d{4}$/);

  // Zero-work progress ring renders neutral state, never 0/1 or misleading 100%
  const emptyRing = progressRing({ value: 0, max: 0, label: "Support Tickets", emptyText: "No tickets" });
  assert.match(emptyRing, /ring-is-empty/);
  assert.match(emptyRing, /No tickets/);
  assert.ok(!emptyRing.includes("0/1") && !emptyRing.includes("100%"), "Zero-work ring must never show 0/1 or 100%");

  // Personal Notes: create -> edit -> undo -> redo -> pin -> softDelete -> restore + author privacy
  const n = notesService.create(w.employee, "Priya", { title: "Broker sync note", body: "Initial" });
  notesService.update(w.employee, n.id, { body: "Updated broker steps" });
  assert.equal(notesService.canUndo(n.id), true);
  notesService.undo(w.employee, n.id);
  assert.equal(notesService.get(w.employee, n.id).body, "Initial");
  assert.equal(notesService.canRedo(n.id), true);
  notesService.redo(w.employee, n.id);
  assert.equal(notesService.get(w.employee, n.id).body, "Updated broker steps");
  notesService.togglePin(w.employee, n.id);
  assert.equal(notesService.get(w.employee, n.id).pinned, true);
  notesService.softDelete(w.employee, n.id);
  assert.equal(notesService.list(w.employee, { includeDeleted: true }).some((x) => x.id === n.id), true);
  notesService.restore(w.employee, n.id);
  assert.equal(notesService.list(w.employee).some((x) => x.id === n.id), true);
  // Private to author: HR cannot read Employee's personal notes
  assert.equal(notesService.list(w.hr).some((x) => x.id === n.id), false);
  set({ notesOpen: true, selectedNoteId: n.id });
  clean(personalNotesDrawer(), "Personal Notes drawer");
  set({ notesOpen: false });

  // Confidential complaint visibility isolation
  const empUser = { id: w.employee, name: "Priya", role: "Employee" };
  const otherEmp = { id: "other-emp", name: "Other", role: "Employee" };
  const ownerUser = { id: w.owner, name: "Owner", role: "Owner" };
  const c = complaintsService.submit(empUser, { subject: "Shift fairness", details: "Need review" });
  assert.equal(complaintsService.listForUser(empUser).some((x) => x.id === c.id), true);
  assert.equal(complaintsService.listForUser(otherEmp).some((x) => x.id === c.id), false);
  assert.equal(complaintsService.listForUser(ownerUser).some((x) => x.id === c.id), true);

  // Future AI Lead Assignment dry-run preview: 10 leads / 3 available employees -> 3, 3, 3 + 1 remainder
  const preview = aiAssignmentContract.previewDistribution(
    Array.from({ length: 10 }, (_, i) => ({ id: "L" + i })),
    [
      { id: "e1", name: "Emp A", role: "Employee", active: true, availability: "Available", team: "Support" },
      { id: "e2", name: "Emp B", role: "Employee", active: true, availability: "Available", team: "Support" },
      { id: "e3", name: "Emp C", role: "Employee", active: true, availability: "Available", team: "Support" },
      { id: "e4", name: "Emp Busy", role: "Employee", active: true, availability: "Busy", team: "Support" },
    ],
  );
  assert.equal(preview.eligibleCount, 3);
  assert.deepEqual(preview.allocations.map((a) => a.proposedCount), [3, 3, 3]);
  assert.equal(preview.remainder, 1);
});

test("every dialog opens with a heading and a working form", async (t) => {
  const w = await world(t);
  const data = await w.view(w.owner);
  const lead = data.leads[0];
  const plot = data.plots[0];
  const reservation = data.reservations[0];
  const task = data.tasks[0];
  const property = data.properties[0];
  const ticket = data.tickets[0];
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
    newTicket: "",
    newTicketForCustomer: lead.id,
    assignTicket: ticket.id,
    editTicket: ticket.id,
    resolveTicket: ticket.id,
    escalateTicket: ticket.id,
    taskForTicket: ticket.id,
    newDirectMessage: "",
    newGroupChannel: "",
    newAnnouncement: "",
    newRequest: "",
    csatTicket: ticket.id,
    editEmployeeProfile: data.users[0].id,
    reviewRequest: data.employeeRequests[0].id,
    adjustLeave: data.leaveBalances[0].userId + "|" + data.leaveBalances[0].leaveType,
    markAttendance: data.users[0].id,
    seedChecklistDialog: "",
    newOnboardingItem: data.users[0].id,
    newHrDocument: "",
    newRecognition: "",
    offboardEmployee: data.users.find((u) => u.role === "Employee").id,
    newKbArticle: "",
    editKbArticle: data.kbArticles[0].id,
    saveAffiliateDialog: "",
    recordPayoutDialog: data.affiliates[0].id,
    erasePii: lead.id,
    disableTotpDialog: "",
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
  set({ data: { ...data, leads: many, portalEnabled: false }, current: "My Work", shown: {} });
  const rows = (html) => (html.match(/<tr/g) || []).length;
  let html = followups();
  assert.equal(rows(html), 51, "header plus 50 rows");
  assert.match(html, /Showing 50 of 130/);
  assert.match(html, /data-op="showMore" data-id="Today\|50"/);
  assert.match(html, /130 follow-ups/);
  set({ shown: { Today: 100 } });
  html = followups();
  assert.equal(rows(html), 101);
  assert.match(html, /Showing 100 of 130/);
  assert.match(html, /Show 30 more/);
  set({ shown: { Today: 150 } });
  html = followups();
  assert.equal(rows(html), 131);
  assert.ok(!html.includes("showMore"), "no button once everything is visible");
  set({ shown: {} });
});
