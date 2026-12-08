import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { openStore } from "../store.mjs";
import { bootstrap, act, state } from "../crm.mjs";
import { makeServer } from "../server.mjs";

async function setupWorkspace(t) {
  const db = await openStore(":memory:");
  t.after(() => db.close());
  const owner = await db.tx((q) =>
    bootstrap(q, {
      name: "Owner",
      email: "owner@riskrule.test",
      password: "fixture-password-123",
      demo: false,
    }),
  );
  const run = (who, action, fields = {}) =>
    db.tx((q) => act(q, who, { action, ...fields }));
  const view = (who) => db.tx((q) => state(q, who), { readOnly: true });
  const addStaff = async (name, role, team, grants = []) =>
    (
      await run(owner, "staff", {
        name,
        email: name.toLowerCase().replace(/\s+/g, ".") + "@riskrule.test",
        role,
        team,
        grants,
        password: "fixture-password-123",
        active: true,
      })
    ).id;
  const emp1 = await addStaff("Priya Shah", "Employee", "Support");
  const emp2 = await addStaff("Rahul Sen", "Employee", "Support");
  const hr = await addStaff("Neha Verma", "HR", "People", ["assign", "staff"]);
  const mgr = await addStaff("Vikram Nair", "Manager", "Support", ["approve"]);
  return { db, owner, emp1, emp2, hr, mgr, run, view };
}

test("support ticket end-to-end lifecycle: raised -> assigned -> reply & internal note -> escalated -> resolved -> closed", async (t) => {
  const { owner, emp1, emp2, mgr, run, view } = await setupWorkspace(t);

  // 1. Ticket Raised (#001 Chandan / Broker Synchronization)
  const created = await run(owner, "createTicket", {
    customerName: "Chandan",
    customerEmail: "chandan@trader.test",
    customerPhone: "+91 98201 44510",
    subject: "Broker synchronization issue on Dhan",
    category: "Broker Synchronization",
    priority: "High",
    channel: "In-App Support",
    broker: "Dhan",
    assigneeId: null,
    description: "The customer is experiencing an issue with the broker sync functionality.",
  });
  assert.equal(created.code, "#001");
  assert.ok(created.leadId, "auto-creates linked customer record");

  // Unassigned ticket is immediately visible to support employee
  let snap = await view(emp1);
  assert.equal(snap.tickets.length, 1);
  assert.equal(snap.tickets[0].code, "#001");
  assert.equal(snap.tickets[0].status, "Open");

  // 2. Employee claims ticket -> automatically advances to Assigned
  await run(emp1, "updateTicket", {
    id: created.id,
    version: 1,
    assigneeId: emp1,
  });
  snap = await view(emp1);
  assert.equal(snap.tickets[0].status, "Assigned");
  assert.equal(snap.tickets[0].assigneeId, emp1);

  // Non-assignee teammate cannot edit someone else's assigned ticket (P1-04 RBAC)
  await assert.rejects(
    run(emp2, "updateTicket", { id: created.id, version: 2, priority: "Low" }),
    { status: 403 },
  );

  // Optimistic version conflict rejected with 409
  await assert.rejects(
    run(emp1, "updateTicket", { id: created.id, version: 1, priority: "Urgent" }),
    { status: 409 },
  );

  // Self-edit does not generate an unread ticket notification for emp1 (P1-03)
  assert.ok(
    !snap.supportNotifications.some(
      (n) => n.kind === "ticket" && n.ticketId === created.id,
    ),
    "self-edited ticket should not alert the editing agent",
  );

  // 3. Private internal note + Customer Reply
  await run(emp1, "ticketMessage", {
    ticketId: created.id,
    kind: "internal_note",
    body: "Checked Dhan OAuth token expiry timestamp: expired at 06:00 IST.",
  });
  await run(emp1, "ticketMessage", {
    ticketId: created.id,
    kind: "reply",
    channel: "In-App Support",
    nextStatus: "Waiting on Customer",
    body: "Hi Chandan, please reconnect Dhan in Settings -> Connected Brokers.",
  });
  snap = await view(emp1);
  assert.equal(snap.tickets[0].status, "Waiting on Customer");
  assert.ok(snap.tickets[0].firstResponseAt, "firstResponseAt recorded on first staff reply");
  assert.ok(
    snap.ticketMessages.some((m) => m.kind === "internal_note"),
    "private internal note stored",
  );

  // 4. Escalation to Manager
  await run(emp1, "escalateTicket", {
    ticketId: created.id,
    version: snap.tickets[0].version,
    escalatedTo: mgr,
    priority: "Urgent",
    reason: "Dhan API returning HTTP 429 even after fresh token.",
  });
  snap = await view(emp1);
  assert.equal(snap.tickets[0].status, "Escalated");
  assert.equal(snap.tickets[0].escalatedTo, mgr);
  assert.equal(snap.tickets[0].priority, "Urgent");

  // Cannot resolve without resolution summary
  await assert.rejects(
    run(emp1, "updateTicket", {
      id: created.id,
      version: snap.tickets[0].version,
      status: "Resolved",
      resolutionSummary: "",
    }),
    { status: 400 },
  );

  // 5. Resolution & Closure
  await run(emp1, "updateTicket", {
    id: created.id,
    version: snap.tickets[0].version,
    status: "Resolved",
    resolutionSummary: "Reset Dhan webhook cursor and verified live NIFTY fills synced.",
  });
  snap = await view(emp1);
  assert.equal(snap.tickets[0].status, "Resolved");
  assert.ok(snap.tickets[0].resolvedAt);
  assert.equal(snap.performance.resolvedCount, 1);
  assert.equal(snap.performance.resolutionRate, 100);
  assert.equal(snap.performance.highPriorityResolved, 1);

  await run(emp1, "updateTicket", {
    id: created.id,
    version: snap.tickets[0].version,
    status: "Closed",
    resolutionSummary: snap.tickets[0].resolutionSummary,
  });
  snap = await view(emp1);
  assert.equal(snap.tickets[0].status, "Closed");
  assert.ok(snap.tickets[0].closedAt);

  // Reassign check to teammate works cleanly
  await run(emp1, "updateTicket", {
    id: created.id,
    version: snap.tickets[0].version,
    status: "In Progress",
    assigneeId: emp2,
  });
  assert.equal((await view(emp2)).tickets[0].assigneeId, emp2);
});

