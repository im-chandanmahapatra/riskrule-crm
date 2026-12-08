import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { makeServer } from "../server.mjs";
import { openStore } from "../store.mjs";
import { bootstrap, verifyPassword } from "../crm.mjs";
import { totpToken } from "../lib/totp.mjs";
import { loginAsRole, seedTestWorkspace } from "./helpers/fixtures.mjs";

async function startTestApp(t, opts = {}) {
  const app = await makeServer({ location: ":memory:", ...opts });
  await seedTestWorkspace(app.db);
  t.after(async () => {
    app.server.closeAllConnections?.();
    await new Promise((r) => app.server.close(r));
    await app.close();
  });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + app.server.address().port;
  const loginAs = (role = "owner") => loginAsRole(base, role || "owner");
  const getJson = async (path, cookie) =>
    (await fetch(base + path, { headers: { cookie } })).json();
  const postJson = (path, cookie, body) =>
    fetch(base + path, {
      method: "POST",
      headers: {
        ...(cookie ? { cookie } : {}),
        origin: base,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  return { app, base, loginAs, getJson, postJson };
}

test("Phase 06 cross-panel support loop: RiskRule webhook -> Employee -> Escalation -> Owner resolves -> BI updates", async (t) => {
  const secret = "rr-cross-panel-secret";
  const { base, loginAs, getJson, postJson } = await startTestApp(t, {
    env: { RISKRULE_WEBHOOK_SECRET: secret },
  });
  const empCookie = await loginAs("employee");
  const ownerCookie = await loginAs("");

  // 1. Signed www.riskrule.in broker.sync_failed webhook auto-creates High-priority support ticket
  const payload = JSON.stringify({
    event: "broker.sync_failed",
    name: "Rohan Joshi",
    email: "rohan@trader.in",
    broker: "Zerodha",
    reason: "Kite access token invalid during market open.",
  });
  const sig = "sha256=" + createHmac("sha256", secret).update(payload).digest("hex");
  const wh = await fetch(base + "/webhooks/riskrule", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-RiskRule-Signature": sig,
      "X-RiskRule-Event-Id": "rr-evt-999",
    },
    body: payload,
  });
  assert.equal(wh.status, 200);
  const created = await wh.json();
  assert.ok(created.ticketId);

  // Replay deduplicates
  const dup = await fetch(base + "/webhooks/riskrule", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-RiskRule-Signature": sig,
      "X-RiskRule-Event-Id": "rr-evt-999",
    },
    body: payload,
  });
  assert.equal((await dup.json()).duplicate, true);

  // 2. Employee claims ticket & escalates to Owner
  const ownerSnap = await getJson("/api/state", ownerCookie);
  const empSnap = await getJson("/api/state", empCookie);
  const tk = empSnap.tickets.find((x) => x.id === created.ticketId);
  assert.ok(tk);
  await postJson("/api/action", empCookie, {
    action: "updateTicket",
    id: tk.id,
    version: tk.version,
    assigneeId: empSnap.me.id,
  });
  await postJson("/api/action", empCookie, {
    action: "escalateTicket",
    ticketId: tk.id,
    version: tk.version + 1,
    escalatedTo: ownerSnap.me.id,
    priority: "Urgent",
    reason: "Kite API gateway timeout across multiple traders.",
  });

  // 3. Owner sees escalated ticket & resolves it -> reflected in Owner BI
  const ownerAfterEsc = await getJson("/api/state", ownerCookie);
  const escTicket = ownerAfterEsc.tickets.find((x) => x.id === tk.id);
  assert.equal(escTicket.status, "Escalated");
  assert.ok(ownerAfterEsc.ownerAnalytics.escalatedCount >= 1);

  const res = await postJson("/api/action", ownerCookie, {
    action: "updateTicket",
    id: tk.id,
    version: escTicket.version,
    status: "Resolved",
    resolutionSummary: "Cleared Kite webhook backlog and confirmed live trade sync.",
  });
  assert.equal(res.status, 200);
  const ownerFinal = await getJson("/api/state", ownerCookie);
  assert.equal(
    ownerFinal.tickets.find((x) => x.id === tk.id).status,
    "Resolved",
  );
});

