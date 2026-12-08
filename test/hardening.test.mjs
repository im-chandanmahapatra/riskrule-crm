import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../server.mjs";
import { openStore, migrations } from "../store.mjs";
import { createRateLimiter } from "../lib/rate-limit.mjs";
import { createLogger } from "../lib/logger.mjs";

async function boot(t, options = {}) {
  const app = await makeServer({ location: ":memory:", ...options });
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
  return { app, url, post };
}
async function owner({ post }) {
  const res = await post("/api/setup", {
    name: "Owner",
    email: "owner@example.test",
    password: "correct-horse-battery",
  });
  assert.equal(res.status, 200);
  return res.headers.get("set-cookie").split(";")[0];
}

test("every response carries hardened security headers and a request id", async (t) => {
  const { url } = await boot(t);
  const res = await fetch(url + "/");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.match(res.headers.get("content-security-policy"), /object-src 'none'/);
  assert.match(res.headers.get("permissions-policy"), /camera=\(\)/);
  assert.equal(res.headers.get("cross-origin-opener-policy"), "same-origin");
  assert.match(res.headers.get("x-request-id"), /^[0-9a-f-]{8}$/);
});

test("HSTS and Secure cookies are enabled only for an HTTPS public origin", async (t) => {
  const plain = await boot(t);
  assert.equal((await fetch(plain.url + "/")).headers.get("strict-transport-security"), null);
  const origin = "https://crm.example.test";
  const secure = await boot(t, { env: { CRM_PUBLIC_ORIGIN: origin } });
  const page = await fetch(secure.url + "/");
  assert.match(page.headers.get("strict-transport-security"), /max-age=31536000/);
  const setup = await fetch(secure.url + "/api/setup", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ name: "Owner", email: "o@example.test", password: "correct-horse-battery" }),
  });
  assert.equal(setup.status, 200);
  assert.match(setup.headers.get("set-cookie"), /; Secure/);
  assert.match(setup.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
});

test("static files are confined to the public folder", async (t) => {
  const { url } = await boot(t);
  for (const path of [
    "/..%2f..%2fpackage.json",
    "/%2e%2e/package.json",
    "/.env",
    "/..%5cserver.mjs",
    "/missing.js",
    "/styles.css%00.png",
  ]) {
    const res = await fetch(url + path);
    assert.equal(res.status, 404, path);
  }
  assert.equal((await fetch(url + "/lib/http.mjs")).status, 404);
});

test("static files are compressed and revalidated with ETags", async (t) => {
  const { url } = await boot(t);
  const first = await fetch(url + "/styles.css", { headers: { "accept-encoding": "gzip" } });
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("content-encoding"), "gzip");
  assert.equal(first.headers.get("cache-control"), "no-cache");
  const tag = first.headers.get("etag");
  assert.ok(tag);
  const again = await fetch(url + "/styles.css", { headers: { "if-none-match": tag } });
  assert.equal(again.status, 304);
});

test("RiskRule brand assets and self-hosted fonts are served cleanly", async (t) => {
  const { url } = await boot(t);
  const html = await (await fetch(url + "/")).text();
  assert.match(html, /RiskRule CRM/);
  assert.ok(!/3VENI/i.test(html));
  const logo = await fetch(url + "/logo.png");
  assert.equal(logo.status, 200);
  assert.equal(logo.headers.get("content-type"), "image/png");
  const favicon = await fetch(url + "/favicon.ico");
  assert.equal(favicon.status, 200);
  assert.equal(favicon.headers.get("content-type"), "image/x-icon");
  const font = await fetch(url + "/fonts/space-grotesk-700.woff2");
  assert.equal(font.status, 200);
  assert.equal(font.headers.get("content-type"), "font/woff2");
  assert.equal(font.headers.get("cache-control"), "public, max-age=31536000, immutable");
});