test("internal communication supports Employee-to-Employee, Employee-to-HR, Employee-to-Owner, group channels, unread tracking, availability, and announcements", async (t) => {
  const { owner, emp1, emp2, hr, run, view } = await setupWorkspace(t);

  // Employee can message peer, HR, and Owner
  const dmPeer = await run(emp1, "createConversation", { kind: "direct", peerId: emp2 });
  const dmHr = await run(emp1, "createConversation", { kind: "direct", peerId: hr });
  const dmOwner = await run(emp1, "createConversation", { kind: "direct", peerId: owner });
  // Idempotent DM creation returns same conversation
  const dmHrAgain = await run(emp1, "createConversation", { kind: "direct", peerId: hr });
  assert.equal(dmHr.id, dmHrAgain.id);

  // Group channel creation
  const group = await run(emp1, "createConversation", {
    kind: "group",
    name: "support-desk",
    description: "Daily support ops",
    memberIds: [emp2, hr, owner],
  });

  await run(hr, "sendTeamMessage", {
    conversationId: dmHr.id,
    body: "Hi Priya, shift schedule updated.",
  });
  await run(owner, "sendTeamMessage", {
    conversationId: dmOwner.id,
    body: "Great job resolving #001.",
  });
  await run(emp2, "sendTeamMessage", {
    conversationId: group.id,
    body: "Covering the billing queue now.",
  });

  // Unread indicators appear for emp1
  let snap = await view(emp1);
  assert.equal(snap.conversations.find((c) => c.id === dmHr.id).unreadCount, 1);
  assert.equal(snap.conversations.find((c) => c.id === dmOwner.id).unreadCount, 1);
  assert.equal(snap.conversations.find((c) => c.id === group.id).unreadCount, 1);
  assert.equal(snap.conversations.find((c) => c.id === dmPeer.id).unreadCount, 0);

  // Marking read clears unread badge
  await run(emp1, "markConversationRead", { conversationId: dmHr.id });
  snap = await view(emp1);
  assert.equal(snap.conversations.find((c) => c.id === dmHr.id).unreadCount, 0);

  // Availability status updates persistently
  await run(emp1, "setAvailability", { availability: "In Call" });
  snap = await view(emp1);
  assert.equal(snap.me.availability, "In Call");
  assert.equal(
    snap.teamDirectory.find((u) => u.id === emp1).availability,
    "In Call",
  );

  // Announcements: Employee forbidden (403), HR & Owner allowed
  await assert.rejects(
    run(emp1, "createAnnouncement", { title: "Unauthorized", body: "No access" }),
    { status: 403 },
  );
  await run(hr, "createAnnouncement", {
    title: "Market Hours Shift Update",
    body: "Support desk coverage starts at 08:45 IST.",
    priority: "Important",
    pinned: true,
  });
  snap = await view(emp1);
  assert.equal(snap.announcements.length, 1);
  assert.equal(snap.announcements[0].title, "Market Hours Shift Update");

  // Notification read persistence
  const notifKey = snap.supportNotifications[0].id;
  await run(emp1, "markNotificationRead", { key: notifKey });
  snap = await view(emp1);
  assert.equal(
    snap.supportNotifications.find((n) => n.id === notifKey).read,
    true,
  );
});

