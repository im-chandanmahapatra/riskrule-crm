import test from "node:test";
import assert from "node:assert/strict";
import { makeServer } from "../server.mjs";
import { openStore } from "../store.mjs";
import { bootstrap, act, state } from "../crm.mjs";
import { today } from "../validation.mjs";

test("today() follows the configured time zone and is stable within a second", () => {
  const previous = process.env.CRM_TIMEZONE;
  try {
    process.env.CRM_TIMEZONE = "Pacific/Kiritimati"; // UTC+14
    const early = today();
    process.env.CRM_TIMEZONE = "Pacific/Pago_Pago"; // UTC-11
    const late = today();
    assert.match(early, /^\d{4}-\d{2}-\d{2}$/);
    assert.notEqual(early, late, "cache must not leak across time zones");
    assert.equal(today(), late);
  } finally {
    if (previous === undefined) delete process.env.CRM_TIMEZONE;
    else process.env.CRM_TIMEZONE = previous;
  }
});

test("a long list of due follow-ups is summarised instead of flooding notifications", async (t) => {
  const db = await openStore(":memory:");
  t.after(() => db.close());
  const owner = await db.tx((q) =>
    bootstrap(q, { name: "Owner", email: "o@example.test", password: "fixture-password-123" }),
  );
  await db.tx(async (q) => {
    for (let i = 0; i < 40; i++)
      await act(q, owner, { action: "createLead", name: "Buyer " + i, phone: "9" + i, nextAction: "Call" });
  });
  const { notifications } = await db.tx((q) => state(q, owner), { readOnly: true });
  assert.equal(notifications.length, 26);
  assert.match(notifications.at(-1).message, /15 more follow-ups are due/);
});

test("repeated polls are answered from the revision tag and never leak across users", async (t) => {
  const app = await makeServer({ location: ":memory:" });
  await new Promise((done) => app.server.listen(0, "127.0.0.1", done));
  t.after(async () => {
    await new Promise((done) => app.server.close(done));
    await app.close();
  });
  const url = "http://127.0.0.1:" + app.server.address().port;
  const post = (path, data, cookie = "") =>
    fetch(url + path, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, origin: url },
      body: JSON.stringify(data),
    });
  const setup = await post("/api/setup", { name: "Owner", email: "o@example.test", password: "correct-horse-battery" });
  const ownerCookie = setup.headers.get("set-cookie").split(";")[0];
  await post(
    "/api/action",
    { action: "staff", name: "Worker", email: "w@example.test", role: "Employee", team: "Sales", password: "worker-password-123" },
    ownerCookie,
  );
  const login = await post("/api/login", { email: "w@example.test", password: "worker-password-123" });
  const workerCookie = login.headers.get("set-cookie").split(";")[0];

  const first = await fetch(url + "/api/state", { headers: { cookie: ownerCookie } });
  const tag = first.headers.get("etag");
  assert.ok(tag);
  const same = await fetch(url + "/api/state", { headers: { cookie: ownerCookie, "if-none-match": tag } });
  assert.equal(same.status, 304);
  assert.equal(same.headers.get("etag"), tag);
  // Another account presenting the owner's tag still receives its own full snapshot.
  const other = await fetch(url + "/api/state", { headers: { cookie: workerCookie, "if-none-match": tag } });
  assert.equal(other.status, 200);
  assert.equal((await other.json()).me.role, "Employee");
  assert.notEqual(other.headers.get("etag"), tag);
  // A signed-out request is still refused rather than answered 304.
  assert.equal((await fetch(url + "/api/state", { headers: { "if-none-match": tag } })).status, 401);
  // Any committed change moves the tag.
  await post("/api/action", { action: "createLead", name: "Buyer", phone: "123" }, ownerCookie);
  const after = await fetch(url + "/api/state", { headers: { cookie: ownerCookie, "if-none-match": tag } });
  assert.equal(after.status, 200);
  assert.notEqual(after.headers.get("etag"), tag);
});

test("with several server instances, polls see changes made through another instance", async (t) => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "crm-multi-"));
  const location = join(dir, "crm.sqlite");
  const env = { CRM_MULTI_INSTANCE: "1" };
  const a = await makeServer({ location, env });
  const b = await makeServer({ location, env });
  for (const app of [a, b]) await new Promise((done) => app.server.listen(0, "127.0.0.1", done));
  t.after(async () => {
    for (const app of [a, b]) {
      await new Promise((done) => app.server.close(done));
      await app.close();
    }
    rmSync(dir, { recursive: true, force: true });
  });
  const urlA = "http://127.0.0.1:" + a.server.address().port;
  const urlB = "http://127.0.0.1:" + b.server.address().port;
  const setup = await fetch(urlA + "/api/setup", {
    method: "POST",
    headers: { "content-type": "application/json", origin: urlA },
    body: JSON.stringify({ name: "Owner", email: "o@example.test", password: "correct-horse-battery" }),
  });
  const cookie = setup.headers.get("set-cookie").split(";")[0];
  const first = await fetch(urlA + "/api/state", { headers: { cookie } });
  const tag = first.headers.get("etag");
  assert.ok(tag);
  assert.match(first.headers.get("server-timing") || "", /app;dur=/);
  const same = await fetch(urlA + "/api/state", { headers: { cookie, "if-none-match": tag } });
  assert.equal(same.status, 304);
  // A change committed through instance B must not be hidden by instance A's 304.
  await fetch(urlB + "/api/action", {
    method: "POST",
    headers: { "content-type": "application/json", cookie, origin: urlB },
    body: JSON.stringify({ action: "createLead", name: "Buyer", phone: "123" }),
  });
  const after = await fetch(urlA + "/api/state", { headers: { cookie, "if-none-match": tag } });
  assert.equal(after.status, 200);
  assert.equal((await after.json()).leads.length, 1);
});