test("Sec-Fetch-Site and production Origin hardening block cross-site or headerless mutations", async (t) => {
  const origin = "https://crm.riskrule.in";
  const secure = await boot(t, { env: { CRM_PUBLIC_ORIGIN: origin } });
  const setup = await fetch(secure.url + "/api/setup", {
    method: "POST",
    headers: { "content-type": "application/json", host: "127.0.0.1", origin },
    body: JSON.stringify({ name: "Owner", email: "o@riskrule.test", password: "correct-horse-battery" }),
  });
  assert.equal(setup.status, 200);
  const cookie = setup.headers.get("set-cookie").split(";")[0];

  const crossSite = await fetch(secure.url + "/api/action", {
    method: "POST",
    headers: { "content-type": "application/json", cookie, "sec-fetch-site": "cross-site" },
    body: JSON.stringify({ action: "createLead", name: "X", phone: "99999999" }),
  });
  assert.equal(crossSite.status, 403);

  const missingBoth = await fetch(secure.url + "/api/action", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ action: "createLead", name: "X", phone: "99999999" }),
  });
  assert.equal(missingBoth.status, 403);

  const sameOriginFetch = await fetch(secure.url + "/api/action", {
    method: "POST",
    headers: { "content-type": "application/json", cookie, "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ action: "createLead", name: "Valid Trader", phone: "+919876543210" }),
  });
  assert.equal(sameOriginFetch.status, 200);
});

test("Vercel serverless loader fails fast when DATABASE_URL is missing", async () => {
  const { resolveServerlessLocation } = await import("../api/index.mjs");
  assert.throws(
    () => resolveServerlessLocation({ VERCEL: "1" }),
    /DATABASE_URL is required/,
  );
  assert.equal(
    resolveServerlessLocation({ VERCEL: "1", DATABASE_URL: "postgres://example/db" }),
    "postgres://example/db",
  );
});

test("health endpoint reports status without requiring a session", async (t) => {
  const { url } = await boot(t);
  const res = await fetch(url + "/api/health");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, "ok");
  assert.equal(body.migrations, migrations.length);
  assert.equal(Object.keys(body).sort().join(), "migrations,status,uptimeSeconds,version");
});

test("state responses support conditional requests", async (t) => {
  const ctx = await boot(t);
  const cookie = await owner(ctx);
  const res = await fetch(ctx.url + "/api/state", { headers: { cookie } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const tag = res.headers.get("etag");
  const same = await fetch(ctx.url + "/api/state", { headers: { cookie, "if-none-match": tag } });
  assert.equal(same.status, 304);
  await ctx.post("/api/action", { action: "createLead", name: "New buyer", phone: "999" }, cookie);
  const changed = await fetch(ctx.url + "/api/state", { headers: { cookie, "if-none-match": tag } });
  assert.equal(changed.status, 200);
});

test("repeated failed sign-ins for one account are throttled with Retry-After", async (t) => {
  const ctx = await boot(t);
  await owner(ctx);
  const attempt = () =>
    ctx.post("/api/login", { email: "owner@example.test", password: "wrong-password-1" });
  let last;
  for (let i = 0; i < 8; i++) {
    last = await attempt();
    assert.equal(last.status, 401);
  }
  last = await attempt();
  assert.equal(last.status, 429);
  assert.ok(Number(last.headers.get("retry-after")) > 0);
  // The correct password is also refused while the account is throttled.
  const correct = await ctx.post("/api/login", {
    email: "owner@example.test",
    password: "correct-horse-battery",
  });
  assert.equal(correct.status, 429);
});

test("unknown accounts and wrong passwords get identical responses", async (t) => {
  const ctx = await boot(t);
  await owner(ctx);
  const unknown = await ctx.post("/api/login", { email: "nobody@example.test", password: "whatever-pass-1" });
  const wrong = await ctx.post("/api/login", { email: "owner@example.test", password: "whatever-pass-1" });
  assert.equal(unknown.status, wrong.status);
  assert.deepEqual(await unknown.json(), await wrong.json());
});

test("malformed and oversized requests fail cleanly", async (t) => {
  const ctx = await boot(t);
  const cookie = await owner(ctx);
  const bad = await fetch(ctx.url + "/api/action", {
    method: "POST",
    headers: { "content-type": "application/json", cookie, origin: ctx.url },
    body: "{not json",
  });
  assert.equal(bad.status, 400);
  const wrongType = await fetch(ctx.url + "/api/action", {
    method: "POST",
    headers: { "content-type": "text/plain", cookie, origin: ctx.url },
    body: "x",
  });
  assert.equal(wrongType.status, 415);
  const huge = await fetch(ctx.url + "/api/action", {
    method: "POST",
    headers: { "content-type": "application/json", cookie, origin: ctx.url },
    body: JSON.stringify({ action: "createLead", name: "x".repeat(1_100_000) }),
  });
  assert.equal(huge.status, 413);
  assert.equal((await fetch(ctx.url + "/api/unknown", { headers: { cookie } })).status, 405);
});

test("rate limiter counts per key inside a window and then resets", () => {
  let clock = 0;
  const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => clock });
  assert.equal(limiter.hit("a").allowed, true);
  assert.equal(limiter.hit("a").allowed, true);
  const blocked = limiter.hit("a");
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfter, 1);
  assert.equal(limiter.hit("b").allowed, true);
  clock = 1001;
  assert.equal(limiter.hit("a").allowed, true);
  assert.equal(limiter.size(), 1, "expired windows are pruned");
  limiter.reset("a");
  assert.equal(limiter.size(), 0);
});

