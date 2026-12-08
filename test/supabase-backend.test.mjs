import test from "node:test";
import assert from "node:assert/strict";
import { makeServer } from "../server.mjs";
import { validateDbConfig, migrations } from "../store.mjs";
import { loginAsRole, seedTestWorkspace } from "./helpers/fixtures.mjs";

async function req(baseUrl, path, { method = "GET", cookie = "", body = null } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(baseUrl + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  return { status: res.status, headers: res.headers, json, text };
}

async function demoCookie(baseUrl, role) {
  const res = await fetch(`${baseUrl}/demo?as=${role}`, { redirect: "manual" });
  const setCookie = res.headers.get("set-cookie") || "";
  return setCookie.split(";")[0];
}

test("validateDbConfig validates PostgreSQL and Supabase configuration safely", () => {
  const def = validateDbConfig({});
  assert.equal(def.kind, "sqlite");
  assert.equal(def.schema, "riskrule_crm");
  assert.equal(def.hasDatabaseUrl, false);

  assert.throws(() => validateDbConfig({ CRM_DB_SCHEMA: "bad-schema!" }));
  assert.throws(() => validateDbConfig({ DATABASE_URL: "mysql://localhost/db" }));
  assert.throws(() => validateDbConfig({ SUPABASE_URL: "https://example.supabase.co" }));

  const valid = validateDbConfig({
    DATABASE_URL: "postgresql://postgres:pass@db.proj.supabase.co:5432/postgres",
    SUPABASE_URL: "https://proj.supabase.co",
    SUPABASE_SECRET_KEY: "sb_secret_test",
  });
  assert.equal(valid.kind, "postgres");
  assert.equal(valid.hasSupabaseStorage, true);
});

test("Backend Phases 02-10: bootstrap, customers RR-C-XXXX & merge, personal notes isolation, complaints, bulk-assign & AI", async (t) => {
  const app = await makeServer({ location: ":memory:" });
  await seedTestWorkspace(app.db);
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  const { port } = app.server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  t.after(async () => {
    app.server.closeAllConnections?.();
    await new Promise((r) => app.server.close(r));
    await app.close();
  });

  const ownerCookie = await loginAsRole(baseUrl, "owner");
  const hrCookie = await loginAsRole(baseUrl, "hr");
  const empCookie = await loginAsRole(baseUrl, "employee");

  // 1. Health + Bootstrap + Dashboard
  const health = await req(baseUrl, "/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.json.status, "ok");
  assert.equal(health.json.migrations, migrations.length);

  const unauthBoot = await req(baseUrl, "/api/bootstrap");
  assert.equal(unauthBoot.status, 401);

  const empBoot = await req(baseUrl, "/api/bootstrap", { cookie: empCookie });
  assert.equal(empBoot.status, 200);
  assert.equal(empBoot.json.me.role, "Employee");
  assert.ok(Buffer.byteLength(empBoot.text, "utf8") < 8192);

  const ownerDash = await req(baseUrl, "/api/dashboard", { cookie: ownerCookie });
  assert.equal(ownerDash.status, 200);
  assert.equal(ownerDash.json.me.role, "Owner");
  assert.ok(ownerDash.json.staffSummary.totalActive >= 4);

  // 2. Permanent Customer Identity (RR-C-XXXX) & Merge
  const t1 = await req(baseUrl, "/api/action", {
    method: "POST",
    cookie: empCookie,
    body: {
      action: "createTicket",
      customerName: "Chandan",
      customerEmail: "chandan.test@riskrule.in",
      subject: "Product onboarding",
      description: "First ticket",
    },
  });
  assert.equal(t1.status, 200);

  const t2 = await req(baseUrl, "/api/action", {
    method: "POST",
    cookie: empCookie,
    body: {
      action: "createTicket",
      customerName: "Chandan",
      customerEmail: "chandan.test@riskrule.in",
      subject: "Broker synchronization issue",
      description: "Second ticket same customer",
    },
  });
  assert.equal(t2.status, 200);

  // Same name, different email -> MUST NOT auto-merge
  const t3 = await req(baseUrl, "/api/action", {
    method: "POST",
    cookie: empCookie,
    body: {
      action: "createTicket",
      customerName: "Chandan",
      customerEmail: "chandan.other@riskrule.in",
      subject: "Account access issue",
      description: "Different customer with same name",
    },
  });
  assert.equal(t3.status, 200);

  const custList = await req(baseUrl, "/api/customers?q=chandan.test@riskrule.in", {
    cookie: ownerCookie,
  });
  assert.equal(custList.status, 200);
  assert.equal(custList.json.items.length, 1);
  assert.equal(custList.json.items[0].ticketCount, 2);

  const otherCust = await req(baseUrl, "/api/customers?q=chandan.other@riskrule.in", {
    cookie: ownerCookie,
  });
  assert.equal(otherCust.json.items.length, 1);
  assert.notEqual(custList.json.items[0].id, otherCust.json.items[0].id);

  const c360 = await req(baseUrl, `/api/customers/${custList.json.items[0].customerCode}/360`, {
    cookie: ownerCookie,
  });
  assert.equal(c360.status, 200);
  assert.equal(c360.json.tickets.length, 2);

  // Employee cannot merge customers (403); Owner can merge
  const empMerge = await req(baseUrl, "/api/customers/merge", {
    method: "POST",
    cookie: empCookie,
    body: { sourceId: otherCust.json.items[0].id, targetId: custList.json.items[0].id },
  });
  assert.equal(empMerge.status, 403);

  const ownerMerge = await req(baseUrl, "/api/customers/merge", {
    method: "POST",
    cookie: ownerCookie,
    body: {
      sourceId: otherCust.json.items[0].id,
      targetId: custList.json.items[0].id,
      reason: "Verified duplicate",
    },
  });
  assert.equal(ownerMerge.status, 200);

  const c360After = await req(baseUrl, `/api/customers/${custList.json.items[0].id}/360`, {
    cookie: ownerCookie,
  });
  assert.equal(c360After.json.tickets.length, 3);

  // 3. Personal Notes: CRUD + Revisions + Strict Author-Only Isolation
  const createdNote = await req(baseUrl, "/api/personal-notes", {
    method: "POST",
    cookie: empCookie,
    body: { title: "Private Note", body: "Initial body", pinned: true },
  });
  assert.equal(createdNote.status, 201);
  const noteId = createdNote.json.note.id;

  const updatedNote = await req(baseUrl, `/api/personal-notes/${noteId}`, {
    method: "PATCH",
    cookie: empCookie,
    body: { body: "Updated body" },
  });
  assert.equal(updatedNote.status, 200);

  const revs = await req(baseUrl, `/api/personal-notes/${noteId}/revisions`, {
    cookie: empCookie,
  });
  assert.equal(revs.status, 200);
  assert.equal(revs.json.items.length, 1);
  assert.equal(revs.json.items[0].body, "Initial body");

  // Even Owner CANNOT access Employee's Personal Note
  const ownerPeek = await req(baseUrl, `/api/personal-notes/${noteId}`, {
    method: "PATCH",
    cookie: ownerCookie,
    body: { body: "Tamper" },
  });
  assert.equal(ownerPeek.status, 404);

  const delNote = await req(baseUrl, `/api/personal-notes/${noteId}`, {
    method: "DELETE",
    cookie: empCookie,
  });
  assert.equal(delNote.status, 200);
  const restNote = await req(baseUrl, `/api/personal-notes/${noteId}/restore`, {
    method: "POST",
    cookie: empCookie,
    body: {},
  });
  assert.equal(restNote.status, 200);

  // 4. Confidential Complaints: Scope & Anonymity Isolation
  const cmp = await req(baseUrl, "/api/complaints", {
    method: "POST",
    cookie: empCookie,
    body: {
      recipientScope: "Owner Only",
      category: "Ethics",
      subject: "Confidential Report",
      details: "Owner only details",
      anonymous: true,
    },
  });
  assert.equal(cmp.status, 201);

  const hrCmps = await req(baseUrl, "/api/complaints", { cookie: hrCookie });
  assert.equal(hrCmps.json.items.some((c) => c.id === cmp.json.complaint.id), false);

  const ownerCmps = await req(baseUrl, "/api/complaints", { cookie: ownerCookie });
  const seen = ownerCmps.json.items.find((c) => c.id === cmp.json.complaint.id);
  assert.ok(seen);
  assert.equal(seen.authorName, "Anonymous Employee");
  assert.equal(seen.authorId, "");

  // 5. HR Bulk Lead Allocation (atomic) & Rules
  const hrDash = await req(baseUrl, "/api/dashboard", { cookie: hrCookie });
  const emps = hrDash.json.staff.filter((s) => s.role === "Employee");
  assert.ok(emps.length >= 2);

  // Create 3 unassigned leads for deterministic allocation
  for (let i = 1; i <= 3; i++) {
    await req(baseUrl, "/api/action", {
      method: "POST",
      cookie: hrCookie,
      body: {
        action: "createLead",
        name: `Bulk Lead ${i}`,
        email: `bulklead${i}@example.com`,
        phone: `980000000${i}`,
        source: "Website",
      },
    });
  }

  // Over-allocation fails atomically (409)
  const overBulk = await req(baseUrl, "/api/hr/bulk-assign", {
    method: "POST",
    cookie: hrCookie,
    body: { allocations: [{ assigneeId: emps[0].id, count: 9999 }] },
  });
  assert.equal(overBulk.status, 409);

  // Valid allocation succeeds and notifies assignee
  const okBulk = await req(baseUrl, "/api/hr/bulk-assign", {
    method: "POST",
    cookie: hrCookie,
    body: {
      allocations: [
        { assigneeId: emps[0].id, count: 1 },
        { assigneeId: emps[1].id, count: 2 },
      ],
    },
  });
  assert.equal(okBulk.status, 200);
  assert.equal(okBulk.json.assignedTotal, 3);

  const rulesRes = await req(baseUrl, "/api/hr/lead-assignment-rules", {
    method: "POST",
    cookie: hrCookie,
    body: { enabled: true, mode: "round_robin", maxActivePerEmployee: 12 },
  });
  assert.equal(rulesRes.status, 200);
  assert.equal(rulesRes.json.rules.enabled, true);

  // 6. Ask RiskRule API & Performance Endpoint
  const aiRes = await req(baseUrl, "/api/assistant/ask", {
    method: "POST",
    cookie: empCookie,
    body: { question: "How do I sync Dhan broker trades?" },
  });
  assert.equal(aiRes.status, 200);
  assert.ok(aiRes.json.body.length > 10);

  const perfRes = await req(baseUrl, `/api/people/${empBoot.json.me.id}/performance`, {
    cookie: ownerCookie,
  });
  assert.equal(perfRes.status, 200);
  assert.equal(typeof perfRes.json.performance.recordedHours, "number");
});