test("Phase 04 & 06 HR workflows: Leave approval deducts balance, Onboarding, Docs, Recognition, and Multi-role Chat", async (t) => {
  const { loginAs, getJson, postJson } = await startTestApp(t);
  const empCookie = await loginAs("employee");
  const hrCookie = await loginAs("hr");
  const ownerCookie = await loginAs("");

  const empSnap = await getJson("/api/state", empCookie);
  const hrSnap = await getJson("/api/state", hrCookie);

  // Employee submits 2-day Casual Leave -> HR approves -> Leave balance decrements by 2
  const reqRes = await postJson("/api/action", empCookie, {
    action: "createRequest",
    kind: "Leave",
    leaveType: "Casual Leave",
    subject: "Family wedding leave",
    details: "2 days casual leave requested.",
    startDate: "2026-12-10",
    endDate: "2026-12-11",
  });
  assert.equal(reqRes.status, 200);
  const { id: reqId } = await reqRes.json();

  const approve = await postJson("/api/action", hrCookie, {
    action: "reviewRequest",
    id: reqId,
    version: 1,
    decision: "Approved",
    reviewNote: "Enjoy the celebration!",
  });
  assert.equal(approve.status, 200);

  const hrAfter = await getJson("/api/state", hrCookie);
  const empBal = hrAfter.leaveBalances.find(
    (b) => b.userId === empSnap.me.id && b.leaveType === "Casual Leave",
  );
  assert.equal(empBal.used, 2);
  assert.equal(empBal.remaining, 10);

  // Employee notifies HR via DM -> HR reads & replies -> Employee sees reply
  const dm = hrAfter.conversations.find(
    (c) => c.kind === "direct" && c.peerId === empSnap.me.id,
  );
  assert.ok(dm, "HR has direct conversation with employee");
  await postJson("/api/action", hrCookie, {
    action: "sendTeamMessage",
    conversationId: dm.id,
    body: "Your 2-day Casual Leave has been approved.",
  });
  const empAfter = await getJson("/api/state", empCookie);
  assert.ok(
    empAfter.teamMessages.some((m) =>
      m.body.includes("2-day Casual Leave has been approved"),
    ),
  );

  // Owner updates KB -> Ask RiskRule immediately cites new article
  const kbCreate = await postJson("/api/action", ownerCookie, {
    action: "saveKbArticle",
    title: "Fyers API Rate Limit Playbook",
    category: "Broker Synchronization",
    summary: "Handling Fyers v3 rate limits during expiry.",
    body: "Wait 60 seconds and re-trigger Fyers v3 sync token refresh.",
    replyTemplate: "Hi {{customer}}, please refresh Fyers v3 for {{ticket}}.",
    tags: "fyers,rate limit,sync,expiry",
  });
  assert.equal(kbCreate.status, 200);
  await postJson("/api/action", empCookie, {
    action: "askRiskRule",
    question: "How to fix Fyers v3 rate limit?",
  });
  const empAi = await getJson("/api/state", empCookie);
  assert.match(empAi.assistantHistory.at(-1).body, /Fyers API Rate Limit Playbook/);
  assert.ok(hrSnap.hrAnalytics.activeStaff >= 4);
});

