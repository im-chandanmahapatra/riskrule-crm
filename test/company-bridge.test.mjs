import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHmac } from "node:crypto";
import { makeServer } from "../server.mjs";
import { createCompanyBridge } from "../riskrule-bridge.mjs";
import { createCompanySync } from "../company-sync.mjs";
import { createUploadStore } from "../lib/uploads.mjs";
import { commsCapabilities } from "../lib/comms.mjs";

async function startMockRiskRuleBackend(t) {
  const state = {
    csrfCounter: 0,
    users: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        email: "arjun@trader.in",
        fullName: "Arjun Verma",
        phoneNumber: "+919876543210",
        role: "USER",
        plan: "PRO",
        totalTrades: 42,
        netPnl: 18500,
        createdAt: "2026-12-01T10:00:00.000Z",
      },
    ],
    orgs: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        name: "Alpha Prop Academy",
        orgCode: "ALPHA01",
        status: "ACTIVE",
        planType: "ORG_PRO",
        owner: { id: "u-org", fullName: "Karan", email: "karan@alpha.in" },
        activeStudents: 12,
        seatLimit: 25,
        activeStaff: 2,
        staffLimit: 4,
        storageUsedBytes: "1048576",
        storageLimitBytes: "16106127360",
        aiCreditsUsed: 40,
        aiCreditsLimit: 10000,
        totalRevenueInr: 12475,
        trialEndsAt: null,
        createdAt: "2026-12-01T09:00:00.000Z",
      },
    ],
    affiliates: [
      {
        id: "33333333-3333-4333-8333-333333333333",
        email: "partner@riskrule.in",
        fullName: "Nikhil Partner",
        referralCode: "NIKHIL20",
        clicks: 120,
        signupsCount: 8,
        conversionsCount: 3,
        totalEarnings: 1800,
        availableBalance: 1200,
        createdAt: "2026-11-20T09:00:00.000Z",
      },
    ],
    payouts: [
      {
        id: "44444444-4444-4444-8444-444444444444",
        affiliateId: "33333333-3333-4333-8333-333333333333",
        amount: 600,
        status: "Pending",
        invoiceId: "INV-2026-01",
        payoutMethod: "UPI",
        createdAt: "2026-12-05T10:00:00.000Z",
        affiliate: { id: "33333333-3333-4333-8333-333333333333", fullName: "Nikhil Partner", email: "partner@riskrule.in" },
      },
    ],
    rules: [{ id: "rule-1", title: "Max 3 trades/day", category: "risk", categoryLabel: "Risk", badge: "Essential", description: "Cap overtrading" }],
    settings: [{ key: "maintenance_mode", value: "false", updatedAt: "2026-12-01T00:00:00.000Z" }],
  };

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    const cookie = req.headers.cookie || "";
    const send = (code, obj, extraHeaders = {}) => {
      res.writeHead(code, { "Content-Type": "application/json", ...extraHeaders });
      res.end(JSON.stringify(obj));
    };

    if (req.method === "GET" && u.pathname === "/api/health") {
      return send(200, { status: "ok" });
    }
    if (req.method === "GET" && u.pathname === "/api/auth/csrf") {
      const hasAuthCookie = cookie.includes("token=mock-jwt-");
      const tok = `csrf-${hasAuthCookie ? "authed" : "anon"}-${++state.csrfCounter}`;
      return send(200, { csrfToken: tok }, { "Set-Cookie": `csrf=${tok}; Path=/; HttpOnly` });
    }
    if (req.method === "POST" && u.pathname === "/api/auth/login") {
      if (body.email !== "super@riskrule.in" || body.password !== "SuperAdminPass123!") {
        return send(401, { error: "Invalid email or password" });
      }
      const jwt = "mock-jwt-token";
      return send(
        200,
        { token: jwt, user: { id: "admin-1", email: body.email, role: "SUPER_ADMIN" } },
        { "Set-Cookie": `token=${jwt}; Path=/; HttpOnly` },
      );
    }

    // Protected routes require JWT + session-bound CSRF on mutations
    if (req.headers.authorization !== "Bearer mock-jwt-token") {
      return send(401, { error: "No token provided" });
    }
    if (!["GET", "HEAD"].includes(req.method)) {
      const csrfHdr = String(req.headers["x-csrf-token"] || "");
      if (!csrfHdr.startsWith("csrf-authed-")) {
        return send(403, { error: "Invalid CSRF token", code: "INVALID_CSRF_TOKEN" });
      }
    }

    if (req.method === "GET" && u.pathname === "/api/admin/stats") {
      return send(200, { totalUsers: state.users.length, totalTrades: 42, totalPnl: 18500, activeBrokers: 1, aiInsights: 5 });
    }
    if (req.method === "GET" && u.pathname === "/api/admin/revenue/summary") {
      return send(200, { b2c: { revenueInr: 14388, capturedPayments: 1 }, b2b: { revenueInr: 12475, capturedPayments: 1, totalOrganizations: 1, activeOrgSeats: 12 }, totalRevenueInr: 26863 });
    }
    if (req.method === "GET" && u.pathname === "/api/admin/stats/activity") {
      return send(200, { activity: [] });
    }
    if (req.method === "GET" && u.pathname === "/api/admin/users/list") {
      return send(200, { users: state.users, total: state.users.length, page: 1, limit: 100 });
    }
    if (req.method === "PATCH" && u.pathname.startsWith("/api/admin/users/")) {
      const id = u.pathname.split("/")[4];
      const user = state.users.find((x) => x.id === id);
      if (!user) return send(404, { error: "Not found" });
      user.role = body.role;
      return send(200, user);
    }
    if (req.method === "GET" && u.pathname === "/api/admin/organizations") {
      return send(200, { organizations: state.orgs, total: state.orgs.length, page: 1, pageSize: 100 });
    }
    if (req.method === "PATCH" && u.pathname.startsWith("/api/admin/organizations/")) {
      const id = u.pathname.split("/")[4];
      const org = state.orgs.find((x) => x.id === id);
      if (!org) return send(404, { error: "Not found" });
      Object.assign(org, body);
      return send(200, { organization: org });
    }
    if (req.method === "GET" && u.pathname === "/api/admin/affiliates/stats") {
      return send(200, { totalAffiliates: 1, totalClicks: 120, totalSignups: 8, totalConversions: 3, totalCommissions: 1800, pendingPayouts: 600 });
    }
    if (req.method === "GET" && u.pathname === "/api/admin/affiliates/list") {
      return send(200, { affiliates: state.affiliates, total: 1, page: 1, limit: 50, totalPages: 1 });
    }
    if (req.method === "GET" && u.pathname === "/api/admin/affiliates/payouts") {
      return send(200, { payouts: state.payouts, total: 1, page: 1, limit: 50, totalPages: 1 });
    }
    if (req.method === "GET" && u.pathname === "/api/admin/affiliates/referrals") {
      return send(200, {
        referrals: [{ email: "arjun@trader.in", referrer: { referralCode: "NIKHIL20" } }],
        total: 1,
      });
    }
    if (req.method === "PATCH" && u.pathname.startsWith("/api/admin/affiliates/payouts/")) {
      const id = u.pathname.split("/")[5];
      const p = state.payouts.find((x) => x.id === id);
      if (!p) return send(404, { error: "Not found" });
      p.status = body.status;
      return send(200, { success: true, payout: p });
    }
    if (req.method === "POST" && u.pathname === "/api/admin/affiliates/direct-payout") {
      const created = { id: "pay-direct-1", affiliateId: body.affiliateId, amount: body.amount, status: "Paid", invoiceId: "INV-ADM-1" };
      state.payouts.unshift(created);
      return send(200, { success: true, payout: created });
    }
    if (req.method === "GET" && u.pathname === "/api/admin/brokers") {
      return send(200, { connections: [{ broker: "dhan", clientId: "DH1001", isActive: true, user: { email: "arjun@trader.in", fullName: "Arjun Verma" } }], stats: { total: 1, active: 1, inactive: 0 } });
    }
    if (req.method === "GET" && u.pathname === "/api/admin/settings") {
      return send(200, { settings: state.settings });
    }
    if (req.method === "PATCH" && u.pathname === "/api/admin/settings") {
      const s = { key: body.key, value: String(body.value), updatedAt: new Date().toISOString() };
      state.settings.push(s);
      return send(200, s);
    }
    if (req.method === "GET" && u.pathname === "/api/admin/strategies") {
      return send(200, { strategies: [], total: 0 });
    }
    if (req.method === "GET" && u.pathname === "/api/platform-rules") {
      return send(200, state.rules);
    }
    if (req.method === "POST" && u.pathname === "/api/platform-rules") {
      const r = { id: "rule-" + (state.rules.length + 1), ...body };
      state.rules.push(r);
      return send(201, r);
    }
    if (req.method === "DELETE" && u.pathname.startsWith("/api/platform-rules/")) {
      const id = u.pathname.split("/")[3];
      state.rules = state.rules.filter((x) => x.id !== id);
      return send(200, { success: true });
    }
    return send(404, { error: "Mock route not found: " + u.pathname });
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  t.after(() => new Promise((r) => server.close(r)));
  return { baseUrl: `http://127.0.0.1:${port}`, state };
}