test("LRU caches isolate users, invalidate on mutations/logout, and SQL pagination enforces RBAC", async (t) => {
  const app = await makeServer({ location: ":memory:" });
  await new Promise((done) => app.server.listen(0, "127.0.0.1", done));
  t.after(async () => {
    await new Promise((done) => app.server.close(done));
    await app.close();
  });
  const url = "http://127.0.0.1:" + app.server.address().port;
  const post = (path, data, cookie = "") =>
    fetch(url + path, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, origin: url },
      body: JSON.stringify(data),
    });

  const setup = await post("/api/setup", { name: "Owner", email: "o@example.test", password: "correct-horse-battery" });
  const ownerCookie = setup.headers.get("set-cookie").split(";")[0];
  await post(
    "/api/action",
    { action: "staff", name: "Worker", email: "w@example.test", role: "Employee", team: "Sales", password: "worker-password-123" },
    ownerCookie,
  );
  const empLogin = await post("/api/login", { email: "w@example.test", password: "worker-password-123" });
  const empCookie = empLogin.headers.get("set-cookie").split(";")[0];

  // Seed a private owner lead and check isolation + cache invalidation
  await post("/api/action", { action: "createLead", name: "Private VIP", phone: "9876543210", private: true }, ownerCookie);
  const boot1 = await (await fetch(url + "/api/bootstrap", { headers: { cookie: ownerCookie } })).json();
  const boot2 = await (await fetch(url + "/api/bootstrap", { headers: { cookie: ownerCookie } })).json();
  assert.equal(boot1.counts.activeLeads, 1);
  assert.equal(boot2.counts.activeLeads, 1);

  const empBoot = await (await fetch(url + "/api/bootstrap", { headers: { cookie: empCookie } })).json();
  assert.equal(empBoot.me.role, "Employee");
  assert.equal(empBoot.counts.activeLeads, 0, "Employee bootstrap must never inherit Owner cache");

  // SQL-paginated /api/leads & /api/tickets enforce RBAC
  const ownerLeads = await (await fetch(url + "/api/leads?page=1&limit=10", { headers: { cookie: ownerCookie } })).json();
  assert.equal(ownerLeads.total, 1);
  const empLeads = await (await fetch(url + "/api/leads?page=1&limit=10", { headers: { cookie: empCookie } })).json();
  assert.equal(empLeads.total, 0);

  // Mutation invalidates dashboard/bootstrap cache immediately
  await post("/api/action", { action: "createLead", name: "Second Lead", phone: "9876543211" }, ownerCookie);
  const boot3 = await (await fetch(url + "/api/bootstrap", { headers: { cookie: ownerCookie } })).json();
  assert.equal(boot3.counts.activeLeads, 2);

  // Logout immediately evicts session cache; re-login with includeState returns snapshot in one round-trip
  await post("/api/logout", {}, empCookie);
  const afterLogout = await fetch(url + "/api/bootstrap", { headers: { cookie: empCookie } });
  assert.equal(afterLogout.status, 401);

  const reLogin = await post("/api/login", { email: "w@example.test", password: "worker-password-123", includeState: true });
  assert.equal(reLogin.status, 200);
  const empCookie2 = reLogin.headers.get("set-cookie").split(";")[0];
  const reLoginBody = await reLogin.json();
  assert.equal(reLoginBody.ok, true);
  assert.ok(reLoginBody.etag);
  assert.equal(reLoginBody.state.me.role, "Employee");
  const conditionalAfterLogin = await fetch(url + "/api/state", {
    headers: { cookie: empCookie2, "if-none-match": reLoginBody.etag },
  });
  assert.equal(conditionalAfterLogin.status, 304);

  // Brotli compression & PWA assets
  const sw = await fetch(url + "/sw.js");
  assert.equal(sw.status, 200);
  assert.match(sw.headers.get("content-type") || "", /javascript/);
  const manifest = await fetch(url + "/manifest.webmanifest");
  assert.equal(manifest.status, 200);
  const cssBr = await fetch(url + "/styles.css", { headers: { "accept-encoding": "br, gzip" } });
  assert.equal(cssBr.headers.get("content-encoding"), "br");
});