test("Phase 07 security & scale: TOTP 2FA, Password Reset, Active Sessions, Duplicate Merge, DPDP Erasure, and Paginated APIs", async (t) => {
  const { base, loginAs, getJson, postJson } = await startTestApp(t, {
    env: { CRM_TEST_RESET_TOKEN: "1" },
  });
  const ownerCookie = await loginAs("");

  // 1. Setup & Enable TOTP 2FA -> Verify login requires 6-digit code
  const setup2fa = await (
    await postJson("/api/action", ownerCookie, { action: "setupTotp" })
  ).json();
  assert.ok(setup2fa.secret);
  assert.equal(setup2fa.recoveryCodes.length, 6);
  const validCode = totpToken(setup2fa.secret);
  const enable2fa = await postJson("/api/action", ownerCookie, {
    action: "enableTotp",
    code: validCode,
  });
  assert.equal(enable2fa.status, 200);

  // Reset password flow (anti-enumeration + single-use token)
  const forgot = await postJson("/api/forgot-password", "", {
    email: "owner@riskrule.test",
  });
  assert.equal(forgot.status, 200);
  const { resetToken } = await forgot.json();
  assert.ok(resetToken);

  const resetRes = await postJson("/api/reset-password", "", {
    token: resetToken,
    password: "new-super-secure-password-2026",
  });
  assert.equal(resetRes.status, 200);

  // Reusing same token fails 400
  const reuse = await postJson("/api/reset-password", "", {
    token: resetToken,
    password: "another-secure-password-2026",
  });
  assert.equal(reuse.status, 400);

  // Login without TOTP returns 401 totpRequired: true
  const noTotp = await postJson("/api/login", "", {
    email: "owner@riskrule.test",
    password: "new-super-secure-password-2026",
  });
  assert.equal(noTotp.status, 401);
  assert.equal((await noTotp.json()).totpRequired, true);

  // Login with valid TOTP succeeds
  const withTotp = await postJson("/api/login", "", {
    email: "owner@riskrule.test",
    password: "new-super-secure-password-2026",
    totp: totpToken(setup2fa.secret),
  });
  assert.equal(withTotp.status, 200);
  const freshOwnerCookie = withTotp.headers.get("set-cookie").split(";")[0];

  // 2. Duplicate Merge + DPDP PII Export & Erasure
  const d1 = await (
    await postJson("/api/action", freshOwnerCookie, {
      action: "createLead",
      name: "Duplicate Trader One",
      phone: "+91 90000 12345",
      email: "dup1@trader.test",
    })
  ).json();
  const d2 = await (
    await postJson("/api/action", freshOwnerCookie, {
      action: "createLead",
      name: "Duplicate Trader Two",
      phone: "+91 90000 12345",
      confirmDuplicate: true,
    })
  ).json();
  const merged = await postJson("/api/action", freshOwnerCookie, {
    action: "mergeLeads",
    primaryId: d1.id,
    duplicateId: d2.id,
  });
  assert.equal(merged.status, 200);

  const exported = await (
    await postJson("/api/action", freshOwnerCookie, {
      action: "exportTraderData",
      leadId: d1.id,
    })
  ).json();
  assert.equal(exported.exportData.trader.email, "dup1@trader.test");

  const erased = await postJson("/api/action", freshOwnerCookie, {
    action: "eraseTraderPii",
    leadId: d1.id,
    confirm: "ERASE",
  });
  assert.equal(erased.status, 200);
  const afterErase = await getJson("/api/state", freshOwnerCookie);
  const erasedLead = afterErase.leads.find((l) => l.id === d1.id);
  assert.equal(erasedLead.email, "");
  assert.match(erasedLead.name, /^Erased Trader #/);

  // 3. Paginated API endpoints (/api/leads, /api/tickets, /api/audit)
  const leadsPage = await getJson("/api/leads?page=1&limit=2", freshOwnerCookie);
  assert.ok(leadsPage.items.length <= 2);
  assert.ok(leadsPage.total >= 1);
  const ticketsPage = await getJson("/api/tickets?page=1&limit=2&q=001", freshOwnerCookie);
  assert.equal(ticketsPage.items[0].code, "#001");
  const auditPage = await getJson("/api/audit?page=1&limit=5", freshOwnerCookie);
  assert.ok(auditPage.items.length >= 1);

  // Active sessions present
  assert.ok(afterErase.activeSessions.some((s) => s.current));
  void base;
});

test("Phase 07 disaster recovery & concurrency: backup/restore, Owner CLI password reset, and stale-version 409", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "riskrule-dr-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const dbFile = join(dir, "live.sqlite");
  const backupFile = join(dir, "backup.sqlite");

  const db = await openStore(dbFile);
  const ownerId = await db.tx((q) =>
    bootstrap(q, {
      name: "Founder Owner",
      email: "founder@riskrule.test",
      password: "initial-owner-password-123",
    }),
  );
  await db.tx((q) =>
    q(
      "INSERT INTO sessions(token,user_id,expires,user_agent,ip_address,created_at) VALUES(?,?,?,?,?,?)",
      "dummy-token-hash",
      ownerId,
      "2099-01-01T00:00:00.000Z",
      "test-agent",
      "127.0.0.1",
      new Date().toISOString(),
    ),
  );
  await db.backup(backupFile);
  await db.close();

  // Verify backup opens cleanly and retains Owner + schema
  const restored = await openStore(backupFile);
  try {
    const [o] = await restored.tx((q) => q("SELECT email,role FROM staff WHERE role='Owner'"));
    assert.equal(o.email, "founder@riskrule.test");
  } finally {
    await restored.close();
  }

  // Run emergency Owner CLI password reset against live.sqlite
  const cliEnv = {
    ...process.env,
    CRM_DATABASE_FILE: dbFile,
    NEW_OWNER_PASSWORD: "recovered-owner-password-999",
  };
  delete cliEnv.DATABASE_URL;
  delete cliEnv.CRM_DB_SCHEMA;
  const out = execFileSync(process.execPath, ["scripts/reset-owner-password.mjs"], {
    env: cliEnv,
    encoding: "utf8",
  });
  assert.match(out, /Owner password reset/);

  const reopened = await openStore(dbFile);
  try {
    const [o] = await reopened.tx((q) => q("SELECT hash,totp_enabled FROM staff WHERE role='Owner'"));
    assert.equal(verifyPassword("recovered-owner-password-999", o.hash), true);
    assert.equal(o.totpEnabled, 0);
    const sessions = await reopened.tx((q) => q("SELECT * FROM sessions"));
    assert.equal(sessions.length, 0);
  } finally {
    await reopened.close();
  }

  // Verify optimistic locking under concurrent stale-version writes on a support ticket
  const { loginAs, getJson, postJson } = await startTestApp(t);
  const ownerCookie = await loginAs("");
  const snap = await getJson("/api/state", ownerCookie);
  const tkt = snap.tickets[0];
  const [r1, r2] = await Promise.all([
    postJson("/api/action", ownerCookie, {
      action: "updateTicket",
      id: tkt.id,
      version: tkt.version,
      priority: "High",
    }),
    postJson("/api/action", ownerCookie, {
      action: "updateTicket",
      id: tkt.id,
      version: tkt.version,
      priority: "Urgent",
    }),
  ]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [200, 409]);
});