test("Ask RiskRule grounds answers in Knowledge Base & live tickets and KB helpful counter persists", async (t) => {
  const { owner, emp1, run, view } = await setupWorkspace(t);
  const ticket = await run(owner, "createTicket", {
    customerName: "Chandan",
    customerEmail: "chandan@trader.test",
    subject: "Dhan broker sync missing fills",
    category: "Broker Synchronization",
    priority: "High",
    broker: "Dhan",
    assigneeId: emp1,
    description: "Dhan OAuth token refreshed but fills are not syncing.",
  });

  await run(emp1, "askRiskRule", {
    question: "How do I resolve #001 Dhan broker sync issue?",
    ticketId: ticket.id,
  });
  let snap = await view(emp1);
  assert.equal(snap.assistantHistory.length, 2);
  const reply = snap.assistantHistory[1];
  assert.equal(reply.role, "assistant");
  assert.match(reply.body, /OAuth|Broker Synchronization/i);
  assert.ok(reply.sources.length >= 1, "cites relevant KB articles");
  assert.match(reply.draftReply, /Chandan/);
  assert.match(reply.draftReply, /#001/);

  // KB helpful vote persists
  const kbId = snap.kbArticles[0].id;
  await run(emp1, "kbHelpful", { id: kbId });
  snap = await view(emp1);
  assert.equal(snap.kbArticles.find((a) => a.id === kbId).helpfulCount, 1);

  // Clear assistant history
  await run(emp1, "clearAssistant", {});
  snap = await view(emp1);
  assert.equal(snap.assistantHistory.length, 0);
});

test("POST /webhooks/support verifies HMAC-SHA256 signature and auto-creates support tickets", async (t) => {
  const secret = "test-riskrule-webhook-secret";
  const app = await makeServer({
    location: ":memory:",
    env: { RISKRULE_WEBHOOK_SECRET: secret },
  });
  t.after(async () => {
    app.server.closeAllConnections?.();
    await new Promise((resolve) => app.server.close(resolve));
    await app.close();
  });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const { port } = app.server.address();
  const url = `http://127.0.0.1:${port}/webhooks/support`;

  const payload = JSON.stringify({
    customerName: "Chandan",
    customerEmail: "chandan@riskrule.in",
    customerPhone: "+91 98201 44510",
    subject: "Broker synchronization issue",
    category: "Broker Synchronization",
    priority: "High",
    broker: "Dhan",
    description: "The customer is experiencing an issue with the broker sync functionality.",
  });

  // Invalid signature rejected
  const bad = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-RiskRule-Signature": "sha256=deadbeef",
    },
    body: payload,
  });
  assert.equal(bad.status, 401);

  // Valid signature creates ticket #001
  const sig = "sha256=" + createHmac("sha256", secret).update(payload).digest("hex");
  const ok = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-RiskRule-Signature": sig,
      "X-RiskRule-Event-Id": "evt-chandan-001",
    },
    body: payload,
  });
  assert.equal(ok.status, 201);
  const body = await ok.json();
  assert.equal(body.ok, true);
  assert.equal(body.code, "#001");

  // Replaying the same X-RiskRule-Event-Id deduplicates cleanly (P1-05)
  const replay = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-RiskRule-Signature": sig,
      "X-RiskRule-Event-Id": "evt-chandan-001",
    },
    body: payload,
  });
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).duplicate, true);
});