test("riskrule-bridge handles session-bound CSRF login and admin mutations", async (t) => {
  const mock = await startMockRiskRuleBackend(t);
  const bridge = createCompanyBridge({
    RISKRULE_API_URL: mock.baseUrl,
    RISKRULE_ADMIN_EMAIL: "super@riskrule.in",
    RISKRULE_ADMIN_PASSWORD: "SuperAdminPass123!",
  });

  const health = await bridge.health();
  assert.equal(health.configured, true);
  assert.equal(health.reachable, true);

  const stats = await bridge.getStats();
  assert.equal(stats.totalUsers, 1);

  const updatedOrg = await bridge.updateOrganizationControls("22222222-2222-4222-8222-222222222222", {
    status: "SUSPENDED",
    seatLimit: 40,
  });
  assert.equal(updatedOrg.organization.status, "SUSPENDED");
  assert.equal(updatedOrg.organization.seatLimit, 40);
});

import { loginAsRole, seedTestWorkspace } from "./helpers/fixtures.mjs";

test("CRM /api/company/* RBAC, sync reconciliation, and upgraded webhooks work end-to-end", async (t) => {
  const mock = await startMockRiskRuleBackend(t);
  const webhookSecret = "test-riskrule-webhook-secret-123456";
  const app = await makeServer({
    location: ":memory:",
    env: {
      RISKRULE_API_URL: mock.baseUrl,
      RISKRULE_ADMIN_EMAIL: "super@riskrule.in",
      RISKRULE_ADMIN_PASSWORD: "SuperAdminPass123!",
      RISKRULE_WEBHOOK_SECRET: webhookSecret,
    },
  });
  await seedTestWorkspace(app.db);
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  const { port } = app.server.address();
  const crmUrl = `http://127.0.0.1:${port}`;
  t.after(async () => {
    app.server.closeAllConnections?.();
    await new Promise((r) => app.server.close(r));
    await app.close();
  });

  const ownerCookie = await loginAsRole(crmUrl, "owner");
  const empCookie = await loginAsRole(crmUrl, "employee");

  // Employee MUST be blocked (403) from /api/company/*
  const empTry = await fetch(`${crmUrl}/api/company/overview`, { headers: { Cookie: empCookie } });
  assert.equal(empTry.status, 403);

  // Owner triggers full company reconciliation sync
  const syncRes = await fetch(`${crmUrl}/api/company/sync`, {
    method: "POST",
    headers: { Cookie: ownerCookie, "Content-Type": "application/json" },
    body: "{}",
  });
  const syncJson = await syncRes.json();
  assert.equal(syncRes.status, 200);
  assert.equal(syncJson.ok, true);
  assert.equal(syncJson.usersSynced, 1);
  assert.equal(syncJson.orgsSynced, 1);

  // Owner updates RiskRule_company org controls via CRM proxy and checks audit
  const orgPatch = await fetch(`${crmUrl}/api/company/organizations/22222222-2222-4222-8222-222222222222/controls`, {
    method: "PATCH",
    headers: { Cookie: ownerCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ status: "ACTIVE", seatLimit: 50 }),
  });
  assert.equal(orgPatch.status, 200);
  assert.equal(mock.state.orgs[0].seatLimit, 50);

  // Signed RiskRule webhook: user.registered -> payment.captured -> revenue updates
  const postWebhook = async (eventId, payloadObj) => {
    const raw = Buffer.from(JSON.stringify(payloadObj));
    const sig = "sha256=" + createHmac("sha256", webhookSecret).update(raw).digest("hex");
    return fetch(`${crmUrl}/webhooks/riskrule`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-RiskRule-Signature": sig,
        "X-RiskRule-Event-Id": eventId,
      },
      body: raw,
    });
  };

  const w1 = await postWebhook("evt-reg-1", {
    event: "user.registered",
    userId: "rr-u-99",
    name: "Siddharth Rao",
    email: "siddharth@trader.in",
    phone: "+919988776655",
    referralCode: "NIKHIL20",
    segment: "NIFTY Options",
  });
  assert.equal(w1.status, 200);

  const w2 = await postWebhook("evt-pay-1", {
    event: "payment.captured",
    userId: "rr-u-99",
    razorpayPaymentId: "pay_LiveTest123",
    razorpayOrderId: "order_LiveTest123",
    planCode: "PRO",
    billingCycle: "annual",
    amountInr: 14388,
  });
  assert.equal(w2.status, 200);

  const stateRes = await fetch(`${crmUrl}/api/state`, { headers: { Cookie: ownerCookie } });
  const stateJson = await stateRes.json();
  assert.ok(stateJson.ownerAnalytics.totalRevenue >= 14388);
  assert.ok(stateJson.companyTransactions.some((x) => x.externalRef === "pay_LiveTest123"));
  assert.ok(stateJson.audit.some((a) => a.action === "Updated company org controls"));
});