test("logger emits one JSON line per event and honours the level", () => {
  const lines = [];
  const log = createLogger({ level: "warn", write: (l) => lines.push(l) });
  log.info("hidden");
  log.warn("shown", { id: "abc" });
  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.equal(entry.level, "warn");
  assert.equal(entry.id, "abc");
  assert.ok(entry.time);
});

test("migrations are recorded once and are safe to re-run on an existing file", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "crm-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "db.sqlite");
  for (let i = 0; i < 2; i++) {
    const db = await openStore(file);
    const rows = await db.tx((q) => q("SELECT id FROM schema_migrations ORDER BY id"));
    assert.deepEqual(rows.map((r) => r.id), migrations.map((m) => m.id));
    await db.close();
  }
});

test("online backup produces a restorable copy", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "crm-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const db = await openStore(join(dir, "live.sqlite"));
  await db.tx((q) => q("INSERT INTO plots(id,code,name,price) VALUES('p1','X-1','Corner',100)"));
  const copy = join(dir, "copy.sqlite");
  await db.backup(copy);
  await db.close();
  assert.ok(existsSync(copy));
  const restored = await openStore(copy);
  const [row] = await restored.tx((q) => q("SELECT name FROM plots WHERE code='X-1'"));
  assert.equal(row.name, "Corner");
  await restored.close();
});

test("backup keeps only the newest copies and verifies each one", async (t) => {
  const { backupDatabase } = await import("../lib/backup.mjs");
  const dir = mkdtempSync(join(tmpdir(), "crm-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const live = join(dir, "live.sqlite");
  const db = await openStore(live);
  await db.tx((q) => q("INSERT INTO plots(id,code,name,price) VALUES('p1','B-1','Backed up',1)"));
  await db.close();
  const out = join(dir, "backups");
  const times = [1, 2, 3].map((n) => new Date(Date.UTC(2026, 0, n, 12, 0, 0)));
  let last;
  for (const now of times) last = await backupDatabase(live, out, { keep: 2, now });
  assert.equal(last.removed.length, 1);
  assert.match(last.file, /crm-20260103-120000\.sqlite$/);
  const { readdirSync } = await import("node:fs");
  assert.deepEqual(readdirSync(out).sort(), ["crm-20260102-120000.sqlite", "crm-20260103-120000.sqlite"]);
  const restored = await openStore(last.file);
  assert.equal((await restored.tx((q) => q("SELECT name FROM plots")))[0].name, "Backed up");
  await restored.close();
  await assert.rejects(backupDatabase(join(dir, "missing.sqlite"), out), /not found/);
  await assert.rejects(backupDatabase(live, out, { keep: 0 }), /keep/);
});