test("Phase 02 employee workflows: requests, attachments RBAC, CSAT, FRT, attendance, prefs, and SSE", async (t) => {
  const app = await makeServer({ location: ":memory:", demo: true });
  t.after(async () => {
    app.server.closeAllConnections?.();
    await new Promise((r) => app.server.close(r));
    await app.close();
  });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + app.server.address().port;

  const loginAs = async (role) => {
    const res = await fetch(base + "/demo" + (role ? "?as=" + role : ""), {
      redirect: "manual",
    });
    return res.headers.get("set-cookie").split(";")[0];
  };
  const empCookie = await loginAs("employee");
  const hrCookie = await loginAs("hr");

  const getState = async (cookie) =>
    (await fetch(base + "/api/state", { headers: { cookie } })).json();
  const postJson = (path, cookie, body) =>
    fetch(base + path, {
      method: "POST",
      headers: {
        cookie,
        origin: base,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

  const empState = await getState(empCookie);
  const t1 = empState.tickets.find((tk) => tk.code === "#001");
  assert.ok(t1, "demo ticket #001 present");

  // 1. Inbound customer reply logging + CSAT
  const custMsg = await postJson("/api/action", empCookie, {
    action: "ticketMessage",
    ticketId: t1.id,
    kind: "customer",
    channel: "Phone",
    body: "Customer confirmed re-auth completed on Dhan app.",
  });
  assert.equal(custMsg.status, 200);

  const csatRes = await postJson("/api/action", empCookie, {
    action: "recordCsat",
    ticketId: t1.id,
    score: 5,
    comment: "Very helpful support.",
  });
  assert.equal(csatRes.status, 200);

  // 2. Attachment upload: invalid magic bytes rejected (400), valid PNG accepted (201) & downloadable (200)
  const badUpload = await postJson("/api/attachments", empCookie, {
    ownerKind: "ticket",
    ownerId: t1.id,
    filename: "fake.png",
    mimeType: "image/png",
    base64: Buffer.from("not-a-real-png").toString("base64"),
  });
  assert.equal(badUpload.status, 400);

  const pngHeader = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]);
  const goodUpload = await postJson("/api/attachments", empCookie, {
    ownerKind: "ticket",
    ownerId: t1.id,
    filename: "dhan-error.png",
    mimeType: "image/png",
    base64: pngHeader.toString("base64"),
  });
  assert.equal(goodUpload.status, 201);
  const uploaded = await goodUpload.json();
  assert.ok(uploaded.id);

  const dl = await fetch(base + "/api/attachments/" + uploaded.id, {
    headers: { cookie: empCookie },
  });
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get("content-type"), "image/png");

  // Unauthenticated download rejected 401
  const unauthDl = await fetch(base + "/api/attachments/" + uploaded.id);
  assert.equal(unauthDl.status, 401);

  // 3. Employee Request submission -> HR approval + Employee withdrawal on another
  const reqCreate = await postJson("/api/action", empCookie, {
    action: "createRequest",
    kind: "Expense",
    subject: "Headset replacement",
    details: "Support call headset mic failed.",
    amount: 1499,
  });
  assert.equal(reqCreate.status, 200);
  const reqId = (await reqCreate.json()).id;

  const hrApprove = await postJson("/api/action", hrCookie, {
    action: "reviewRequest",
    id: reqId,
    version: 1,
    decision: "Approved",
    reviewNote: "Reimbursement approved in payroll.",
  });
  assert.equal(hrApprove.status, 200);

  // Withdraw already-approved request rejected 409
  const badWithdraw = await postJson("/api/action", empCookie, {
    action: "withdrawRequest",
    id: reqId,
    version: 2,
  });
  assert.equal(badWithdraw.status, 409);

  // 4. Notification prefs + Attendance clock-out
  const prefRes = await postJson("/api/action", empCookie, {
    action: "setNotificationPrefs",
    tickets: true,
    messages: true,
    tasks: false,
    announcements: true,
    requests: true,
  });
  assert.equal(prefRes.status, 200);

  const clockOut = await postJson("/api/action", empCookie, {
    action: "clockAttendance",
    mode: "out",
  });
  assert.equal(clockOut.status, 200);

  // 5. SSE stream connects with text/event-stream
  const sseAbort = new AbortController();
  const sseRes = await fetch(base + "/api/events", {
    headers: { cookie: empCookie },
    signal: sseAbort.signal,
  });
  assert.equal(sseRes.status, 200);
  assert.match(sseRes.headers.get("content-type") || "", /text\/event-stream/);
  sseAbort.abort();

  const after = await getState(empCookie);
  assert.equal(after.notificationPrefs.tasks, false);
  assert.ok(after.todayAttendance.clockOut);
  assert.ok(after.performance.avgCsat >= 4.5);
});