test("lib/uploads.mjs stores and retrieves via Supabase Storage when configured", async () => {
  const bucketObjects = new Map();
  const mockFetch = async (url, opts = {}) => {
    const u = String(url);
    if (opts.method === "POST" && u.includes("/storage/v1/object/crm-attachments/")) {
      const key = u.split("/").pop();
      bucketObjects.set(key, Buffer.from(opts.body));
      return { ok: true, status: 200, json: async () => ({ Key: key }) };
    }
    if (opts.method === "GET" && u.includes("/storage/v1/object/authenticated/crm-attachments/")) {
      const key = u.split("/").pop();
      const buf = bucketObjects.get(key);
      if (!buf) return { ok: false, status: 404 };
      return { ok: true, status: 200, arrayBuffer: async () => buf };
    }
    return { ok: false, status: 500 };
  };

  const store = createUploadStore(
    "postgresql://postgres:pass@db.proj.supabase.co:5432/postgres",
    { SUPABASE_URL: "https://proj.supabase.co", SUPABASE_SECRET_KEY: "sb_secret_test", CRM_STORAGE_BUCKET: "crm-attachments" },
    { fetch: mockFetch },
  );
  assert.equal(store.provider, "supabase");

  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const saved = await store.save({
    filename: "proof.png",
    mimeType: "image/png",
    base64: pngBytes.toString("base64"),
  });
  assert.equal(saved.storageProvider, "supabase");

  const readBack = await store.read(saved.storageKey, saved.storageProvider);
  assert.equal(readBack.equals(pngBytes), true);
});

test("commsCapabilities recognizes direct SMTP and bridge settings", () => {
  const caps = commsCapabilities({
    SMTP_HOST: "smtp.gmail.com",
    SMTP_USER: "support@riskrule.in",
    SMTP_PASS: "app-password-here",
    RISKRULE_API_URL: "http://localhost:3000",
    RISKRULE_ADMIN_EMAIL: "admin@riskrule.in",
    RISKRULE_ADMIN_PASSWORD: "secret",
    RISKRULE_CORE_DATABASE_URL: "postgresql://user:pass@host/db",
  });
  assert.equal(caps.emailConfigured, true);
  assert.equal(caps.companyBridgeConfigured, true);
  assert.equal(caps.companyCoreDbConfigured, true);
});
